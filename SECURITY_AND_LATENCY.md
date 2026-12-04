# Secure, low-latency deployment

The live data path should run on a private field network or VPN with TLS enabled. The browser receives compact detections and telemetry. Drone camera frames go to the inference service and are never broadcast to every phone.

## Required production settings

Set these variables on the server process.

```text
AERIS_REQUIRE_TLS=1
AERIS_TLS_KEY=/path/to/server.key
AERIS_TLS_CERT=/path/to/server.crt
AERIS_INGEST_TOKENS={"RAVEN-01":"long-random-token-1","RAVEN-02":"long-random-token-2"}
AERIS_VIEWER_TOKEN=another-long-random-token
AERIS_ALLOWED_ORIGIN=https://console.example.internal
```

Use one token per drone. Store tokens in a secret manager or protected environment configuration. Do not commit them to the repository. The server compares tokens with a timing-safe comparison and rejects unauthenticated HTTP ingest and WebSocket connections.

The server uses TLS 1.3 when TLS is enabled, WSS for the phone stream, `TCP_NODELAY`, WebSocket heartbeats, stale-drone expiry, origin restriction for HTTP fallback, and no-store response headers. The WebSocket carries JSON metadata only. It disables per-message compression because the packets are small and compression adds CPU and queueing latency.

## Network layout

Use a private Wi-Fi 6 access point, private 5G APN, or an approved VPN between the aircraft network, inference server, and phone. Put the Node and YOLO ports behind a firewall. Allow the drone network to reach the inference and telemetry ports. Allow the phone network to reach the console port. Keep the flight controller MAVLink link on the aircraft network and do not expose it to the public internet.

Use a nearby inference server or a Jetson companion computer when the radio link is limited. Uploading one JPEG per inference cycle is more efficient than forwarding a continuous video stream. The agent uses a persistent authenticated WSS connection for metadata and falls back to HTTPS POST when the stream drops.

## Latency controls

- Use a global-shutter camera when motion blur affects pose detection.
- Use a fixed resolution and JPEG quality that keep each frame below the available uplink budget.
- Set `CAMERA_FPS` to the inference rate the GPU can sustain. The agent waits for inference before sending the next frame, which prevents an old frame queue from growing.
- Use a GPU-capable YOLO runtime for multiple drones. Run one inference worker per available GPU stream.
- Keep the phone stream on the same local network as the telemetry server when possible.
- Use the server packet timestamp, drone timestamp, and phone receipt time to measure end-to-end delay.
- Expire drone tracks after ten seconds without a packet so the phone cannot display stale rescue locations.

## Phone AR requirements

Serve the phone console over HTTPS. The phone needs camera, location, and motion permissions. The AR projection uses phone GPS and device orientation against geographic anchors produced from drone GPS, altitude, heading, field of view, and the detected image box. Calibrate the camera and use RTK, depth, lidar, or UWB when the rescue decision requires tighter position accuracy.
