# AERIS self-built drone hardware guide

This build is a real aerial sensing platform. The aircraft carries a flight controller for stabilization and a companion computer for camera capture, YOLO pose inference, geographic anchors, and server upload.

## System architecture

```text
LiPo battery
    |
    +-- fuse / anti-spark -- power distribution board -- ESCs -- brushless motors
    |                                      |
    |                                      +-- power module -- flight controller
    |                                                           |
    |                                                           +-- GPS + compass
    |                                                           +-- RC receiver
    |                                                           +-- telemetry radio or companion UART
    |
    +-- dedicated regulated BEC ------------------------------- companion computer
                                                               |
                                                               +-- RGB camera
                                                               +-- thermal camera, optional
                                                               +-- Wi-Fi / 5G network
                                                               +-- MAVSDK agent
```

The flight controller should run PX4 or ArduPilot. The AERIS code does not replace the attitude controller, motor mixer, GPS estimator, arming logic, or failsafe system.

## Required aircraft components

| Subsystem | What to buy or build | Purpose |
|---|---|---|
| Frame | 450–650 mm carbon-fiber quadcopter frame | Leaves room for a companion computer, camera, GPS mast, and vibration isolation |
| Motors | Four matched brushless motors selected for the propeller and battery voltage | Generates lift and control torque |
| ESCs | Four ESCs or a 4-in-1 ESC with current headroom and DShot support | Converts flight-controller commands into motor power |
| Propellers | Matched clockwise and counter-clockwise propellers plus spares | Produces lift. Never mix propeller pitch or direction |
| Flight controller | Pixhawk-class or another PX4/ArduPilot-supported controller | Stabilization, state estimation, arming, failsafe, and motor output |
| Power module | Voltage/current-sensing module compatible with the flight controller | Supplies regulated flight-controller power and reports battery state |
| Power distribution | PDB or integrated 4-in-1 ESC power board | Distributes battery power to ESCs |
| Battery | 4S or 6S LiPo sized for the motor and propeller combination | Main energy source |
| Charger | Balance charger with the correct cell count and connector | Safe charging and cell balancing |
| RC system | Transmitter and receiver with a dedicated kill switch | Manual control and emergency override |
| GPS and compass | GNSS module mounted away from high-current wires | Position, heading, return-to-home, and geographic anchors |
| Buzzer and strobe | Flight-controller buzzer plus visible status light | Locating the aircraft and signaling state |
| Landing gear | Fixed or foldable gear with vibration isolation | Protects the camera and battery |

## Rescue payload components

| Subsystem | Starting choice | Notes |
|---|---|---|
| Companion computer | Raspberry Pi 5 for low-rate RGB inference or NVIDIA Jetson Orin Nano for faster YOLO inference | Use a dedicated regulator. Do not power a Jetson from a flight-controller 5 V rail unless the rail is explicitly rated for its peak current |
| RGB camera | Global-shutter USB or CSI camera with a known lens field of view | A known field of view is needed for geographic projection |
| Thermal camera | Radiometric or non-radiometric thermal module, optional | Adds a separate detection source for low light and smoke conditions |
| Network | Wi-Fi bridge, 4G/5G modem, or private mesh radio | Carries frames and telemetry to the server |
| Storage | High-endurance microSD or NVMe | Buffers frames when the network drops |
| Cooling | Heatsink and fan or active enclosure airflow | Required for sustained inference |
| Mount | Rigid camera mount with vibration isolation and measured camera angle | The angle and vibration directly affect map accuracy |
| Optional ranging | Downward lidar, depth camera, RTK GNSS, or UWB | Improves person position accuracy compared with a single RGB image |

## Power design

1. Start with the motor manufacturer thrust table for the exact motor, propeller, and battery voltage.
2. Size the aircraft for at least a 2:1 total maximum thrust-to-weight ratio. A rescue payload benefits from closer to 2.5:1.
3. Add the frame, motors, ESCs, flight controller, battery, companion computer, cameras, regulators, wiring, and payload to get the all-up weight.
4. Select ESC continuous current above the motor's maximum tested current. Leave thermal headroom.
5. Use a dedicated BEC for the companion computer. A Jetson-class computer can reset the flight controller if the regulator is undersized.
6. Put a fuse or current-limited anti-spark device between the battery connector and the power distribution system.
7. Use an XT60 or XT90 connector sized for the expected current. Keep high-current wires short and mechanically secured.
8. Verify voltage with a multimeter before connecting the flight controller or companion computer.

