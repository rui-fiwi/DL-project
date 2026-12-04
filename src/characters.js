import * as THREE from 'three';

const COLORS = {
  cyan: 0x7af7db,
  amber: 0xffb75e,
  violet: 0xb89cff,
  white: 0xf2fbf6,
  slate: 0x20464c
};

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: options.emissive || 0x000000,
    emissiveIntensity: options.emissive ? 0.55 : 0.1,
    roughness: 0.5,
    metalness: 0.25,
    transparent: options.transparent || false,
    opacity: options.opacity ?? 1,
    depthWrite: options.depthWrite ?? true,
    depthTest: options.depthTest ?? true
  });
}

function cylinderBetween(start, end, radius, mat, segments = 8) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.88, length, segments), mat);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  return mesh;
}

function createDrone(drone) {
  const group = new THREE.Group();
  group.name = drone.id;
  group.userData.droneId = drone.id;

  const bodyMat = material(drone.accent === '#B89CFF' ? COLORS.violet : drone.accent === '#FFC36A' ? COLORS.amber : COLORS.cyan, { emissive: drone.accent === '#B89CFF' ? COLORS.violet : drone.accent === '#FFC36A' ? COLORS.amber : COLORS.cyan });
  const darkMat = material(0x0c1b20);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.18, 0.54), darkMat);
  body.castShadow = true;
  group.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.34, 4), bodyMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 0.46;
  group.add(nose);
  const camera = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), material(COLORS.white, { emissive: COLORS.cyan }));
  camera.position.set(0.15, -0.11, 0);
  group.add(camera);

  const arms = new THREE.Group();
  arms.rotation.y = Math.PI / 4;
  for (const side of [-1, 1]) {
    for (const axis of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), bodyMat);
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = axis * 0.38;
      arm.position.set(0, 0.02, side * 0.3);
      arms.add(arm);
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.12, 12), darkMat);
      motor.position.set(axis * 0.33, 0.02, side * 0.39);
      arms.add(motor);
      const rotor = new THREE.Group();
      rotor.position.set(axis * 0.33, 0.1, side * 0.39);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.02, 0.045), material(0x86c9bf, { transparent: true, opacity: 0.45, depthWrite: false }));
      const bladeCross = blade.clone();
      bladeCross.rotation.y = Math.PI / 2;
      rotor.add(blade, bladeCross);
      rotor.name = 'rotor';
      arms.add(rotor);
    }
  }
  group.add(arms);
  const beacon = new THREE.PointLight(bodyMat.color, 0.8, 1.8);
  beacon.position.y = -0.2;
  group.add(beacon);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.59, 32),
    material(bodyMat.color, { emissive: bodyMat.color, transparent: true, opacity: 0.6, depthWrite: false })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.24;
  group.add(halo);

  return group;
}

function createJoint(parent, position, radius, mat) {
  const joint = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), mat);
  joint.position.copy(position);
  joint.castShadow = true;
  parent.add(joint);
  return joint;
}

function createPerson(person) {
  const isSignal = person.category === 'signal';
  const accent = isSignal ? COLORS.amber : COLORS.cyan;
  const occludedMaterial = { transparent: person.behindWall, opacity: person.behindWall ? 0.92 : 1, depthWrite: !person.behindWall, depthTest: !person.behindWall };
  const bodyMat = material(accent, { emissive: accent, ...occludedMaterial });
  const jointMat = material(COLORS.white, { emissive: accent, transparent: person.behindWall, opacity: person.behindWall ? 0.82 : 1, depthWrite: !person.behindWall, depthTest: !person.behindWall });
  const darkMat = material(0x10272c, { transparent: person.behindWall, opacity: person.behindWall ? 0.9 : 1, depthWrite: !person.behindWall, depthTest: !person.behindWall });
  const group = new THREE.Group();
  group.name = person.id;
  group.userData.personId = person.id;
  group.userData.pickable = true;
  group.renderOrder = person.behindWall ? 20 : 4;

  const skeleton = new THREE.Group();
  skeleton.name = 'pose-skeleton';
  group.add(skeleton);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), jointMat);
  head.position.set(0, 1.72, 0);
  head.castShadow = true;
  skeleton.add(head);
  const torso = addLimb(skeleton, new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.58, 0), 0.16, bodyMat);
  torso.userData.posePart = 'torso';

  const shoulderL = new THREE.Vector3(-0.18, 1.51, 0);
  const shoulderR = new THREE.Vector3(0.18, 1.51, 0);
  const hipL = new THREE.Vector3(-0.12, 0.92, 0);
  const hipR = new THREE.Vector3(0.12, 0.92, 0);

  const armL = isSignal
    ? [[shoulderL, new THREE.Vector3(-0.42, 1.82, 0)], [new THREE.Vector3(-0.42, 1.82, 0), new THREE.Vector3(-0.3, 2.25, 0.02)]]
    : [[shoulderL, new THREE.Vector3(-0.42, 1.24, 0.06)], [new THREE.Vector3(-0.42, 1.24, 0.06), new THREE.Vector3(-0.34, 0.92, 0.08)]];
  const armR = isSignal
    ? [[shoulderR, new THREE.Vector3(0.42, 1.28, 0.04)], [new THREE.Vector3(0.42, 1.28, 0.04), new THREE.Vector3(0.34, 0.94, 0.08)]]
    : [[shoulderR, new THREE.Vector3(0.42, 1.2, 0.05)], [new THREE.Vector3(0.42, 1.2, 0.05), new THREE.Vector3(0.34, 0.88, 0.08)]];
  [...armL, ...armR].forEach(([start, end]) => skeleton.add(cylinderBetween(start, end, 0.055, bodyMat)));
  [shoulderL, shoulderR].forEach((point) => createJoint(skeleton, point, 0.075, jointMat));
  [armL[armL.length - 1][1], armR[armR.length - 1][1]].forEach((point) => createJoint(skeleton, point, 0.06, jointMat));

  const legL = [[hipL, new THREE.Vector3(-0.18, 0.5, 0.02)], [new THREE.Vector3(-0.18, 0.5, 0.02), new THREE.Vector3(-0.22, 0.08, 0.12)]];
  const legR = [[hipR, new THREE.Vector3(0.18, 0.5, 0.02)], [new THREE.Vector3(0.18, 0.5, 0.02), new THREE.Vector3(0.23, 0.08, 0.12)]];
  [...legL, ...legR].forEach(([start, end]) => skeleton.add(cylinderBetween(start, end, 0.065, darkMat)));
  [hipL, hipR].forEach((point) => createJoint(skeleton, point, 0.075, jointMat));

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.33, 0.38, 32),
    material(accent, { emissive: accent, transparent: true, opacity: 0.84, depthWrite: false })
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.025;
  group.add(groundRing);

  if (person.behindWall) {
    const sensorColumn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 2.1, 8),
      material(accent, { emissive: accent, transparent: true, opacity: 0.45, depthWrite: false })
    );
    sensorColumn.position.y = 0.93;
    group.add(sensorColumn);
  }

  return group;
}

