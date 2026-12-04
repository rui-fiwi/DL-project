import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createPacket } from './simulator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const app = express();
const tlsKeyPath = process.env.AERIS_TLS_KEY;
const tlsCertPath = process.env.AERIS_TLS_CERT;
const useTls = Boolean(tlsKeyPath && tlsCertPath);
const server = useTls
  ? https.createServer({ minVersion: 'TLSv1.3', key: fs.readFileSync(tlsKeyPath), cert: fs.readFileSync(tlsCertPath) }, app)
  : http.createServer(app);
let elapsed = 0;
const demoMode = process.env.AERIS_DEMO_MODE === '1';
const ingestToken = process.env.AERIS_INGEST_TOKEN || '';
const viewerToken = process.env.AERIS_VIEWER_TOKEN || '';
const ingestTokens = parseTokenMap(process.env.AERIS_INGEST_TOKENS || '');
const allowedOrigin = process.env.AERIS_ALLOWED_ORIGIN || '*';
const requireTls = process.env.AERIS_REQUIRE_TLS === '1';
const livePackets = new Map();
const viewerSockets = new Set();
const ingestRate = new Map();
if (requireTls && !useTls) {
  throw new Error('AERIS_REQUIRE_TLS=1 but AERIS_TLS_KEY and AERIS_TLS_CERT are not configured');
}
let latestPacket = demoMode ? createPacket(elapsed) : {
  type: 'telemetry',
  timestamp: new Date().toISOString(),
  frameRate: 0,
  latency: 0,
  drones: [],
  people: [],
  source: 'live-ingest'
};

app.use((request, response, next) => {
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  if (useTls) response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (request.method === 'OPTIONS') return response.sendStatus(204);
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(rootDir, 'dist')));

app.get('/api/health', (_request, response) => {
  response.json({ service: 'aeris-telemetry', status: 'ok', mode: demoMode ? 'demo' : 'live', clients: viewerSockets.size, model: 'pose-rescue-1.4', tls: useTls });
});

app.get('/api/telemetry', (_request, response) => {
  if (viewerToken && !safeEqual(viewerToken, (_request.get('authorization') || '').replace(/^Bearer /, ''))) {
    return response.status(401).json({ error: 'Viewer authentication required' });
  }
  response.json(latestPacket);
});

app.post('/api/telemetry', (request, response) => {
  if (!isIngestAuthorized(request.get('authorization'), request.body)) {
    return response.status(401).json({ accepted: false, error: 'Invalid ingest token' });
  }
  if (request.body && request.body.drones && request.body.people) {
    if (request.body.drones.length === 1 && !isRateAllowed(request.body.drones[0].id)) {
      return response.status(429).json({ accepted: false, error: 'Ingest rate exceeded' });
    }
    acceptPacket(request.body);
  }
  return response.status(202).json({ accepted: true, clients: viewerSockets.size, drones: latestPacket.drones.length });
});

const websocket = new WebSocketServer({ noServer: true, perMessageDeflate: false });
server.on('connection', (socket) => socket.setNoDelay(true));
server.on('upgrade', (request, socket, head) => {
  const requestUrl = new URL(request.url || '/', 'http://localhost');
  if (requestUrl.pathname !== '/stream') {
    socket.destroy();
    return;
  }
  websocket.handleUpgrade(request, socket, head, (client) => websocket.emit('connection', client, request));
});

