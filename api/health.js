import { authRequired } from './_lib/auth.js';
import { route } from './_lib/http.js';
import { getStore } from './_lib/store.js';

export default route({
  async GET() {
    let store = 'indisponível'; let ok = false;
    try { const s = await getStore(); await s.ping(); store = s.kind; ok = true; } catch (e) { store = String(e.message).slice(0, 120); }
    return { ok, store, auth: authRequired(), blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN), baseUrl: process.env.BADGE_BASE_URL || null };
  },
}, { auth: false });
