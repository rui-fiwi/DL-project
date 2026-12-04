# AERIS operational parts

The repository is divided into deployable responsibilities. Keep the source and configuration templates in Git. Generate dependencies, builds, releases, secrets, and exported PDFs locally.

## Phone client

Files to commit

- `index.html`
- `src/`
- `public/`
- `package.json`
- `package-lock.json`

This part provides the Three.js interface, PWA installation, phone camera layer, GPS and device-orientation AR projection, fleet controls, and WebSocket client.

## Telemetry server

Files to commit

- `server/index.js`
- `server/simulator.js`
- `server/.env.example`

This part serves the built phone client, authenticates drone and viewer connections, merges multiple drone packets, expires stale tracks, and broadcasts live telemetry.

## YOLO inference service

Files to commit

- `python/inference_service.py`
- `python/requirements.txt`

This part receives drone frames, runs pose inference, identifies signal gestures, and returns compact detection results.

## Drone companion agent

Files to commit

- `drone/agent.py`
- `drone/validate_setup.py`
- `drone/requirements.txt`
- `drone/.env.example`
- `drone/run_agent.sh`
- `drone/RUN_DRONE_AGENT.bat`
- `drone/HARDWARE_GUIDE.md`
- `drone/README.md`

This part runs on a Raspberry Pi, Jetson, or another companion computer. It reads MAVLink telemetry and camera frames, calls the server-side YOLO service, creates geographic anchors, and uploads authenticated telemetry.

## Documentation

Files to commit

- `README.md`
- `PHONE_AND_DRONE_SETUP.md`
- `SECURITY_AND_LATENCY.md`
- `OPERATIONAL_PARTS.md`
- `CREATE_PDFS.bat`
- `tools/generate_pdfs.py`

The PDFs in `docs/` are generated exports and are excluded from Git by default. The ZIP package in `release/` is also generated and excluded.

## Build and release helpers

Files to commit

- `INSTALL_AERIS.bat`
- `INSTALL_LIVE_STACK.bat`
- `RUN_AERIS.bat`
- `RUN_LIVE_STACK.bat`
- `STOP_AERIS.bat`
- `CREATE_AERIS_PACKAGE.bat`
- `tools/make-package.ps1`

## Keep out of Git

- `node_modules/`
- Python virtual environments
- `dist/`
- `release/`
- Generated PDFs
- `.env` files and tokens
- TLS private keys and certificates
- Logs, recordings, captured frames, and local databases

Commit `.env.example` files with placeholder values. Never replace them with real tokens or certificates.
