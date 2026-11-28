import express from 'express';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {WebSocket, WebSocketServer} from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// 35 Hz server tick (~28.5 ms) guarantees >= 30 FPS network state updates
const TICK_MS = 28;
const HEARTBEAT_MS = 15000;
const STALE_CLIENT_MS = 30000;
const MAX_PAYLOAD_BYTES = 8192;

interface PlayerState {
  id: string;
  room: string;
  nick: string;
  skin: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  hp: number;
  maxHp: number;
  weapon: string | null;
  dead: boolean;
  dirty: boolean;
  lastUpdateAt: number;
  lastPingAt: number;
  ws: WebSocket;
}

interface ProfileData {
  nickname: string;
  passHash?: string;
  save?: Record<string, unknown>;
  customMaps?: unknown[];
  createdAt?: string;
  updatedAt: string;
}

const MAX_ROOMS = 200;
const MAX_PLAYERS_PER_ROOM = 32;
const MAX_PROFILES = 5000;

const rooms = new Map<string, Map<string, PlayerState>>();
const roomForceBroadcast = new Set<string>();
const profiles = new Map<string, ProfileData>();

function sanitizeRoom(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  const cleaned = s.replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
  return cleaned || 'ARENA1';
}

function sanitizeNick(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 16);
  return cleaned || fallback;
}

function sanitizeSkin(raw: unknown): string {
  if (typeof raw !== 'string') return 'cube';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  return cleaned || 'cube';
}

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  if (raw < min) return min;
  if (raw > max) return max;
  return Math.round(raw * 1000) / 1000;
}

function removeFromRoom(session: PlayerState): void {
  const roomMap = rooms.get(session.room);
  if (!roomMap) return;
  if (!roomMap.delete(session.id)) return;
  const leaveMsg = JSON.stringify({type: 'player_left', id: session.id});
  for (const peer of roomMap.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(leaveMsg);
    }
  }
  if (roomMap.size === 0) {
    rooms.delete(session.room);
    roomForceBroadcast.delete(session.room);
  }
}

function joinRoom(session: PlayerState, nextRoom: string): void {
  if (session.room && session.room !== nextRoom) {
    removeFromRoom(session);
  }
  session.room = nextRoom;
  let roomMap = rooms.get(nextRoom);
  if (!roomMap) {
    if (rooms.size >= MAX_ROOMS) {
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.close(1013, 'Server rooms full');
      }
      return;
    }
    roomMap = new Map<string, PlayerState>();
    rooms.set(nextRoom, roomMap);
  }
  if (!roomMap.has(session.id) && roomMap.size >= MAX_PLAYERS_PER_ROOM) {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.close(1013, 'Room full');
    }
    return;
  }
  const existing = roomMap.get(session.id);
  if (existing !== session) {
    roomMap.set(session.id, session);
  }

  // Send immediate snapshot of existing peers to the joining client
  const snapshotPlayers: Array<Record<string, unknown>> = [];
  for (const peer of roomMap.values()) {
    if (peer.id === session.id) continue;
    snapshotPlayers.push({
      id: peer.id,
      nick: peer.nick,
      skin: peer.skin,
      x: peer.x,
      y: peer.y,
      z: peer.z,
      vx: peer.vx,
      vz: peer.vz,
      rot: peer.rot,
      hp: peer.hp,
      maxHp: peer.maxHp,
      weapon: peer.weapon,
      dead: peer.dead,
    });
  }
  if (session.ws.readyState === WebSocket.OPEN) {
    session.ws.send(JSON.stringify({type: 'world_state', t: Date.now(), players: snapshotPlayers}));
  }

  // Notify peers immediately
  const joinedMsg = JSON.stringify({
    type: 'player_joined',
    id: session.id,
    nick: session.nick,
    skin: session.skin,
    x: session.x,
    y: session.y,
    z: session.z,
    rot: session.rot,
    hp: session.hp,
    maxHp: session.maxHp,
    weapon: session.weapon,
    dead: session.dead,
  });
  for (const peer of roomMap.values()) {
    if (peer.id !== session.id && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(joinedMsg);
    }
  }
  roomForceBroadcast.add(nextRoom);
}

