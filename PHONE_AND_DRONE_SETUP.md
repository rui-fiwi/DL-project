# AERIS phone and drone setup

This document explains how to install the phone client, start the live server, and run the companion code on a real drone computer.

## What runs where

```text
Drone camera + flight controller
        |
        | MAVLink telemetry and JPEG frames
        v
Drone companion computer
        |
        | authenticated WSS telemetry
        | HTTPS frame upload to YOLO
        v
Server computer
        |
        | WSS detection and telemetry stream
        v
Phone AERIS PWA
        |
        +-- phone camera background
        +-- GPS and compass orientation
        +-- geographic AR person markers
```

The phone does not receive the raw drone video stream. The companion computer sends frames to the server-side YOLO service. The server sends compact detections, geographic anchors, confidence, pose category, and drone status to the phone.

## 1. Prepare the server computer

Install Node.js LTS and Python 3.10 or newer. From the project folder, run the Windows installers or the equivalent commands.

```bash
npm install
npm run build
python -m venv .venv
```

Activate the Python environment and install the server inference packages.

```powershell
.venv\Scripts\Activate.ps1
pip install -r python\requirements.txt
```

Set the server variables before starting the live stack.

```powershell
$env:AERIS_REQUIRE_TLS = "1"
$env:AERIS_TLS_KEY = "C:\\certs\\server.key"
$env:AERIS_TLS_CERT = "C:\\certs\\server.crt"
$env:AERIS_INGEST_TOKENS = '{"RAVEN-01":"replace-with-a-long-random-token"}'
$env:AERIS_VIEWER_TOKEN = "replace-with-a-long-random-viewer-token"
$env:AERIS_ALLOWED_ORIGIN = "https://your-console-host"
```

Start the YOLO service in one terminal.

```powershell
.venv\Scripts\python.exe -m uvicorn python.inference_service:app --host 0.0.0.0 --port 8090
```

Start the telemetry server in another terminal.

```powershell
npm run server
```

The one-click alternative is `INSTALL_LIVE_STACK.bat` followed by `RUN_LIVE_STACK.bat`.

## 2. Install the phone app

The phone client is a Progressive Web App. It does not require an app-store build.

1. Connect the phone to the same private network or VPN as the server.
2. Open the HTTPS console URL in the phone browser.
3. Provision the viewer token once.

```text
https://<server-ip>:8080/?viewer_token=<viewer-token>
```

4. Use the browser install prompt or choose the browser menu option to add the app to the home screen.
5. Open **AERIS AR** from the home screen.
6. Tap **CAMERA** and grant camera, location, and motion permissions.

On Android, use Chrome’s **Install app** or **Add to Home screen** action. On iPhone, use Safari’s **Share → Add to Home Screen** action. The HTTPS certificate must be trusted by the phone for camera and motion access.

The install button appears in the top bar when the browser exposes the PWA install prompt. The app shell is cached for fast reopening. Live telemetry still requires the server connection.

## 3. Prepare the drone companion computer

Use a Raspberry Pi, Jetson, or another Linux computer physically attached to the aircraft. The flight controller must already run PX4 or ArduPilot and provide MAVLink telemetry.

Connect the following before powering the companion computer.

- Flight controller TELEM port or USB to the companion computer
- RGB camera to USB or CSI
- Dedicated regulated power supply to the companion computer
- Wi-Fi, 4G/5G, or private mesh network adapter
- Optional thermal camera or depth sensor

Copy the project to the companion computer and install the agent packages.

```bash
cd drone
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
nano .env
```

Set the required values in `drone/.env`.

```text
DRONE_ID=RAVEN-01
MAVSDK_SYSTEM_ADDRESS=serial:///dev/ttyAMA0:57600
TELEMETRY_SERVER_URL=https://<server-ip>:8080/api/telemetry
INFERENCE_SERVER_URL=https://<server-ip>:8090/infer
AERIS_INGEST_TOKEN=<matching-drone-token>
CAMERA_INDEX=0
CAMERA_FPS=5
CAMERA_HFOV_DEG=72
CAMERA_VFOV_DEG=48
```

For a UDP MAVLink connection, use a value such as `udp://:14540`. The correct serial device and baud rate depend on the flight controller and companion-computer wiring.

Run the hardware validation before the first flight.

```bash
python validate_setup.py
```

The validation checks the camera, server endpoints, MAVLink connection, position telemetry, and battery telemetry. It does not arm the drone or send flight commands.

Start the live agent.

```bash
python agent.py
```

The Linux helper script is `run_agent.sh`. Windows users can use `RUN_DRONE_AGENT.bat`.

## 4. Real-time data path

The agent captures one camera frame, encodes it as JPEG, and sends it to `/infer`. The YOLO service returns person boxes, pose keypoints, confidence, and the raised-wrist signal category. The agent combines that result with MAVLink position, altitude, heading, and battery telemetry.

The agent projects each detection into a local east/north position using the camera field of view. When GPS is available, it also creates a latitude, longitude, and altitude anchor. It sends the compact packet over an authenticated persistent WebSocket.

The Node server keeps one current packet per drone ID. It removes a drone after ten seconds without an update, merges all active drone packets, and broadcasts the merged metadata to authenticated phone clients.

The phone uses its own camera as the background. It gets its location from the phone GPS and heading/pitch from device orientation. For each geographic person anchor, it calculates distance and bearing, compares that bearing with the phone heading, and places the marker in the camera viewport. A person without a geographic anchor remains available in the 3D map layer and is not placed arbitrarily in the phone camera view.

## 5. Security and performance rules

- Use HTTPS and WSS in field deployments.
- Use a different long random ingest token for every drone.
- Keep the telemetry and inference services on a private network or VPN.
- Do not expose MAVLink ports to the public internet.
- Do not commit `.env` files, certificates, or tokens.
- Keep the YOLO model close to the drones or use a low-latency private uplink.
- Keep the frame rate within the inference GPU’s sustained capacity.
- Use a calibrated camera field of view and gimbal angle.
- Add RTK, depth, lidar, or UWB if rescue positioning needs higher accuracy.
- Keep propellers removed during all bench tests involving motors.

## 6. Troubleshooting

**The phone cannot use the camera**

Check that the page is HTTPS, the certificate is trusted, and camera, location, and motion permissions are enabled.

**The phone app opens but shows no people**

Check the Node WebSocket connection, the inference service health endpoint, the drone token, and the output of `python validate_setup.py`.

**The drone agent cannot connect to MAVLink**

Check the serial device, baud rate, TELEM port, or UDP endpoint. Confirm that the flight controller is powered and that the MAVLink stream is enabled.

**The overlay is offset from the real person**

Calibrate the camera field of view, camera mount angle, gimbal attitude, GPS reference, and phone compass. GPS-only positioning is approximate in urban environments.
