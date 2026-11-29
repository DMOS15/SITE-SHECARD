import { api } from '../api.js';
import { getLayouts, setLayoutsCache } from '../data.js';
import { BUILTIN_FIELDS, FONTS, PAGE_PRESETS, PRESETS, canvasSize, configFromPreset, ensureV2, fieldLabel, layer as L, tokensIn, uid } from '../layout-model.js';
import { renderBadge } from '../renderer.js';
import { $, $$, confirmDialog, downloadBlob, esc, fileToDataUrl, fmtDateTime, hydrateIcons, icon, initShell, loadQr, promptDialog, setBusy, toast } from '../ui.js';

const ICON_FOR = { text: 'type', qr: 'qr', photo: 'user', image: 'image', shape: 'square' };
const FALLBACK_COMPANY = "JDE PEET'S";

let layouts = [];
let meta = null;          // { id, name, company, isDefault, isNew }
let config = null;        // cópia de trabalho do layout
let selectedId = null;
let zoom = 1; let fitMode = true;
let dirty = false;
const past = []; const future = [];
let lastSnap = '';
const sample = { name: 'RAFAEL SILVA', fileName: '343_RAFAEL_SILVA', data: { funcao: 'Técnico de Segurança', setor: 'Produção', validade: '2027-12-31' } };

const snap = () => JSON.stringify({ config, meta: { name: meta.name, company: meta.company } });
const byId = (id) => config.layers.find((l) => l.id === id);
const selected = () => byId(selectedId);

// ---------- histórico (desfazer/refazer) ----------
function commit() {
  const s = snap();
  if (s === lastSnap) return;
  past.push(lastSnap); if (past.length > 100) past.shift(); future.length = 0; lastSnap = s;
  setDirty(true); updateHistoryButtons();
}
function restoreSnap(s) {
  const d = JSON.parse(s); config = d.config; meta.name = d.meta.name; meta.company = d.meta.company; lastSnap = s;
  if (selectedId && !byId(selectedId)) selectedId = null;
  setDirty(true); refreshAll();
}
function undo() { if (!past.length) return; future.push(lastSnap); restoreSnap(past.pop()); updateHistoryButtons(); }
function redo() { if (!future.length) return; past.push(lastSnap); restoreSnap(future.pop()); updateHistoryButtons(); }
function updateHistoryButtons() { $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; }
let commitTimer;
const commitSoon = () => { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 450); };
function setDirty(v) { dirty = v; $('#dirty-tag').hidden = !v; }

// ---------- renderização ----------
let rendering = false; let pending = false;
async function paint() {
  if (rendering) { pending = true; return; }
  rendering = true;
  try {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    await renderBadge($('#canvas'), config, { ...sample, id: 'sample', company: meta.company, url: 'https://exemplo.com/colaboradores/343_RAFAEL_SILVA.html' }, { scale: zoom * dpr, placeholders: true });
  } finally { rendering = false; if (pending) { pending = false; paint(); } }
}
function applyZoom() {
  const { w, h } = canvasSize(config);
  const stage = $('#stage'); stage.style.width = `${w * zoom}px`; stage.style.height = `${h * zoom}px`;
  $('#zoom-label').textContent = `${Math.round(zoom * 100)}%`;
  paint(); drawOverlay();
}
function fit() {
  const { w, h } = canvasSize(config); const vp = $('#viewport');
  zoom = Math.max(0.3, Math.min(2.5, Math.min((vp.clientWidth - 90) / w, (vp.clientHeight - 90) / h)));
  fitMode = true; applyZoom();
}
function setZoom(z) { zoom = Math.max(0.3, Math.min(3, z)); fitMode = false; applyZoom(); }

// ---------- overlay: seleção, alças, guias ----------
const HANDLES = [['nw', 0, 0, -1, -1], ['n', 50, 0, 0, -1], ['ne', 100, 0, 1, -1], ['e', 100, 50, 1, 0], ['se', 100, 100, 1, 1], ['s', 50, 100, 0, 1], ['sw', 0, 100, -1, 1], ['w', 0, 50, -1, 0]];
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
let guides = []; let hoverId = null;