function addLimb(parent, start, end, radius, mat) {
  const limb = cylinderBetween(start, end, radius, mat);
  parent.add(limb);
  return limb;
}

function createSignalPulse(color) {
  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.48, 32),
    material(color, { emissive: color, transparent: true, opacity: 0.8, depthWrite: false })
  );
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.y = 0.06;
  return pulse;
}

export function createCharacters(scene, drones, people) {
  const droneGroup = new THREE.Group();
  droneGroup.name = 'drone-fleet';
  scene.add(droneGroup);
  const personGroup = new THREE.Group();
  personGroup.name = 'people-tracks';
  scene.add(personGroup);

  const droneMeshes = new Map();
  const personMeshes = new Map();

  function removeMissingMeshes(nextItems, meshes, parent) {
    const activeIds = new Set(nextItems.map((item) => item.id));
    meshes.forEach((mesh, id) => {
      if (activeIds.has(id)) return;
      parent.remove(mesh);
      meshes.delete(id);
    });
  }

  drones.forEach((drone) => {
    const mesh = createDrone(drone);
    droneGroup.add(mesh);
    droneMeshes.set(drone.id, mesh);
  });
  people.forEach((person) => {
    const mesh = createPerson(person);
    mesh.userData.category = person.category;
    const pulse = person.category === 'signal' ? createSignalPulse(COLORS.amber) : null;
    if (pulse) mesh.add(pulse);
    mesh.position.set(person.position.x, person.position.y, person.position.z);
    personGroup.add(mesh);
    personMeshes.set(person.id, mesh);
  });

  return {
    droneGroup,
    personGroup,
    droneMeshes,
    personMeshes,
    update(nextState, elapsed) {
      nextState.drones.forEach((drone) => {
        if (droneMeshes.has(drone.id)) return;
        const mesh = createDrone(drone);
        droneGroup.add(mesh);
        droneMeshes.set(drone.id, mesh);
      });
      nextState.people.forEach((person) => {
        const existing = personMeshes.get(person.id);
        if (existing && existing.userData.category === person.category) return;
        if (existing) {
          personGroup.remove(existing);
          personMeshes.delete(person.id);
        }
        const mesh = createPerson(person);
        mesh.userData.category = person.category;
        if (person.category === 'signal') mesh.add(createSignalPulse(COLORS.amber));
        personGroup.add(mesh);
        personMeshes.set(person.id, mesh);
      });
      removeMissingMeshes(nextState.drones, droneMeshes, droneGroup);
      removeMissingMeshes(nextState.people, personMeshes, personGroup);

      nextState.drones.forEach((drone) => {
        const mesh = droneMeshes.get(drone.id);
        if (!mesh) return;
        mesh.position.set(drone.position.x, drone.position.y, drone.position.z);
        mesh.rotation.y = THREE.MathUtils.degToRad(drone.heading || 0);
        mesh.traverse((child) => {
          if (child.name === 'rotor') child.rotation.y = elapsed * 17;
        });
        const selected = drone.id === nextState.selectedDroneId;
        mesh.scale.setScalar(selected ? 1.08 : 0.92);
      });

      nextState.people.forEach((person) => {
        const mesh = personMeshes.get(person.id);
        if (!mesh) return;
        mesh.position.set(person.position.x, person.position.y, person.position.z);
        mesh.scale.setScalar(person.id === nextState.selectedPersonId ? 1.16 : 1);
        const pulse = mesh.children.find((child) => child.geometry?.type === 'RingGeometry');
        if (pulse) {
          const beat = (Math.sin(elapsed * 3.6 + person.phase) + 1) / 2;
          pulse.scale.setScalar(1 + beat * 0.34);
          pulse.material.opacity = 0.4 + beat * 0.5;
        }
      });
    }
  };
}
