// Cliente da API SHECARD (Vercel). Todas as chamadas passam por aqui.
let loginHandler = null;
export const onLoginRequired = (fn) => { loginHandler = fn; };
export const getUser = () => localStorage.getItem('shecard_user') || '';
export const setUser = (name) => localStorage.setItem('shecard_user', name || '');

async function request(path, { method = 'GET', body, query, retry = true } = {}) {
  const url = new URL(path, location.origin);
  Object.entries(query || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v); });
  const headers = { 'x-shecard-user': encodeURIComponent(getUser()) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch(url, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Sem conexão com o servidor. Verifique a internet e tente novamente.'); }
  let data = null;
  try { data = await res.json(); } catch { /* resposta vazia */ }
  if (res.status === 401 && retry && loginHandler) { await loginHandler(); return request(path, { method, body, query, retry: false }); }
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `Erro ${res.status} na API.`);
  return data;
}

export const api = {
  health: () => request('/api/health'),
  session: () => request('/api/auth'),
  login: (password, name) => request('/api/auth', { method: 'POST', body: { password, name }, retry: false }),
  logout: () => request('/api/auth', { method: 'DELETE' }),
  stats: () => request('/api/stats').then((r) => r.stats),

  listBadges: (query = {}) => request('/api/badges', { query }),
  saveBadges: (records) => request('/api/badges', { method: 'POST', body: { records } }),
  deleteBadges: (ids) => request('/api/badges', { method: 'POST', query: { action: 'delete' }, body: { ids } }),
  logEvent: (ids, type) => request('/api/badges', { method: 'POST', query: { action: 'event' }, body: { ids, type } }).catch(() => null),
  getBadge: (id, versions = false) => request(`/api/badges/${id}`, { query: { versions: versions ? 1 : '' } }),
  restoreBadge: (id) => request(`/api/badges/${id}`, { method: 'POST', query: { action: 'restore' }, body: {} }),
  restoreBadgeVersion: (id, version) => request(`/api/badges/${id}`, { method: 'POST', query: { action: 'restore-version' }, body: { version } }),

  listLayouts: () => request('/api/layouts').then((r) => r.layouts),
  saveLayout: (layout) => request('/api/layouts', { method: 'POST', body: layout }),
  deleteLayout: (id) => request(`/api/layouts/${id}`, { method: 'DELETE' }),
  setDefaultLayout: (id) => request(`/api/layouts/${id}`, { method: 'POST', query: { action: 'default' }, body: {} }),
  layoutVersions: (id) => request(`/api/layouts/${id}`, { query: { versions: 1 } }).then((r) => r.versions),
  restoreLayoutVersion: (id, version) => request(`/api/layouts/${id}`, { method: 'POST', query: { action: 'restore-version' }, body: { version } }),

  getSettings: () => request('/api/settings'),
  saveSettings: (settings) => request('/api/settings', { method: 'POST', body: settings }).then((r) => r.settings),

  upload: (dataUrl, kind = 'photo') => request('/api/upload', { method: 'POST', body: { dataUrl, kind } }).then((r) => r.url),
};
