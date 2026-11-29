import { authRequired, readSession } from './auth.js';
import { HttpError } from './model.js';
import { getStore } from './store.js';

/**
 * Envolve um handler: resolve método, autenticação, JSON e erros.
 * routes = { GET: fn, POST: fn, ... } e cada fn recebe ({ req, res, query, body, store, author }).
 */
export function route(routes, { auth = true } = {}) {
  return async function handler(req, res) {
    try {
      const fn = routes[req.method];
      if (!fn) { res.setHeader('Allow', Object.keys(routes).join(', ')); throw new HttpError(405, 'Método não permitido.'); }
      const url = new URL(req.url, 'http://x');
      const query = { ...Object.fromEntries(url.searchParams), ...(req.query || {}) };
      let user = '';
      if (auth) {
        const session = readSession(req);
        if (authRequired() && !session) throw new HttpError(401, 'Sessão expirada. Entre novamente.');
        user = session?.name || '';
      }
      if (!user) user = String(req.headers['x-shecard-user'] || '').slice(0, 60);
      let body = req.body;
      if (req.method !== 'GET' && req.method !== 'DELETE' && req.method !== 'HEAD') {
        const type = String(req.headers['content-type'] || '');
        if (!type.includes('application/json')) throw new HttpError(415, 'Envie o corpo como application/json.');
        if (typeof body === 'string') { try { body = JSON.parse(body); } catch { throw new HttpError(400, 'JSON inválido.'); } }
      }
      const out = await fn({ req, res, query, body: body || {}, store: await getStore(), author: decodeURIComponent(user) });
      if (out !== undefined && !res.writableEnded) json(res, 200, out);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error('[api]', error);
      if (!res.writableEnded) json(res, status, { ok: false, error: status === 500 ? 'Erro interno do servidor.' : error.message, ...(status === 500 && process.env.NODE_ENV !== 'production' ? { detail: String(error.message) } : {}) });
    }
  };
}

export function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}
