import http from 'http';
import fs from 'fs';
import path from 'path';

import { route, startChat, startTwitch, startObs, startAlertEmbed } from './api.js';
import { APP_ROOT } from './appRoot.js';
import { serveFile } from './staticFile.js';
import { resolveSound } from './twitch/sounds.js';
import { resolveBrandFile } from './brandFiles.js';

const PORT = process.env.PORT || 4000;
const ROOT = APP_ROOT;
const DIST = path.join(ROOT, 'dist', 'client');
// Same data root as api.ts, so the sounds the panel lists are the ones served.
const DATA_ROOT = process.env.STREAM_TOOL_ROOT || ROOT;

const server = http.createServer((req, res) => {
  // Shared state API + SSE (GET /api/state, /api/scenes, PATCH/POST /api/state,
  // POST /api/broadcast, GET /events) live in api.ts and own state.json seeding.
  if (route(req, res)) return;

  const parsed = new URL(req.url as string, 'http://localhost:' + PORT); // an incoming HTTP request always has a url
  const p = decodeURIComponent(parsed.pathname);

       // --- static file serving from dist/ ---
  if (p === '/' || p === '/index.html') {
     res.writeHead(302, { 'Location': '/control/' });
     res.end();
     return;
          }

  // SPA routes: the router in src/App.jsx resolves /control/ and /scenes/<id>/.
  if (p === '/control' || p.indexOf('/control/') === 0 || p.indexOf('/scenes/') === 0 || p === '/render/stinger' || p === '/render/stinger/') {
     serveFile(req, res, path.join(DIST, 'index.html'));
     return;
        }

  if (p.indexOf('/assets/') === 0) {
     serveFile(req, res, path.join(DIST, 'assets', p.slice('/assets/'.length)));
     return;
        }

  // Alert sounds are served live from public/brand/sounds/ (no rebuild needed), never from dist/.
  if (p.indexOf('/brand/sounds/') === 0) {
     const file = resolveSound(DATA_ROOT, p.slice('/brand/sounds/'.length));
     if (file) { serveFile(req, res, file); return; }
     res.writeHead(404, { 'Content-Type': 'text/plain' });
     res.end('Not found');
     return;
        }

  // The user's own logo and background are served live from public/brand/, never from dist/ (so an upload needs no rebuild
  // and never ends up in a release).
  const brand = /^\/brand\/(logo|background)\/(.+)$/.exec(p);
  if (brand) {
     const file = resolveBrandFile(DATA_ROOT, brand[1] as 'logo' | 'background', brand[2]);
     if (file) { serveFile(req, res, file); return; }
     res.writeHead(404, { 'Content-Type': 'text/plain' });
     res.end('Not found');
     return;
        }

  // Other built files (public/ copies such as /fonts/ and /stinger/), kept inside dist/.
  const file = path.normalize(path.join(DIST, p));
  if (file.startsWith(DIST + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
     serveFile(req, res, file);
     return;
        }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(Number(PORT), '127.0.0.1', () => {
   startChat();
   startTwitch();
   startObs();
   startAlertEmbed();
   console.log('Streaming Suite running at http://localhost:' + PORT);
   console.log('Control panel:        http://localhost:' + PORT + '/control/');
});
