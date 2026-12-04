"""Preflight validation for the live AERIS payload.

This script only reads telemetry and camera frames. It never arms or sends a
flight command.
"""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

import cv2
import httpx
from dotenv import load_dotenv
from mavsdk import System

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")


def check_camera() -> None:
    index = int(os.getenv("CAMERA_INDEX", "0"))
    camera = cv2.VideoCapture(index)
    try:
        if not camera.isOpened():
            raise RuntimeError(f"camera index {index} did not open")
        ok, frame = camera.read()
        if not ok or frame is None:
            raise RuntimeError("camera opened but did not provide a frame")
        print(f"PASS camera {index}: {frame.shape[1]}x{frame.shape[0]}")
    finally:
        camera.release()


async def check_http() -> None:
    urls = {
        "telemetry": os.getenv("TELEMETRY_SERVER_URL", "http://127.0.0.1:8080/api/telemetry"),
        "inference": os.getenv("INFERENCE_SERVER_URL", "http://127.0.0.1:8090/health").replace("/infer", "/health"),
    }
    async with httpx.AsyncClient(timeout=5) as client:
        for name, url in urls.items():
            try:
                response = await client.get(url)
                response.raise_for_status()
                print(f"PASS {name} endpoint: {url}")
            except httpx.HTTPError as error:
                print(f"FAIL {name} endpoint: {url} ({error})")


async def check_mavlink() -> None:
    address = os.getenv("MAVSDK_SYSTEM_ADDRESS", "udp://:14540")
    vehicle = System()
    print(f"Connecting to MAVLink at {address}...")
    await vehicle.connect(system_address=address)
    async for connection in vehicle.core.connection_state():
        if connection.is_connected:
            print("PASS MAVLink vehicle connected")
            break
    try:
        position = await asyncio.wait_for(anext(vehicle.telemetry.position()), timeout=10)
        battery = await asyncio.wait_for(anext(vehicle.telemetry.battery()), timeout=10)
        print(f"PASS position: {position.latitude_deg:.6f}, {position.longitude_deg:.6f}")
        print(f"PASS battery: {battery.remaining_percent:.0f}%")
    except (asyncio.TimeoutError, StopAsyncIteration) as error:
        raise RuntimeError(f"vehicle connected but telemetry did not arrive: {error}") from error


async def main() -> int:
    failures = 0
    try:
        check_camera()
    except (OSError, RuntimeError, ValueError) as error:
        failures += 1
        print(f"FAIL camera: {error}")
    await check_http()
    try:
        await check_mavlink()
    except Exception as error:  # A diagnostic should report the failure and exit cleanly.
        failures += 1
        print(f"FAIL MAVLink: {error}")
    if failures:
        print(f"{failures} check(s) failed")
        return 1
    print("All live payload checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
