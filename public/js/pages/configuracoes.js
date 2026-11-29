import { api } from '../api.js';
import { applyLogo, getLayouts, setLayoutsCache, setSettingsCache } from '../data.js';
import { PAGE_PRESETS } from '../layout-model.js';
import { renderBadge } from '../renderer.js';
import { $, confirmDialog, esc, fileToDataUrl, hydrateIcons, initShell, setBusy, toast } from '../ui.js';

let layouts = [];
let fallbackBase = '';
const g = { company: '', logoUrl: '', baseUrl: '', idBaseUrl: '', defaultPage: 'a4' }; // padrão geral (layouts novos)
const l = { company: '', logoUrl: '', askCompany: false, idMode: false };
const ID_FALLBACK = 'https://dmos15.github.io/treinamentos-colaboradores/terceiro.html?id=';               // layout selecionado
let scope = '';        // '' = padrão geral; senão id do layout
let defaultId = '';
let dirty = false;

const mark = () => { dirty = true; };
const layoutOf = (id) => layouts.find((x) => x.id === id);
const cur = () => (scope ? l : g);
const logoOf = (cfg) => cfg.layers?.find((x) => x.type === 'image' && /logo/i.test(x.name || ''))?.src || '';

function loadScope() {
  const lay = layoutOf(scope);
  if (lay) Object.assign(l, { company: lay.company || '', logoUrl: logoOf(lay.config), askCompany: !!lay.config.askCompany, idMode: !!lay.config.idMode });
  const on = !!lay;
  $('#company-label').textContent = on ? 'Empresa deste layout' : 'Empresa padrão (layouts novos)';
  $('#company-hint').textContent = on ? 'Só este layout muda. Os outros layouts continuam com a empresa deles.' : 'Usada ao criar layouts novos. Layouts já criados não mudam.';
  $('#id-note').textContent = on ? `Valem somente para o layout "${lay.name}".` : 'Usadas ao criar crachás e layouts novos.';
  $('#logo-hint').textContent = on ? 'Troca a logo somente neste layout.' : 'Entra automaticamente nos layouts novos.';
  $('#scope-note').textContent = on ? 'Empresa, logo e a opção de pedir empresa serão salvas neste layout. Endereço do QR, layout padrão e tamanho de página continuam gerais.' : 'Padrão geral: vale para layouts novos. Escolha um layout para configurar só ele.';
  $('#ask-wrap').hidden = !on; $('#idm-wrap').hidden = !on; $('#c-idm').checked = !!l.idMode; $('#page-wrap').hidden = on; $('#logo-apply').hidden = on;
  $('#c-company').value = cur().company; $('#c-ask').checked = !!l.askCompany;
  paintLogo(); paintLayout();
}

function paintLogo() {
  const url = cur().logoUrl; const img = $('#logo-prev');
  img.hidden = !url; $('#logo-empty').hidden = !!url;
  if (url) img.src = url;
}
function paintExample() {
  const base = g.baseUrl || fallbackBase || '';
  $('#c-idexample').textContent = `${g.idBaseUrl || ID_FALLBACK}T-002`;
  $('#c-example').textContent = `${base}${base.endsWith('/') || !base ? '' : '/'}NOME_ARQUIVO.html`;
}
async function paintLayout() {
  const lay = layoutOf(scope || defaultId);
  if (!lay) return;
  let cfg = lay.config; let company = lay.company;
  if (scope) { cfg = applyLogo(JSON.parse(JSON.stringify(lay.config)), l.logoUrl, { overwrite: true }); company = l.company; }
  try { await renderBadge($('#layout-prev'), cfg, { name: 'NOME DO COLABORADOR', fileName: '000_EXEMPLO', company: (scope && l.askCompany ? 'EMPRESA DO TERCEIRO' : company) || g.company, data: {}, url: 'https://exemplo.com' }, { scale: 0.5, placeholders: true }); } catch { /* prévia opcional */ }
}

