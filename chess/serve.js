// Minimal static file server (ES modules and workers need http://, not file://).
// Usage: node serve.js [port]   then open http://localhost:8080
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const port = Number(process.argv[2]) || 8080;

http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = join(root, path.endsWith(sep) || path === '/' ? 'index.html' : path);
  // Serve only the app itself, never tests, tools or this server.
  const allowed = file === join(root, 'index.html') || file.startsWith(join(root, 'src') + sep);
  try {
    if (!allowed) throw new Error('not served');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Chess at http://localhost:${port}`));
