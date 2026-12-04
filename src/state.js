const listeners = new Set();

const clone = (value) => JSON.parse(JSON.stringify(value));

export const DRONES = [
  {
    id: 'RAVEN-01',
    shortName: 'Raven 01',
    role: 'THERMAL SCOUT',
    accent: '#7AF7DB',
    position: { x: -7.4, y: 5.8, z: 4.3 },
    basePosition: { x: -7.4, y: 5.8, z: 4.3 },
    battery: 86,
    altitude: 42,
    link: '5G MESH',
    status: 'LIVE',
    heading: 32,
    phase: 0.8
  },
  {
    id: 'RAVEN-02',
    shortName: 'Raven 02',
    role: 'RGB / POSE',
    accent: '#B89CFF',
    position: { x: 4.9, y: 7.2, z: -5.3 },
    basePosition: { x: 4.9, y: 7.2, z: -5.3 },
    battery: 64,
    altitude: 38,
    link: '5G MESH',
    status: 'LIVE',
    heading: 214,
    phase: 2.2
  },
  {
    id: 'RAVEN-03',
    shortName: 'Raven 03',
    role: 'RF LOCATOR',
    accent: '#FFC36A',
    position: { x: 8.1, y: 6.4, z: 6.5 },
    basePosition: { x: 8.1, y: 6.4, z: 6.5 },
    battery: 91,
    altitude: 46,
    link: '5G MESH',
    status: 'LIVE',
    heading: 118,
    phase: 4.5
  }
];

export const PEOPLE = [
  {
    id: 'P-014',
    label: 'CIVILIAN',
    category: 'regular',
    position: { x: -3.1, y: 0.08, z: -0.8 },
    pose: 'seated',
    confidence: 0.94,
    source: 'RAVEN-01',
    behindWall: true,
    occludedBy: 'EAST BLOCK / WALL B',
    lastSeen: '00:09',
    phase: 0.4
  },
  {
    id: 'P-008',
    label: 'RECEIVING SIGNAL',
    category: 'signal',
    position: { x: 2.9, y: 0.08, z: 1.65 },
    pose: 'signal',
    confidence: 0.98,
    source: 'RAVEN-02',
    behindWall: true,
    occludedBy: 'EAST BLOCK / WALL A',
    lastSeen: '00:02',
    phase: 1.7
  },
  {
    id: 'P-021',
    label: 'CIVILIAN',
    category: 'regular',
    position: { x: 5.4, y: 0.08, z: -4.9 },
    pose: 'standing',
    confidence: 0.91,
    source: 'RAVEN-03',
    behindWall: false,
    occludedBy: '',
    lastSeen: '00:17',
    phase: 3.2
  }
];

const state = {
  running: true,
  mode: 'ar',
  selectedDroneId: null,
  selectedPersonId: null,
  zoom: 1,
  sound: false,
  cameraActive: false,
  connected: false,
  serverMode: false,
  demoMode: false,
  telemetryReady: false,
  missionElapsed: 872,
  frameRate: 0,
  latency: 0,
  lastSync: 0,
  drones: [],
  people: [],
  events: []
};

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  listeners.forEach((listener) => listener(state));
}

export function patchState(patch) {
  Object.assign(state, patch);
  notify();
}

export function selectDrone(id) {
  if (state.drones.some((drone) => drone.id === id)) patchState({ selectedDroneId: id });
}

export function selectPerson(id) {
  if (state.people.some((person) => person.id === id)) patchState({ selectedPersonId: id });
}

export function setMode(mode) {
  patchState({ mode });
}

export function setZoom(zoom) {
  patchState({ zoom: Math.min(1.7, Math.max(0.75, Number(zoom.toFixed(2)))) });
}

export function ingestTelemetry(packet) {
  if (!packet) return;
  const drones = Array.isArray(packet.drones) ? packet.drones : state.drones;
  const people = Array.isArray(packet.people) ? packet.people : state.people;
  state.drones = drones;
  state.people = people;
  if (!state.selectedDroneId || !drones.some((drone) => drone.id === state.selectedDroneId)) state.selectedDroneId = drones[0]?.id || null;
  if (!state.selectedPersonId || !people.some((person) => person.id === state.selectedPersonId)) state.selectedPersonId = people.find((person) => person.category === 'signal')?.id || people[0]?.id || null;
  state.connected = true;
  state.serverMode = true;
  state.telemetryReady = true;
  state.frameRate = packet.frameRate || state.frameRate;
  state.latency = packet.latency || state.latency;
  state.lastSync = 0.2;
  notify();
}

export function tickSimulation(delta, elapsed) {
  if (!state.running || state.serverMode || !state.demoMode) return;

  state.missionElapsed += delta;
  state.lastSync = Math.min(9.9, state.lastSync + delta);
  state.frameRate = Math.round(23 + Math.sin(elapsed * 1.8) * 2);
  state.latency = Math.round(176 + (Math.sin(elapsed * 1.2) + 1) * 13);

  state.drones.forEach((drone) => {
    const source = DRONES.find((item) => item.id === drone.id);
    drone.position.x = source.basePosition.x + Math.sin(elapsed * 0.33 + source.phase) * 0.55;
    drone.position.z = source.basePosition.z + Math.cos(elapsed * 0.29 + source.phase) * 0.45;
    drone.position.y = source.basePosition.y + Math.sin(elapsed * 0.68 + source.phase) * 0.14;
    drone.heading = (source.heading + elapsed * (drone.id === 'RAVEN-02' ? 4.5 : -3.2)) % 360;
  });

  state.people.forEach((person) => {
    if (person.id === 'P-021') {
      person.position.x = 5.4 + Math.sin(elapsed * 0.22) * 0.18;
      person.position.z = -4.9 + Math.cos(elapsed * 0.25) * 0.14;
    }
  });

  notify();
}

export function enableDemoMode() {
  state.demoMode = true;
  state.drones = DRONES.map((drone) => ({ ...drone, position: { ...drone.basePosition } }));
  state.people = PEOPLE.map((person) => ({ ...person, position: { ...person.position } }));
  state.selectedDroneId = 'RAVEN-01';
  state.selectedPersonId = 'P-008';
  state.connected = true;
  notify();
}

export function formatMissionTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${remainder}`;
}
