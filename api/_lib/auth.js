import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'shecard_session';
const MAX_AGE = 60 * 60 * 24 * 30;

export const authRequired = () => Boolean(process.env.SHECARD_PASSWORD);
const secret = () => process.env.SESSION_SECRET || process.env.SHECARD_PASSWORD || 'dev-secret';
const sign = (data) => createHmac('sha256', secret()).update(data).digest('base64url');

export function checkPassword(candidate) {
  const real = Buffer.from(process.env.SHECARD_PASSWORD || '');
  const given = Buffer.from(String(candidate || ''));
  return real.length > 0 && real.length === given.length && timingSafeEqual(real, given);
}

export function createSession(name) {
  const payload = Buffer.from(JSON.stringify({ n: String(name || '').slice(0, 60), exp: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readSession(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  const token = decodeURIComponent(raw.slice(COOKIE.length + 1));
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > Date.now() ? { name: data.n || '' } : null;
  } catch { return null; }
}

export function sessionCookie(token, req) {
  const secure = !/^(localhost|127\.)/.test(String(req.headers.host || '')) ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${token ? MAX_AGE : 0}${secure}`;
}