async function save() {
  const btn = $('#save-all'); setBusy(btn, true, 'Salvando…');
  try {
    const saved = await api.saveSettings({ ...g });
    setSettingsCache(saved);
    const lay = layoutOf(scope);
    if (lay) {
      const cfg = JSON.parse(JSON.stringify(lay.config));
      applyLogo(cfg, l.logoUrl, { overwrite: true });
      if (!l.logoUrl) cfg.layers.forEach((x) => { if (x.type === 'image' && /logo/i.test(x.name || '')) x.src = ''; });
      cfg.askCompany = !!l.askCompany; cfg.idMode = !!l.idMode;
      await api.saveLayout({ id: lay.id, name: lay.name, company: l.company.trim(), isDefault: lay.isDefault, config: cfg, note: 'Configurações do layout' });
    }
    if (defaultId && !layouts.find((x) => x.isDefault && x.id === defaultId)) await api.setDefaultLayout(defaultId);
    layouts = setLayoutsCache(await api.listLayouts());
    dirty = false; loadScope();
    toast(lay ? `Configurações salvas no layout "${lay.name}".` : 'Configurações gerais salvas.', 'success');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

async function applyLogoAll() {
  if (!g.logoUrl) { toast('Envie uma logo primeiro.', 'info'); return; }
  if (!(await confirmDialog(`Substituir a logo em ${layouts.length} layout(s)? Cada alteração fica no histórico de versões do layout e pode ser restaurada.`, { title: 'Aplicar logo', confirmText: 'Aplicar' }))) return;
  const btn = $('#logo-apply'); setBusy(btn, true, 'Aplicando…');
  try {
    let n = 0;
    for (const x of layouts) {
      const cfg = JSON.parse(JSON.stringify(x.config)); const before = JSON.stringify(cfg);
      applyLogo(cfg, g.logoUrl, { overwrite: true });
      if (JSON.stringify(cfg) !== before) { await api.saveLayout({ id: x.id, name: x.name, company: x.company, isDefault: x.isDefault, config: cfg, note: 'Logo padrão aplicada' }); n += 1; }
    }
    layouts = setLayoutsCache(await api.listLayouts()); paintLayout();
    toast(n ? `Logo aplicada em ${n} layout(s).` : 'Nenhum layout tem campo de logo para trocar.', n ? 'success' : 'info');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

function bind() {
  $('#c-scope').addEventListener('change', async (e) => {
    if (dirty && !(await confirmDialog('Há alterações não salvas. Descartar e trocar de seleção?', { title: 'Alterações pendentes', confirmText: 'Descartar' }))) { e.target.value = scope; return; }
    dirty = false; scope = e.target.value; loadScope();
  });
  $('#c-company').addEventListener('input', (e) => { cur().company = e.target.value; mark(); });
  $('#c-ask').addEventListener('change', (e) => { l.askCompany = e.target.checked; mark(); paintLayout(); });
  $('#c-idm').addEventListener('change', (e) => { l.idMode = e.target.checked; mark(); });
  $('#c-idbase').addEventListener('input', (e) => { g.idBaseUrl = e.target.value.trim(); paintExample(); mark(); });
  $('#c-base').addEventListener('input', (e) => { g.baseUrl = e.target.value.trim(); paintExample(); mark(); });
  $('#c-base-reset').addEventListener('click', () => { g.baseUrl = ''; g.idBaseUrl = ''; $('#c-base').value = ''; $('#c-idbase').value = ''; paintExample(); mark(); });
  $('#c-page').addEventListener('change', (e) => { g.defaultPage = e.target.value; mark(); });
  $('#c-layout').addEventListener('change', (e) => { defaultId = e.target.value; mark(); if (!scope) paintLayout(); });
  $('#logo-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const dataUrl = await fileToDataUrl(f, { maxSide: 800, type: 'image/png' }); cur().logoUrl = await api.upload(dataUrl, 'logo'); paintLogo(); paintLayout(); mark(); }
    catch (ex) { toast(ex.message, 'error'); }
  });
  $('#logo-clear').addEventListener('click', () => { cur().logoUrl = ''; paintLogo(); paintLayout(); mark(); });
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
    Object.assign(g, { company: '', logoUrl: '', baseUrl: '', idBaseUrl: '', defaultPage: 'a4' }, res.settings);
    if (!PAGE_PRESETS[g.defaultPage]) g.defaultPage = 'a4';
    defaultId = (layouts.find((x) => x.isDefault) || layouts[0])?.id || '';
    $('#c-scope').innerHTML = `<option value="">Padrão geral (layouts novos)</option>${layouts.map((x) => `<option value="${x.id}">${esc(x.name)}${x.company ? ` — ${esc(x.company)}` : ''}</option>`).join('')}`;
    $('#c-base').value = g.baseUrl; $('#c-idbase').value = g.idBaseUrl; $('#c-idbase').placeholder = ID_FALLBACK; $('#c-base').placeholder = fallbackBase;
    $('#c-layout').innerHTML = layouts.map((x) => `<option value="${x.id}" ${x.id === defaultId ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    $('#c-page').innerHTML = Object.entries(PAGE_PRESETS).filter(([k]) => k !== 'custom').map(([k, p]) => `<option value="${k}" ${k === g.defaultPage ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
    paintExample(); bind(); loadScope();
  } catch (e) { toast(e.message, 'error', 8000); }
}
main();
