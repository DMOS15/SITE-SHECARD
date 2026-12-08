import { api } from '../api.js';
import { getLayouts, getSettings, defaultLayout, lastLayoutId, rememberLayout, setLayoutsCache, withCompany } from '../data.js';
import { BUILTIN_FIELDS, PAGE_PRESETS, fieldLabel, formFields, hasPhoto, toIsoDate } from '../layout-model.js';
import { renderBadge } from '../renderer.js';
import { downloadPdf, printPdf, versoAtivo, setVersoAtivo } from '../pdf.js';
import { $, debounce, esc, fileToDataUrl, fmtDateTime, fmtNumber, hydrateIcons, initShell, loadQr, setBusy, toast } from '../ui.js';

const BASE_URL_FALLBACK = 'https://dmos15.github.io/treinamentos-colaboradores/colaboradores/';
let baseUrl = BASE_URL_FALLBACK;
let settingsCompany = '';
let layouts = [];
let layout = null;
const state = { id: null, name: '', company: '', fileName: '', data: {}, photoUrl: '', createdAt: null };
let dirty = false;
let saving = null;

const ID_URL_FALLBACK = 'https://dmos15.github.io/treinamentos-colaboradores/terceiro.html?id=';
let idBaseUrl = ID_URL_FALLBACK;
const idMode = () => !!layout?.config?.idMode;
const badgeUrl = (file) => (idMode()
  ? `${idBaseUrl}${file ? encodeURIComponent(file) : '[ID]'}`
  : `${baseUrl}${file ? encodeURIComponent(file) : '[NOME_ARQUIVO]'}.html`);
const keyLabel = () => (idMode() ? 'ID' : 'NOME_ARQUIVO');
const SAMPLE = { name: 'NOME DO COLABORADOR', fileName: '000_EXEMPLO' };

function currentBadge({ forPreview = false } = {}) {
  const sample = forPreview && !state.name ? SAMPLE.name : state.name;
  const file = forPreview && !state.fileName ? SAMPLE.fileName : state.fileName;
  const company = layout?.config?.askCompany ? (state.company || (forPreview ? 'NOME DA EMPRESA' : '')) : '';
  return withCompany({ id: state.id || 'preview', name: sample, company, fileName: file, data: state.data, photoUrl: state.photoUrl, url: badgeUrl(file), createdAt: state.createdAt }, layout);
}

const paint = debounce(async () => {
  if (!layout) return;
  const canvas = $('#preview');
  const config = layout.config;
  await renderBadge(canvas, config, currentBadge({ forPreview: true }), { scale: 2.2, placeholders: true });
  $('#prev-page').textContent = (PAGE_PRESETS[config.page.preset]?.label || 'Personalizado').split(' (')[0];
  $('#prev-meta').textContent = `Layout: ${layout.name}`;
}, 60);

const asksCompany = () => !!layout?.config?.askCompany;
const badgeCompany = () => (asksCompany() ? state.company.trim() : (layout.company || settingsCompany));

function renderDynamicFields() {
  $('#file-label').textContent = keyLabel(); $('#f-file').placeholder = idMode() ? 'Ex.: T-002' : 'Digite ou busque um colaborador já cadastrado';
  $('#file-hint').textContent = idMode() ? 'ID do terceiro, usado no endereço do QR Code.' : 'Identificador usado no endereço do QR Code.';
  $('#qr-url').textContent = badgeUrl(state.fileName);
  $('#company-wrap').hidden = !asksCompany(); $('#f-company').value = state.company;
  const extras = formFields(layout.config);
  $('#dynamic-fields').innerHTML = extras.map((f) => `<label class="field"><span>${esc(f.label)}</span><input data-key="${f.key}" type="${f.type === 'date' ? 'date' : 'text'}" value="${esc(state.data[f.key] || '')}" ${f.key === 'validade' ? 'required' : ''}></label>`).join('');
  document.querySelectorAll('#dynamic-fields input').forEach((input) => input.addEventListener('input', () => { state.data[input.dataset.key] = input.value; dirty = true; paint(); }));
  const showPhoto = hasPhoto(layout.config);
  $('#photo-wrap').hidden = !showPhoto;
  updatePhotoUi();
}

