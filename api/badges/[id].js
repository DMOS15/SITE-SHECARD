import { route } from '../_lib/http.js';
import { HttpError, isUuid } from '../_lib/model.js';

export default route({
  async GET({ query, store }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    const badge = await store.getBadge(query.id);
    if (!badge) throw new HttpError(404, 'Crachá não encontrado.');
    return { ok: true, badge, versions: query.versions === '1' ? await store.badgeVersions(query.id) : undefined };
  },
  async POST({ query, body, store, author }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    if (query.action === 'restore') return { ok: true, badge: await store.restoreBadge(query.id, author) };
    if (query.action === 'restore-version') return { ok: true, badge: await store.restoreBadgeVersion(query.id, Number(body.version), author) };
    throw new HttpError(400, 'Ação desconhecida.');
  },
  async DELETE({ query, store, author }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    const n = await store.deleteBadges([query.id], author);
    if (!n) throw new HttpError(404, 'Crachá não encontrado.');
    return { ok: true, deleted: n };
  },
});
