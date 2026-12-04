"""Live AERIS companion-computer agent for PX4 or ArduPilot.

The agent reads MAVLink telemetry and a real OpenCV camera, calls the remote
YOLO pose service, and posts detections to the AERIS telemetry server. It does
not send flight-control commands.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import math
import os
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, urlsplit

import cv2
import httpx
import websockets
from dotenv import load_dotenv
from mavsdk import System

load_dotenv()

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(message)s")
LOGGER = logging.getLogger("aeris-drone-agent")


def env_float(name: str, default: float) -> float:
    value = os.getenv(name, "").strip()
    return float(value) if value else default


def env_int(name: str, default: int) -> int:
    value = os.getenv(name, "").strip()
    return int(value) if value else default


@dataclass
class VehicleState:
    latitude: float | None = None
    longitude: float | None = None
    altitude: float = 0.0
    north_m: float = 0.0
    east_m: float = 0.0
    down_m: float = 0.0
    heading: float = 0.0
    battery: int = 0
    flight_mode: str = "UNKNOWN"
    connected: bool = False
    healthy: bool = False


@dataclass
class Settings:
    drone_id: str = field(default_factory=lambda: os.getenv("DRONE_ID", "RAVEN-01"))
    drone_name: str = field(default_factory=lambda: os.getenv("DRONE_NAME", "Raven 01"))
    drone_role: str = field(default_factory=lambda: os.getenv("DRONE_ROLE", "RGB / POSE"))
    mavsdk_address: str = field(default_factory=lambda: os.getenv("MAVSDK_SYSTEM_ADDRESS", "udp://:14540"))
    telemetry_url: str = field(default_factory=lambda: os.getenv("TELEMETRY_SERVER_URL", "http://127.0.0.1:8080/api/telemetry"))
    inference_url: str = field(default_factory=lambda: os.getenv("INFERENCE_SERVER_URL", "http://127.0.0.1:8090/infer"))
    ingest_token: str = field(default_factory=lambda: os.getenv("AERIS_INGEST_TOKEN", ""))
    camera_index: int = field(default_factory=lambda: env_int("CAMERA_INDEX", 0))
    camera_fps: float = field(default_factory=lambda: env_float("CAMERA_FPS", 5))
    camera_width: int = field(default_factory=lambda: env_int("CAMERA_WIDTH", 1280))
    camera_height: int = field(default_factory=lambda: env_int("CAMERA_HEIGHT", 720))
    camera_hfov: float = field(default_factory=lambda: env_float("CAMERA_HFOV_DEG", 72))
    camera_vfov: float = field(default_factory=lambda: env_float("CAMERA_VFOV_DEG", 48))
    jpeg_quality: int = field(default_factory=lambda: env_int("JPEG_QUALITY", 75))
    home_latitude: float | None = field(default_factory=lambda: float(os.getenv("HOME_LATITUDE")) if os.getenv("HOME_LATITUDE") else None)
    home_longitude: float | None = field(default_factory=lambda: float(os.getenv("HOME_LONGITUDE")) if os.getenv("HOME_LONGITUDE") else None)


class CameraSource:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.capture = cv2.VideoCapture(settings.camera_index)
        self.capture.set(cv2.CAP_PROP_FRAME_WIDTH, settings.camera_width)
        self.capture.set(cv2.CAP_PROP_FRAME_HEIGHT, settings.camera_height)
        self.capture.set(cv2.CAP_PROP_FPS, settings.camera_fps)
        if not self.capture.isOpened():
            raise RuntimeError(f"Could not open camera index {settings.camera_index}")

    def read_jpeg(self) -> tuple[str, int, int]:
        ok, frame = self.capture.read()
        if not ok:
            raise RuntimeError("Camera frame capture failed")
        height, width = frame.shape[:2]
        encoded_ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), self.settings.jpeg_quality])
        if not encoded_ok:
            raise RuntimeError("Camera frame JPEG encoding failed")
        return base64.b64encode(encoded.tobytes()).decode("ascii"), width, height

    def close(self) -> None:
        self.capture.release()


class LiveDroneAgent:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.vehicle = System()
        self.state = VehicleState()
        self.client = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0))
        self.camera = CameraSource(settings)
        self.last_detections: list[dict[str, Any]] = []
        self.telemetry_socket = None

    def stream_is_open(self) -> bool:
        return self.telemetry_socket is not None and not getattr(self.telemetry_socket, "closed", False)

    def telemetry_ws_url(self) -> str:
        parsed = urlsplit(self.settings.telemetry_url)
        scheme = "wss" if parsed.scheme == "https" else "ws"
        return f"{scheme}://{parsed.netloc}/stream?role=ingest&drone_id={quote(self.settings.drone_id)}"

    async def connect_telemetry_stream(self) -> None:
        if self.stream_is_open():
            return
        try:
            self.telemetry_socket = await websockets.connect(
                self.telemetry_ws_url(),
                ping_interval=10,
                ping_timeout=10,
                compression=None,
                max_queue=4,
            )
            await self.telemetry_socket.send(json.dumps({"type": "auth", "token": self.settings.ingest_token}, separators=(",", ":")))
            response = json.loads(await asyncio.wait_for(self.telemetry_socket.recv(), timeout=5))
            if response.get("type") != "auth_ok":
                raise RuntimeError("telemetry stream authentication failed")
            LOGGER.info("Persistent telemetry stream connected")
        except Exception as error:
            LOGGER.warning("Persistent telemetry stream unavailable, using HTTPS fallback: %s", error)
            if self.telemetry_socket:
                await self.telemetry_socket.close()
            self.telemetry_socket = None

    async def connect(self) -> None:
        LOGGER.info("Connecting to vehicle at %s", self.settings.mavsdk_address)
        await self.vehicle.connect(system_address=self.settings.mavsdk_address)
        async for connection in self.vehicle.core.connection_state():
            if connection.is_connected:
                self.state.connected = True
                LOGGER.info("Vehicle connected")
                break
        asyncio.create_task(self.read_position())
        asyncio.create_task(self.read_battery())
        asyncio.create_task(self.read_heading())
        asyncio.create_task(self.read_flight_mode())

    async def read_position(self) -> None:
        async for position in self.vehicle.telemetry.position():
            self.state.latitude = position.latitude_deg
            self.state.longitude = position.longitude_deg
            self.state.altitude = max(0.0, position.relative_altitude_m)

    async def read_battery(self) -> None:
        async for battery in self.vehicle.telemetry.battery():
            self.state.battery = max(0, min(100, round(battery.remaining_percent)))

    async def read_heading(self) -> None:
        async for heading in self.vehicle.telemetry.heading():
            self.state.heading = heading.heading_deg

    async def read_flight_mode(self) -> None:
        async for flight_mode in self.vehicle.telemetry.flight_mode():
            self.state.flight_mode = str(flight_mode).split(".")[-1]

    async def read_local_position(self) -> None:
        async for position in self.vehicle.telemetry.position_velocity_ned():
            self.state.north_m = position.position.north_m
            self.state.east_m = position.position.east_m
            self.state.down_m = position.position.down_m
            self.state.healthy = True

    async def infer_frame(self, frame_base64: str) -> dict[str, Any]:
        payload = {
            "drone_id": self.settings.drone_id,
            "frame_base64": frame_base64,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "scene_people": [],
        }
        response = await self.client.post(self.settings.inference_url, json=payload)
        response.raise_for_status()
        return response.json()

    def person_geo(self, east_m: float, north_m: float, altitude: float) -> dict[str, float] | None:
        if self.state.latitude is None or self.state.longitude is None:
            return None
        latitude = self.state.latitude + (north_m / 111320.0)
        longitude_scale = 111320.0 * max(math.cos(math.radians(self.state.latitude)), 0.1)
        longitude = self.state.longitude + (east_m / longitude_scale)
        return {"latitude": latitude, "longitude": longitude, "altitude": altitude}

    def map_detection(self, detection: dict[str, Any], width: int, height: int) -> dict[str, Any]:
        bbox = detection.get("bbox", [width / 2, height / 2, width / 2, height / 2])
        center_x = (float(bbox[0]) + float(bbox[2])) / 2
        center_y = (float(bbox[1]) + float(bbox[3])) / 2
        altitude = max(self.state.altitude, 1.0)
        right_m = ((center_x - width / 2) / max(width / 2, 1)) * altitude * math.tan(math.radians(self.settings.camera_hfov / 2))
        forward_m = ((center_y - height / 2) / max(height / 2, 1)) * altitude * math.tan(math.radians(self.settings.camera_vfov / 2))
        heading = math.radians(self.state.heading)
        east_offset = math.cos(heading) * right_m + math.sin(heading) * forward_m
        north_offset = -math.sin(heading) * right_m + math.cos(heading) * forward_m
        east = self.state.east_m + east_offset
        north = self.state.north_m + north_offset
        person = {
            "id": detection.get("track_id", f"{self.settings.drone_id}-PERSON"),
            "label": "RECEIVING SIGNAL" if detection.get("category") == "signal" else "CIVILIAN",
            "category": detection.get("category", "regular"),
            "position": {"x": east, "y": 0.08, "z": -north},
            "geo": self.person_geo(east_offset, north_offset, 0.0),
            "pose": detection.get("pose", "standing"),
            "confidence": float(detection.get("confidence", 0)),
            "source": self.settings.drone_id,
            "behindWall": bool(detection.get("behind_wall", False)),
            "occludedBy": detection.get("occluded_by", ""),
            "lastSeen": datetime.now(timezone.utc).strftime("%H:%M:%S"),
            "phase": 0,
        }
        return person

    def drone_packet(self, people: list[dict[str, Any]], frame_rate: float, latency_ms: int) -> dict[str, Any]:
        return {
            "type": "telemetry",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "source": "live-drone-agent",
            "frameRate": round(frame_rate),
            "latency": latency_ms,
            "drones": [{
                "id": self.settings.drone_id,
                "shortName": self.settings.drone_name,
                "role": self.settings.drone_role,
                "accent": "#7AF7DB",
                "position": {"x": self.state.east_m, "y": self.state.altitude, "z": -self.state.north_m},
                "battery": self.state.battery,
                "altitude": round(self.state.altitude, 1),
                "link": "MAVLink",
                "status": "LIVE" if self.state.connected else "OFFLINE",
                "heading": self.state.heading,
                "flightMode": self.state.flight_mode,
                "gps": {"latitude": self.state.latitude, "longitude": self.state.longitude},
            }],
            "people": people,
        }

    async def send_packet(self, packet: dict[str, Any]) -> None:
        await self.connect_telemetry_stream()
        if self.stream_is_open():
            try:
                await self.telemetry_socket.send(json.dumps(packet, separators=(",", ":")))
                return
            except Exception as error:
                LOGGER.warning("Telemetry stream dropped, using HTTPS fallback: %s", error)
                await self.telemetry_socket.close()
                self.telemetry_socket = None
        headers = {"Authorization": f"Bearer {self.settings.ingest_token}"} if self.settings.ingest_token else {}
        response = await self.client.post(self.settings.telemetry_url, json=packet, headers=headers)
        response.raise_for_status()

    async def run(self) -> None:
        await self.connect()
        asyncio.create_task(self.read_local_position())
        interval = 1 / max(self.settings.camera_fps, 1)
        LOGGER.info("Streaming %s to %s and %s", self.settings.drone_id, self.settings.telemetry_url, self.settings.inference_url)
        try:
            while True:
                started = time.perf_counter()
                frame_base64, width, height = await asyncio.to_thread(self.camera.read_jpeg)
                try:
                    inference = await self.infer_frame(frame_base64)
                    detections = inference.get("detections", [])
                    self.last_detections = [self.map_detection(item, inference.get("frame_width", width), inference.get("frame_height", height)) for item in detections]
                except (httpx.HTTPError, ValueError) as error:
                    LOGGER.warning("Inference unavailable: %s", error)
                latency_ms = round((time.perf_counter() - started) * 1000)
                packet = self.drone_packet(self.last_detections, 1 / max(time.perf_counter() - started, 0.001), latency_ms)
                try:
                    await self.send_packet(packet)
                except httpx.HTTPError as error:
                    LOGGER.warning("Telemetry upload failed: %s", error)
                await asyncio.sleep(max(0, interval - (time.perf_counter() - started)))
        finally:
            self.camera.close()
            if self.telemetry_socket:
                await self.telemetry_socket.close()
            await self.client.aclose()


async def main() -> None:
    settings = Settings()
    agent = LiveDroneAgent(settings)
    await agent.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        LOGGER.info("Drone agent stopped")
