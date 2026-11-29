import { route } from './_lib/http.js';

export default route({ async GET({ store }) { return { ok: true, stats: await store.stats() }; } });
