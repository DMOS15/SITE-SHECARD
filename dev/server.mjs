// Servidor local sem dependências: arquivos estáticos + as mesmas funções de /api da Vercel.
// Sem DATABASE_URL, os dados ficam em dev/data.json (somente para testes).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
if (existsSync(join(root, '.env'))) {
  for (const line of readFileSync(join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
process.env.SHECARD_DEV_FILE ||= join(root, 'dev', 'data.json');
const PORT = Number(process.env.PORT) || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
const CLEAN = { '/': 'index.html', '/historico': 'historico.html', '/editor': 'editor.html', '/configuracoes': 'editor.html' };

async function readBody(req) {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return undefined;
  try { return JSON.parse(raw); } catch { return raw; }
}

async function api(req, res, pathname) {
  const parts = pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  let file = join(root, 'api', ...parts) + '.js'; const query = {};
  if (!existsSync(file) && parts.length > 1) { file = join(root, 'api', ...parts.slice(0, -1), '[id].js'); query.id = parts.at(-1); }
  if (!existsSync(file) && parts.length) { const idx = join(root, 'api', ...parts, 'index.js'); if (existsSync(idx)) file = idx; }
  if (parts.length === 1 && existsSync(join(root, 'api', parts[0], 'index.js'))) file = join(root, 'api', parts[0], 'index.js');
  if (!existsSync(file)) { res.statusCode = 404; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ ok: false, error: 'Rota não encontrada.' })); }
  req.query = query; req.body = await readBody(req);
  const mod = await import(`${pathToFileURL(file).href}?t=${(await stat(file)).mtimeMs}`);
  return mod.default(req, res);
}

createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);
    const rel = CLEAN[pathname] || decodeURIComponent(pathname.slice(1));
    const pub = join(root, 'public');
    const file = normalize(join(pub, rel));
    if (!file.startsWith(pub)) { res.statusCode = 404; return res.end('Não encontrado'); }
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  } catch (e) { res.statusCode = e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500; res.end(res.statusCode === 404 ? 'Não encontrado' : String(e.message)); }
}).listen(PORT, () => console.log(`SHECARD em http://localhost:${PORT}  (armazenamento: ${process.env.DATABASE_URL ? 'Postgres' : 'arquivo local dev/data.json'})`));
