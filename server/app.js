import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { Identity } from './identity.js';
import { Rooms } from './rooms.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const cleanName = (raw) =>
  String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 18) || 'Suitor';

/** Static client, guest identity, health check, and the table socket. */
export function createApp({ root, brand, sessionSecret, roomOptions } = {}) {
  const publicDir = resolve(root, 'public');
  const sharedDir = resolve(root, 'shared');
  const identity = new Identity(sessionSecret);
  const rooms = new Rooms(roomOptions);
  let indexHtml;

  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function sendFile(res, dir, rel) {
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir)) return false;
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
      });
      res.end(body);
      return true;
    } catch {
      return false;
    }
  }

  async function page(res) {
    indexHtml ??= (await readFile(join(publicDir, 'index.html'), 'utf8'))
      .replaceAll('%BRAND%', brand.name)
      .replaceAll('%TAGLINE%', brand.tagline)
      .replaceAll('%COLOR%', brand.themeColor);
    res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(indexHtml);
  }

  const server = createServer((req, res) => {
    void (async () => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      if (path === '/healthz') return json(res, 200, { ok: true, rooms: rooms.roomCount });
      if (path === '/api/guest' && req.method === 'POST') return json(res, 200, identity.issue());
      if (path === '/api/brand') return json(res, 200, brand);
      if (path.startsWith('/api/')) return json(res, 404, { error: 'not found' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
      if (path.startsWith('/shared/') && (await sendFile(res, sharedDir, path.slice(8)))) return;
      if (path !== '/' && extname(path) && (await sendFile(res, publicDir, path.slice(1)))) return;
      if (extname(path)) return json(res, 404, { error: 'not found' });
      return page(res);
    })().catch((err) => {
      console.error('request error', err);
      if (!res.headersSent) json(res, 500, { error: 'server error' });
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('connection', (socket) => {
    const conn = {
      playerId: undefined,
      name: 'Suitor',
      room: undefined,
      send(msg) {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
      },
    };
    let alive = true;
    let budget = 40;
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      budget = Math.min(40, budget + 20);
      socket.ping();
    }, 25_000);
    const refill = setInterval(() => {
      budget = Math.min(40, budget + 8);
    }, 2_000);
    socket.on('pong', () => {
      alive = true;
    });
    socket.on('message', (data) => {
      alive = true;
      if (--budget < 0) return conn.send({ t: 'error', message: 'Slow down a moment.' });
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      if (msg.t === 'hello') {
        const playerId = identity.verify(msg.token);
        if (!playerId) return conn.send({ t: 'error', message: 'The server does not recognise this player.' });
        if (conn.playerId && conn.playerId !== playerId) return conn.send({ t: 'error', message: 'This connection already belongs to a player.' });
        conn.playerId = playerId;
        conn.name = cleanName(msg.name);
        rooms.rename(conn);
        return conn.send({ t: 'welcome', playerId, now: Date.now(), zone: rooms.zone });
      }
      if (!conn.playerId) return conn.send({ t: 'error', message: 'Say hello first.' });
      rooms.handle(conn, msg);
    });
    const end = () => {
      clearInterval(heartbeat);
      clearInterval(refill);
      if (conn.playerId) rooms.disconnect(conn);
    };
    socket.on('close', end);
    socket.on('error', end);
  });

  return {
    server,
    rooms,
    close: () =>
      new Promise((done) => {
        rooms.close();
        for (const client of wss.clients) client.terminate();
        wss.close(() => server.close(() => done()));
      }),
  };
}
