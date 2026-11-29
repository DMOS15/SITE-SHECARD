import { route } from '../_lib/http.js';
import { HttpError, isUuid } from '../_lib/model.js';

export default route({
  async GET({ query, store }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    const layout = await store.getLayout(query.id);
    if (!layout) throw new HttpError(404, 'Layout não encontrado.');
    return { ok: true, layout, versions: query.versions === '1' ? await store.layoutVersions(query.id) : undefined };
  },
  async POST({ query, body, store, author }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    if (query.action === 'default') { await store.setDefaultLayout(query.id); return { ok: true, layouts: await store.listLayouts() }; }
    if (query.action === 'restore-version') { const layout = await store.restoreLayoutVersion(query.id, Number(body.version), author); return { ok: true, layout, layouts: await store.listLayouts() }; }
    throw new HttpError(400, 'Ação desconhecida.');
  },
  async DELETE({ query, store }) {
    if (!isUuid(query.id)) throw new HttpError(400, 'Identificador inválido.');
    await store.deleteLayout(query.id);
    return { ok: true, layouts: await store.listLayouts() };
  },
});