function broadcastRoomTick(): void {
  const now = Date.now();
  for (const [roomName, roomMap] of rooms) {
    if (roomMap.size === 0) continue;

    let anyDirty = roomForceBroadcast.delete(roomName);
    for (const p of roomMap.values()) {
      if (p.dirty) {
        anyDirty = true;
        break;
      }
    }
    if (!anyDirty) continue;

    const playersList: Array<Record<string, unknown>> = [];
    for (const p of roomMap.values()) {
      p.dirty = false;
      playersList.push({
        id: p.id,
        nick: p.nick,
        skin: p.skin,
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vz: p.vz,
        rot: p.rot,
        hp: p.hp,
        maxHp: p.maxHp,
        weapon: p.weapon,
        dead: p.dead,
      });
    }

    const payload = JSON.stringify({
      type: 'world_state',
      t: now,
      players: playersList,
    });

    for (const peer of roomMap.values()) {
      if (peer.ws.readyState === WebSocket.OPEN && peer.ws.bufferedAmount < 65536) {
        peer.ws.send(payload);
      }
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '512kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, rooms: rooms.size, tickHz: Math.round(1000 / TICK_MS)});
  });

  app.post('/api/profile/sync', (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({error: 'Invalid payload'});
      return;
    }
    const nick = sanitizeNick(body.nickname, '');
    if (nick.length < 2) {
      res.status(400).json({error: 'Invalid nickname'});
      return;
    }
    const key = nick.toLowerCase();
    const prev = profiles.get(key);
    if (!prev && profiles.size >= MAX_PROFILES) {
      res.status(429).json({error: 'Profile limit reached'});
      return;
    }
    const incomingPass = typeof body.passHash === 'string' ? body.passHash.slice(0, 64) : undefined;
    if (prev?.passHash && incomingPass !== prev.passHash) {
      res.status(403).json({error: 'Profile verification failed'});
      return;
    }
    const next: ProfileData = {
      nickname: nick,
      passHash: incomingPass || prev?.passHash,
      save: body.save && typeof body.save === 'object' && !Array.isArray(body.save) ? body.save : prev?.save,
      customMaps: Array.isArray(body.customMaps) ? body.customMaps.slice(0, 40) : prev?.customMaps,
      createdAt: prev?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    profiles.set(key, next);
    res.json({
      ok: true,
      profile: {
        nickname: next.nickname,
        save: next.save,
        customMaps: next.customMaps,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      },
    });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, allowedHosts: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  httpServer.on('connection', (socket) => {
    socket.setNoDelay(true);
  });

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '/').split('?')[0];
    const wsProto = String(request.headers['sec-websocket-protocol'] || '');
    if (wsProto.includes('vite-hmr')) {
      return;
    }
    if (urlPath !== '/ws' && urlPath !== '/') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  let nextSeq = 1;

  wss.on('connection', (ws, request) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    const initialRoom = sanitizeRoom(reqUrl.searchParams.get('room'));
    const clientId = 'u_' + (nextSeq++).toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    const session: PlayerState = {
      id: clientId,
      room: initialRoom,
      nick: 'Игрок_' + clientId.slice(2, 5),
      skin: 'cube',
      x: 0,
      y: 0.5,
      z: 0,
      vx: 0,
      vz: 0,
      rot: 0,
      hp: 100,
      maxHp: 100,
      weapon: null,
      dead: false,
      dirty: false,
      lastUpdateAt: now,
      lastPingAt: now,
      ws,
    };

    ws.send(JSON.stringify({type: 'init', id: clientId, tickHz: Math.round(1000 / TICK_MS)}));
    joinRoom(session, initialRoom);

    ws.on('pong', () => {
      session.lastPingAt = Date.now();
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const t = msg.type;
      const ts = Date.now();
      session.lastPingAt = ts;

      if (t === 'join' || t === 'hello') {
        const targetRoom = sanitizeRoom(msg.room || session.room);
        session.nick = sanitizeNick(msg.nick, session.nick);
        session.skin = sanitizeSkin(msg.skin);
        if (typeof msg.x === 'number') session.x = clampFinite(msg.x, -64, 64, session.x);
        if (typeof msg.y === 'number') session.y = clampFinite(msg.y, -4, 16, session.y);
        if (typeof msg.z === 'number') session.z = clampFinite(msg.z, -64, 64, session.z);
        if (typeof msg.hp === 'number') session.hp = clampFinite(msg.hp, 0, 1000, session.hp);
        if (typeof msg.maxHp === 'number') session.maxHp = clampFinite(msg.maxHp, 1, 1000, session.maxHp);
        if (typeof msg.dead === 'boolean') session.dead = msg.dead;
        joinRoom(session, targetRoom);
        return;
      }

      if (t === 'move' || t === 'state') {
        const dt = Math.max(0.008, (ts - session.lastUpdateAt) / 1000);
        const nx = clampFinite(msg.x, -64, 64, session.x);
        const ny = clampFinite(msg.y, -4, 16, session.y);
        const nz = clampFinite(msg.z, -64, 64, session.z);
        const nRot = clampFinite(
          typeof msg.rot === 'number' ? msg.rot : msg.heading,
          -100,
          100,
          session.rot,
        );

        if (typeof msg.vx === 'number' && typeof msg.vz === 'number') {
          session.vx = clampFinite(msg.vx, -40, 40, 0);
          session.vz = clampFinite(msg.vz, -40, 40, 0);
        } else if (dt < 0.35) {
          session.vx = clampFinite((nx - session.x) / dt, -40, 40, 0);
          session.vz = clampFinite((nz - session.z) / dt, -40, 40, 0);
        } else {
          session.vx = 0;
          session.vz = 0;
        }

        session.x = nx;
        session.y = ny;
        session.z = nz;
        session.rot = nRot;
        session.nick = sanitizeNick(msg.nick, session.nick);
        session.skin = sanitizeSkin(msg.skin ?? session.skin);
        if (typeof msg.hp === 'number') session.hp = clampFinite(msg.hp, 0, 1000, session.hp);
        if (typeof msg.maxHp === 'number') session.maxHp = clampFinite(msg.maxHp, 1, 1000, session.maxHp);
        if (msg.weapon === null || typeof msg.weapon === 'string') {
          session.weapon = typeof msg.weapon === 'string' ? msg.weapon.slice(0, 20) : null;
        }
        if (typeof msg.dead === 'boolean') session.dead = msg.dead;
        session.lastUpdateAt = ts;
        session.dirty = true;
        return;
      }

      if (t === 'action' || t === 'shot' || t === 'hit') {
        const roomMap = rooms.get(session.room);
        if (!roomMap) return;
        const relay: Record<string, unknown> = {
          type: t,
          id: session.id,
          sender: session.id,
          nick: session.nick,
        };
        if (t === 'action') {
          relay.action = typeof msg.action === 'string' ? msg.action.slice(0, 24) : 'hit';
        } else if (t === 'shot') {
          relay.x = clampFinite(msg.x, -64, 64, session.x);
          relay.z = clampFinite(msg.z, -64, 64, session.z);
          relay.dx = clampFinite(msg.dx, -2, 2, 0);
          relay.dz = clampFinite(msg.dz, -2, 2, 1);
          relay.sp = clampFinite(msg.sp, 1, 60, 20);
          relay.dmg = clampFinite(msg.dmg, 1, 200, 15);
        } else if (t === 'hit') {
          relay.targetId = typeof msg.targetId === 'string' ? msg.targetId.slice(0, 40) : '';
          relay.dmg = clampFinite(msg.dmg, 1, 200, 15);
        }
        const out = JSON.stringify(relay);
        for (const peer of roomMap.values()) {
          if (peer.id !== session.id && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(out);
          }
        }
        return;
      }

      if (t === 'bye') {
        removeFromRoom(session);
      }
    });

    ws.on('close', () => {
      removeFromRoom(session);
    });
    ws.on('error', () => {
      removeFromRoom(session);
    });
  });

  const tickTimer = setInterval(broadcastRoomTick, TICK_MS);
  const pingTimer = setInterval(() => {
    const now = Date.now();
    for (const roomMap of rooms.values()) {
      for (const session of roomMap.values()) {
        if (now - session.lastPingAt > STALE_CLIENT_MS) {
          try {
            session.ws.terminate();
          } catch {
            // ignore
          }
          removeFromRoom(session);
          continue;
        }
        if (session.ws.readyState === WebSocket.OPEN) {
          try {
            session.ws.ping();
          } catch {
            // ignore
          }
        }
      }
    }
  }, HEARTBEAT_MS);

  httpServer.on('close', () => {
    clearInterval(tickTimer);
    clearInterval(pingTimer);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Arena server listening on http://0.0.0.0:${PORT} (${Math.round(1000 / TICK_MS)} Hz WS ticks)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
