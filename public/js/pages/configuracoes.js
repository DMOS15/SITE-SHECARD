import { api } from '../api.js';
import { applyLogo, getLayouts, getSettings, setLayoutsCache, setSettingsCache } from '../data.js';
import { PAGE_PRESETS } from '../layout-model.js';
import { renderBadge } from '../renderer.js';
import { $, confirmDialog, esc, fileToDataUrl, hydrateIcons, initShell, setBusy, toast } from '../ui.js';

let layouts = [];
let fallbackBase = '';
const form = { company: '', logoUrl: '', baseUrl: '', defaultPage: 'a4' };
let defaultId = '';
let dirty = false;

const markDirty = () => { dirty = true; };

function paintLogo() {
  const img = $('#logo-prev');
  img.hidden = !form.logoUrl; $('#logo-empty').hidden = !!form.logoUrl;
  if (form.logoUrl) img.src = form.logoUrl;
}
function paintExample() {
  const base = form.baseUrl || fallbackBase || '';
  $('#c-example').textContent = `${base}${base.endsWith('/') || !base ? '' : '/'}NOME_ARQUIVO.html`;
}
async function paintLayout() {
  const l = layouts.find((x) => x.id === defaultId);
  const canvas = $('#layout-prev');
  if (!l) return;
  try { await renderBadge(canvas, l.config, { name: 'NOME DO COLABORADOR', fileName: '000_EXEMPLO', company: l.company || form.company, data: {}, url: 'https://exemplo.com' }, { scale: 0.5, placeholders: true }); } catch { /* prévia opcional */ }
}

async function save() {
  const btn = $('#save-all');
  setBusy(btn, true, 'Salvando…');
  try {
    const saved = await api.saveSettings({ ...form });
    setSettingsCache(saved);
    const current = layouts.find((l) => l.isDefault);
    if (defaultId && current?.id !== defaultId) {
      await api.setDefaultLayout(defaultId);
      layouts = setLayoutsCache(await api.listLayouts());
    }
    dirty = false;
    toast('Configurações salvas.', 'success');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

async function applyLogoAll() {
  if (!form.logoUrl) { toast('Envie uma logo primeiro.', 'info'); return; }
  if (!(await confirmDialog(`Substituir a logo em ${layouts.length} layout(s)? Cada alteração fica no histórico de versões do layout e pode ser restaurada.`, { title: 'Aplicar logo', confirmText: 'Aplicar' }))) return;
  const btn = $('#logo-apply'); setBusy(btn, true, 'Aplicando…');
  try {
    let n = 0;
    for (const l of layouts) {
      const cfg = JSON.parse(JSON.stringify(l.config));
      const before = JSON.stringify(cfg);
      applyLogo(cfg, form.logoUrl, { overwrite: true });
      if (JSON.stringify(cfg) !== before) { await api.saveLayout({ id: l.id, name: l.name, company: l.company, isDefault: l.isDefault, config: cfg, note: 'Logo padrão aplicada' }); n += 1; }
    }
    layouts = setLayoutsCache(await api.listLayouts());
    await paintLayout();
    toast(n ? `Logo aplicada em ${n} layout(s).` : 'Nenhum layout tem campo de logo para trocar.', n ? 'success' : 'info');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

function bind() {
  $('#c-company').addEventListener('input', (e) => { form.company = e.target.value; markDirty(); });
  $('#c-base').addEventListener('input', (e) => { form.baseUrl = e.target.value.trim(); paintExample(); markDirty(); });
  $('#c-base-reset').addEventListener('click', () => { form.baseUrl = ''; $('#c-base').value = ''; paintExample(); markDirty(); });
  $('#c-page').addEventListener('change', (e) => { form.defaultPage = e.target.value; markDirty(); });
  $('#c-layout').addEventListener('change', (e) => { defaultId = e.target.value; markDirty(); paintLayout(); });
  $('#logo-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const dataUrl = await fileToDataUrl(f, { maxSide: 800, type: 'image/png' });
      form.logoUrl = await api.upload(dataUrl, 'logo');
      paintLogo(); markDirty();
    } catch (ex) { toast(ex.message, 'error'); }
  });
  $('#logo-clear').addEventListener('click', () => { form.logoUrl = ''; paintLogo(); markDirty(); });
  $('#logo-apply').addEventListener('click', applyLogoAll);
  $('#save-all').addEventListener('click', save);
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
}

async function main() {
  hydrateIcons();
  const shell = await initShell('config');
  if (!shell.health) return;
  try {
    const [res, list] = await Promise.all([api.getSettings(), getLayouts()]);
    layouts = list; fallbackBase = res.fallbackBaseUrl || '';
    Object.assign(form, { company: '', logoUrl: '', baseUrl: '', defaultPage: 'a4' }, res.settings);
    defaultId = (layouts.find((l) => l.isDefault) || layouts[0])?.id || '';
    $('#c-company').value = form.company; $('#c-base').value = form.baseUrl; $('#c-base').placeholder = fallbackBase;
    $('#c-layout').innerHTML = layouts.map((l) => `<option value="${l.id}" ${l.id === defaultId ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
    $('#c-page').innerHTML = Object.entries(PAGE_PRESETS).filter(([k]) => k !== 'custom').map(([k, p]) => `<option value="${k}" ${k === form.defaultPage ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
    if (!form.defaultPage) $('#c-page').value = 'a4';
    paintLogo(); paintExample(); bind(); await paintLayout();
  } catch (e) { toast(e.message, 'error', 8000); }
}
main();
