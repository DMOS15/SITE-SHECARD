import { route } from '../_lib/http.js';
import { HttpError, isUuid, normalizeBadge } from '../_lib/model.js';

const ids = (list) => (Array.isArray(list) ? list.filter(isUuid) : []);

export default route({
  async GET({ query, store }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const result = await store.listBadges({ q: String(query.q || ''), page, limit, trash: query.trash === '1', layoutId: isUuid(query.layoutId) ? query.layoutId : '', printed: ['yes', 'no'].includes(query.printed) ? query.printed : '' });
    return { ok: true, ...result, page, limit };
  },
  async POST({ query, body, store, author }) {
    if (query.action === 'delete') {
      const list = ids(body.ids);
      if (!list.length) throw new HttpError(400, 'Nenhum crachá informado.');
      return { ok: true, deleted: await store.deleteBadges(list, author) };
    }
    if (query.action === 'event') {
      const type = body.type === 'print' ? 'print' : 'pdf';
      await store.logEvent(ids(body.ids), type, author);
      return { ok: true };
    }
    const raw = Array.isArray(body.records) ? body.records : [body];
    if (!raw.length) throw new HttpError(400, 'Nenhum registro enviado.');
    if (raw.length > 500) throw new HttpError(413, 'Envie no máximo 500 registros por vez.');
    const errors = []; const seen = new Map();
    raw.forEach((item, index) => {
      try { const b = normalizeBadge(item); seen.set(b.fileName.toLowerCase(), b); } catch (e) { errors.push({ index, error: e.message }); }
    });
    if (!seen.size) throw new HttpError(400, errors[0]?.error || 'Registros inválidos.');
    const result = await store.upsertBadges([...seen.values()], author);
    return { ok: true, ...result, errors };
  },
});