function boxHtml(l, cls, handles) {
  const st = `left:${l.x * zoom}px;top:${l.y * zoom}px;width:${l.w * zoom}px;height:${l.h * zoom}px;transform:rotate(${l.rotation || 0}deg)`;
  const hs = handles ? HANDLES.map(([k, x, y]) => `<i class="handle" data-h="${k}" style="left:${x}%;top:${y}%;cursor:${CURSORS[k]}"></i>`).join('') + '<i class="handle rot" data-h="rot" style="left:50%;top:-24px"></i><span style="position:absolute;left:50%;top:-14px;width:1px;height:14px;background:var(--accent)"></span>' : '';
  return `<div class="sel-box ${cls}" style="${st}">${hs}</div>`;
}
function drawOverlay() {
  const ov = $('#overlay'); const l = selected(); let html = '';
  if (hoverId && hoverId !== selectedId && byId(hoverId)) html += boxHtml(byId(hoverId), 'hover', false);
  if (l) html += boxHtml(l, '', !l.locked);
  const { w, h } = canvasSize(config);
  html += guides.map((g) => (g.axis === 'x' ? `<i class="guide v" style="left:${g.pos * zoom}px"></i>` : `<i class="guide h" style="top:${g.pos * zoom}px"></i>`)).join('');
  ov.innerHTML = html;
  $('#foot-info').textContent = l ? `${l.name} · X ${Math.round(l.x)} Y ${Math.round(l.y)} · ${Math.round(l.w)}×${Math.round(l.h)}${l.rotation ? ` · ${Math.round(l.rotation)}°` : ''}` : `Canvas ${w}×${h} · ${PAGE_PRESETS[config.page.preset]?.label || 'Personalizado'}`;
}

const toDesign = (e) => { const r = $('#stage').getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
function hitTest(pt) {
  for (let i = config.layers.length - 1; i >= 0; i -= 1) {
    const l = config.layers[i]; if (!l.visible || l.locked) continue;
    const a = ((l.rotation || 0) * Math.PI) / 180; const dx = pt.x - (l.x + l.w / 2); const dy = pt.y - (l.y + l.h / 2);
    const lx = dx * Math.cos(-a) - dy * Math.sin(-a); const ly = dx * Math.sin(-a) + dy * Math.cos(-a);
    const pad = Math.max(0, 5 - Math.min(l.w, l.h) / 2);
    if (Math.abs(lx) <= l.w / 2 + pad && Math.abs(ly) <= l.h / 2 + pad) return l;
  }
  return null;
}

function snapMove(l, nx, ny) {
  const { w, h } = canvasSize(config); const thr = 6 / zoom;
  const xs = [0, w / 2, w]; const ys = [0, h / 2, h];
  config.layers.forEach((o) => { if (o.id === l.id || !o.visible) return; xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); });
  guides = [];
  const pick = (start, targets, size) => {
    let best = null;
    for (const off of [0, size / 2, size]) for (const t of targets) { const d = t - (start + off); if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, pos: t }; }
    return best;
  };
  const bx = pick(nx, xs, l.w); const by = pick(ny, ys, l.h);
  if (bx) { nx += bx.d; guides.push({ axis: 'x', pos: bx.pos }); }
  if (by) { ny += by.d; guides.push({ axis: 'y', pos: by.pos }); }
  return { x: nx, y: ny };
}

