# AERIS / Rescue AR

AERIS is a browser-based rescue operations prototype for a multi-drone search network. It combines drone telemetry, pose-based person detection, signal-receiver classification, and a mobile-friendly 3D AR-style scene. The scene layer can show a detected person inside a mapped structure as a sensor overlay so an operator can guide a responder.

The normal application path is live mode. It waits for packets from the telemetry server and does not create fake people or drone tracks. Demo data is available only with the explicit `?demo=1` URL flag and `AERIS_DEMO_MODE=1` server setting.

The companion-computer agent in `drone/agent.py` connects to a real PX4 or ArduPilot vehicle through MAVSDK, reads a camera through OpenCV, sends frames to the YOLO service, and posts fused telemetry to the server.

## Run the client

```bash
npm install
npm run dev
```

Open the Vite URL shown in the terminal. In live mode the interface waits for the telemetry server and real drone packets.

## Run the telemetry server

In a second terminal, run:

```bash
npm run server
```

The Node service broadcasts multi-drone packets over `ws://localhost:8080/stream` and exposes:

- `GET /api/health`
- `GET /api/telemetry`
- `POST /api/telemetry`

The browser automatically switches to live server packets when the WebSocket connects.

For secure live operation, set `AERIS_REQUIRE_TLS=1`, configure `AERIS_TLS_KEY` and `AERIS_TLS_CERT`, set `AERIS_INGEST_TOKENS` with a different long random token per drone, and set `AERIS_VIEWER_TOKEN` for the phone console. The drone agent uses a persistent authenticated WSS stream and falls back to authenticated HTTPS POST when needed. Telemetry WebSocket compression is disabled because the packets are small and latency is more important than compression CPU time.

To provision the phone viewer, open `https://<computer-ip>:8080/?viewer_token=<viewer-token>` once. The app stores the token locally and uses it for the authenticated WSS connection. Use this bootstrap URL only over HTTPS, then remove the token from bookmarks and history.

For a phone on the same network, open `http://<computer-ip>:8080` after starting the server. The server listens for live ingest packets from the drone companion computer.

Phone camera access requires a secure origin on most mobile browsers. For field use, provide `AERIS_TLS_KEY` and `AERIS_TLS_CERT` environment variables that point to a certificate and private key, then open `https://<computer-ip>:8080`. Localhost development can use HTTP.

## Windows one-click launch

For a downloaded Windows package, double-click `INSTALL_AERIS.bat` for the Node client and telemetry server. Double-click `INSTALL_LIVE_STACK.bat` once for the Python YOLO service, then use `RUN_LIVE_STACK.bat` to start YOLO, the telemetry server, and the browser together. `RUN_AERIS.bat` starts only the Node telemetry server. `STOP_AERIS.bat` stops the local server. `CREATE_AERIS_PACKAGE.bat` rebuilds the ZIP package from the project folder.

## Run pose inference

```bash
python -m venv .venv
.venv\\Scripts\\activate
pip install -r python/requirements.txt
uvicorn python.inference_service:app --reload --port 8090
```

Set `POSE_MODEL` to a compatible Ultralytics pose model if a different checkpoint is required. The `/infer` endpoint accepts a base64-encoded frame and returns person bounding boxes, COCO keypoints, confidence, pose state, and a `signal` category when a wrist is raised above the shoulder.

## Connect a real drone

On a companion computer attached to a PX4 or ArduPilot aircraft, install the packages in `drone/requirements.txt`, copy `drone/.env.example` to `drone/.env`, and set the vehicle connection URI, server URL, inference URL, and drone ID. Start the Python inference service on the server, start `npm run server`, then run `python drone/agent.py` on the companion computer.

The agent does not arm, take off, navigate, or control the aircraft. It reads vehicle telemetry and camera frames from an already-operated aircraft. Flight control remains with the certified flight controller and operator.

The phone AR view uses the phone camera as its background and projects geographic person anchors from the server using phone GPS and device orientation. Drone detections without a geographic anchor remain visible in the 3D map view. A standard RGB camera does not see through walls. Behind-structure highlights require an approved sensing source and a calibrated scene map.

## Project layout

- `src/state.js` keeps shared live telemetry, selection, mode, and optional demo state.
- `src/world.js` builds the 3D site, structures, roads, lighting, and sensor wall layer.
- `src/characters.js` builds detailed drone rigs and articulated pose markers.
- `src/cameras.js` manages the AR and map camera modes.
- `src/ui.js` renders the fleet, people, signal, and operator controls.
- `src/main.js` connects Three.js, the UI, telemetry, and the render loop.
- `server/index.js` provides the WebSocket and HTTP telemetry service.
- `server/.env.example` shows the TLS, token, and origin settings for a secure deployment.
- `SECURITY_AND_LATENCY.md` describes the production network, authentication, TLS, and latency settings.
- `PHONE_AND_DRONE_SETUP.md` explains phone installation and real drone operation from start to finish.
- `CREATE_PDFS.bat` regenerates the PDF documentation in the `docs` folder.
- `python/inference_service.py` provides the server-side YOLO pose inference service.
- `drone/agent.py` connects a real drone companion computer to the inference and telemetry services.
- `drone/HARDWARE_GUIDE.md` describes the airframe, propulsion, wiring, power, payload, and preflight process.
- `drone/validate_setup.py` checks the camera, MAVLink connection, telemetry server, and YOLO service.
