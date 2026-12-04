import * as THREE from 'three';
import './styles.css';
import { createWorld, createSceneLighting } from './world.js';
import { createCharacters } from './characters.js';
import { createCameraRig } from './cameras.js';
import { createUI } from './ui.js';
import { createPhoneAR } from './phone_ar.js';
import {
  enableDemoMode,
  getState,
  ingestTelemetry,
  patchState,
  selectDrone,
  selectPerson,
  setMode,
  setZoom,
  subscribe,
  tickSimulation
} from './state.js';

const state = getState();
const query = new URLSearchParams(window.location.search);
if (query.get('demo') === '1') {
  enableDemoMode();
}

let deferredInstallPrompt = null;
const installButton = document.querySelector('#install-app');
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installButton.hidden = true;
});
window.addEventListener('appinstalled', () => {
  installButton.hidden = true;
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
const sceneRoot = document.querySelector('#scene-root');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061114);
scene.fog = new THREE.Fog(0x061114, 25, 46);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(sceneRoot.clientWidth, sceneRoot.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.domElement.className = 'three-canvas';
sceneRoot.appendChild(renderer.domElement);

createSceneLighting(scene);
const world = createWorld(scene);
const characters = createCharacters(scene, state.drones, state.people);
const cameraRig = createCameraRig(renderer.domElement);
const cameraFeed = document.querySelector('#camera-feed');
let telemetrySocket = null;
let reconnectTimer = null;
let reconnectDelay = 1000;
const phoneAR = createPhoneAR({
  video: cameraFeed,
  overlay: document.querySelector('#ar-overlay'),
  onStatus(message, tone) {
    ui.showToast(message, tone);
  }
});

async function toggleCameraFeed() {
  if (state.cameraActive) {
    phoneAR.stop();
    world.group.visible = true;
    scene.background = new THREE.Color(0x061114);
    scene.fog = new THREE.Fog(0x061114, 25, 46);
    renderer.setClearColor(0x000000, 0);
    patchState({ cameraActive: false });
    ui.showToast('Phone camera layer hidden', 'default');
    return;
  }
  try {
    await phoneAR.start();
    world.group.visible = false;
    scene.background = null;
    scene.fog = null;
    renderer.setClearColor(0x000000, 0);
    patchState({ cameraActive: true, mode: 'ar' });
    cameraRig.setMode('ar');
  } catch {
    ui.showToast('Camera or motion permission was not granted', 'priority');
  }
}

const ui = createUI({
  onMode(mode) {
    setMode(mode);
    cameraRig.setMode(mode);
    if (mode === 'map' && state.cameraActive) toggleCameraFeed();
    ui.showToast(mode === 'ar' ? 'Sensor overlay enabled' : 'Map layer enabled', 'default');
  },
  onSelectDrone(id) {
    selectDrone(id);
    const drone = state.drones.find((item) => item.id === id);
    if (drone) cameraRig.focus(drone.position);
  },
  onSelectPerson(id) {
    selectPerson(id);
    const person = state.people.find((item) => item.id === id);
    if (person) cameraRig.focus(person.position);
  },
  onZoom(delta) {
    setZoom(state.zoom + delta);
    cameraRig.setZoom(state.zoom);
  },
  onLocate() {
    const person = state.people.find((item) => item.id === state.selectedPersonId);
    if (person) {
      cameraRig.focus(person.position);
      ui.showToast(`${person.id} centered in spatial view`, person.category === 'signal' ? 'priority' : 'default');
    }
  },
  onFocusSignal() {
    selectPerson('P-008');
    const person = state.people.find((item) => item.id === 'P-008');
    if (person) cameraRig.focus(person.position);
    ui.showToast('Priority signal centered', 'priority');
  },
  onToggleCamera: toggleCameraFeed,
  onToggleSound() {
    patchState({ sound: !state.sound });
  },
  onRefresh() {
    patchState({ lastSync: state.telemetryReady ? 0.1 : 0 });
  }
});

subscribe((nextState) => {
  ui.render(nextState);
  characters.update(nextState, performance.now() / 1000);
});
ui.render(state);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerup', (event) => {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, cameraRig.camera);
  const hits = raycaster.intersectObjects(characters.personGroup.children, true);
  const hit = hits.find((item) => item.object.parent?.userData?.personId || item.object.userData?.personId);
  if (!hit) return;
  let node = hit.object;
  while (node && !node.userData.personId) node = node.parent;
  if (node?.userData.personId) {
    selectPerson(node.userData.personId);
    cameraRig.focus(node.position);
  }
});

function connectTelemetry() {
  if (telemetrySocket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(telemetrySocket.readyState)) return;
  const host = window.location.hostname || 'localhost';
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const port = window.location.port === '8080' ? '' : ':8080';
  telemetrySocket = new WebSocket(`${protocol}://${host}${port}/stream`);
  const socket = telemetrySocket;
  socket.addEventListener('open', () => {
    reconnectDelay = 1000;
    patchState({ connected: true, serverMode: true });
    let viewerToken = '';
    try {
      viewerToken = localStorage.getItem('aeris.viewerToken') || query.get('viewer_token') || '';
      if (query.get('viewer_token')) localStorage.setItem('aeris.viewerToken', query.get('viewer_token'));
    } catch {
      viewerToken = query.get('viewer_token') || '';
    }
    socket.send(JSON.stringify({ type: 'auth', role: 'viewer', token: viewerToken }));
    ui.showToast('Live telemetry server connected', 'success');
  });
  socket.addEventListener('message', (event) => {
    try {
      ingestTelemetry(JSON.parse(event.data));
    } catch {
      ui.showToast('A live telemetry packet could not be decoded', 'priority');
    }
  });
  socket.addEventListener('close', () => {
    patchState({ connected: false, serverMode: false });
    telemetrySocket = null;
    window.clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(connectTelemetry, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 10000);
  });
  socket.addEventListener('error', () => {
    socket.close();
  });
}

try {
  connectTelemetry();
} catch {
  patchState({ connected: false, serverMode: false });
}

const clock = new THREE.Clock();
let elapsed = 0;
function animate() {
  const delta = Math.min(clock.getDelta(), 0.08);
  elapsed += delta;
  tickSimulation(delta, elapsed);
  world.update(elapsed, state.mode);
  characters.update(state, elapsed);
  phoneAR.render(state.people);
  cameraRig.update();
  renderer.render(scene, cameraRig.camera);
  requestAnimationFrame(animate);
}
animate();

function resize() {
  const width = sceneRoot.clientWidth;
  const height = sceneRoot.clientHeight;
  cameraRig.camera.aspect = width / Math.max(1, height);
  cameraRig.camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
window.addEventListener('resize', resize);
resize();
