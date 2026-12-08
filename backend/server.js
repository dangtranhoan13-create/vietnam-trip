#!/usr/bin/env node
/* Zero-dependency Node.js backend server:
 * - Serves the static PWA frontend (index.html, vietnam-trip-planner.html, frontend/, icons/, sw.js)
 * - Exposes /api/health and /api/translate (using optional GEMINI_API_KEY environment variable)
 * - Blocks direct access to private/server directories (backend/, tests/, firebase/, .git/, json.json)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTranslateHandler } from './routes/translate.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const BLOCKED_PREFIXES = ['/backend/', '/tests/', '/firebase/', '/.git/', '/.firebase/', '/node_modules/'];
const BLOCKED_EXACT = new Set(['/json.json', '/.env', '/.firebaserc', '/deploy.mjs', '/firebase.json', '/package.json', '/push.cmd']);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function createAppServer({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  apiKey = process.env.GEMINI_API_KEY || '',
  fetchImpl = fetch,
} = {}) {
  const translateRoute = createTranslateHandler({ apiKey, fetchImpl });
  const resolvedRoot = path.resolve(rootDir);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, translateRoute.handleHealth());
        return;
      }

      if (pathname === '/api/translate' && req.method === 'POST') {
        const payload = await readJsonBody(req);
        const result = await translateRoute.handleTranslate(payload);
        sendJson(res, 200, result);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      const relPath = pathname === '/' ? '/vietnam-trip-planner.html' : pathname;
      if (
        BLOCKED_EXACT.has(relPath) ||
        BLOCKED_PREFIXES.some(p => relPath.startsWith(p)) ||
        relPath.includes('..')
      ) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const absPath = path.resolve(resolvedRoot, '.' + relPath);
      if (!absPath.startsWith(resolvedRoot) || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const ext = path.extname(absPath).toLowerCase();
      const cache = (ext === '.html' || relPath === '/sw.js') ? 'no-cache' : 'public, max-age=300';
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': cache,
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(absPath).pipe(res);
    } catch (err) {
      const status = err && err.statusCode ? err.statusCode : 500;
      sendJson(res, status, { error: (err && err.message) || 'Internal server error' });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`Vietnam Trip Planner running at http://localhost:${port}/`);
    console.log(`Health endpoint: http://localhost:${port}/api/health`);
  });
}
