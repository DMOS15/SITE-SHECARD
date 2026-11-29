import { route } from '../_lib/http.js';
import { normalizeLayout } from '../_lib/model.js';

export default route({
  async GET({ store }) { return { ok: true, layouts: await store.listLayouts() }; },
  async POST({ body, store, author }) {
    const layout = await store.saveLayout(normalizeLayout(body), author);
    return { ok: true, layout, layouts: await store.listLayouts() };
  },
});