function updatePhotoUi() {
  const hint = $('#photo-hint');
  hint.innerHTML = state.photoUrl ? `<img src="${esc(state.photoUrl)}" alt="Foto atual"><br><small>Clique para trocar</small>` : '<strong>Escolher ou arrastar imagem</strong><br><small>JPG, PNG ou WebP · enquadramento automático</small>';
  $('#photo-remove').hidden = !state.photoUrl;
}

function syncForm() {
  $('#f-file').value = state.fileName; $('#f-name').value = state.name;
  $('#qr-url').textContent = badgeUrl(state.fileName);
  $('#editing-note').textContent = state.id ? 'Editando um crachá existente (uma nova versão será registrada)' : 'Novo cadastro';
}

function setSaveLabel() { $('#save-btn').innerHTML = `<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>${state.id ? 'Salvar alterações' : 'Salvar crachá'}`; }

function selectLayout(id) {
  layout = layouts.find((l) => l.id === id) || defaultLayout(layouts);
  $('#layout-select').value = layout.id; rememberLayout(layout.id);
  renderDynamicFields(); paint();
}

function loadBadge(b) {
  Object.assign(state, { id: b.id, name: b.name, company: b.company || '', fileName: b.fileName, data: { ...(b.data || {}) }, photoUrl: b.photoUrl || '', createdAt: b.createdAt });
  if (b.layoutId && layouts.some((l) => l.id === b.layoutId)) selectLayout(b.layoutId);
  syncForm(); setSaveLabel(); renderDynamicFields(); paint(); dirty = false;
}

function resetForm() {
  Object.assign(state, { id: null, name: '', company: '', fileName: '', data: {}, photoUrl: '', createdAt: null });
  $('#form-error').hidden = true; syncForm(); setSaveLabel(); renderDynamicFields(); paint(); dirty = false;
  history.replaceState(null, '', '/');
}

