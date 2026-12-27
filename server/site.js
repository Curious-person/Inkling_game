/* Serves the pages: dist/ when built, or Vite while developing. Any address without a file is the app itself,
   so a share link such as /k7tqmz opens it. Opening a link only sends the page; nobody joins by it. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url)), DIST = join(root, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const isPage = (path) => !extname(path) && !path.startsWith('/assets/');

/* The built site, read once into memory */
export function builtSite() {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('The site is not built yet. Run "npm run build" first, or use "npm run dev".');
  const files = new Map();
  for (const f of readdirSync(DIST, { recursive: true, withFileTypes: true })) if (f.isFile()) {
    const full = join(f.parentPath, f.name), path = '/' + full.slice(DIST.length + 1).replaceAll('\\', '/'), type = TYPES[extname(path)] ?? 'application/octet-stream', data = readFileSync(full);
    files.set(path, { type, data, zipped: /text|svg/.test(type) ? gzipSync(data) : null });
  }
  return (req, res) => {
    let path; try { path = decodeURIComponent(req.url.split('?')[0]); } catch { path = '/bad.address'; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const file = files.get(path) ?? (isPage(path) ? files.get('/index.html') : null);
    if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    const zip = file.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''), data = zip ? file.zipped : file.data;
    res.writeHead(200, { 'content-type': file.type, 'content-length': data.length, vary: 'accept-encoding', ...(zip && { 'content-encoding': 'gzip' }),
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(req.method === 'HEAD' ? undefined : data);
  };
}

/* Vite, in the same process and on the same address. attach(server) gives it the server its live reload runs on */
export function devSite() {
  let vite;
  const site = async (req, res) => {
    vite.middlewares(req, res, async () => {
      const path = req.url.split('?')[0];
      if (!isPage(path) && path !== '/index.html') { res.writeHead(404).end('Not found'); return; }
      try { res.writeHead(200, { 'content-type': TYPES['.html'] }).end(await vite.transformIndexHtml(req.url, readFileSync(join(root, 'index.html'), 'utf8'))); } catch (e) { res.writeHead(500).end(e.message); }
    });
  };
  site.upgrades = true;
  site.attach = async (server) => {
    const { createServer } = await import('vite');
    vite = await createServer({ root, appType: 'custom', server: { middlewareMode: { server }, hmr: { server }, watch: { ignored: ['**/.data/**', '**/server/**', '**/dist/**'] } } });
  };
  site.close = () => vite?.close();
  return site;
}
