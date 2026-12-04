import { formatMissionTime } from './state.js';

const icon = {
  drone: '<span class="fleet-icon">✦</span>',
  person: '<span class="person-icon">●</span>',
  signal: '<span class="person-icon signal-icon">⌁</span>'
};

function batteryMarkup(value) {
  const tone = value < 30 ? 'low' : value < 60 ? 'mid' : 'full';
  return `<span class="battery ${tone}"><i style="width:${value}%"></i></span><span class="battery-value">${value}%</span>`;
}

export function createUI(handlers) {
  const fleetList = document.querySelector('#fleet-list');
  const peopleList = document.querySelector('#people-list');
  const toast = document.querySelector('#toast');
  let toastTimer;

  function showToast(message, tone = 'default') {
    toast.textContent = message;
    toast.dataset.tone = tone;
    toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2800);
  }

  function renderFleet(state) {
    fleetList.innerHTML = state.drones.length ? state.drones.map((drone) => `
      <button class="fleet-row ${drone.id === state.selectedDroneId ? 'selected' : ''}" data-drone-id="${drone.id}">
        <span class="fleet-name"><span class="fleet-live" style="--fleet-color:${drone.accent}"></span>${icon.drone}<span><b>${drone.shortName}</b><small>${drone.role}</small></span></span>
        <span class="fleet-meta"><span>${drone.altitude}m</span>${batteryMarkup(drone.battery)}</span>
      </button>
    `).join('') : '<div class="empty-state">AWAITING LIVE DRONE TELEMETRY</div>';
  }

  function renderPeople(state) {
    peopleList.innerHTML = state.people.length ? state.people.map((person) => `
      <button class="person-row ${person.id === state.selectedPersonId ? 'selected' : ''}" data-person-id="${person.id}">
        <span class="person-name">${person.category === 'signal' ? icon.signal : icon.person}<span><b>${person.id} <em>${person.category === 'signal' ? 'SIGNAL' : 'REGULAR'}</em></b><small>${person.behindWall ? 'Behind structure' : 'Line of sight'} · ${person.lastSeen}</small></span></span>
        <span class="person-confidence">${Math.round(person.confidence * 100)}%</span>
      </button>
    `).join('') : '<div class="empty-state">NO LIVE PERSON TRACKS</div>';
  }

  function render(state) {
    renderFleet(state);
    renderPeople(state);
    document.querySelector('#people-count').textContent = String(state.people.length).padStart(2, '0');
    document.querySelector('#drone-count').textContent = String(state.drones.filter((drone) => drone.status === 'LIVE').length).padStart(2, '0');
    document.querySelector('#signal-count').textContent = String(state.people.filter((person) => person.category === 'signal').length).padStart(2, '0');
    document.querySelector('#people-section-count').textContent = `${String(state.people.length).padStart(2, '0')} TRACKS`;
    document.querySelector('#mission-clock').textContent = formatMissionTime(state.missionElapsed);
    document.querySelector('#frame-rate').textContent = state.frameRate ? `${state.frameRate} FPS` : '-- FPS';
    document.querySelector('#latency').textContent = state.latency ? `${state.latency}ms` : '--';
    document.querySelector('#last-sync').textContent = state.lastSync ? `SYNC ${state.lastSync.toFixed(1)}s AGO` : 'WAITING FOR DATA';
    document.querySelector('#zoom-value').textContent = `${state.zoom.toFixed(1)}×`;
    document.querySelector('#connection-label').textContent = state.connected ? (state.serverMode ? 'SERVER LINKED' : 'MESH ONLINE') : 'AWAITING LIVE LINK';
    document.querySelector('#stream-source').textContent = state.drones.length ? `${state.drones.length} DRONES / ${state.drones.length * 2} FEEDS` : 'NO DRONE FEEDS';
    document.querySelector('#mode-ar').classList.toggle('active', state.mode === 'ar');
    document.querySelector('#mode-map').classList.toggle('active', state.mode === 'map');
    document.querySelector('#camera-toggle').classList.toggle('active', state.cameraActive);
    const signal = state.people.find((person) => person.category === 'signal');
    const regular = state.people.find((person) => person.category !== 'signal');
    const signalCard = document.querySelector('#signal-card');
    if (signal) {
      signalCard.querySelector('strong').textContent = `Person ${signal.id}`;
      signalCard.querySelector('span').textContent = `${signal.pose} · ${Math.round(signal.confidence * 100)}% confidence`;
    } else {
      signalCard.querySelector('strong').textContent = 'Waiting for live signal';
      signalCard.querySelector('span').textContent = 'Connect a drone stream to populate this panel';
    }
    const regularCallout = document.querySelector('#callout-regular');
    const signalCallout = document.querySelector('#callout-signal');
    regularCallout.querySelector('strong').textContent = regular ? `PERSON ${regular.id}` : 'NO REGULAR TRACK';
    regularCallout.querySelector('span').textContent = regular ? `${regular.pose.toUpperCase()} · ${Math.round(regular.confidence * 100)}%` : 'WAITING FOR DATA';
    signalCallout.querySelector('strong').textContent = signal ? `RECEIVING SIGNAL · ${signal.id}` : 'NO SIGNAL TRACK';
    signalCallout.querySelector('span').textContent = signal ? `${signal.pose.toUpperCase()} · ${Math.round(signal.confidence * 100)}%` : 'WAITING FOR DATA';
    regularCallout.classList.toggle('hidden', state.mode !== 'ar' || !regular);
    signalCallout.classList.toggle('hidden', state.mode !== 'ar' || !signal);
  }

  fleetList.addEventListener('click', (event) => {
    const row = event.target.closest('[data-drone-id]');
    if (row) handlers.onSelectDrone(row.dataset.droneId);
  });
  peopleList.addEventListener('click', (event) => {
    const row = event.target.closest('[data-person-id]');
    if (row) handlers.onSelectPerson(row.dataset.personId);
  });
  document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => handlers.onMode(button.dataset.mode)));
  document.querySelector('#zoom-in').addEventListener('click', () => handlers.onZoom(0.1));
  document.querySelector('#zoom-out').addEventListener('click', () => handlers.onZoom(-0.1));
  document.querySelector('#locate-button').addEventListener('click', handlers.onLocate);
  document.querySelector('#focus-signal').addEventListener('click', handlers.onFocusSignal);
  document.querySelector('#camera-toggle').addEventListener('click', handlers.onToggleCamera);
  document.querySelector('#sound-toggle').addEventListener('click', () => {
    handlers.onToggleSound();
    showToast('Audio monitor toggled', 'default');
  });
  document.querySelector('#refresh-fleet').addEventListener('click', () => {
    handlers.onRefresh();
    showToast('Fleet telemetry refreshed', 'success');
  });

  return { render, showToast };
}
