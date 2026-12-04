const drones = [
  { id: 'RAVEN-01', shortName: 'Raven 01', role: 'THERMAL SCOUT', accent: '#7AF7DB', basePosition: { x: -7.4, y: 5.8, z: 4.3 }, battery: 86, altitude: 42, link: '5G MESH', status: 'LIVE', heading: 32, phase: 0.8 },
  { id: 'RAVEN-02', shortName: 'Raven 02', role: 'RGB / POSE', accent: '#B89CFF', basePosition: { x: 4.9, y: 7.2, z: -5.3 }, battery: 64, altitude: 38, link: '5G MESH', status: 'LIVE', heading: 214, phase: 2.2 },
  { id: 'RAVEN-03', shortName: 'Raven 03', role: 'RF LOCATOR', accent: '#FFC36A', basePosition: { x: 8.1, y: 6.4, z: 6.5 }, battery: 91, altitude: 46, link: '5G MESH', status: 'LIVE', heading: 118, phase: 4.5 }
];

const people = [
  { id: 'P-014', label: 'CIVILIAN', category: 'regular', position: { x: -3.1, y: 0.08, z: -0.8 }, pose: 'seated', confidence: 0.94, source: 'RAVEN-01', behindWall: true, occludedBy: 'EAST BLOCK / WALL B', lastSeen: '00:09', phase: 0.4 },
  { id: 'P-008', label: 'RECEIVING SIGNAL', category: 'signal', position: { x: 2.9, y: 0.08, z: 1.65 }, pose: 'signal', confidence: 0.98, source: 'RAVEN-02', behindWall: true, occludedBy: 'EAST BLOCK / WALL A', lastSeen: '00:02', phase: 1.7 },
  { id: 'P-021', label: 'CIVILIAN', category: 'regular', position: { x: 5.4, y: 0.08, z: -4.9 }, pose: 'standing', confidence: 0.91, source: 'RAVEN-03', behindWall: false, occludedBy: '', lastSeen: '00:17', phase: 3.2 }
];

export function createPacket(elapsed) {
  return {
    type: 'telemetry',
    timestamp: new Date().toISOString(),
    frameRate: Math.round(23 + Math.sin(elapsed * 1.8) * 2),
    latency: Math.round(176 + (Math.sin(elapsed * 1.2) + 1) * 13),
    drones: drones.map((drone) => ({
      ...drone,
      position: {
        x: drone.basePosition.x + Math.sin(elapsed * 0.33 + drone.phase) * 0.55,
        y: drone.basePosition.y + Math.sin(elapsed * 0.68 + drone.phase) * 0.14,
        z: drone.basePosition.z + Math.cos(elapsed * 0.29 + drone.phase) * 0.45
      },
      heading: (drone.heading + elapsed * (drone.id === 'RAVEN-02' ? 4.5 : -3.2)) % 360
    })),
    people: people.map((person) => ({
      ...person,
      position: person.id === 'P-021'
        ? { x: 5.4 + Math.sin(elapsed * 0.22) * 0.18, y: person.position.y, z: -4.9 + Math.cos(elapsed * 0.25) * 0.14 }
        : { ...person.position }
    }))
  };
}