The exact battery capacity is a propulsion calculation. A larger battery increases flight time only until its added mass cancels the gain. Use the measured hover current and reserve a landing margin instead of flying the pack to its low-voltage cutoff.

## Wiring plan

| From | To | Connection |
|---|---|---|
| Battery | Fuse or anti-spark, then PDB | Main positive and negative leads |
| PDB | ESC power inputs | One positive and negative pair per ESC |
| ESC signal | Flight-controller motor outputs | Signal plus signal ground. Keep motor order and direction documented |
| PDB or power module | Flight-controller power input | Regulated voltage, current sensor, and ground |
| GPS/compass | Flight-controller GPS/I2C port | Mount the compass away from battery and motor wires |
| RC receiver | Flight-controller RC input | CRSF, SBUS, or another supported protocol |
| Flight controller TELEM2 or USB | Companion computer | MAVLink transport for MAVSDK |
| Camera | Companion computer | USB or CSI. Lock focus and exposure if possible |
| Companion computer | Wi-Fi/5G modem | Network route to the inference and telemetry servers |
| Companion computer BEC | Companion computer power input | Dedicated regulated rail with an in-line fuse |

Keep all signal grounds referenced to the same electrical ground. Route high-current motor wires away from GPS, compass, camera, and telemetry wiring. Use strain relief at every connector.

## Build order

1. Assemble the frame and landing gear.
2. Mount motors and record motor positions.
3. Install ESCs and PDB. Check for shorts before connecting a battery.
4. Install the flight controller on vibration isolation with its forward direction marked.
5. Install GPS and compass on a mast.
6. Install the RC receiver and bind the transmitter.
7. Install the companion computer regulator and verify its output without the computer connected.
8. Install the companion computer, camera, network hardware, and storage.
9. Flash PX4 or ArduPilot and configure the airframe, motor order, sensor orientation, battery monitor, RC failsafe, GPS failsafe, geofence, return-to-home, and kill switch.
10. Perform sensor calibration with propellers removed.
11. Test each motor at low output with propellers removed. Confirm motor order and direction.
12. Test the companion computer and camera with `python validate_setup.py`.
13. Test the full telemetry and YOLO path while the aircraft is restrained and disarmed.
14. Perform the first flight in an open area with the payload removed, then add the payload and repeat calibration.

## Ground-test checklist

- Propellers removed for every bench test involving motor output.
- Flight-controller orientation, accelerometer, gyro, compass, and radio calibration complete.
- Battery monitor voltage and current readings agree with a multimeter.
- RC kill switch stops motor output.
- Return-to-home altitude is above nearby obstacles.
- Geofence and lost-link action are configured.
- GPS has a stable fix before takeoff.
- Companion computer reports camera, MAVLink, inference, and telemetry-server health.
- Camera field of view and mount angle are recorded in `drone/.env`.
- The phone AR app is served over HTTPS and has camera, location, and motion permissions.

## Software components in this repository

- `drone/agent.py` reads MAVLink and a real camera, calls the remote YOLO service, creates local and geographic person anchors, and uploads live telemetry.
- `python/inference_service.py` runs YOLO pose inference and classifies a raised-wrist pose as a signal candidate.
- `server/index.js` accepts packets from multiple drone agents and broadcasts the merged result over WebSocket.
- `src/phone_ar.js` uses the phone camera as the background and projects geographic detections using phone GPS and device orientation.
- `drone/validate_setup.py` checks the camera, server endpoints, and MAVSDK connection before flight.

## Reference documentation

- PX4 companion computers: https://docs.px4.io/main/en/companion_computer/
- MAVSDK Python: https://mavsdk.mavlink.io/main/en/python/
- ArduPilot companion computers: https://ardupilot.org/dev/docs/companion-computers.html
- Ultralytics pose task: https://docs.ultralytics.com/tasks/pose/
