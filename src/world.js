import * as THREE from 'three';

const palette = {
  ground: 0x071417,
  groundGrid: 0x174247,
  road: 0x0c2428,
  concrete: 0x163338,
  wall: 0x23545a,
  wallEdge: 0x4db9b6,
  roof: 0x142e34,
  window: 0x69e3d0,
  tree: 0x2e7c74,
  treeDark: 0x174d4b,
  amber: 0xffb75e,
  cyan: 0x7af7db,
  violet: 0xb89cff
};

function createMaterial(color, opacity = 1, transparent = false, emissive = 0x000000) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: emissive ? 0.34 : 0,
    roughness: 0.72,
    metalness: 0.12,
    transparent,
    opacity,
    depthWrite: !transparent
  });
}

function addBox(parent, size, position, material, rotationY = 0, name = '') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.rotation.y = rotationY;
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addRoadMark(parent, position, rotationY = 0) {
  const mark = addBox(parent, [0.08, 0.018, 1.15], position, createMaterial(0x79bcb3, 0.28, true), rotationY);
  mark.castShadow = false;
  return mark;
}

function createBuilding(parent, config, materials) {
  const group = new THREE.Group();
  group.position.set(config.x, 0, config.z);
  group.name = config.name;
  parent.add(group);

  const shell = addBox(group, [config.w, config.h, config.d], [0, config.h / 2, 0], materials.shell, config.rotation || 0, config.name);
  shell.userData.occluder = true;
  const roof = addBox(group, [config.w * 1.04, 0.12, config.d * 1.04], [0, config.h + 0.06, 0], materials.roof, config.rotation || 0);
  roof.userData.occluder = true;

  const ledge = addBox(group, [config.w * 0.84, 0.07, config.d * 0.86], [0, config.h * 0.56, config.d * 0.51], materials.edge, config.rotation || 0);
  ledge.userData.occluder = true;

  const windowRows = Math.max(1, Math.floor(config.h / 1.1));
  const windowCols = Math.max(2, Math.floor(config.w / 0.9));
  for (let row = 0; row < windowRows; row += 1) {
    for (let col = 0; col < windowCols; col += 1) {
      const x = -config.w * 0.38 + (col / Math.max(1, windowCols - 1)) * config.w * 0.76;
      const y = 0.72 + row * 0.92;
      const frontWindow = addBox(group, [0.28, 0.32, 0.025], [x, y, config.d / 2 + 0.013], materials.window, config.rotation || 0);
      frontWindow.userData.occluder = true;
      if (config.w > 4.5 && col % 2 === 0) {
        const sideWindow = addBox(group, [0.025, 0.32, 0.28], [config.w / 2 + 0.013, y, -config.d * 0.32 + col * 0.15], materials.window, config.rotation || 0);
        sideWindow.userData.occluder = true;
      }
    }
  }

  return group;
}

function createTree(parent, x, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.6, 7), createMaterial(0x744f3b));
  trunk.position.y = 0.3;
  trunk.castShadow = true;
  group.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 1), createMaterial(palette.tree));
  crown.position.y = 0.92;
  crown.castShadow = true;
  group.add(crown);
  const crownSmall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), createMaterial(palette.treeDark));
  crownSmall.position.set(0.27, 1.16, 0.05);
  crownSmall.castShadow = true;
  group.add(crownSmall);
  parent.add(group);
}

function createStreetLight(parent, position) {
  const group = new THREE.Group();
  group.position.set(...position);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.6, 8), createMaterial(0x516c70));
  pole.position.y = 0.8;
  group.add(pole);
  const head = addBox(group, [0.18, 0.06, 0.11], [0.14, 1.56, 0], createMaterial(palette.cyan, 0.92, false, palette.cyan));
  head.rotation.z = -0.14;
  group.add(new THREE.PointLight(palette.cyan, 0.35, 3.5));
  parent.add(group);
}

function createBoundary(parent) {
  const points = [
    new THREE.Vector3(-12, 0.01, -10),
    new THREE.Vector3(12, 0.01, -10),
    new THREE.Vector3(12, 0.01, 10),
    new THREE.Vector3(-12, 0.01, 10),
    new THREE.Vector3(-12, 0.01, -10)
  ];
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const boundary = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: palette.cyan, transparent: true, opacity: 0.35 }));
  boundary.name = 'survey-boundary';
  parent.add(boundary);
}

