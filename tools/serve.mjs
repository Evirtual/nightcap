// From arcade-kit (the shared folder next to the games): edit it there, then run `npm run kit` in each game.
// Tiny static server for local testing:  node tools/serve.mjs [dir] [port]
// It also accepts PUT /__icon/<name>.png from tools/icons.html, so the icon PNGs can be drawn in a browser
// and written into the project. Only those icon file names are writable, and it listens on 127.0.0.1 only.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';

const root = resolve(process.argv[2] || '.');
const port = +process.argv[3] || 5190;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.txt': 'text/plain; charset=utf-8' };
const ICONS = /^\/__icon\/(icon-192|icon-512|icon-maskable-512|apple-touch-icon)\.png$/;

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'PUT') {
    const m = url.pathname.match(ICONS);
    if (!m) { res.writeHead(403).end('no'); return; }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    await writeFile(join(root, m[1] + '.png'), Buffer.concat(chunks));
    res.writeHead(204).end();
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = resolve(join(root, p));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} at http://127.0.0.1:${port}/`));
