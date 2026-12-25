import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Arena } from './arena.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
};

function sendJson(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

/**
 * Start the Armory Yard server.
 *  - dev: Vite middleware mode + WebSocket on one HTTP server, for `npm run dev`.
 *  - production: serves the built `dist/` folder + WebSocket, for `npm start`.
 */
export async function startServer(opts = {}) {
  const dev = opts.dev ?? process.argv.includes('--dev');
  const port = opts.port ?? Number(process.env.PORT || 3000);
  const host = opts.host ?? process.env.HOST ?? '0.0.0.0';
  const arena = new Arena({ bots: opts.bots ?? true, spawns: opts.spawns, pickupSpots: opts.pickupSpots });
  const startedAt = Date.now();

  let vite = null;
  let handler = null;
  const server = http.createServer((req, res) => {
    if (handler) handler(req, res);
    else sendJson(res, 503, { ok: false, error: 'starting' });
  });

  if (dev) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      root,
      appType: 'spa',
      server: {
        middlewareMode: true,
        hmr: { server },
      },
    });
    handler = (req, res) => {
      vite.middlewares(req, res, () => {
        res.statusCode = 404;
        res.end('Not found');
      });
    };
  } else {
    const dist = path.join(root, 'dist');
    handler = (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        res.writeHead(400);
        res.end('Bad request');
        return;
      }
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let file = path.resolve(dist, rel);
      if (file !== dist && !file.startsWith(dist + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      let stat = null;
      try {
        stat = fs.statSync(file);
      } catch {
        stat = null;
      }
      if (stat && stat.isDirectory()) {
        file = path.join(file, 'index.html');
        try {
          stat = fs.statSync(file);
        } catch {
          stat = null;
        }
      }
      if (!stat) {
        const hasExt = path.extname(rel) !== '';
        if (hasExt) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        file = path.join(dist, 'index.html');
        try {
          stat = fs.statSync(file);
        } catch {
          sendJson(res, 503, { ok: false, error: 'Client build is missing. Run npm run build first.' });
          return;
        }
      }
      const ext = path.extname(file).toLowerCase();
      const immutable = file.startsWith(path.join(dist, 'assets') + path.sep);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(file).pipe(res);
    };
  }

  const baseHandler = handler;
  handler = (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'armory-yard',
        players: arena.playerCount(),
        bots: arena.botTotal(),
        rooms: arena.rooms.size,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      });
      return;
    }
    baseHandler(req, res);
  };

  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 4096 });
  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws') return; // Vite HMR (dev) handles its own upgrades.
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws) => arena.attach(ws));

  const tickTimer = setInterval(() => arena.tick(), 33);
  const stateTimer = setInterval(() => arena.broadcastState(), 50);
  const meTimer = setInterval(() => arena.broadcastMe(), 100);
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        /* ignore */
      }
    }
  }, 30000);

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve());
    });
  } catch (err) {
    clearInterval(tickTimer);
    clearInterval(stateTimer);
    clearInterval(meTimer);
    clearInterval(heartbeat);
    if (vite) await vite.close().catch(() => {});
    throw err;
  }

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  return {
    server,
    wss,
    arena,
    port: actualPort,
    mode: dev ? 'dev' : 'production',
    async close() {
      clearInterval(tickTimer);
      clearInterval(stateTimer);
      clearInterval(meTimer);
      clearInterval(heartbeat);
      for (const c of wss.clients) c.terminate();
      await new Promise((resolve) => wss.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
      if (vite) await vite.close();
    },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  startServer()
    .then(({ port, mode }) => {
      console.log(`[armory] ${mode} server listening on http://0.0.0.0:${port} (WebSocket path /ws)`);
    })
    .catch((err) => {
      console.error('[armory] server failed to start:', err);
      process.exit(1);
    });
}
