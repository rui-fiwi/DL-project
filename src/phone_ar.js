const EARTH_RADIUS_METERS = 6371000;

function radians(value) {
  return value * Math.PI / 180;
}

function degrees(value) {
  return value * 180 / Math.PI;
}

function normalizeAngle(value) {
  return ((value + 540) % 360) - 180;
}

function distanceAndBearing(from, to) {
  const latitude1 = radians(from.latitude);
  const latitude2 = radians(to.latitude);
  const deltaLatitude = radians(to.latitude - from.latitude);
  const deltaLongitude = radians(to.longitude - from.longitude);
  const a = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(deltaLongitude / 2) ** 2;
  const distance = EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(deltaLongitude) * Math.cos(latitude2);
  const x = Math.cos(latitude1) * Math.sin(latitude2)
    - Math.sin(latitude1) * Math.cos(latitude2) * Math.cos(deltaLongitude);
  return { distance, bearing: (degrees(Math.atan2(y, x)) + 360) % 360 };
}

export function createPhoneAR({ video, overlay, onStatus }) {
  let stream = null;
  let locationWatch = null;
  let active = false;
  let orientation = { heading: null, pitch: 0 };
  let userLocation = null;
  const horizontalFov = 64;
  const verticalFov = 48;

  function handleOrientation(event) {
    const compass = event.webkitCompassHeading ?? (event.absolute ? 360 - event.alpha : null);
    if (typeof compass === 'number' && Number.isFinite(compass)) orientation.heading = compass;
    if (typeof event.beta === 'number') orientation.pitch = 90 - event.beta;
  }

  function startLocation() {
    if (!navigator.geolocation) {
      onStatus('Location is unavailable, so geographic AR alignment cannot start', 'priority');
      return;
    }
    locationWatch = navigator.geolocation.watchPosition(
      (position) => {
        userLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude, altitude: position.coords.altitude || 0 };
      },
      () => onStatus('Location permission is needed to align drone detections', 'priority'),
      { enableHighAccuracy: true, maximumAge: 1500, timeout: 10000 }
    );
  }

  async function requestOrientationPermission() {
    if (typeof DeviceOrientationEvent === 'undefined' || typeof DeviceOrientationEvent.requestPermission !== 'function') return;
    const result = await DeviceOrientationEvent.requestPermission();
    if (result !== 'granted') throw new Error('orientation-permission-denied');
  }

  async function start() {
    if (active) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera-unavailable');
    await requestOrientationPermission();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = stream;
    video.classList.add('active');
    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    startLocation();
    active = true;
    onStatus('Camera active · waiting for geographic drone tracks', 'success');
  }

  function stop() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    video.classList.remove('active');
    window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
    window.removeEventListener('deviceorientation', handleOrientation, true);
    if (locationWatch !== null) navigator.geolocation?.clearWatch(locationWatch);
    locationWatch = null;
    active = false;
    overlay.replaceChildren();
  }

  function render(people) {
    if (!active) return;
    overlay.replaceChildren();
    people.filter((person) => person.geo && Number.isFinite(person.geo.latitude) && Number.isFinite(person.geo.longitude)).forEach((person) => {
      if (!userLocation || orientation.heading === null) return;
      const { distance, bearing } = distanceAndBearing(userLocation, person.geo);
      const horizontalAngle = normalizeAngle(bearing - orientation.heading);
      if (Math.abs(horizontalAngle) > horizontalFov * 0.62) return;
      const altitudeDifference = (person.geo.altitude || 0) - (userLocation.altitude || 0);
      const verticalAngle = degrees(Math.atan2(altitudeDifference, Math.max(distance, 1)));
      const left = 50 + (horizontalAngle / horizontalFov) * 100;
      const top = 50 - ((verticalAngle - orientation.pitch) / verticalFov) * 100;
      const marker = document.createElement('div');
      marker.className = `ar-marker ${person.category === 'signal' ? 'signal' : 'regular'}`;
      marker.style.left = `${left}%`;
      marker.style.top = `${top}%`;
      marker.innerHTML = `<span class="ar-marker-pulse"></span><strong>${person.id}</strong><small>${person.category === 'signal' ? 'SIGNAL' : 'PERSON'} · ${Math.round(person.confidence * 100)}%</small><em>${Math.round(distance)}m</em>`;
      overlay.appendChild(marker);
    });
  }

  return { start, stop, render, isActive: () => active };
}
