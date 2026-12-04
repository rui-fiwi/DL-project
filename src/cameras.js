import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export function createCameraRig(container) {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(15, 17, 18);
  camera.lookAt(0, 0, 0);

  const controls = new OrbitControls(camera, container);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.enablePan = true;
  controls.panSpeed = 0.45;
  controls.rotateSpeed = 0.34;
  controls.zoomSpeed = 0.64;
  controls.minDistance = 9;
  controls.maxDistance = 35;
  controls.maxPolarAngle = Math.PI / 2.12;
  controls.minPolarAngle = Math.PI / 5.6;
  controls.target.set(0, 0, 0);

  let mode = 'ar';
  let selectedTarget = new THREE.Vector3(0, 0, 0);

  function setMode(nextMode) {
    mode = nextMode;
    if (mode === 'map') {
      camera.position.set(0, 26, 0.4);
      camera.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
      controls.maxPolarAngle = Math.PI / 2.03;
      controls.minPolarAngle = Math.PI / 2.03;
    } else {
      camera.position.set(15, 17, 18);
      controls.target.set(0, 0, 0);
      controls.maxPolarAngle = Math.PI / 2.12;
      controls.minPolarAngle = Math.PI / 5.6;
    }
    controls.update();
  }

  function setZoom(value) {
    const direction = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    const distance = THREE.MathUtils.lerp(25.5, 11.5, (value - 0.75) / 0.95);
    camera.position.copy(controls.target).add(direction.multiplyScalar(distance));
    controls.update();
  }

  function focus(position) {
    selectedTarget.set(position.x, position.y, position.z);
    controls.target.lerp(selectedTarget, 0.85);
    const direction = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    camera.position.copy(controls.target).add(direction.multiplyScalar(mode === 'map' ? 20 : 12.5));
    controls.update();
  }

  function update() {
    controls.update();
    if (mode === 'ar') {
      camera.position.y = Math.max(camera.position.y, 5.5);
    }
  }

  return { camera, controls, setMode, setZoom, focus, update, getMode: () => mode };
}
