// A tiny static server for the preview: no dependencies, localhost only.
//   pnpm preview            then open http://127.0.0.1:5173/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? '.'); // the repository: /demo/ is the gallery, /src/ the library it loads
const port = Number(process.env.PORT ?? 5173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
  try {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.endsWith('/') || path.endsWith(sep)) path = join(path, 'index.html');
    const file = resolve(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end('forbidden'); // never leave the folder
      return;
    }
    const body = await readFile(file);
    const head = { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
    // byte ranges: without them a browser cannot seek in audio or video (a seek snaps back to the start)
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m) {
      const size = body.length;
      let a = m[1] === '' ? size - Number(m[2]) : Number(m[1]), b = m[1] === '' || m[2] === '' ? size - 1 : Number(m[2]);
      a = Math.max(0, a); b = Math.min(size - 1, b);
      if (a > b || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 }).end(body.subarray(a, b + 1));
      return;
    }
    res.writeHead(200, { ...head, 'Content-Length': body.length }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Artefact glass preview: http://127.0.0.1:${port}/  (Ctrl+C to stop)`));