let drag = null;
function onPointerDown(e) {
  if (e.button !== 0) return;
  const handle = e.target.closest('[data-h]');
  const pt = toDesign(e);
  if (handle && selected() && !selected().locked) {
    const l = selected();
    drag = { mode: handle.dataset.h === 'rot' ? 'rotate' : 'resize', h: handle.dataset.h, start: pt, l0: { ...l }, ratio: l.w / l.h };
  } else {
    const hit = hitTest(pt); selectLayer(hit?.id || null);
    if (hit) drag = { mode: 'move', start: pt, l0: { ...hit } };
  }
  if (drag) { $('#overlay').setPointerCapture(e.pointerId); e.preventDefault(); }
}
function onPointerMove(e) {
  const pt = toDesign(e);
  if (!drag) { const hit = hitTest(pt); const id = hit?.id || null; if (id !== hoverId) { hoverId = id; drawOverlay(); } $('#overlay').style.cursor = hit ? 'move' : 'default'; return; }
  const l = selected(); if (!l) return;
  const dx = pt.x - drag.start.x; const dy = pt.y - drag.start.y;
  if (drag.mode === 'move') {
    let nx = drag.l0.x + dx; let ny = drag.l0.y + dy;
    if (e.altKey) guides = []; else ({ x: nx, y: ny } = snapMove(l, nx, ny));
    l.x = Math.round(nx * 10) / 10; l.y = Math.round(ny * 10) / 10;
  } else if (drag.mode === 'rotate') {
    const cx = drag.l0.x + drag.l0.w / 2; const cy = drag.l0.y + drag.l0.h / 2;
    let deg = (Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI + 90;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    l.rotation = Math.round((((deg % 360) + 360) % 360) * 10) / 10;
  } else {
    const a = ((drag.l0.rotation || 0) * Math.PI) / 180;
    const ldx = dx * Math.cos(-a) - dy * Math.sin(-a); const ldy = dx * Math.sin(-a) + dy * Math.cos(-a);
    const [, , , sx, sy] = HANDLES.find((h) => h[0] === drag.h);
    let nw = Math.max(4, drag.l0.w + sx * ldx); let nh = Math.max(4, drag.l0.h + sy * ldy);
    if ((e.shiftKey || l.type === 'qr') && sx && sy) { const r = drag.ratio; if (Math.abs(nw / drag.l0.w) > Math.abs(nh / drag.l0.h)) nh = nw / r; else nw = nh * r; }
    else if (l.type === 'qr') { if (sx) nh = nw; else nw = nh; }
    const lcx = (sx * (nw - drag.l0.w)) / 2; const lcy = (sy * (nh - drag.l0.h)) / 2;
    const gcx = drag.l0.x + drag.l0.w / 2 + lcx * Math.cos(a) - lcy * Math.sin(a);
    const gcy = drag.l0.y + drag.l0.h / 2 + lcx * Math.sin(a) + lcy * Math.cos(a);
    l.w = Math.round(nw * 10) / 10; l.h = Math.round(nh * 10) / 10; l.x = Math.round((gcx - l.w / 2) * 10) / 10; l.y = Math.round((gcy - l.h / 2) * 10) / 10;
  }
  paint(); drawOverlay(); syncGeometry();
}
function onPointerUp() { if (!drag) return; drag = null; guides = []; drawOverlay(); commit(); }

// ---------- camadas ----------
function selectLayer(id) { if (selectedId === id) { drawOverlay(); return; } selectedId = id; renderLayers(); renderProps(); drawOverlay(); }
function renderLayers() {
  const list = $('#layers');
  list.innerHTML = [...config.layers].reverse().map((l) => `<div class="layer-row ${l.id === selectedId ? 'on' : ''} ${l.visible ? '' : 'hid'}" draggable="true" data-id="${l.id}">${icon(ICON_FOR[l.type] || 'square', 16)}<span class="nm">${esc(l.name)}</span>
    <button class="icon-btn sm" data-act="vis" aria-label="Mostrar/ocultar">${icon(l.visible ? 'eye' : 'eyeoff', 15)}</button>
    <button class="icon-btn sm" data-act="lock" aria-label="Bloquear">${icon(l.locked ? 'lock' : 'unlock', 15)}</button></div>`).join('') || '<p class="muted small" style="padding:8px">Sem camadas. Use a barra acima para adicionar.</p>';
}
function bindLayerList() {
  const box = $('#layers');
  box.addEventListener('click', (e) => {
    const row = e.target.closest('.layer-row'); if (!row) return; const l = byId(row.dataset.id); const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'vis') { l.visible = !l.visible; commit(); renderLayers(); paint(); renderProps(); drawOverlay(); }
    else if (act === 'lock') { l.locked = !l.locked; commit(); renderLayers(); drawOverlay(); }
    else selectLayer(l.id);
  });
  let dragId = null;
  box.addEventListener('dragstart', (e) => { const row = e.target.closest('.layer-row'); if (!row) return; dragId = row.dataset.id; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  box.addEventListener('dragend', () => { dragId = null; renderLayers(); });
  box.addEventListener('dragover', (e) => { e.preventDefault(); $$('.layer-row', box).forEach((r) => r.classList.remove('dropline')); e.target.closest('.layer-row')?.classList.add('dropline'); });
  box.addEventListener('drop', (e) => {
    e.preventDefault(); const row = e.target.closest('.layer-row'); if (!row || !dragId || row.dataset.id === dragId) return;
    const from = config.layers.findIndex((l) => l.id === dragId); const [moved] = config.layers.splice(from, 1);
    const to = config.layers.findIndex((l) => l.id === row.dataset.id); config.layers.splice(to + 1, 0, moved);
    commit(); renderLayers(); paint();
  });
}
function moveLayer(delta) {
  const i = config.layers.findIndex((l) => l.id === selectedId); const j = i + delta;
  if (i < 0 || j < 0 || j >= config.layers.length) return;
  [config.layers[i], config.layers[j]] = [config.layers[j], config.layers[i]]; commit(); renderLayers(); paint();
}

function addLayer(kind) {
  const { w } = canvasSize(config); const cx = (ww) => Math.round((w - ww) / 2);
  let l;
  if (kind === 'text') l = L.text('Texto', 'Novo texto', { x: 28, y: 200, h: 34, size: 20 });
  else if (kind === 'qr') l = L.qr('QR Code', { x: cx(180), y: 150, w: 180, h: 180 });
  else if (kind === 'photo') l = L.photo('Foto', { x: cx(100), y: 80, w: 100, h: 100 });
  else if (kind === 'image') { $('#img-file').dataset.mode = 'new'; $('#img-file').click(); return; }
  else if (kind === 'rect') l = L.shape('Retângulo', { x: cx(200), y: 200, w: 200, h: 60, kind: 'rect', radius: 8 });
  else l = L.shape('Elipse', { x: cx(120), y: 200, w: 120, h: 120, kind: 'ellipse' });
  config.layers.push(l); selectedId = l.id; commit(); refreshAll();
}
function removeSelected() { if (!selectedId) return; config.layers = config.layers.filter((l) => l.id !== selectedId); selectedId = null; commit(); refreshAll(); }
function duplicateSelected() { const l = selected(); if (!l) return; const copy = { ...JSON.parse(JSON.stringify(l)), id: uid(), name: `${l.name} (cópia)`, x: l.x + 12, y: l.y + 12, locked: false }; config.layers.push(copy); selectedId = copy.id; commit(); refreshAll(); }

async function pickImage(file, mode) {
  try {
    const dataUrl = await fileToDataUrl(file, { maxSide: 700, type: 'image/png' });
    const url = await api.upload(dataUrl, 'logo');
    if (mode === 'new') {
      const { w } = canvasSize(config); const l = L.image('Imagem', { x: Math.round((w - 120) / 2), y: 20, w: 120, h: 60, src: url }); config.layers.push(l); selectedId = l.id;
    } else { const l = selected(); if (l) l.src = url; }
    commit(); refreshAll();
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- painel de propriedades ----------
const num = (p, v, o = {}) => `<label><span class="mini-label">${o.label}</span><input type="number" data-p="${p}" value="${Math.round(v * 10) / 10}" step="${o.step || 1}" ${o.min !== undefined ? `min="${o.min}"` : ''} ${o.max !== undefined ? `max="${o.max}"` : ''}></label>`;
const color = (attr, v, label) => `<label><span class="mini-label">${label}</span><input type="color" ${attr} value="${/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000'}"></label>`;
const sel = (p, v, label, opts, attr = 'data-p') => `<label><span class="mini-label">${label}</span><select ${attr}="${p}">${opts.map(([val, text]) => `<option value="${val}" ${String(val) === String(v) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
const as = (html, attr) => html.replace('data-p=', `${attr}=`);

function tokenChips() {
  const known = Object.keys(BUILTIN_FIELDS).filter((k) => k !== 'url');
  const custom = tokensIn(config).filter((k) => !BUILTIN_FIELDS[k]);
  return `<div class="token-chips">${[...known, ...custom].map((k) => `<button type="button" class="chip" data-token="${k}">${esc(fieldLabel(k))}</button>`).join('')}<button type="button" class="chip" data-token="__new">+ Campo novo</button></div>`;
}

function docProps() {
  const p = config.page; const cv = config.canvas;
  const extras = tokensIn(config).filter((k) => !['nome', 'arquivo', 'empresa', 'url', 'emissao'].includes(k));
  return `<div class="ed-section"><h3>Layout</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Nome do layout</span><input type="text" data-m="name" value="${esc(meta.name)}"></label>
      <label class="full"><span class="mini-label">Empresa (preenche o campo Empresa)</span><input type="text" data-m="company" value="${esc(meta.company)}"></label>
      <label class="full inline-check"><input type="checkbox" data-m="isDefault" ${meta.isDefault ? 'checked' : ''}> <span>Usar como layout padrão da equipe</span></label></div></div>
    <div class="ed-section"><h3>Página e fundo</h3><div class="prop-grid">
      ${sel('preset', p.preset, 'Formato de impressão', Object.entries(PAGE_PRESETS).map(([k, v]) => [k, v.label]), 'data-pg')}
      ${p.preset === 'custom' ? `${as(num('widthMm', p.widthMm, { label: 'Largura (mm)', min: 20, max: 500 }), 'data-pg')}${as(num('heightMm', p.heightMm, { label: 'Altura (mm)', min: 20, max: 700 }), 'data-pg')}` : ''}
      ${color('data-c="background"', cv.background, 'Cor de fundo')}${color('data-c="borderColor"', cv.borderColor, 'Cor da borda')}
      ${as(num('radius', cv.radius, { label: 'Cantos arredondados', min: 0, max: 60 }), 'data-c')}${as(num('borderWidth', cv.borderWidth, { label: 'Espessura da borda', min: 0, max: 12, step: 0.5 }), 'data-c')}</div></div>
    <div class="ed-section"><h3>Dados de exemplo</h3><p class="muted small" style="margin-bottom:10px">Só para visualizar aqui. Os dados reais vêm do cadastro.</p><div class="prop-grid">
      <label class="full"><span class="mini-label">Nome</span><input type="text" data-s="name" value="${esc(sample.name)}"></label>
      ${extras.map((k) => `<label class="full"><span class="mini-label">${esc(fieldLabel(k))}</span><input type="${BUILTIN_FIELDS[k]?.type === 'date' ? 'date' : 'text'}" data-sd="${k}" value="${esc(sample.data[k] || '')}"></label>`).join('')}</div></div>
    <div class="ed-section" style="border:0"><p class="muted small">Clique em um elemento do crachá ou na lista de camadas para editar suas propriedades.</p></div>`;
}

function layerProps(l) {
  const t = l.type; let specific = '';
  if (t === 'text') specific = `<div class="ed-section"><h3>Texto</h3>
      <label class="field"><span class="mini-label">Conteúdo</span><textarea data-p="text" rows="3" id="text-input">${esc(l.text)}</textarea></label>
      <span class="mini-label" style="margin-top:10px">Inserir campo do cadastro</span>${tokenChips()}</div>
    <div class="ed-section"><h3>Tipografia</h3><div class="prop-grid">
      ${sel('font', l.font, 'Fonte', FONTS.map((f) => [f, f]))}${sel('weight', l.weight, 'Peso', [[400, 'Normal'], [500, 'Médio'], [600, 'Semibold'], [700, 'Negrito'], [800, 'Extra']])}
      ${num('size', l.size, { label: 'Tamanho', min: 6, max: 120 })}${num('lineHeight', l.lineHeight, { label: 'Entrelinha', step: 0.05, min: 0.8, max: 3 })}
      ${num('letterSpacing', l.letterSpacing, { label: 'Espaçamento letras', step: 0.5, min: -5, max: 30 })}${color('data-p="color"', l.color, 'Cor')}
      <div class="full row wrap"><div class="seg" style="flex:1">${['left', 'center', 'right'].map((a) => `<button type="button" class="${l.align === a ? 'on' : ''}" data-align="${a}" aria-label="Alinhar">${icon(`align${a}`, 16)}</button>`).join('')}</div>
      ${sel('valign', l.valign, 'Vertical', [['top', 'Topo'], ['middle', 'Meio'], ['bottom', 'Base']])}</div>
      <label class="inline-check"><input type="checkbox" data-p="uppercase" ${l.uppercase ? 'checked' : ''}> MAIÚSCULAS</label>
      <label class="inline-check"><input type="checkbox" data-p="italic" ${l.italic ? 'checked' : ''}> Itálico</label>
      <label class="inline-check full"><input type="checkbox" data-p="shrink" ${l.shrink ? 'checked' : ''}> Reduzir para caber na caixa</label></div></div>`;
  else if (t === 'qr') specific = `<div class="ed-section"><h3>QR Code</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Conteúdo (aceita campos)</span><input type="text" data-p="value" value="${esc(l.value)}"></label>
      ${color('data-p="dark"', l.dark, 'Cor do código')}${color('data-p="light"', l.light, 'Fundo')}
      ${num('margin', l.margin, { label: 'Margem (módulos)', min: 0, max: 8 })}${sel('ecc', l.ecc || 'H', 'Correção de erro', [['L', 'Baixa'], ['M', 'Média'], ['Q', 'Alta'], ['H', 'Máxima']])}</div></div>`;
  else if (t === 'photo') specific = `<div class="ed-section"><h3>Foto do colaborador</h3><div class="prop-grid">
      ${sel('shape', l.shape, 'Formato', [['circle', 'Circular'], ['square', 'Quadrada'], ['rounded', 'Arredondada']])}${num('radius', l.radius, { label: 'Raio (arredondada)', min: 0, max: 100 })}
      ${num('borderWidth', l.borderWidth, { label: 'Borda', min: 0, max: 20, step: 0.5 })}${color('data-p="borderColor"', l.borderColor, 'Cor da borda')}</div>
      <p class="muted small" style="margin-top:10px">O cadastro pede a foto sempre que esta camada estiver visível.</p></div>`;
  else if (t === 'image') specific = `<div class="ed-section"><h3>Imagem</h3><div class="prop-grid">
      <div class="full row wrap"><button class="btn btn-sm" type="button" id="img-replace">${icon('upload', 15)}Trocar imagem</button><button class="btn btn-sm btn-ghost" type="button" id="img-default">Logo padrão</button></div>
      ${sel('fit', l.fit, 'Ajuste', [['contain', 'Conter'], ['cover', 'Preencher']])}${num('radius', l.radius, { label: 'Cantos', min: 0, max: 200 })}</div></div>`;
  else if (t === 'shape') specific = `<div class="ed-section"><h3>Forma</h3><div class="prop-grid">
      ${sel('kind', l.kind, 'Tipo', [['rect', 'Retângulo'], ['ellipse', 'Elipse']])}${num('radius', l.radius, { label: 'Cantos', min: 0, max: 200 })}
      ${color('data-p="fill"', l.fill, 'Preenchimento')}${color('data-p="stroke"', l.stroke, 'Contorno')}${num('strokeWidth', l.strokeWidth, { label: 'Espessura contorno', min: 0, max: 30, step: 0.5 })}</div></div>`;
  return `<div class="ed-section"><div class="row spread" style="margin-bottom:12px"><input type="text" data-p="name" value="${esc(l.name)}" style="font-weight:650;height:34px"><div class="row" style="gap:0"><button class="icon-btn sm" id="p-front" title="Trazer para frente" aria-label="Trazer para frente">${icon('up', 15)}</button><button class="icon-btn sm" id="p-back" title="Enviar para trás" aria-label="Enviar para trás">${icon('down', 15)}</button><button class="icon-btn sm" id="p-dup" title="Duplicar" aria-label="Duplicar">${icon('clone', 15)}</button><button class="icon-btn sm" id="p-del" title="Remover" aria-label="Remover">${icon('trash', 15)}</button></div></div>
    <div class="prop-grid" id="geo">${num('x', l.x, { label: 'X' })}${num('y', l.y, { label: 'Y' })}${num('w', l.w, { label: 'Largura', min: 2 })}${num('h', l.h, { label: 'Altura', min: 2 })}${num('rotation', l.rotation, { label: 'Rotação (°)', min: -360, max: 360 })}
    <label><span class="mini-label">Opacidade</span><input type="range" data-p="opacity" min="0" max="1" step="0.05" value="${l.opacity}"></label></div>
    <div class="row" style="margin-top:12px;gap:4px"><span class="mini-label" style="margin:0 6px 0 0">Alinhar</span>${[['L', 'Esquerda'], ['C', 'Centro'], ['R', 'Direita'], ['T', 'Topo'], ['M', 'Meio'], ['B', 'Base']].map(([k, n]) => `<button class="btn btn-sm" data-al="${k}" title="${n}" style="padding:0 9px">${k}</button>`).join('')}</div></div>${specific}`;
}
function renderProps() { const l = selected(); $('#props').innerHTML = l ? layerProps(l) : docProps(); }

function syncGeometry() {
  const l = selected(); if (!l) return;
  $$('#geo [data-p]').forEach((i) => { if (document.activeElement !== i && i.dataset.p in l) i.value = Math.round(l[i.dataset.p] * 10) / 10; });
}

function setPath(obj, path, value) { const keys = path.split('.'); let o = obj; keys.slice(0, -1).forEach((k) => { o = o[k]; }); o[keys.at(-1)] = value; }
const parseVal = (el) => (el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? (el.value === '' ? 0 : Number(el.value)) : el.tagName === 'SELECT' && /^\d+$/.test(el.value) ? Number(el.value) : el.value);

function onPropInput(e) {
  const el = e.target; const l = selected();
  if (el.dataset.p && l) { l[el.dataset.p] = parseVal(el); if (el.dataset.p === 'name') renderLayers(); }
  else if (el.dataset.c) setPath(config.canvas, el.dataset.c, parseVal(el));
  else if (el.dataset.pg) {
    const k = el.dataset.pg; const v = parseVal(el);
    if (k === 'preset') { const pr = PAGE_PRESETS[v]; config.page = { preset: v, widthMm: v === 'custom' ? config.page.widthMm : pr.widthMm, heightMm: v === 'custom' ? config.page.heightMm : pr.heightMm }; }
    else config.page[k] = Math.max(20, v);
  } else if (el.dataset.m) { meta[el.dataset.m] = parseVal(el); if (el.dataset.m === 'name') renderLayoutList(); }
  else if (el.dataset.s) sample.name = el.value;
  else if (el.dataset.sd) sample.data[el.dataset.sd] = el.value;
  else return;
  if (el.dataset.pg) { if (e.type === 'change') { commit(); renderProps(); if (fitMode) fit(); else applyZoom(); } return; }
  paint(); drawOverlay();
  if (e.type === 'change') commit(); else commitSoon();
}

function bindProps() {
  const box = $('#props');
  box.addEventListener('input', onPropInput);
  box.addEventListener('change', (e) => { onPropInput(e); if (e.target.dataset.p === 'text' || e.target.dataset.p === 'value') renderProps(); });
  box.addEventListener('click', async (e) => {
    const l = selected(); const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'p-front') moveLayer(1); else if (b.id === 'p-back') moveLayer(-1); else if (b.id === 'p-dup') duplicateSelected(); else if (b.id === 'p-del') removeSelected();
    else if (b.dataset.align && l) { l.align = b.dataset.align; commit(); renderProps(); paint(); }
    else if (b.dataset.al && l) {
      const { w, h } = canvasSize(config);
      ({ L: () => { l.x = 0; }, C: () => { l.x = (w - l.w) / 2; }, R: () => { l.x = w - l.w; }, T: () => { l.y = 0; }, M: () => { l.y = (h - l.h) / 2; }, B: () => { l.y = h - l.h; } })[b.dataset.al]();
      commit(); syncGeometry(); paint(); drawOverlay();
    } else if (b.dataset.token && l) {
      let key = b.dataset.token;
      if (key === '__new') {
        const name = await promptDialog('Nome do campo (letras minúsculas, números e _). Ex.: turno, empresa_terceira', { title: 'Novo campo do cadastro', confirmText: 'Inserir' });
        key = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''); if (!key) return;
      }
      const ta = $('#text-input'); const ins = `{{${key}}}`; const s = ta.selectionStart ?? ta.value.length; const en = ta.selectionEnd ?? s;
      ta.value = ta.value.slice(0, s) + ins + ta.value.slice(en); l.text = ta.value; commit(); renderProps(); paint();
    } else if (b.id === 'img-replace') { $('#img-file').dataset.mode = 'replace'; $('#img-file').click(); }
    else if (b.id === 'img-default') { l.src = 'assets/logo.png'; commit(); paint(); }
  });
  $('#img-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) pickImage(f, e.target.dataset.mode); e.target.value = ''; });
}

// ---------- layouts (biblioteca) ----------
function renderLayoutList() {
  const items = layouts.map((l) => ({ id: l.id, name: l.id === meta.id ? meta.name : l.name, isDefault: l.id === meta.id ? meta.isDefault : l.isDefault, page: l.id === meta.id ? config.page : l.config.page }));
  if (meta.isNew) items.unshift({ id: meta.id, name: meta.name || 'Novo layout', isDefault: meta.isDefault, page: config.page, unsaved: true });
  $('#layout-list').innerHTML = items.map((l) => `<button class="layout-item ${l.id === meta.id ? 'on' : ''}" data-id="${l.id}"><span style="flex:1;min-width:0"><strong>${esc(l.name)}</strong><small>${esc((PAGE_PRESETS[l.page?.preset]?.label || 'Personalizado').split(' (')[0])}${l.unsaved ? ' · não salvo' : ''}</small></span>${l.isDefault ? `<span class="badge-tag gold">${icon('star', 12)}padrão</span>` : ''}</button>`).join('');
}
const confirmDiscard = async () => !dirty || confirmDialog('Há alterações não salvas neste layout. Descartar?', { title: 'Alterações não salvas', confirmText: 'Descartar', danger: true });

function openLayout(l) {
  meta = { id: l.id, name: l.name, company: l.company || '', isDefault: !!l.isDefault, isNew: !!l.isNew };
  config = JSON.parse(JSON.stringify(ensureV2(l.config))); selectedId = null; past.length = 0; future.length = 0; lastSnap = snap();
  setDirty(!!l.isNew); updateHistoryButtons(); renderLayoutList(); renderLayers(); renderProps(); fit();
}
function refreshAll() { renderLayoutList(); renderLayers(); renderProps(); applyZoom(); }

async function saveLayout() {
  const btn = $('#save-layout'); setBusy(btn, true, 'Salvando…');
  try {
    if (!meta.name.trim()) throw new Error('Dê um nome ao layout (clique em uma área vazia do canvas para editar).');
    const res = await api.saveLayout({ id: meta.id, name: meta.name.trim(), company: meta.company, isDefault: meta.isDefault, config });
    layouts = setLayoutsCache(res.layouts); const saved = layouts.find((l) => l.id === res.layout.id);
    meta = { id: saved.id, name: saved.name, company: saved.company, isDefault: saved.isDefault, isNew: false };
    lastSnap = snap(); past.length = 0; future.length = 0; updateHistoryButtons(); setDirty(false); renderLayoutList(); renderProps();
    toast(`Layout salvo (versão ${saved.version}).`, 'success');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

function newLayoutFrom(presetKey) {
  openLayout({ id: crypto.randomUUID(), name: `Novo layout (${PRESETS[presetKey].label})`, company: meta?.company || FALLBACK_COMPANY, isDefault: false, config: configFromPreset(presetKey, config?.page), isNew: true });
}

async function showVersions() {
  if (meta.isNew) { toast('Salve o layout primeiro para ter versões.', 'info'); return; }
  const dlg = $('#versions-dialog'); const list = $('#versions-list'); list.innerHTML = '<p class="muted">Carregando…</p>'; dlg.showModal();
  try {
    const versions = await api.layoutVersions(meta.id);
    list.innerHTML = versions.map((v, i) => `<div class="tl-item"><div class="tl-title">Versão ${v.version}${i === 0 ? ' · atual' : ''} — ${esc(v.name)}</div><div class="tl-meta">${fmtDateTime(v.createdAt)}${v.author ? ` · ${esc(v.author)}` : ''}${v.note ? ` · ${esc(v.note)}` : ''}</div>${i ? `<button class="btn btn-sm" style="margin-top:8px" data-v="${v.version}">${icon('restore', 14)}Restaurar</button>` : ''}</div>`).join('') || '<p class="muted">Sem versões.</p>';
    list.onclick = async (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      if (!(await confirmDiscard())) return;
      try { const r = await api.restoreLayoutVersion(meta.id, Number(b.dataset.v)); layouts = setLayoutsCache(r.layouts); dlg.close(); openLayout(layouts.find((l) => l.id === meta.id)); toast('Versão restaurada.', 'success'); } catch (ex) { toast(ex.message, 'error'); }
    };
  } catch (e) { list.innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
}

async function deleteLayout() {
  if (meta.isNew) { openLayout(layouts.find((l) => l.isDefault) || layouts[0]); return; }
  if (!(await confirmDialog(`Excluir o layout “${meta.name}”? Crachás que o usam passarão a usar o layout padrão.`, { title: 'Excluir layout', confirmText: 'Excluir', danger: true }))) return;
  try { const r = await api.deleteLayout(meta.id); layouts = setLayoutsCache(r.layouts); setDirty(false); openLayout(layouts.find((l) => l.isDefault) || layouts[0]); toast('Layout excluído.', 'success'); } catch (e) { toast(e.message, 'error'); }
}

// ---------- eventos globais ----------
function bind() {
  const ov = $('#overlay');
  ov.addEventListener('pointerdown', onPointerDown); ov.addEventListener('pointermove', onPointerMove); ov.addEventListener('pointerup', onPointerUp); ov.addEventListener('pointercancel', onPointerUp);
  ov.addEventListener('pointerleave', () => { if (!drag && hoverId) { hoverId = null; drawOverlay(); } });
  ov.addEventListener('dblclick', () => { const l = selected(); if (l?.type === 'text') { $('#text-input')?.focus(); $('#text-input')?.select(); } });
  bindLayerList(); bindProps();
  $$('[data-add]').forEach((b) => b.addEventListener('click', () => addLayer(b.dataset.add)));
  $('#undo').addEventListener('click', undo); $('#redo').addEventListener('click', redo);
  $('#zoom-in').addEventListener('click', () => setZoom(zoom * 1.15)); $('#zoom-out').addEventListener('click', () => setZoom(zoom / 1.15)); $('#zoom-label').addEventListener('click', fit);
  $('#save-layout').addEventListener('click', saveLayout); $('#versions-btn').addEventListener('click', showVersions); $('#versions-close').addEventListener('click', () => $('#versions-dialog').close());
  window.addEventListener('resize', () => { if (fitMode) fit(); });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const mod = e.ctrlKey || e.metaKey; const key = e.key.toLowerCase();
    if (mod && key === 's') { e.preventDefault(); saveLayout(); return; }
    if (typing || document.querySelector('dialog[open]')) return;
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && key === 'y') { e.preventDefault(); redo(); }
    else if (mod && key === 'd') { e.preventDefault(); duplicateSelected(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
    else if (e.key === 'Escape') selectLayer(null);
    else if (e.key.startsWith('Arrow') && selected() && !selected().locked) {
      e.preventDefault(); const l = selected(); const d = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') l.x -= d; if (e.key === 'ArrowRight') l.x += d; if (e.key === 'ArrowUp') l.y -= d; if (e.key === 'ArrowDown') l.y += d;
      paint(); drawOverlay(); syncGeometry(); commitSoon();
    }
  });
  $('#layout-list').addEventListener('click', async (e) => {
    const b = e.target.closest('.layout-item'); if (!b || b.dataset.id === meta.id) return;
    if (!(await confirmDiscard())) return;
    const l = layouts.find((x) => x.id === b.dataset.id); if (l) openLayout(l);
  });
  $('#new-layout').addEventListener('click', async () => {
    if (!(await confirmDiscard())) return;
    $('#preset-grid').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button class="preset" data-k="${k}"><canvas width="170" height="240" data-k="${k}" style="width:100%;border-radius:8px;border:1px solid var(--border);margin-bottom:8px;background:#fff"></canvas><strong>${p.label}</strong><small>${p.hint}</small></button>`).join('');
    $('#new-dialog').showModal();
    $$('#preset-grid canvas').forEach((c) => renderBadge(c, configFromPreset(c.dataset.k), { name: 'NOME', fileName: '000', company: meta.company, data: {}, url: 'https://exemplo.com' }, { scale: 0.5, placeholders: true }));
  });
  $('#preset-grid').addEventListener('click', (e) => { const b = e.target.closest('.preset'); if (!b) return; $('#new-dialog').close(); setDirty(false); newLayoutFrom(b.dataset.k); });
  $('#new-close').addEventListener('click', () => $('#new-dialog').close());
  $('#dup-layout').addEventListener('click', () => { const copy = JSON.parse(JSON.stringify(config)); copy.layers.forEach((l) => { l.id = uid(); }); openLayout({ id: crypto.randomUUID(), name: `${meta.name} (cópia)`, company: meta.company, isDefault: false, config: copy, isNew: true }); });
  $('#del-layout').addEventListener('click', deleteLayout);
  $('#export-layout').addEventListener('click', () => downloadBlob(new Blob([JSON.stringify({ name: meta.name, company: meta.company, config }, null, 2)], { type: 'application/json' }), `layout-${meta.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`));
  $('#import-layout').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!(await confirmDiscard())) return; openLayout({ id: crypto.randomUUID(), name: d.name || 'Layout importado', company: d.company || meta.company, config: d.config || d, isNew: true }); toast('Layout importado. Revise e salve.', 'success'); } catch { toast('Arquivo de layout inválido.', 'error'); }
  });
  document.addEventListener('themechange', () => paint());
}

async function main() {
  hydrateIcons();
  const shell = await initShell('editor'); if (!shell.health) return;
  try {
    await loadQr(); layouts = await getLayouts();
    bind();
    const want = new URLSearchParams(location.search).get('layout');
    openLayout(layouts.find((l) => l.id === want) || layouts.find((l) => l.isDefault) || layouts[0]);
  } catch (e) { toast(e.message, 'error', 8000); }
}
main();
