// Serves public/ and runs the api/ functions. Used for local development
// (npm run dev) and inside the Docker container.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.mp3': 'audio/mpeg',
};
const API = new Set(['health', 'transcribe', 'extract', 'respond', 'converse', 'speak', 'read-document']);
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=()',
};

createServer(async (req, res) => {
  for (const [key, value] of Object.entries(SECURITY)) res.setHeader(key, value);
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname.startsWith('/api/')) {
    const name = pathname.slice(5);
    if (!API.has(name)) return void res.writeHead(404).end('not found');
    const { default: handler } = await import(`../api/${name}.js`);
    return void handler(req, res);
  }
  const file = normalize(join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
  if (!file.startsWith(root + sep)) return void res.writeHead(403).end('forbidden');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, host, () => console.log(`Haq running at http://localhost:${port}`));