export function createWorld(scene) {
  const world = new THREE.Group();
  world.name = 'aeris-world';
  scene.add(world);

  const materials = {
    shell: createMaterial(palette.concrete),
    roof: createMaterial(palette.roof),
    edge: createMaterial(palette.wallEdge, 0.7, true, palette.wallEdge),
    window: createMaterial(palette.window, 0.58, true, palette.window),
    wall: createMaterial(palette.wall, 0.62, true, palette.wallEdge),
    wallEdge: createMaterial(palette.wallEdge, 0.9, true, palette.wallEdge)
  };

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(38, 32), createMaterial(palette.ground));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'survey-ground';
  world.add(ground);

  const grid = new THREE.GridHelper(38, 38, palette.groundGrid, 0x0d2b2f);
  grid.position.y = 0.012;
  grid.material.transparent = true;
  grid.material.opacity = 0.38;
  world.add(grid);

  const roads = new THREE.Group();
  roads.name = 'road-network';
  addBox(roads, [3.1, 0.024, 30], [0.2, 0.018, 0], createMaterial(palette.road));
  addBox(roads, [30, 0.024, 2.2], [0, 0.02, 2.4], createMaterial(palette.road));
  addBox(roads, [1.15, 0.024, 30], [-6.8, 0.02, 0], createMaterial(palette.road));
  for (let z = -12; z <= 12; z += 1.2) addRoadMark(roads, [0.2, 0.045, z]);
  for (let x = -12; x <= 12; x += 1.2) addRoadMark(roads, [x, 0.045, 2.4], Math.PI / 2);
  world.add(roads);

  createBuilding(world, { name: 'EAST BLOCK / WALL A', x: 2.6, z: 1.6, w: 5.2, h: 2.75, d: 3.8 }, materials);
  createBuilding(world, { name: 'EAST BLOCK / WALL B', x: -3.1, z: -0.8, w: 4.15, h: 2.25, d: 3.6, rotation: 0.04 }, materials);
  createBuilding(world, { name: 'NORTH ANNEX', x: -5.2, z: 6.6, w: 3.4, h: 1.7, d: 2.4, rotation: -0.11 }, materials);
  createBuilding(world, { name: 'SOUTH STORAGE', x: 6.3, z: -5.3, w: 4.2, h: 2.1, d: 3.1, rotation: 0.08 }, materials);

  const sensorWalls = new THREE.Group();
  sensorWalls.name = 'sensor-structure-layer';
  const wallA = addBox(sensorWalls, [5.24, 2.85, 0.06], [2.6, 1.42, -0.3], materials.wall, 0, 'sensor-wall-a');
  const wallB = addBox(sensorWalls, [4.18, 2.3, 0.06], [-3.1, 1.15, 1.0], materials.wall, 0.04, 'sensor-wall-b');
  const edgeA = addBox(sensorWalls, [5.3, 0.04, 0.08], [2.6, 2.86, -0.3], materials.wallEdge, 0, 'sensor-edge-a');
  const edgeB = addBox(sensorWalls, [4.23, 0.04, 0.08], [-3.1, 2.31, 1.0], materials.wallEdge, 0.04, 'sensor-edge-b');
  [wallA, wallB, edgeA, edgeB].forEach((item) => { item.userData.sensorLayer = true; });
  world.add(sensorWalls);

  createTree(world, -9.7, -6.8, 1.15);
  createTree(world, -8.9, 7.6, 0.9);
  createTree(world, 9.7, 2.1, 1.05);
  createTree(world, 8.7, -7.8, 0.8);
  createTree(world, -10.4, 3.4, 0.72);
  createStreetLight(world, [-1.9, 0, 5.1]);
  createStreetLight(world, [1.9, 0, -2.8]);
  createBoundary(world);

  const axes = new THREE.AxesHelper(1);
  axes.visible = false;
  world.add(axes);

  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 150 }, (_, index) => [((index * 37) % 2400) / 100 - 12, 0.12 + ((index * 19) % 220) / 100, ((index * 61) % 2000) / 100 - 10]).flat(), 3)),
    new THREE.PointsMaterial({ color: palette.cyan, size: 0.028, transparent: true, opacity: 0.23 })
  );
  dust.name = 'atmospheric-dust';
  world.add(dust);

  return {
    group: world,
    sensorWalls,
    update(elapsed, viewMode) {
      dust.rotation.y = elapsed * 0.012;
      sensorWalls.visible = viewMode === 'ar';
      sensorWalls.children.forEach((child, index) => {
        if (child.material?.emissiveIntensity !== undefined) child.material.emissiveIntensity = 0.28 + Math.sin(elapsed * 1.4 + index) * 0.06;
      });
    }
  };
}

export function createSceneLighting(scene) {
  const ambient = new THREE.HemisphereLight(0x8ce8df, 0x061014, 1.7);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xb9fff0, 2.2);
  key.position.set(-6, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -18;
  key.shadow.camera.right = 18;
  key.shadow.camera.top = 18;
  key.shadow.camera.bottom = -18;
  scene.add(key);
  const fill = new THREE.PointLight(0x775dff, 1.5, 22);
  fill.position.set(7, 5, -4);
  scene.add(fill);
}
