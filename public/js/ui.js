// Componentes compartilhados: cabeçalho, tema, ícones, avisos, diálogos e utilitários.
import { api, getUser, onLoginRequired, setUser } from './api.js';

const ICONS = {
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.5 1.7-2.2 3-2.2s2.4.7 3 2.2M15 10h3M15 13.5h3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  editor: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  printer: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2"/><rect x="6" y="14" width="12" height="7"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h3M20 17v4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9Z"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  zoomin: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
  zoomout: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
  clone: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  alignleft: '<path d="M4 6h16M4 12h10M4 18h14"/>',
  aligncenter: '<path d="M4 6h16M7 12h10M5 18h14"/>',
  alignright: '<path d="M4 6h16M10 12h10M6 18h14"/>',
  spinner: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.01"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  flip: '<path d="M12 3v18M8 7 3 12l5 5zM16 7l5 5-5 5z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  page: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
  'al-l': '<path d="M4 3v18"/><rect x="8" y="6" width="12" height="4" rx="1"/><rect x="8" y="14" width="7" height="4" rx="1"/>',
  'al-c': '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  'al-r': '<path d="M20 3v18"/><rect x="4" y="6" width="12" height="4" rx="1"/><rect x="9" y="14" width="7" height="4" rx="1"/>',
  'al-t': '<path d="M3 4h18"/><rect x="6" y="8" width="4" height="12" rx="1"/><rect x="14" y="8" width="4" height="7" rx="1"/>',
  'al-m': '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
  'al-b': '<path d="M3 20h18"/><rect x="6" y="4" width="4" height="12" rx="1"/><rect x="14" y="9" width="4" height="7" rx="1"/>',
  'dist-h': '<path d="M4 3v18M20 3v18"/><rect x="9" y="7" width="6" height="10" rx="1"/>',
  'dist-v': '<path d="M3 4h18M3 20h18"/><rect x="7" y="9" width="10" height="6" rx="1"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};

export const icon = (name, size = 18) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—');
export const fmtNumber = (n) => Number(n || 0).toLocaleString('pt-BR');

export function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach((el) => { if (!el.dataset.iconDone) { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, Number(el.dataset.iconSize) || 18)); el.dataset.iconDone = '1'; } });
}

const scripts = new Map();
export function loadScript(src, ready = () => true) {
  if (ready()) return Promise.resolve();
  if (scripts.has(src)) return scripts.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => resolve(); s.onerror = () => { scripts.delete(src); reject(new Error('Não foi possível carregar uma biblioteca externa. Verifique a internet.')); };
    document.head.appendChild(s);
  });
  scripts.set(src, p);
  return p;
}
export const loadQr = () => loadScript('https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js', () => window.QRCode);

// ---------- tema ----------
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('shecard_theme', theme); } catch { /* sem storage */ }
  document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}
export function initTheme() {
  let saved = null; try { saved = localStorage.getItem('shecard_theme'); } catch { /* ok */ }
  document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
initTheme();

// ---------- avisos ----------
let toastHost;
export function toast(message, type = 'info', ms = 4200) {
  toastHost ||= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toasts', role: 'status', ariaLive: 'polite' }));
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `${icon(type === 'success' ? 'check' : type === 'error' ? 'alert' : 'clock', 18)}<span>${esc(message)}</span>`;
  toastHost.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 250); }, ms);
  return el;
}

export function confirmDialog(message, { title = 'Confirmar', confirmText = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'modal modal-sm';
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(message).replace(/\n/g, '<br>')}</p><div class="modal-actions"><button class="btn" value="no">Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="yes" autofocus>${esc(confirmText)}</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    d.showModal();
  });
}

export function promptDialog(label, { title = 'Informe', value = '', confirmText = 'Salvar' } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'modal modal-sm';
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><label class="field"><span>${esc(label)}</span><input name="v" value="${esc(value)}" required autofocus></label><div class="modal-actions"><button class="btn" value="no" formnovalidate>Cancelar</button><button class="btn btn-primary" value="yes">${esc(confirmText)}</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes' ? d.querySelector('input').value.trim() : null); d.remove(); });
    d.showModal();
  });
}