function validate() {
  const errors = [];
  if (!state.fileName.trim()) errors.push(`Informe o ${keyLabel()}.`);
  else if (/[\\/:*?"<>|#%]/.test(state.fileName)) errors.push(keyLabel() + ' não pode conter \\ / : * ? " < > | # %');
  if (!state.name.trim()) errors.push('Informe o nome do colaborador.');
  if (asksCompany() && !state.company.trim()) errors.push('Informe a empresa.');
  if (hasPhoto(layout.config) && !state.photoUrl) errors.push('Este layout exige a foto do colaborador.');
  for (const f of formFields(layout.config)) if (f.key === 'validade' && !state.data.validade) errors.push('Informe a validade (ASO).');
  const box = $('#form-error'); box.hidden = !errors.length; box.textContent = errors.join(' ');
  return !errors.length;
}

async function save({ silent = false } = {}) {
  if (!validate()) throw new Error('Corrija os campos destacados.');
  if (saving) return saving;
  saving = (async () => {
    const record = { id: state.id || undefined, name: state.name.trim(), fileName: state.fileName.trim(), company: badgeCompany(), data: state.data, photoUrl: state.photoUrl, url: badgeUrl(state.fileName.trim()), layoutId: layout.id, layoutName: layout.name };
    const res = await api.saveBadges([record]);
    const saved = res.items[0];
    Object.assign(state, { id: saved.id, createdAt: saved.createdAt }); dirty = false; setSaveLabel(); syncForm();
    if (!silent) toast(res.updated ? 'Crachá atualizado — a versão anterior ficou no histórico.' : 'Crachá salvo.', 'success');
    loadStats(); loadRecent();
    return saved;
  })().finally(() => { saving = null; });
  return saving;
}

async function exportBadge(kind) {
  const btn = kind === 'print' ? $('#print-btn') : $('#pdf-btn');
  setBusy(btn, true, kind === 'print' ? 'Preparando…' : 'Gerando PDF…');
  try {
    const saved = dirty || !state.id ? await save({ silent: true }) : { id: state.id };
    const items = [{ badge: currentBadge(), config: layout.config }];
    if (kind === 'print') await printPdf(items); else await downloadPdf(items, `Cracha_${state.fileName}.pdf`);
    api.logEvent([saved.id], kind === 'print' ? 'print' : 'pdf'); loadStats();
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

// ---------- combobox NOME_ARQUIVO ----------
let comboItems = []; let comboIdx = -1;
const searchExisting = debounce(async (term) => {
  try { comboItems = (await api.listBadges({ q: term, limit: 8 })).items; } catch { comboItems = []; }
  renderCombo();
}, 180);
function renderCombo() {
  const list = $('#combo-list');
  list.hidden = !comboItems.length; $('#f-file').setAttribute('aria-expanded', String(!!comboItems.length));
  list.innerHTML = comboItems.map((b, i) => `<button type="button" class="combo-item ${i === comboIdx ? 'hl' : ''}" role="option" data-i="${i}"><strong>${esc(b.fileName)}</strong><small>${esc(b.name)}</small></button>`).join('');
}
function closeCombo() { comboItems = []; comboIdx = -1; renderCombo(); }

// ---------- estatísticas e recentes ----------
async function loadStats() {
  try {
    const s = await api.stats();
    $('#st-total').textContent = fmtNumber(s.total); $('#st-month').textContent = fmtNumber(s.thisMonth);
    $('#st-pdf').textContent = fmtNumber(s.pdfThisMonth); $('#st-last').textContent = s.lastActivity ? fmtDateTime(s.lastActivity) : 'Sem registros';
  } catch { /* estatística é opcional */ }
}
async function loadRecent() {
  try {
    const { items } = await api.listBadges({ limit: 6 });
    $('#recent').innerHTML = items.length ? items.map((b) => `<a href="/?badge=${b.id}"><span class="avatar">${esc((b.name || '?')[0])}</span><span class="grow"><strong>${esc(b.name)}</strong><br><small class="muted">${esc(b.fileName)} · ${fmtDateTime(b.updatedAt)}</small></span></a>`).join('') : '<div class="empty grow" style="grid-column:1/-1"><strong>Nenhum crachá ainda</strong><span>Salve o primeiro colaborador para vê-lo aqui.</span></div>';
  } catch (e) { $('#recent').innerHTML = `<div class="empty" style="grid-column:1/-1"><span>${esc(e.message)}</span></div>`; }
}

// ---------- importação em massa ----------
const bulk = { cols: [] };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const ALIASES = { nome: ['nome', 'nomecolaborador', 'colaborador'], arquivo: ['nomearquivo', 'arquivo', 'matricula', 'chapa', 'id'], validade: ['validade', 'validadeaso', 'aso', 'vencimento'], funcao: ['funcao', 'cargo'], setor: ['setor', 'area'] };

function bulkColumns() { return [{ key: 'nome', label: 'Nome' }, { key: 'arquivo', label: keyLabel() }, ...(asksCompany() ? [{ key: 'empresa', label: 'Empresa' }] : []), ...formFields(layout.config).map((f) => ({ key: f.key, label: f.label }))]; }
function addBulkRow(values = {}) {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td class="n"></td>${bulk.cols.map((c) => `<td><input data-k="${c.key}" value="${esc(values[c.key] || '')}" placeholder="${esc(c.label)}"></td>`).join('')}<td class="n"><button class="icon-btn sm" type="button" aria-label="Remover linha">×</button></td>`;
  tr.querySelector('button').onclick = () => { tr.remove(); renumber(); };
  tr.querySelectorAll('input').forEach((i) => i.addEventListener('input', countBulk));
  tr.querySelector('input').addEventListener('paste', (e) => { const t = e.clipboardData.getData('text'); if (t.includes('\t') || t.includes('\n')) { e.preventDefault(); fillFromPaste(t); } });
  $('#bulk-body').appendChild(tr); renumber();
}
function renumber() { [...$('#bulk-body').children].forEach((tr, i) => { tr.querySelector('.n').textContent = i + 1; }); countBulk(); }
function bulkRows() { return [...$('#bulk-body').children].map((tr) => Object.fromEntries([...tr.querySelectorAll('input')].map((i) => [i.dataset.k, i.value.trim()]))).filter((r) => Object.values(r).some(Boolean)); }
function countBulk() { $('#bulk-count').textContent = `${bulkRows().length} linha(s) preenchida(s)`; }
function fillFromPaste(text) {
  const rows = text.split(/\r?\n/).map((l) => l.split('\t')).filter((r) => r.some((c) => c.trim()));
  if (!rows.length) return;
  let map = bulk.cols.map((_, i) => i);
  const header = rows[0].map(norm);
  const found = bulk.cols.map((c) => header.findIndex((h) => (ALIASES[c.key] || [norm(c.label)]).includes(h) || h === norm(c.label)));
  let body = rows;
  if (found.filter((i) => i >= 0).length >= 2) { map = found; body = rows.slice(1); }
  $('#bulk-body').innerHTML = '';
  for (const r of body) {
    const values = {}; bulk.cols.forEach((c, i) => { values[c.key] = (r[map[i]] ?? '').trim(); });
    if (map === found || !values.arquivo || !values.nome) { /* mapeado por cabeçalho: mantém */ }
    if (map !== found) { // posição: detecta se as duas primeiras colunas estão invertidas
      const looksFile = (v) => v && !/\s/.test(v) && (/\d/.test(v) || v.includes('_'));
      if (looksFile(values.nome) && !looksFile(values.arquivo)) [values.nome, values.arquivo] = [values.arquivo, values.nome];
    }
    addBulkRow(values);
  }
  addBulkRow();
}
function openBulk() {
  bulk.cols = bulkColumns();
  $('#bulk-head').innerHTML = `<tr><th class="n">#</th>${bulk.cols.map((c) => `<th>${esc(c.label)}${['nome', 'arquivo', 'empresa'].includes(c.key) ? ' *' : ''}</th>`).join('')}<th></th></tr>`;
  $('#bulk-help').textContent = `Copie as colunas do Excel (com ou sem cabeçalho) e cole na primeira célula. Colunas: ${bulk.cols.map((c) => c.label).join(' · ')}.`;
  $('#bulk-body').innerHTML = ''; $('#bulk-error').hidden = true;
  addBulkRow(); addBulkRow(); addBulkRow(); $('#bulk-dialog').showModal(); $('#bulk-body input').focus();
}
async function runBulk() {
  const rows = bulkRows(); const err = $('#bulk-error'); err.hidden = true;
  if (!rows.length) { err.textContent = 'Cole ou preencha pelo menos uma linha.'; err.hidden = false; return; }
  const needCo = asksCompany();
  const bad = rows.filter((r) => !r.nome || !r.arquivo || (needCo && !r.empresa));
  if (bad.length) { err.textContent = `${bad.length} linha(s) sem Nome, ${keyLabel()}${needCo ? ' ou Empresa' : ''}. Corrija antes de importar.`; err.hidden = false; return; }
  const btn = $('#bulk-go'); setBusy(btn, true, 'Importando…');
  try {
    const records = rows.map((r) => ({ name: r.nome, fileName: r.arquivo, company: needCo ? r.empresa : (layout.company || settingsCompany), data: Object.fromEntries(Object.entries(r).filter(([k, v]) => !['nome', 'arquivo', 'empresa'].includes(k) && v).map(([k, v]) => [k, BUILTIN_FIELDS[k]?.type === 'date' ? toIsoDate(v) : v])), url: badgeUrl(r.arquivo), layoutId: layout.id, layoutName: layout.name }));
    let created = 0; let updated = 0; const errors = [];
    for (let i = 0; i < records.length; i += 100) {
      const res = await api.saveBadges(records.slice(i, i + 100)); created += res.created; updated += res.updated; errors.push(...res.errors);
    }
    $('#bulk-dialog').close(); loadStats(); loadRecent();
    toast(`${created} novo(s), ${updated} atualizado(s)${errors.length ? `, ${errors.length} ignorado(s)` : ''}. Versões anteriores ficam no histórico.`, errors.length ? 'info' : 'success', 6500);
  } catch (e) { err.textContent = e.message; err.hidden = false; } finally { setBusy(btn, false); }
}

// ---------- eventos ----------
function bind() {
  $('#f-file').addEventListener('input', (e) => { state.fileName = e.target.value; dirty = true; $('#qr-url').textContent = badgeUrl(state.fileName); paint(); searchExisting(state.fileName); });
  $('#f-file').addEventListener('focus', () => searchExisting($('#f-file').value));
  $('#f-file').addEventListener('keydown', (e) => {
    if (!comboItems.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); comboIdx = (comboIdx + 1) % comboItems.length; renderCombo(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); comboIdx = (comboIdx - 1 + comboItems.length) % comboItems.length; renderCombo(); }
    else if (e.key === 'Enter' && comboIdx >= 0) { e.preventDefault(); loadBadge(comboItems[comboIdx]); closeCombo(); }
    else if (e.key === 'Escape') closeCombo();
  });
  $('#combo-list').addEventListener('mousedown', (e) => { const b = e.target.closest('.combo-item'); if (b) { e.preventDefault(); loadBadge(comboItems[Number(b.dataset.i)]); closeCombo(); } });
  document.addEventListener('click', (e) => { if (!$('#combo').contains(e.target)) closeCombo(); });
  $('#f-company').addEventListener('input', (e) => { state.company = e.target.value; dirty = true; paint(); });
  $('#f-name').addEventListener('input', (e) => { state.name = e.target.value; dirty = true; paint(); });
  $('#layout-select').addEventListener('change', (e) => selectLayout(e.target.value));
  $('#reset-form').addEventListener('click', resetForm);
  $('#badge-form').addEventListener('submit', async (e) => { e.preventDefault(); const btn = $('#save-btn'); setBusy(btn, true, 'Salvando…'); try { await save(); } catch (ex) { if (ex.message !== 'Corrija os campos destacados.') toast(ex.message, 'error'); } finally { setBusy(btn, false); setSaveLabel(); } });
  $('#pdf-btn').addEventListener('click', () => validate() && exportBadge('pdf'));
  $('#print-btn').addEventListener('click', () => validate() && exportBadge('print'));

  const handlePhoto = async (file) => {
    try {
      const dataUrl = await fileToDataUrl(file, { maxSide: 700, quality: 0.84 });
      state.photoUrl = dataUrl; updatePhotoUi(); paint(); dirty = true;
      state.photoUrl = await api.upload(dataUrl, 'photo'); // troca pelo endereço definitivo (Blob) quando disponível
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#f-photo').addEventListener('change', (e) => e.target.files[0] && handlePhoto(e.target.files[0]));
  const drop = $('#photo-drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => e.dataTransfer.files[0] && handlePhoto(e.dataTransfer.files[0]));
  $('#photo-remove').addEventListener('click', () => { state.photoUrl = ''; $('#f-photo').value = ''; updatePhotoUi(); paint(); dirty = true; });

  $('#open-bulk').addEventListener('click', openBulk);
  ['#bulk-close', '#bulk-cancel'].forEach((s) => $(s).addEventListener('click', () => $('#bulk-dialog').close()));
  $('#bulk-clear').addEventListener('click', () => { $('#bulk-body').innerHTML = ''; addBulkRow(); addBulkRow(); });
  $('#bulk-go').addEventListener('click', runBulk);
  window.addEventListener('beforeunload', (e) => { if (dirty && (state.name || state.fileName)) { e.preventDefault(); e.returnValue = ''; } });
}

async function main() {
  hydrateIcons();
  const shell = await initShell('gerar');
  if (!shell.health) return;
  const st = await getSettings();
  settingsCompany = st.company || '';
  const cfgBase = st.baseUrl || shell.health.baseUrl;
  idBaseUrl = st.idBaseUrl || ID_URL_FALLBACK;
  baseUrl = cfgBase ? (cfgBase.endsWith('/') ? cfgBase : `${cfgBase}/`) : BASE_URL_FALLBACK;
  try {
    await loadQr();
    layouts = await getLayouts();
    $('#layout-select').innerHTML = layouts.map((l) => `<option value="${l.id}">${esc(l.name)}${l.isDefault ? ' (padrão)' : ''}</option>`).join('');
    layout = layouts.find((l) => l.id === lastLayoutId()) || defaultLayout(layouts);
    bind(); setSaveLabel(); selectLayout(layout.id); syncForm(); setSaveLabel();
    const requested = new URLSearchParams(location.search).get('badge');
    if (requested) { try { loadBadge((await api.getBadge(requested)).badge); } catch (e) { toast(e.message, 'error'); } }
    loadStats(); loadRecent();
  } catch (e) { toast(e.message, 'error', 8000); }
}
main();


// Opção de imprimir o verso (lembrada neste navegador).
{ const c = document.getElementById('verso-chk'); if (c) { c.checked = versoAtivo(); c.addEventListener('change', () => setVersoAtivo(c.checked)); } }