websocket.on('connection', (socket, request) => {
  const requestUrl = new URL(request.url || '/', 'http://localhost');
  const role = requestUrl.searchParams.get('role') || 'viewer';
  const droneId = requestUrl.searchParams.get('drone_id') || '';
  let authenticated = role === 'viewer'
    ? !viewerToken
    : !ingestToken && !Object.keys(ingestTokens).length;
  if (authenticated && role === 'viewer') registerViewer(socket);
  if (authenticated && role === 'ingest') socket.send(JSON.stringify({ type: 'auth_ok' }));

  socket.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      socket.close(1003, 'Invalid JSON');
      return;
    }
    if (!authenticated) {
      if (message.type !== 'auth') {
        socket.close(1008, 'Authentication required');
        return;
      }
      if (role === 'viewer' && safeEqual(viewerToken, message.token || '')) {
        authenticated = true;
        registerViewer(socket);
        socket.send(JSON.stringify({ type: 'auth_ok' }));
        return;
      }
      if (role === 'ingest' && safeEqual(tokenForDrone(droneId), message.token || '')) {
        authenticated = true;
        socket.send(JSON.stringify({ type: 'auth_ok' }));
        return;
      }
      socket.close(1008, 'Invalid token');
      return;
    }
    if (role === 'ingest' && message.type === 'telemetry') {
      if (!isRateAllowed(droneId)) return;
      acceptPacket(message);
    }
  });
  socket.on('close', () => viewerSockets.delete(socket));
  socket.on('error', () => viewerSockets.delete(socket));
});

function registerViewer(socket) {
  viewerSockets.add(socket);
  socket.isAlive = true;
  socket.on('pong', () => { socket.isAlive = true; });
  socket.send(JSON.stringify(latestPacket));
}

function broadcast(packet) {
  const message = JSON.stringify(packet);
  viewerSockets.forEach((socket) => {
    if (socket.readyState === 1) socket.send(message);
  });
}

function parseTokenMap(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new Error('AERIS_INGEST_TOKENS must be a JSON object such as {"RAVEN-01":"token"}');
  }
}

function safeEqual(expected, actual) {
  if (!expected || !actual) return false;
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function tokenForDrone(droneId) {
  return ingestTokens[droneId] || ingestToken;
}

function isIngestAuthorized(authorization, packet) {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (Object.keys(ingestTokens).length) return Boolean(packet?.drones?.length) && packet.drones.every((drone) => safeEqual(ingestTokens[drone.id], token));
  return !ingestToken || safeEqual(ingestToken, token);
}

function isRateAllowed(droneId) {
  const now = Date.now();
  const previous = ingestRate.get(droneId) || 0;
  if (now - previous < 40) return false;
  ingestRate.set(droneId, now);
  return true;
}

function acceptPacket(packet) {
  if (!Array.isArray(packet.drones) || !Array.isArray(packet.people)) return;
  const receivedAt = Date.now();
  packet.drones.forEach((drone) => {
    livePackets.set(drone.id, { packet, receivedAt });
  });
  latestPacket = mergeLivePackets();
  broadcast(latestPacket);
}

function mergeLivePackets() {
  const droneRecords = [];
  const peopleRecords = [];
  livePackets.forEach(({ packet }) => {
    droneRecords.push(...packet.drones);
    peopleRecords.push(...packet.people);
  });
  const packets = [...livePackets.values()];
  return {
    type: 'telemetry',
    timestamp: new Date().toISOString(),
    source: 'live-ingest',
    frameRate: packets.length ? Math.round(packets.reduce((total, item) => total + (item.packet.frameRate || 0), 0) / packets.length) : 0,
    latency: packets.length ? Math.round(packets.reduce((total, item) => total + (item.packet.latency || 0), 0) / packets.length) : 0,
    drones: droneRecords,
    people: peopleRecords
  };
}

setInterval(() => {
  const expiry = Date.now() - 10000;
  livePackets.forEach((entry, droneId) => {
    if (entry.receivedAt < expiry) livePackets.delete(droneId);
  });
  if (!demoMode) {
    latestPacket = mergeLivePackets();
    broadcast(latestPacket);
  }
}, 2000);

if (demoMode) {
  setInterval(() => {
    elapsed += 0.5;
    latestPacket = createPacket(elapsed);
    broadcast(latestPacket);
  }, 500);
}

setInterval(() => {
  viewerSockets.forEach((socket) => {
    if (socket.isAlive === false) {
      socket.terminate();
      viewerSockets.delete(socket);
      return;
    }
    socket.isAlive = false;
    socket.ping();
  });
}, 15000);

const port = Number(process.env.PORT || 8080);
server.listen(port, () => {
  console.log(`AERIS telemetry server listening on ${useTls ? 'https' : 'http'}://localhost:${port}`);
});