// ---------- login ----------
let loginPromise = null;
function showLogin() {
  if (loginPromise) return loginPromise;
  loginPromise = new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'modal modal-login';
    d.innerHTML = `<form id="login-form"><div class="login-mark">S</div><h2>Entrar no SHECARD</h2><p>Acesso restrito à equipe de SSMA.</p>
      <label class="field"><span>Seu nome</span><input name="name" autocomplete="name" placeholder="Ex.: Maria Souza" value="${esc(getUser())}" required></label>
      <label class="field"><span>Senha da equipe</span><input name="password" type="password" autocomplete="current-password" required autofocus></label>
      <p class="form-error" hidden></p><button class="btn btn-primary btn-block" type="submit">Entrar</button></form>`;
    d.addEventListener('cancel', (e) => e.preventDefault());
    document.body.appendChild(d);
    const form = d.querySelector('form'); const err = d.querySelector('.form-error');
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const btn = form.querySelector('button'); btn.disabled = true;
      try { setUser(form.name.value.trim()); await api.login(form.password.value, form.name.value.trim()); d.close(); d.remove(); loginPromise = null; resolve(); }
      catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; form.password.select(); }
    });
    d.showModal();
  });
  return loginPromise;
}
onLoginRequired(showLogin);

// ---------- cabeçalho ----------
const NAV = [
  { href: '/', id: 'gerar', label: 'Gerar crachá', icon: 'card' },
  { href: '/historico', id: 'historico', label: 'Histórico', icon: 'history' },
  { href: '/editor', id: 'editor', label: 'Editor de layout', icon: 'editor' },
  { href: '/configuracoes', id: 'config', label: 'Configurações', icon: 'layout' },
];

export async function initShell(active) {
  const header = document.getElementById('app-header');
  header.className = 'topbar';
  header.innerHTML = `<a class="brand" href="/"><span class="brand-mark">S</span><span class="brand-name">SHE<b>CARD</b></span></a>
    <nav class="nav" aria-label="Principal">${NAV.map((n) => `<a href="${n.href}" class="${n.id === active ? 'active' : ''}" ${n.id === active ? 'aria-current="page"' : ''}>${icon(n.icon, 17)}<span>${n.label}</span></a>`).join('')}</nav>
    <div class="topbar-end"><span class="pill" id="conn-pill" title="Conexão com o servidor"><i class="dot"></i><span>Conectando…</span></span>
    <span class="user-chip" id="user-chip" hidden>${icon('user', 16)}<span></span><button class="icon-btn" id="logout-btn" title="Sair" aria-label="Sair">${icon('logout', 16)}</button></span>
    <button class="icon-btn theme-btn" id="theme-btn" aria-label="Alternar tema"></button></div>`;
  const themeBtn = $('#theme-btn');
  const paintTheme = () => { themeBtn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 18); };
  paintTheme();
  themeBtn.addEventListener('click', () => { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); paintTheme(); });

  const pill = $('#conn-pill');
  try {
    const [health, session] = await Promise.all([api.health(), api.session()]);
    if (session.authRequired && !session.authenticated) { await showLogin(); }
    const s2 = session.authRequired ? await api.session() : session;
    const name = s2.user || getUser();
    if (name) { setUser(name); }
    if (session.authRequired) {
      const chip = $('#user-chip'); chip.hidden = false; $('span', chip).textContent = name || 'Equipe';
      $('#logout-btn').addEventListener('click', async () => { await api.logout(); location.reload(); });
    } else if (!getUser()) {
      const n = await promptDialog('Seu nome (aparece no histórico de alterações)', { title: 'Bem-vindo ao SHECARD', confirmText: 'Continuar' });
      setUser(n || 'Equipe');
    }
    pill.className = 'pill pill-ok';
    $('span', pill).textContent = health.store === 'postgres' ? 'Online' : health.store === 'memory' ? 'Modo local (teste)' : 'Online';
    if (!health.auth) pill.title = 'Atenção: o site está sem senha (defina SHECARD_PASSWORD).';
    return { health, session };
  } catch (e) {
    pill.className = 'pill pill-err'; $('span', pill).textContent = 'Sem conexão';
    toast(e.message, 'error', 7000);
    return { health: null, session: null };
  }
}

// ---------- imagens ----------
export function fileToDataUrl(file, { maxSide = 900, quality = 0.86, type = 'image/jpeg' } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return reject(new Error('Use uma imagem JPG, PNG ou WebP.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const s = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const ctx = c.getContext('2d');
        if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function downloadBlob(blob, filename) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function setBusy(button, busy, text) {
  if (!button) return;
  if (busy) { button.dataset.label = button.innerHTML; button.disabled = true; button.innerHTML = `${icon('spinner', 16).replace('class="ico"', 'class="ico spin"')}<span>${esc(text || 'Aguarde…')}</span>`; }
  else { button.disabled = false; if (button.dataset.label) button.innerHTML = button.dataset.label; }
}
