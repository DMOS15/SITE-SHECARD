import { authRequired, checkPassword, createSession, readSession, sessionCookie } from './_lib/auth.js';
import { route } from './_lib/http.js';
import { HttpError } from './_lib/model.js';

export default route({
  async GET({ req }) {
    const s = readSession(req);
    return { ok: true, authRequired: authRequired(), authenticated: !authRequired() || Boolean(s), user: s?.name || '' };
  },
  async POST({ req, res, body }) {
    if (!authRequired()) return { ok: true, authRequired: false, authenticated: true, user: String(body.name || '').slice(0, 60) };
    if (!checkPassword(body.password)) { await new Promise((r) => setTimeout(r, 600)); throw new HttpError(401, 'Senha incorreta.'); }
    res.setHeader('Set-Cookie', sessionCookie(createSession(body.name), req));
    return { ok: true, authRequired: true, authenticated: true, user: String(body.name || '').slice(0, 60) };
  },
  async DELETE({ req, res }) {
    res.setHeader('Set-Cookie', sessionCookie('', req));
    return { ok: true };
  },
}, { auth: false });
