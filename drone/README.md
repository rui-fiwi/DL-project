# AERIS real drone agent

This companion-computer agent connects a real PX4 or ArduPilot vehicle to AERIS. It reads MAVLink telemetry through MAVSDK, captures the vehicle camera through OpenCV, sends the frame to the server-side YOLO pose service, converts detections into geographic anchors, and posts them to the telemetry server.

The agent never arms, takes off, navigates, or sends flight commands. The aircraft must already be operated by a qualified pilot and its flight controller must provide the MAVLink telemetry connection.

## Setup

1. Use a Raspberry Pi, Jetson, or another Linux companion computer connected to the flight controller and camera.
2. Install Python 3.10 or newer.
3. Create the environment and install packages.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

4. Set `MAVSDK_SYSTEM_ADDRESS` to the real MAVLink connection. Examples include `serial:///dev/ttyAMA0:57600` and `udp://:14540`.
5. Set `TELEMETRY_SERVER_URL` to the computer running the AERIS Node server.
6. Set `INFERENCE_SERVER_URL` to the computer running `python/inference_service.py`.
7. Set the camera index or replace the OpenCV camera source with a GStreamer device pipeline.
8. Start the inference service and Node server on the server computer.
9. Run `python validate_setup.py` before the first connection.
10. Run `python agent.py` on the companion computer.

The phone AR client must be served over HTTPS for camera and motion permissions on most mobile browsers. Configure the Node server TLS variables described in the root README before field use.

The included `run_agent.sh` creates the Linux environment and launches the agent after `.env` is configured. Windows users can use `RUN_DRONE_AGENT.bat`.

The agent keeps a persistent WebSocket telemetry stream for low latency and falls back to HTTPS POST if the stream is unavailable. The Node server authenticates the stream before accepting packets and merges packets by drone ID, so multiple aircraft can post concurrently.

The geographic person anchor uses the drone GPS position, relative altitude, camera field of view, vehicle heading, and the detected image bounding box. Real deployments should calibrate the camera, use a gimbal attitude solution, and fuse RTK, depth, or other approved ranging data for better accuracy. Without a valid GPS fix, the agent still reports the local map position and the phone AR layer waits for a geographic anchor.
