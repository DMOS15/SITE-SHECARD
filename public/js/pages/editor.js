// Editor de layout v3 — estilo Canva: trilho de ferramentas, painéis, barra contextual, multi-seleção,
// edição de texto direto no canvas, enquadramento de fotos, fundos em degradê/imagem e alinhamento.
import { api } from '../api.js';
import { applyLogo, getLayouts, getSettings, setLayoutsCache } from '../data.js';
import { BUILTIN_FIELDS, FONTS, defaultBack, GRADIENT_PRESETS, PAGE_PRESETS, PALETTE, PHOTO_SHAPES, PRESETS, SHAPE_KINDS, canvasSize, configFromPreset, ensureV2, fieldLabel, layer as L, tokensIn, uid } from '../layout-model.js';
import { coverMetrics, loadImage, renderBadge } from '../renderer.js';
import { $, $$, confirmDialog, downloadBlob, esc, fileToDataUrl, fmtDateTime, hydrateIcons, icon, initShell, loadQr, promptDialog, setBusy, toast } from '../ui.js';

const ICON_FOR = { text: 'type', qr: 'qr', photo: 'user', image: 'image', shape: 'square' };
const FALLBACK_COMPANY = "JDE PEET'S";
const r1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let layouts = [];
let meta = null;            // { id, name, company, isDefault, isNew }
let full = null;            // layout completo (frente + verso)
let side = 'front';         // lado em edição: 'front' | 'back'
let config = null;          // visão do lado em edição (o editor inteiro trabalha sobre ela)
// A visão redireciona layers/canvas para o verso quando ele está em edição; o resto (página, impressão) é compartilhado.
const makeView = (f) => new Proxy(f, {
  get: (t, k) => (side === 'back' && (k === 'layers' || k === 'canvas') ? t.back[k] : t[k]),
  set: (t, k, v) => { if (side === 'back' && (k === 'layers' || k === 'canvas')) t.back[k] = v; else t[k] = v; return true; },
});
let selectedIds = [];
let zoom = 1; let fitMode = true;
let dirty = false;
let tab = 'elements';
let gridOn = false;
let cropId = null; let cropImg = null;
let editingId = null; let editEl = null;
let clipboard = [];
const past = []; const future = [];
let lastSnap = '';
const sample = { name: 'RAFAEL SILVA', fileName: '343_RAFAEL_SILVA', photoUrl: '', data: { funcao: 'Técnico de Segurança', setor: 'Produção', validade: '2027-12-31' } };

const snap = () => JSON.stringify({ config: full, meta: { name: meta.name, company: meta.company } });
const byId = (id) => config.layers.find((l) => l.id === id);
const sel = () => selectedIds.map(byId).filter(Boolean);
const one = () => (selectedIds.length === 1 ? byId(selectedIds[0]) : null);

// ---------- histórico (desfazer/refazer) ----------
function commit() {
  const s = snap();
  if (s === lastSnap) return;
  past.push(lastSnap); if (past.length > 100) past.shift(); future.length = 0; lastSnap = s;
  setDirty(true); updateHistoryButtons();
}
function restoreSnap(s) {
  const d = JSON.parse(s); full = d.config; config = makeView(full); meta.name = d.meta.name; meta.company = d.meta.company; lastSnap = s;
  selectedIds = selectedIds.filter((id) => byId(id));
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
    await renderBadge($('#canvas'), config, { ...sample, id: 'sample', company: meta.company, url: 'https://exemplo.com/colaboradores/343_RAFAEL_SILVA.html' }, { scale: zoom * dpr, placeholders: true, hideLayerId: editingId });
  } finally { rendering = false; if (pending) { pending = false; paint(); } }
}
function applyZoom() {
  const { w, h } = canvasSize(config);
  const stage = $('#stage'); stage.style.width = `${w * zoom}px`; stage.style.height = `${h * zoom}px`;
  stage.style.setProperty('--grid', `${10 * zoom}px`);
  $('#zoom-label').textContent = `${Math.round(zoom * 100)}%`;
  paint(); drawOverlay();
}
function fit() {
  const { w, h } = canvasSize(config); const vp = $('#viewport');
  zoom = clamp(Math.min((vp.clientWidth - 90) / w, (vp.clientHeight - 90) / h), 0.3, 2.5);
  fitMode = true; applyZoom();
}
function setZoom(z) { zoom = clamp(z, 0.3, 3); fitMode = false; if (editEl) finishTextEdit(); applyZoom(); }

// ---------- geometria ----------
function bounds(l) {
  const a = ((l.rotation || 0) * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a);
  const cx = l.x + l.w / 2; const cy = l.y + l.h / 2;
  const pts = [[-l.w / 2, -l.h / 2], [l.w / 2, -l.h / 2], [l.w / 2, l.h / 2], [-l.w / 2, l.h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs); const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function groupBounds(list) {
  const bs = list.map(bounds); const x = Math.min(...bs.map((b) => b.x)); const y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
}

// ---------- overlay: seleção, alças, guias ----------
const HANDLES = [['nw', 0, 0, -1, -1], ['n', 50, 0, 0, -1], ['ne', 100, 0, 1, -1], ['e', 100, 50, 1, 0], ['se', 100, 100, 1, 1], ['s', 50, 100, 0, 1], ['sw', 0, 100, -1, 1], ['w', 0, 50, -1, 0]];
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
let guides = []; let hoverId = null; let marquee = null;

function boxHtml(l, cls, handles) {
  const st = `left:${l.x * zoom}px;top:${l.y * zoom}px;width:${l.w * zoom}px;height:${l.h * zoom}px;transform:rotate(${l.rotation || 0}deg)`;
  const hs = handles ? HANDLES.map(([k, x, y]) => `<i class="handle" data-h="${k}" style="left:${x}%;top:${y}%;cursor:${CURSORS[k]}"></i>`).join('') + '<i class="handle rot" data-h="rot" style="left:50%;top:-26px"></i><span style="position:absolute;left:50%;top:-16px;width:1px;height:16px;background:var(--accent)"></span>' : '';
  const hint = cls.includes('crop') ? '<span class="crop-hint">Arraste para enquadrar · role para zoom · Enter para concluir</span>' : '';
  return `<div class="sel-box ${cls}" style="${st}">${hs}${hint}</div>`;
}
function drawOverlay() {
  const ov = $('#overlay'); const list = sel(); let html = '';
  if (hoverId && !selectedIds.includes(hoverId) && byId(hoverId)) html += boxHtml(byId(hoverId), 'hover', false);
  if (cropId && byId(cropId)) html += boxHtml(byId(cropId), 'crop', false);
  else if (list.length === 1) html += boxHtml(list[0], '', !list[0].locked && !editEl);
  else if (list.length > 1) {
    list.forEach((l) => { html += boxHtml(l, 'multi', false); });
    const g = groupBounds(list); html += boxHtml({ ...g, rotation: 0 }, '', false);
  }
  if (marquee) html += `<div class="marquee" style="left:${Math.min(marquee.x0, marquee.x1) * zoom}px;top:${Math.min(marquee.y0, marquee.y1) * zoom}px;width:${Math.abs(marquee.x1 - marquee.x0) * zoom}px;height:${Math.abs(marquee.y1 - marquee.y0) * zoom}px"></div>`;
  html += guides.map((g) => (g.axis === 'x' ? `<i class="guide v" style="left:${g.pos * zoom}px"></i>` : `<i class="guide h" style="top:${g.pos * zoom}px"></i>`)).join('');
  ov.innerHTML = html;
  const { w, h } = canvasSize(config);
  const one1 = one();
  $('#foot-info').textContent = one1 ? `${one1.name} · X ${r1(one1.x)} Y ${r1(one1.y)} · ${r1(one1.w)}×${r1(one1.h)}${one1.rotation ? ` · ${Math.round(one1.rotation)}°` : ''}` : list.length > 1 ? `${list.length} elementos selecionados` : `Canvas ${w}×${h} · ${config.page.widthMm}×${config.page.heightMm} mm`;
}

const toDesign = (e) => { const r = $('#stage').getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
function hitTest(pt) {
  for (let i = config.layers.length - 1; i >= 0; i -= 1) {
    const l = config.layers[i]; if (!l.visible || l.locked) continue;
    const a = ((l.rotation || 0) * Math.PI) / 180; const dx = pt.x - (l.x + l.w / 2); const dy = pt.y - (l.y + l.h / 2);
    const lx = dx * Math.cos(-a) - dy * Math.sin(-a); const ly = dx * Math.sin(-a) + dy * Math.cos(-a);
    const pad = Math.max(0, 6 - Math.min(l.w, l.h) / 2);
    if (Math.abs(lx) <= l.w / 2 + pad && Math.abs(ly) <= l.h / 2 + pad) return l;
  }
  return null;
}

function snapBox(excl, x, y, w, h) {
  const { w: pw, h: ph } = canvasSize(config); const thr = 6 / zoom;
  const xs = [0, pw / 2, pw]; const ys = [0, ph / 2, ph];
  config.layers.forEach((o) => { if (excl.includes(o.id) || !o.visible) return; xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); });
  guides = [];
  const pick = (start, targets, size) => {
    let best = null;
    for (const off of [0, size / 2, size]) for (const t of targets) { const d = t - (start + off); if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, pos: t }; }
    return best;
  };
  const bx = pick(x, xs, w); const by = pick(y, ys, h);
  if (bx) { x += bx.d; guides.push({ axis: 'x', pos: bx.pos }); } else if (gridOn) x = Math.round(x / 5) * 5;
  if (by) { y += by.d; guides.push({ axis: 'y', pos: by.pos }); } else if (gridOn) y = Math.round(y / 5) * 5;
  return { x, y };
}

let drag = null;
function onPointerDown(e) {
  if (e.button !== 0) return;
  closePopover();
  if (editEl) finishTextEdit();
  const handle = e.target.closest('[data-h]');
  const pt = toDesign(e);
  if (cropId) {
    const l = byId(cropId); const hit = hitTest(pt);
    if (l && hit?.id === cropId && cropImg) {
      const m = coverMetrics(cropImg, l.w, l.h, l.zoom, l.cx, l.cy, l.type === 'image' ? l.fit : 'cover');
      drag = { mode: 'crop', start: pt, l0: { ...l }, m };
      $('#overlay').setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    exitCrop();
  }
  const l1 = one();
  if (handle && l1 && !l1.locked) {
    drag = { mode: handle.dataset.h === 'rot' ? 'rotate' : 'resize', h: handle.dataset.h, start: pt, l0: { ...l1 }, ratio: l1.w / l1.h };
  } else {
    const hit = hitTest(pt);
    if (hit) {
      if (e.shiftKey || e.ctrlKey || e.metaKey) setSelection(selectedIds.includes(hit.id) ? selectedIds.filter((i) => i !== hit.id) : [...selectedIds, hit.id]);
      else if (!selectedIds.includes(hit.id)) setSelection([hit.id]);
      const movers = sel().filter((l) => !l.locked);
      if (movers.length && selectedIds.includes(hit.id)) drag = { mode: 'move', start: pt, items: movers.map((l) => ({ l, x: l.x, y: l.y })), box: groupBounds(movers), moved: false };
    } else {
      const base = e.shiftKey ? [...selectedIds] : [];
      if (!e.shiftKey) setSelection([]);
      marquee = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y }; drag = { mode: 'marquee', base };
    }
  }
  if (drag) { $('#overlay').setPointerCapture(e.pointerId); e.preventDefault(); }
}
function onPointerMove(e) {
  const pt = toDesign(e);
  if (!drag) {
    const hit = hitTest(pt); const id = hit?.id || null;
    if (id !== hoverId) { hoverId = id; drawOverlay(); }
    $('#overlay').style.cursor = cropId ? (hit?.id === cropId ? 'grab' : 'default') : hit ? 'move' : 'default'; return;
  }
  const dx = pt.x - drag.start.x; const dy = pt.y - drag.start.y;
  if (drag.mode === 'marquee') {
    marquee.x1 = pt.x; marquee.y1 = pt.y;
    const x0 = Math.min(marquee.x0, marquee.x1); const x1 = Math.max(marquee.x0, marquee.x1); const y0 = Math.min(marquee.y0, marquee.y1); const y1 = Math.max(marquee.y0, marquee.y1);
    const hits = config.layers.filter((l) => { if (!l.visible || l.locked) return false; const b = bounds(l); return b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; }).map((l) => l.id);
    const ids = [...new Set([...drag.base, ...hits])];
    if (ids.join() !== selectedIds.join()) setSelection(ids, { quiet: true });
    drawOverlay(); return;
  }
  if (drag.mode === 'crop') {
    const l = byId(cropId); if (!l) return;
    const a = ((l.rotation || 0) * Math.PI) / 180; const ldx = dx * Math.cos(-a) - dy * Math.sin(-a); const ldy = dx * Math.sin(-a) + dy * Math.cos(-a);
    if (drag.m.offX > 0.01) l.cx = r1(clamp(drag.l0.cx - ldx / drag.m.offX, -1, 1) * 100) / 100 || 0;
    if (drag.m.offY > 0.01) l.cy = r1(clamp(drag.l0.cy - ldy / drag.m.offY, -1, 1) * 100) / 100 || 0;
    paint(); return;
  }
  if (drag.mode === 'move') {
    if (!drag.moved && Math.hypot(dx, dy) * zoom < 3) return; drag.moved = true;
    let nx = drag.box.x + dx; let ny = drag.box.y + dy;
    if (e.altKey) guides = []; else ({ x: nx, y: ny } = snapBox(drag.items.map((i) => i.l.id), nx, ny, drag.box.w, drag.box.h));
    const ddx = nx - drag.box.x; const ddy = ny - drag.box.y;
    drag.items.forEach((i) => { i.l.x = r1(i.x + ddx); i.l.y = r1(i.y + ddy); });
  } else if (drag.mode === 'rotate') {
    const l = one(); if (!l) return;
    const cx = drag.l0.x + drag.l0.w / 2; const cy = drag.l0.y + drag.l0.h / 2;
    let deg = (Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI + 90;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    l.rotation = r1(((deg % 360) + 360) % 360);
  } else if (drag.mode === 'resize') {
    const l = one(); if (!l) return;
    const a = ((drag.l0.rotation || 0) * Math.PI) / 180;
    const ldx = dx * Math.cos(-a) - dy * Math.sin(-a); const ldy = dx * Math.sin(-a) + dy * Math.cos(-a);
    const [, , , sx, sy] = HANDLES.find((h) => h[0] === drag.h);
    let nw = Math.max(4, drag.l0.w + sx * ldx); let nh = Math.max(4, drag.l0.h + sy * ldy);
    if ((e.shiftKey || l.type === 'qr' || l.type === 'photo') && sx && sy) { const r = drag.ratio; if (Math.abs(nw / drag.l0.w) > Math.abs(nh / drag.l0.h)) nh = nw / r; else nw = nh * r; }
    else if (l.type === 'qr') { if (sx) nh = nw; else nw = nh; }
    const lcx = (sx * (nw - drag.l0.w)) / 2; const lcy = (sy * (nh - drag.l0.h)) / 2;
    const gcx = drag.l0.x + drag.l0.w / 2 + lcx * Math.cos(a) - lcy * Math.sin(a);
    const gcy = drag.l0.y + drag.l0.h / 2 + lcx * Math.sin(a) + lcy * Math.cos(a);
    l.w = r1(nw); l.h = r1(nh); l.x = r1(gcx - l.w / 2); l.y = r1(gcy - l.h / 2);
  }
  paint(); drawOverlay(); syncGeometry();
}
function onPointerUp() {
  if (!drag) return; const mode = drag.mode; drag = null; guides = []; marquee = null;
  drawOverlay(); if (mode !== 'marquee') commit(); renderCtx(); renderProps();
}
function onWheel(e) {
  if (cropId && byId(cropId) && hitTest(toDesign(e))?.id === cropId) {
    e.preventDefault(); const l = byId(cropId);
    l.zoom = r1(clamp((l.zoom || 1) * (1 - e.deltaY * 0.0012), l.type === 'photo' ? 1 : 0.2, 5) * 100) / 100;
    paint(); commitSoon(); renderProps(); return;
  }
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }
}

// ---------- seleção ----------
function setSelection(ids, { quiet = false } = {}) {
  if (cropId && !(ids.length === 1 && ids[0] === cropId)) exitCrop(true);
  selectedIds = ids.filter((id) => byId(id));
  if (quiet) { if (tab === 'layers') renderPanel(); return; }
  if (tab === 'layers') renderPanel();
  renderCtx(); renderProps(); drawOverlay();
}

// ---------- edição de texto direto no canvas ----------
function startTextEdit(l) {
  if (l.locked) return;
  editingId = l.id; setSelection([l.id]); paint();
  const ta = document.createElement('textarea'); ta.className = 'inline-edit'; ta.value = l.text; ta.spellcheck = false;
  const pad = (l.padding || 0) * zoom;
  Object.assign(ta.style, { left: `${l.x * zoom}px`, top: `${l.y * zoom}px`, width: `${l.w * zoom}px`, height: `${l.h * zoom}px`, transform: `rotate(${l.rotation || 0}deg)`, font: `${l.italic ? 'italic ' : ''}${l.weight} ${l.size * zoom}px "${l.font}", sans-serif`, color: l.color, textAlign: l.align, lineHeight: String(l.lineHeight || 1.15), letterSpacing: `${(l.letterSpacing || 0) * zoom}px`, padding: `${pad}px`, textTransform: l.uppercase ? 'uppercase' : 'none', background: l.bg && l.bg !== 'transparent' ? l.bg : 'rgba(255,255,255,.85)' });
  $('#stage').appendChild(ta); editEl = ta; ta.focus(); ta.select();
  ta.addEventListener('input', () => { l.text = ta.value; commitSoon(); });
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finishTextEdit(); } });
  ta.addEventListener('blur', () => finishTextEdit());
  drawOverlay();
}
function finishTextEdit() {
  if (!editEl) return; const ta = editEl; editEl = null; editingId = null;
  const l = byId(selectedIds[0]); if (l?.type === 'text') l.text = ta.value;
  ta.remove(); commit(); paint(); renderProps(); renderCtx(); drawOverlay();
}

// ---------- modo de enquadramento (foto/imagem) ----------
async function enterCrop(l) {
  if (!l || l.locked) return;
  const src = l.type === 'photo' ? sample.photoUrl : l.src;
  if (!src) { if (l.type === 'photo') { toast('Escolha uma foto de exemplo para enquadrar.', 'info'); pickFile('sample-crop'); } return; }
  cropImg = await loadImage(src); if (!cropImg) return;
  cropId = l.id; setSelection([l.id]); drawOverlay(); renderCtx();
}
function exitCrop(silent = false) { if (!cropId) return; cropId = null; cropImg = null; commit(); if (!silent) { drawOverlay(); renderCtx(); renderProps(); } }

// ---------- camadas ----------
function renderLayers() {
  const rows = [...config.layers].reverse().map((l) => `<div class="layer-row ${selectedIds.includes(l.id) ? 'on' : ''} ${l.visible ? '' : 'hid'}" draggable="true" data-id="${l.id}">${icon(ICON_FOR[l.type] || 'square', 16)}<span class="nm">${esc(l.name)}</span>
    <button class="icon-btn sm" data-lact="vis" aria-label="Mostrar/ocultar">${icon(l.visible ? 'eye' : 'eyeoff', 15)}</button>
    <button class="icon-btn sm" data-lact="lock" aria-label="Bloquear">${icon(l.locked ? 'lock' : 'unlock', 15)}</button></div>`).join('');
  return `<div class="ed-section"><h3>Camadas</h3><div id="layers" class="stack" style="gap:2px">${rows || '<p class="muted small">Sem camadas. Adicione elementos na aba Elementos.</p>'}</div><p class="muted small" style="margin-top:10px">Arraste para reordenar. Use Shift para selecionar vários.</p></div>`;
}
let dragLayerId = null;
function bindLayerList(panel) {
  panel.addEventListener('click', (e) => {
    const row = e.target.closest('.layer-row'); if (!row || tab !== 'layers') return; const l = byId(row.dataset.id); if (!l) return;
    const act = e.target.closest('[data-lact]')?.dataset.lact;
    if (act === 'vis') { l.visible = !l.visible; commit(); renderPanel(); paint(); renderProps(); drawOverlay(); }
    else if (act === 'lock') { l.locked = !l.locked; commit(); renderPanel(); renderCtx(); drawOverlay(); }
    else if (e.shiftKey || e.ctrlKey || e.metaKey) setSelection(selectedIds.includes(l.id) ? selectedIds.filter((i) => i !== l.id) : [...selectedIds, l.id]);
    else setSelection([l.id]);
  });
  panel.addEventListener('dragstart', (e) => { const row = e.target.closest('.layer-row'); if (!row) return; dragLayerId = row.dataset.id; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  panel.addEventListener('dragend', () => { dragLayerId = null; if (tab === 'layers') renderPanel(); });
  panel.addEventListener('dragover', (e) => { if (!dragLayerId) return; e.preventDefault(); $$('.layer-row', panel).forEach((r) => r.classList.remove('dropline')); e.target.closest('.layer-row')?.classList.add('dropline'); });
  panel.addEventListener('drop', (e) => {
    const row = e.target.closest('.layer-row'); if (!row || !dragLayerId || row.dataset.id === dragLayerId) return; e.preventDefault();
    const from = config.layers.findIndex((l) => l.id === dragLayerId); const [moved] = config.layers.splice(from, 1);
    const to = config.layers.findIndex((l) => l.id === row.dataset.id); config.layers.splice(to + 1, 0, moved);
    commit(); renderPanel(); paint();
  });
}
function reorder(kind) {
  const ids = selectedIds; if (!ids.length) return;
  const layers = config.layers; const picked = layers.filter((l) => ids.includes(l.id)); const rest = layers.filter((l) => !ids.includes(l.id));
  if (kind === 'front') config.layers = [...rest, ...picked];
  else if (kind === 'back') config.layers = [...picked, ...rest];
  else {
    const arr = [...layers]; const dir = kind === 'up' ? 1 : -1;
    const order = dir > 0 ? [...arr.keys()].reverse() : [...arr.keys()];
    for (const i of order) { const j = i + dir; if (ids.includes(arr[i].id) && arr[j] && !ids.includes(arr[j].id)) [arr[i], arr[j]] = [arr[j], arr[i]]; }
    config.layers = arr;
  }
  commit(); refreshAll();
}

// ---------- adicionar / remover / copiar ----------
const cx = (ww) => Math.round((canvasSize(config).w - ww) / 2);
function addLayerObj(l) { config.layers.push(l); commit(); setSelection([l.id]); renderPanel(); paint(); }
function addText(opts = {}) {
  const base = { x: 28, y: Math.round(canvasSize(config).h / 2 - 20), w: canvasSize(config).w - 56, h: 40, size: 22 };
  addLayerObj(L.text(opts.name || 'Texto', opts.text ?? 'Novo texto', { ...base, ...opts.over }));
}
function addShape(kind) {
  const w = kind === 'rect' ? 200 : 120; const h = kind === 'rect' ? 60 : 120;
  const nm = SHAPE_KINDS.find((k) => k[0] === kind)?.[1] || 'Forma';
  addLayerObj(L.shape(nm, { x: cx(w), y: Math.round(canvasSize(config).h / 2 - h / 2), w, h, kind, radius: kind === 'rect' ? 8 : 0 }));
}
function addPhoto(shape) { addLayerObj(L.photo('Foto', { x: cx(110), y: 80, w: 110, h: 110, shape, radius: 14 })); }
function addQr() { addLayerObj(L.qr('QR Code', { x: cx(180), y: 150, w: 180, h: 180 })); }
async function addTokenText(key) {
  if (key === '__new') {
    const name = await promptDialog('Nome do campo (letras minúsculas, números e _). Ex.: turno, empresa_terceira', { title: 'Novo campo do cadastro', confirmText: 'Inserir' });
    key = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''); if (!key) return;
  }
  addText({ name: fieldLabel(key), text: `{{${key}}}`, over: { size: 18, weight: 600, color: '#30241D' } });
}
function removeSelected() { if (!selectedIds.length) return; config.layers = config.layers.filter((l) => !selectedIds.includes(l.id)); selectedIds = []; cropId = null; commit(); refreshAll(); }
function duplicateSelected() {
  const list = sel(); if (!list.length) return; const ids = [];
  list.forEach((l) => { const c = { ...JSON.parse(JSON.stringify(l)), id: uid(), name: `${l.name} (cópia)`, x: l.x + 12, y: l.y + 12, locked: false }; config.layers.push(c); ids.push(c.id); });
  commit(); selectedIds = ids; refreshAll();
}
function copySelected() { clipboard = JSON.parse(JSON.stringify(sel())); if (clipboard.length) toast(`${clipboard.length} elemento(s) copiado(s).`, 'info', 1500); }
function paste() {
  if (!clipboard.length) return; const ids = [];
  clipboard.forEach((l) => { const c = { ...JSON.parse(JSON.stringify(l)), id: uid(), x: l.x + 14, y: l.y + 14 }; config.layers.push(c); ids.push(c.id); });
  clipboard = clipboard.map((l) => ({ ...l, x: l.x + 14, y: l.y + 14 }));
  commit(); selectedIds = ids; refreshAll();
}

function alignTo(kind) {
  const list = sel().filter((l) => !l.locked); if (!list.length) return;
  const { w, h } = canvasSize(config); const box = list.length > 1 ? groupBounds(list) : { x: 0, y: 0, w, h };
  list.forEach((l) => {
    const b = bounds(l); let dx = 0; let dy = 0;
    if (kind === 'L') dx = box.x - b.x; else if (kind === 'C') dx = box.x + box.w / 2 - (b.x + b.w / 2); else if (kind === 'R') dx = box.x + box.w - (b.x + b.w);
    else if (kind === 'T') dy = box.y - b.y; else if (kind === 'M') dy = box.y + box.h / 2 - (b.y + b.h / 2); else if (kind === 'B') dy = box.y + box.h - (b.y + b.h);
    l.x = r1(l.x + dx); l.y = r1(l.y + dy);
  });
  commit(); paint(); drawOverlay(); syncGeometry();
}
function distribute(axis) {
  const list = sel().filter((l) => !l.locked); if (list.length < 3) { toast('Selecione 3 ou mais elementos para distribuir.', 'info'); return; }
  const key = axis === 'h' ? 'x' : 'y'; const size = axis === 'h' ? 'w' : 'h';
  const items = list.map((l) => ({ l, b: bounds(l) })).sort((a, b) => a.b[key] - b.b[key]);
  const first = items[0].b[key]; const last = items.at(-1).b[key] + items.at(-1).b[size];
  const total = items.reduce((s, i) => s + i.b[size], 0); const gap = (last - first - total) / (items.length - 1);
  let pos = first;
  items.forEach((i) => { i.l[key] = r1(i.l[key] + (pos - i.b[key])); pos += i.b[size] + gap; });
  commit(); paint(); drawOverlay(); syncGeometry();
}

// ---------- arquivos / imagens ----------
function pickFile(mode) { const f = $('#img-file'); f.dataset.mode = mode; f.click(); }
async function handleFile(file, mode) {
  try {
    if (mode === 'sample' || mode === 'sample-crop') {
      sample.photoUrl = await fileToDataUrl(file, { maxSide: 700 });
      renderProps(); paint();
      if (mode === 'sample-crop' && one()) enterCrop(one());
      return;
    }
    const dataUrl = await fileToDataUrl(file, { maxSide: mode === 'bg' ? 1400 : 800, type: mode === 'bg' ? 'image/jpeg' : 'image/png' });
    const url = await api.upload(dataUrl, 'logo');
    if (mode === 'new') { const { w } = canvasSize(config); addLayerObj(L.image('Imagem', { x: Math.round((w - 120) / 2), y: 20, w: 120, h: 60, src: url })); return; }
    if (mode === 'bg') { config.canvas.bgImage.src = url; commit(); renderPanel(); paint(); return; }
    const l = one(); if (l) l.src = url;
    commit(); refreshAll();
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- popovers (cores e menus) ----------
let popCleanup = null;
function closePopover() { const p = $('#popover'); if (p.hidden) return; p.hidden = true; p.innerHTML = ''; if (popCleanup) { popCleanup(); popCleanup = null; } commit(); }
function placePopover(anchor) {
  const p = $('#popover'); p.hidden = false; const r = anchor.getBoundingClientRect();
  p.style.left = `${clamp(r.left, 8, window.innerWidth - p.offsetWidth - 8)}px`; p.style.top = `${clamp(r.bottom + 6, 8, window.innerHeight - p.offsetHeight - 8)}px`;
  const off = (e) => { if (!p.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const key = (e) => { if (e.key === 'Escape') closePopover(); };
  setTimeout(() => document.addEventListener('pointerdown', off), 0); document.addEventListener('keydown', key);
  popCleanup = () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', key); };
}
const recentColors = () => { try { return JSON.parse(localStorage.getItem('shecard_recent') || '[]'); } catch { return []; } };
function pushRecent(c) { try { const list = [c, ...recentColors().filter((x) => x !== c)].slice(0, 7); localStorage.setItem('shecard_recent', JSON.stringify(list)); } catch { /* sem storage */ } }
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v);
function openColor(anchor, value, onPick, { allowNone = false } = {}) {
  closePopover();
  const p = $('#popover'); const rec = recentColors();
  const sw = (c) => `<button type="button" data-c="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`;
  p.innerHTML = `<div class="pop-title">Cores do tema</div><div class="swatches">${PALETTE.map(sw).join('')}</div>${rec.length ? `<div class="pop-title">Recentes</div><div class="swatches">${rec.map(sw).join('')}</div>` : ''}
    <div class="pop-row"><input type="color" id="pc-native" value="${isHex(value) ? value : '#000000'}" aria-label="Escolher cor"><input type="text" id="pc-hex" value="${isHex(value) ? value.toUpperCase() : ''}" placeholder="#RRGGBB" aria-label="Código hexadecimal"></div>
    ${allowNone ? '<div class="pop-row"><button type="button" class="btn btn-sm" data-c="transparent" style="width:100%">Sem preenchimento</button></div>' : ''}`;
  placePopover(anchor);
  const apply = (c) => { onPick(c); if (isHex(c)) { $('#pc-native').value = c; $('#pc-hex').value = c.toUpperCase(); pushRecent(c); } };
  p.onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) apply(b.dataset.c); };
  $('#pc-native').oninput = (e) => apply(e.target.value);
  $('#pc-hex').onchange = (e) => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = `#${v}`; if (isHex(v)) apply(v); };
}
function openMenu(anchor, items) {
  closePopover(); const p = $('#popover');
  p.innerHTML = `<div class="menu-list">${items.map((it, i) => (it === '-' ? '<hr style="border:0;border-top:1px solid var(--border);margin:4px 0">' : `<button type="button" data-i="${i}">${it.icon ? icon(it.icon, 16) : ''}${esc(it.label)}</button>`)).join('')}</div>`;
  placePopover(anchor);
  p.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const it = items[Number(b.dataset.i)]; closePopover(); it.run(); };
}
function openSlider(anchor, label, value, min, max, step, onInput) {
  closePopover(); const p = $('#popover');
  p.innerHTML = `<div class="pop-title">${esc(label)}</div><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" style="width:100%"><div class="muted small" id="sv" style="text-align:right">${value}</div>`;
  placePopover(anchor);
  $('input', p).oninput = (e) => { $('#sv').textContent = e.target.value; onInput(Number(e.target.value)); };
}

// ---------- barra contextual ----------
const tb = (act, ic, title, on = false, val = '') => `<button type="button" class="tb ${on ? 'on' : ''}" data-act="${act}" ${val ? `data-val="${val}"` : ''} title="${title}" aria-label="${title}">${/^[a-z0-9-]+$/i.test(ic) ? icon(ic, 17) : ic}</button>`;
const swatchBtn = (prop, val, title) => `<button type="button" class="sw" data-color="${prop}" title="${title}" aria-label="${title}" style="background:${val && val !== 'transparent' ? val : 'repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 50%/10px 10px'}"></button>`;
const sepH = '<span class="sep"></span>';

function renderCtx() {
  const box = $('#ctx'); const list = sel(); const l = one();
  if (!list.length) { box.innerHTML = '<span class="hint">Clique em um elemento do crachá para editar, ou adicione novos pelo painel à esquerda. Dica: arraste em uma área vazia para selecionar vários.</span>'; return; }
  if (list.length > 1) {
    box.innerHTML = `<strong style="margin-right:6px">${list.length} selecionados</strong>${[['L', 'al-l', 'Alinhar à esquerda'], ['C', 'al-c', 'Centralizar horizontalmente'], ['R', 'al-r', 'Alinhar à direita'], ['T', 'al-t', 'Alinhar ao topo'], ['M', 'al-m', 'Centralizar verticalmente'], ['B', 'al-b', 'Alinhar à base']].map(([k, ic, t]) => tb('al', ic, t, false, k)).join('')}${sepH}${tb('dist', 'dist-h', 'Distribuir na horizontal', false, 'h')}${tb('dist', 'dist-v', 'Distribuir na vertical', false, 'v')}${sepH}${tb('front', 'up', 'Trazer para frente')}${tb('back', 'down', 'Enviar para trás')}${sepH}${tb('dup', 'clone', 'Duplicar (Ctrl+D)')}${tb('del', 'trash', 'Remover (Del)')}`;
    return;
  }
  let html = '';
  if (cropId === l.id) {
    html = `<strong style="margin-right:8px">Enquadrar</strong><label class="muted small" style="margin-right:6px">Zoom</label><input type="range" data-p="zoom" min="${l.type === 'photo' ? 1 : 0.2}" max="5" step="0.05" value="${l.zoom || 1}"><button type="button" class="btn btn-sm" data-act="crop-reset" style="margin-left:8px">Centralizar</button><button type="button" class="btn btn-sm btn-primary" data-act="crop-done" style="margin-left:6px">Concluir</button>`;
    box.innerHTML = html; return;
  }
  if (l.type === 'text') {
    html += `<select data-p="font" aria-label="Fonte" style="width:140px">${FONTS.map((f) => `<option ${f === l.font ? 'selected' : ''}>${f}</option>`).join('')}</select>`;
    html += `<span class="grp">${tb('size', '−', 'Diminuir tamanho', false, '-1')}<input type="number" class="num" data-p="size" value="${l.size}" min="6" max="200" aria-label="Tamanho">${tb('size', '+', 'Aumentar tamanho', false, '1')}</span>`;
    html += sepH + swatchBtn('color', l.color, 'Cor do texto');
    html += `<span class="grp">${tb('bold', '<b>B</b>', 'Negrito', l.weight >= 700)}${tb('italic', '<i style="font-family:serif">I</i>', 'Itálico', l.italic)}${tb('underline', '<u>U</u>', 'Sublinhado', l.underline)}${tb('upper', '<span style="font-size:13px">aA</span>', 'Maiúsculas', l.uppercase)}</span>`;
    html += sepH + `<span class="grp">${['left', 'center', 'right'].map((a) => tb('align', `align${a}`, `Alinhar ${a === 'left' ? 'à esquerda' : a === 'right' ? 'à direita' : 'ao centro'}`, l.align === a, a)).join('')}</span>`;
  } else if (l.type === 'shape') {
    html += `<span class="mini-label" style="margin:0 2px 0 0">Preench.</span>${swatchBtn('fill', l.fill, 'Cor de preenchimento')}`;
    html += tb('grad', '<span style="font-size:12px">Degradê</span>', 'Degradê', l.gradient);
    if (l.gradient) html += swatchBtn('fill2', l.fill2, 'Segunda cor do degradê');
    html += sepH + `<span class="mini-label" style="margin:0 2px 0 0">Contorno</span>${swatchBtn('stroke', l.stroke, 'Cor do contorno')}<input type="number" class="num" data-p="strokeWidth" value="${l.strokeWidth}" min="0" max="30" step="0.5" aria-label="Espessura do contorno">`;
    html += `${sepH}<select data-p="kind" aria-label="Tipo de forma">${SHAPE_KINDS.map(([k, n]) => `<option value="${k}" ${k === l.kind ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  } else if (l.type === 'photo') {
    html += `<select data-p="shape" aria-label="Formato da moldura">${PHOTO_SHAPES.map(([k, n]) => `<option value="${k}" ${k === l.shape ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    html += `${sepH}<span class="mini-label" style="margin:0 2px 0 0">Borda</span>${swatchBtn('borderColor', l.borderColor, 'Cor da borda')}<input type="number" class="num" data-p="borderWidth" value="${l.borderWidth}" min="0" max="20" step="0.5" aria-label="Espessura da borda">`;
    html += sepH + tb('crop', 'crop', 'Enquadrar foto (duplo clique)') + tb('gray', '<span style="font-size:12px">P&amp;B</span>', 'Preto e branco', l.grayscale);
  } else if (l.type === 'image') {
    html += `<button type="button" class="btn btn-sm" data-act="replace-img">${icon('upload', 15)}Trocar</button><button type="button" class="btn btn-sm btn-ghost" data-act="default-logo">Logo padrão</button>${sepH}`;
    html += `<select data-p="fit" aria-label="Ajuste"><option value="contain" ${l.fit === 'contain' ? 'selected' : ''}>Conter</option><option value="cover" ${l.fit === 'cover' ? 'selected' : ''}>Preencher</option></select>${tb('crop', 'crop', 'Enquadrar imagem (duplo clique)')}${tb('gray', '<span style="font-size:12px">P&amp;B</span>', 'Preto e branco', l.grayscale)}`;
  } else if (l.type === 'qr') {
    html += `<span class="mini-label" style="margin:0 2px 0 0">Código</span>${swatchBtn('dark', l.dark, 'Cor do código')}<span class="mini-label" style="margin:0 2px 0 6px">Fundo</span>${swatchBtn('light', l.light, 'Cor de fundo')}`;
  }
  html += sepH + tb('opacity', '<span style="font-size:12px">Opac.</span>', 'Transparência') + (l.type === 'photo' || l.type === 'image' ? tb('flip', 'flip', 'Espelhar', l.flipX) : '') + tb('order', 'layers', 'Posição e alinhamento') + sepH + tb('dup', 'clone', 'Duplicar (Ctrl+D)') + tb('lock', l.locked ? 'lock' : 'unlock', l.locked ? 'Desbloquear' : 'Bloquear', l.locked) + tb('del', 'trash', 'Remover (Del)');
  box.innerHTML = html;
}

function colorProp(prop, value, final = false) {
  const targets = sel(); if (!targets.length) return;
  targets.forEach((t) => { t[prop] = value; });
  paint(); renderCtxSwatches(); syncProps(); if (final) commit(); else commitSoon();
}
function renderCtxSwatches() { const l = one(); if (!l) return; $$('#ctx [data-color]').forEach((b) => { const v = l[b.dataset.color]; b.style.background = v && v !== 'transparent' ? v : 'repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 50%/10px 10px'; }); }

function ctxAction(act, el) {
  const l = one(); const list = sel(); const val = el?.dataset.val;
  switch (act) {
    case 'al': alignTo(val); return;
    case 'dist': distribute(val); return;
    case 'front': reorder('front'); return;
    case 'back': reorder('back'); return;
    case 'dup': duplicateSelected(); return;
    case 'del': removeSelected(); return;
    default:
  }
  if (!l) return;
  if (act === 'size') { l.size = clamp(l.size + Number(val), 6, 200); }
  else if (act === 'bold') l.weight = l.weight >= 700 ? 400 : 700;
  else if (act === 'italic') l.italic = !l.italic;
  else if (act === 'underline') l.underline = !l.underline;
  else if (act === 'upper') l.uppercase = !l.uppercase;
  else if (act === 'align') l.align = val;
  else if (act === 'grad') l.gradient = !l.gradient;
  else if (act === 'gray') l.grayscale = !l.grayscale;
  else if (act === 'flip') l.flipX = !l.flipX;
  else if (act === 'lock') { l.locked = !l.locked; }
  else if (act === 'crop') { enterCrop(l); return; }
  else if (act === 'crop-done') { exitCrop(); return; }
  else if (act === 'crop-reset') { l.zoom = 1; l.cx = 0; l.cy = 0; }
  else if (act === 'replace-img') { pickFile('replace'); return; }
  else if (act === 'default-logo') l.src = 'assets/logo.png';
  else if (act === 'opacity') { openSlider(el, 'Transparência (%)', Math.round((l.opacity ?? 1) * 100), 0, 100, 1, (v) => { list.forEach((t) => { t.opacity = v / 100; }); paint(); syncProps(); commitSoon(); }); return; }
  else if (act === 'order') {
    openMenu(el, [
      { label: 'Trazer para frente', icon: 'up', run: () => reorder('front') }, { label: 'Avançar', icon: 'up', run: () => reorder('up') },
      { label: 'Recuar', icon: 'down', run: () => reorder('down') }, { label: 'Enviar para trás', icon: 'down', run: () => reorder('back') }, '-',
      { label: 'Centralizar na horizontal', icon: 'al-c', run: () => alignTo('C') }, { label: 'Centralizar na vertical', icon: 'al-m', run: () => alignTo('M') },
      { label: 'Alinhar à esquerda', icon: 'al-l', run: () => alignTo('L') }, { label: 'Alinhar à direita', icon: 'al-r', run: () => alignTo('R') },
      { label: 'Alinhar ao topo', icon: 'al-t', run: () => alignTo('T') }, { label: 'Alinhar à base', icon: 'al-b', run: () => alignTo('B') },
    ]); return;
  } else return;
  commit(); renderCtx(); renderProps(); paint(); drawOverlay(); if (tab === 'layers') renderPanel();
}

// ---------- painel lateral ----------
const TEXT_STYLES = [
  ['Título', { size: 30, weight: 800, font: 'Montserrat', h: 44 }, 'Adicionar um título'],
  ['Subtítulo', { size: 18, weight: 600, font: 'Montserrat', h: 30 }, 'Adicionar um subtítulo'],
  ['Corpo', { size: 14, weight: 400, font: 'Inter', h: 26 }, 'Adicionar um pouco de texto'],
  ['Etiqueta', { size: 11, weight: 700, font: 'Inter', uppercase: true, letterSpacing: 2.5, h: 22 }, 'Etiqueta'],
];
const SHAPE_SVG = {
  rect: '<rect x="3" y="6" width="18" height="12" rx="2"/>', ellipse: '<ellipse cx="12" cy="12" rx="9" ry="9"/>', triangle: '<path d="M12 4 21 20H3Z"/>',
  diamond: '<path d="M12 3 21 12 12 21 3 12Z"/>', hexagon: '<path d="M7 4h10l5 8-5 8H7l-5-8Z"/>', star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9Z"/>',
};
const shapeIcon = (k) => `<svg class="shape" viewBox="0 0 24 24" fill="currentColor" opacity=".85">${SHAPE_SVG[k]}</svg>`;

function panelElements() {
  const known = ['nome', 'funcao', 'setor', 'empresa', 'validade', 'emissao'];
  const custom = tokensIn(config).filter((k) => !BUILTIN_FIELDS[k]);
  return `<div class="ed-section"><h3>Texto</h3>${TEXT_STYLES.map(([n, o, ph], i) => `<button class="text-style" data-add="text" data-i="${i}" style="font:${o.weight} ${Math.min(o.size, 24)}px '${o.font}';${o.uppercase ? 'text-transform:uppercase;letter-spacing:2px;' : ''}">${n}</button>`).join('')}</div>
    <div class="ed-section"><h3>Campos do cadastro</h3><p class="muted small" style="margin-bottom:8px">Texto que muda em cada crachá.</p><div class="token-chips">${[...known, ...custom].map((k) => `<button type="button" class="chip" data-add="token" data-k="${k}">${esc(fieldLabel(k))}</button>`).join('')}<button type="button" class="chip" data-add="token" data-k="__new">+ Campo novo</button></div></div>
    <div class="ed-section"><h3>Formas</h3><div class="tile-grid">${SHAPE_KINDS.map(([k, n]) => `<button class="tile" data-add="shape" data-k="${k}">${shapeIcon(k)}${n}</button>`).join('')}</div></div>
    <div class="ed-section"><h3>Foto e QR Code</h3><div class="tile-grid">${PHOTO_SHAPES.slice(0, 5).map(([k, n]) => `<button class="tile" data-add="photo" data-k="${k}">${icon('user', 24)}Foto ${n.toLowerCase()}</button>`).join('')}<button class="tile" data-add="qr">${icon('qr', 24)}QR Code</button></div></div>
    <div class="ed-section"><h3>Imagem / logo</h3><button class="drop" data-add="image">${icon('upload', 22)}Enviar imagem</button><button class="btn btn-sm btn-ghost" style="margin-top:8px" data-add="logo">Usar logo padrão</button></div>`;
}
function panelTemplates() {
  return `<div class="ed-section"><h3>Modelos</h3><p class="muted small" style="margin-bottom:10px">Substitui os elementos do layout atual. Dá para desfazer com Ctrl+Z.</p><div class="preset-grid">${Object.entries(PRESETS).map(([k, p]) => `<button class="tpl-card" data-tpl="${k}"><canvas width="170" height="240" data-k="${k}"></canvas><strong>${p.label}</strong><small>${p.hint}</small></button>`).join('')}</div></div>`;
}
function panelBackground() {
  const cv = config.canvas; const g = cv.bgGradient; const bi = cv.bgImage;
  return `<div class="ed-section"><h3>Cor de fundo</h3><div class="swatches" style="grid-template-columns:repeat(7,1fr)">${PALETTE.map((c) => `<button type="button" data-bgc="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
      <div class="pop-row"><input type="color" data-c="background" value="${isHex(cv.background) ? cv.background : '#ffffff'}" aria-label="Cor de fundo"><span class="muted small">Qualquer cor</span></div></div>
    <div class="ed-section"><h3>Degradê</h3><label class="inline-check"><input type="checkbox" data-c="bgGradient.on" ${g.on ? 'checked' : ''}> Usar degradê</label>
      ${g.on ? `<div class="prop-grid" style="margin-top:10px"><label><span class="mini-label">Segunda cor</span><input type="color" data-c="bgGradient.color2" value="${isHex(g.color2) ? g.color2 : '#ffffff'}"></label><label><span class="mini-label">Ângulo (${g.angle}°)</span><input type="range" data-c="bgGradient.angle" min="0" max="360" step="5" value="${g.angle}"></label></div>` : ''}
      <div class="tile-grid" style="margin-top:10px">${GRADIENT_PRESETS.map(([a, b, ang], i) => `<button class="bg-swatch" data-grad="${i}" style="background:linear-gradient(${ang}deg,${a},${b})" aria-label="Degradê ${i + 1}"></button>`).join('')}</div></div>
    <div class="ed-section"><h3>Imagem de fundo</h3>${bi.src ? `<div class="prop-grid"><div class="full row wrap"><button class="btn btn-sm" data-bgimg="replace">${icon('upload', 15)}Trocar</button><button class="btn btn-sm btn-ghost" data-bgimg="remove">Remover</button></div>
        <label><span class="mini-label">Ajuste</span><select data-c="bgImage.fit"><option value="cover" ${bi.fit === 'cover' ? 'selected' : ''}>Preencher</option><option value="contain" ${bi.fit === 'contain' ? 'selected' : ''}>Conter</option></select></label>
        <label><span class="mini-label">Opacidade</span><input type="range" data-c="bgImage.opacity" min="0" max="1" step="0.05" value="${bi.opacity}"></label>
        <label><span class="mini-label">Zoom</span><input type="range" data-c="bgImage.zoom" min="0.5" max="4" step="0.05" value="${bi.zoom}"></label>
        <label><span class="mini-label">Posição X</span><input type="range" data-c="bgImage.cx" min="-1" max="1" step="0.05" value="${bi.cx}"></label>
        <label><span class="mini-label">Posição Y</span><input type="range" data-c="bgImage.cy" min="-1" max="1" step="0.05" value="${bi.cy}"></label></div>` : `<button class="drop" data-bgimg="replace">${icon('image', 22)}Enviar imagem de fundo</button>`}</div>
    <div class="ed-section"><h3>Borda do crachá</h3><div class="prop-grid"><label><span class="mini-label">Cor</span><input type="color" data-c="borderColor" value="${isHex(cv.borderColor) ? cv.borderColor : '#e4d9cb'}"></label>
      <label><span class="mini-label">Espessura</span><input type="number" data-c="borderWidth" value="${cv.borderWidth}" min="0" max="12" step="0.5"></label>
      <label class="full"><span class="mini-label">Cantos arredondados (${cv.radius})</span><input type="range" data-c="radius" min="0" max="60" value="${cv.radius}"></label></div></div>`;
}
function panelPage() {
  const p = config.page; const custom = p.preset === 'custom';
  return `<div class="ed-section"><h3>Layout</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Empresa (preenche o campo Empresa)</span><input type="text" data-m="company" value="${esc(meta.company)}"></label>
      <label class="full inline-check"><input type="checkbox" data-idm="1" ${config.idMode ? 'checked' : ''}> <span>O QR usa o ID no link, em vez do NOME_ARQUIVO (terceiros)</span></label>
      <label class="full inline-check"><input type="checkbox" data-ask="1" ${config.askCompany ? 'checked' : ''}> <span>Pedir a empresa na hora de gerar o crachá (terceiros esporádicos)</span></label>
      <label class="full inline-check"><input type="checkbox" data-m="isDefault" ${meta.isDefault ? 'checked' : ''}> <span>Usar como layout padrão da equipe</span></label></div></div>
    <div class="ed-section"><h3>Tamanho da página</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Formato de impressão</span><select data-pg="preset">${Object.entries(PAGE_PRESETS).map(([k, v]) => `<option value="${k}" ${k === p.preset ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
      <label><span class="mini-label">Largura (mm)</span><input type="number" data-pg="widthMm" value="${p.widthMm}" min="20" max="700" step="0.1" inputmode="decimal"></label>
      <label><span class="mini-label">Altura (mm)</span><input type="number" data-pg="heightMm" value="${p.heightMm}" min="20" max="700" step="0.1" inputmode="decimal"></label>
      <button type="button" class="btn btn-sm full" data-act2="resetback">Restaurar o verso padrão (Regras de Ouro)</button>
      <button type="button" class="btn btn-sm full" data-act2="swap">Girar orientação (${p.widthMm >= p.heightMm ? 'horizontal' : 'vertical'})</button>
      <label class="full inline-check"><input type="checkbox" id="rescale" checked> <span>Reposicionar elementos ao mudar a proporção</span></label></div>
      <p class="muted small" style="margin-top:10px">Digite qualquer medida em milímetros (aceita decimais, ex.: 53,98 × 85,6). O PDF sai exatamente nesse tamanho de página; na impressão escolha “Tamanho real / 100%”, sem “ajustar à página”.</p></div>
    <div class="ed-section"><h3>Impressão no cartão PVC</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Resolução do PDF</span><select data-pr="dpi">${[300, 600, 1200].map((d) => `<option value="${d}" ${Number(config.print?.dpi || 300) === d ? 'selected' : ''}>${d} dpi${d === 300 ? ' (padrão)' : ''}</option>`).join('')}</select></label>
      <label><span class="mini-label">Ajuste horizontal (mm)</span><input type="number" data-pr="offsetXMm" value="${config.print?.offsetXMm || 0}" min="-5" max="5" step="0.1" inputmode="decimal"></label>
      <label><span class="mini-label">Ajuste vertical (mm)</span><input type="number" data-pr="offsetYMm" value="${config.print?.offsetYMm || 0}" min="-5" max="5" step="0.1" inputmode="decimal"></label></div>
      <p class="muted small" style="margin-top:10px">Se a impressão sair deslocada no cartão, imprima um teste e corrija aqui (positivo = para a direita / para baixo). O ajuste vale para este layout.</p></div>`;
}
function panelLibrary() {
  const items = layouts.map((l) => ({ id: l.id, name: l.id === meta.id ? meta.name : l.name, isDefault: l.id === meta.id ? meta.isDefault : l.isDefault, page: l.id === meta.id ? config.page : l.config.page }));
  if (meta.isNew) items.unshift({ id: meta.id, name: meta.name || 'Novo layout', isDefault: meta.isDefault, page: config.page, unsaved: true });
  return `<div class="ed-section"><div class="row spread" style="margin-bottom:10px"><h3 style="margin:0">Layouts da equipe</h3><button class="btn btn-sm btn-primary" data-lib="new">${icon('plus', 15)}Novo</button></div>
    <div class="stack" style="gap:2px">${items.map((l) => `<button class="layout-item ${l.id === meta.id ? 'on' : ''}" data-id="${l.id}"><span style="flex:1;min-width:0"><strong>${esc(l.name)}</strong><small>${esc((PAGE_PRESETS[l.page?.preset]?.label || 'Personalizado').split(' (')[0])}${l.unsaved ? ' · não salvo' : ''}</small></span>${l.isDefault ? `<span class="badge-tag gold">${icon('star', 12)}padrão</span>` : ''}</button>`).join('')}</div>
    <div class="row wrap" style="margin-top:12px;gap:4px"><button class="btn btn-sm btn-ghost" data-lib="dup">${icon('clone', 15)}Duplicar</button><button class="btn btn-sm btn-ghost" data-lib="del">${icon('trash', 15)}Excluir</button><button class="btn btn-sm btn-ghost" data-lib="export">${icon('download', 15)}Exportar</button><button class="btn btn-sm btn-ghost" data-lib="import">${icon('upload', 15)}Importar</button></div></div>`;
}
function renderPanel() {
  const html = { elements: panelElements, templates: panelTemplates, background: panelBackground, page: panelPage, layers: renderLayers, library: panelLibrary }[tab]();
  $('#panel').innerHTML = html;
  $$('#rail button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'templates') $$('#panel canvas').forEach((c) => renderBadge(c, configFromPreset(c.dataset.k, config.page), { name: 'NOME', fileName: '000', company: meta.company, data: {}, url: 'https://exemplo.com' }, { scale: 0.5, placeholders: true }));
}

function panelAction(e) {
  const b = e.target.closest('button'); if (!b) return;
  const add = b.dataset.add;
  if (add === 'text') { const [n, o] = TEXT_STYLES[Number(b.dataset.i)]; addText({ name: n, text: n === 'Etiqueta' ? 'ETIQUETA' : n, over: { ...o } }); }
  else if (add === 'token') addTokenText(b.dataset.k);
  else if (add === 'shape') addShape(b.dataset.k);
  else if (add === 'photo') addPhoto(b.dataset.k);
  else if (add === 'qr') addQr();
  else if (add === 'image') pickFile('new');
  else if (add === 'logo') { const { w } = canvasSize(config); addLayerObj(L.image('Logo', { x: Math.round((w - 120) / 2), y: 20, w: 120, h: 40, src: 'assets/logo.png' })); }
  else if (b.dataset.tpl) applyTemplate(b.dataset.tpl);
  else if (b.dataset.bgc) { config.canvas.background = b.dataset.bgc; commit(); renderPanel(); paint(); }
  else if (b.dataset.grad !== undefined) { const [c1, c2, ang] = GRADIENT_PRESETS[Number(b.dataset.grad)]; config.canvas.background = c1; config.canvas.bgGradient = { on: true, color2: c2, angle: ang }; commit(); renderPanel(); paint(); }
  else if (b.dataset.bgimg === 'replace') pickFile('bg');
  else if (b.dataset.bgimg === 'remove') { config.canvas.bgImage.src = ''; commit(); renderPanel(); paint(); }
  else if (b.dataset.act2 === 'resetback') { full.back = defaultBack(full.page); selectedIds = []; commit(); refreshAll(); toast('Verso padrão restaurado (use o botão Verso para editar).', 'success'); }
  else if (b.dataset.act2 === 'swap') { const p = config.page; applyPage({ preset: 'custom', widthMm: p.heightMm, heightMm: p.widthMm }); }
  else if (b.dataset.lib) libraryAction(b.dataset.lib);
  else if (b.classList.contains('layout-item')) switchLayout(b.dataset.id);
}

async function applyTemplate(key) {
  if (config.layers.length && !(await confirmDialog('Substituir os elementos atuais por este modelo?', { title: 'Aplicar modelo', confirmText: 'Aplicar' }))) return;
  config.layers = (PRESETS[key] || PRESETS.corporate).build(); selectedIds = []; commit(); refreshAll();
}

function applyPage(next) {
  const old = config.page; const oldRatio = old.heightMm / old.widthMm; const newRatio = next.heightMm / next.widthMm;
  const rescale = $('#rescale')?.checked !== false;
  if (rescale && Math.abs(newRatio - oldRatio) > 0.001) {
    const k = newRatio / oldRatio;
    [full.layers, full.back.layers].forEach((arr) => arr.forEach((l) => { l.y = r1(l.y * k); if (l.type === 'shape' || l.type === 'text') l.h = r1(l.h * k); }));
  }
  const mm = (v, d) => Math.round(clamp(Number(v) || d, 20, 700) * 10) / 10;
  config.page = { preset: next.preset, widthMm: mm(next.widthMm, 100), heightMm: mm(next.heightMm, 150) };
  commit(); renderPanel(); if (fitMode) fit(); else applyZoom();
}

// ---------- propriedades (painel direito) ----------
const num = (p, v, o = {}) => `<label><span class="mini-label">${o.label}</span><input type="number" data-p="${p}" value="${r1(v)}" step="${o.step || 1}" ${o.min !== undefined ? `min="${o.min}"` : ''} ${o.max !== undefined ? `max="${o.max}"` : ''}></label>`;
const colorIn = (attr, v, label) => `<label><span class="mini-label">${label}</span><input type="color" ${attr} value="${isHex(v) ? v : '#000000'}"></label>`;
const selIn = (p, v, label, opts) => `<label><span class="mini-label">${label}</span><select data-p="${p}">${opts.map(([val, text]) => `<option value="${val}" ${String(val) === String(v) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
const range = (p, v, label, min, max, step) => `<label><span class="mini-label">${label}</span><input type="range" data-p="${p}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;

function sampleProps() {
  const extras = tokensIn(config).filter((k) => !['nome', 'arquivo', 'empresa', 'url', 'emissao'].includes(k));
  return `<div class="ed-section"><h3>Dados de exemplo</h3><p class="muted small" style="margin-bottom:10px">Só para visualizar aqui. Os dados reais vêm do cadastro.</p><div class="prop-grid">
      <label class="full"><span class="mini-label">Nome</span><input type="text" data-s="name" value="${esc(sample.name)}"></label>
      ${extras.map((k) => `<label class="full"><span class="mini-label">${esc(fieldLabel(k))}</span><input type="${BUILTIN_FIELDS[k]?.type === 'date' ? 'date' : 'text'}" data-sd="${k}" value="${esc(sample.data[k] || '')}"></label>`).join('')}
      <div class="full row wrap"><button class="btn btn-sm" data-pact="sample-photo">${icon('user', 15)}${sample.photoUrl ? 'Trocar foto de exemplo' : 'Foto de exemplo'}</button>${sample.photoUrl ? '<button class="btn btn-sm btn-ghost" data-pact="sample-clear">Remover</button>' : ''}</div></div></div>
    <div class="ed-section" style="border:0"><p class="muted small">Selecione um elemento para ajustar posição, tamanho, cores e efeitos com precisão. Os campos do cadastro (como <code>{{nome}}</code>) são trocados em cada crachá.</p></div>`;
}
function shadowProps(l) {
  return `<div class="ed-section"><h3>Sombra</h3><label class="inline-check"><input type="checkbox" data-p="shadow" ${l.shadow ? 'checked' : ''}> Ativar sombra</label>
    ${l.shadow ? `<div class="prop-grid" style="margin-top:10px">${num('shadowBlur', l.shadowBlur, { label: 'Desfoque', min: 0, max: 60 })}${num('shadowY', l.shadowY, { label: 'Deslocar Y', min: -40, max: 40 })}${num('shadowX', l.shadowX, { label: 'Deslocar X', min: -40, max: 40 })}</div>` : ''}</div>`;
}
function layerProps(l) {
  const t = l.type; let specific = '';
  if (t === 'text') specific = `<div class="ed-section"><h3>Texto</h3>
      <label class="field"><span class="mini-label">Conteúdo (aceita campos)</span><textarea data-p="text" rows="3" id="text-input">${esc(l.text)}</textarea></label>
      <span class="mini-label" style="margin-top:10px">Inserir campo do cadastro</span><div class="token-chips">${[...Object.keys(BUILTIN_FIELDS).filter((k) => k !== 'url'), ...tokensIn(config).filter((k) => !BUILTIN_FIELDS[k])].map((k) => `<button type="button" class="chip" data-token="${k}">${esc(fieldLabel(k))}</button>`).join('')}<button type="button" class="chip" data-token="__new">+ Campo novo</button></div></div>
    <div class="ed-section"><h3>Tipografia</h3><div class="prop-grid">
      ${selIn('weight', l.weight, 'Peso', [[400, 'Normal'], [500, 'Médio'], [600, 'Semibold'], [700, 'Negrito'], [800, 'Extra']])}${selIn('valign', l.valign, 'Vertical', [['top', 'Topo'], ['middle', 'Meio'], ['bottom', 'Base']])}
      ${num('lineHeight', l.lineHeight, { label: 'Entrelinha', step: 0.05, min: 0.8, max: 3 })}${num('letterSpacing', l.letterSpacing, { label: 'Espaço entre letras', step: 0.5, min: -5, max: 30 })}
      ${num('padding', l.padding || 0, { label: 'Margem interna', min: 0, max: 60 })}
      <label class="inline-check full"><input type="checkbox" data-p="shrink" ${l.shrink ? 'checked' : ''}> Reduzir para caber na caixa</label></div></div>
    <div class="ed-section"><h3>Caixa e contorno</h3><div class="prop-grid">
      <label><span class="mini-label">Fundo da caixa</span><span class="row" style="gap:6px"><input type="color" data-p="bg" value="${isHex(l.bg) ? l.bg : '#ffffff'}"><button class="btn btn-sm btn-ghost" data-pact="no-bg" type="button">Nenhum</button></span></label>
      ${num('bgRadius', l.bgRadius || 0, { label: 'Cantos da caixa', min: 0, max: 60 })}
      ${num('strokeW', l.strokeW || 0, { label: 'Contorno do texto', min: 0, max: 10, step: 0.5 })}${colorIn('data-p="strokeColor"', l.strokeColor, 'Cor do contorno')}</div></div>`;
  else if (t === 'qr') specific = `<div class="ed-section"><h3>QR Code</h3><div class="prop-grid">
      <label class="full"><span class="mini-label">Conteúdo (aceita campos)</span><input type="text" data-p="value" value="${esc(l.value)}"></label>
      ${num('margin', l.margin, { label: 'Margem (módulos)', min: 0, max: 8 })}${selIn('ecc', l.ecc || 'H', 'Correção de erro', [['L', 'Baixa'], ['M', 'Média'], ['Q', 'Alta'], ['H', 'Máxima']])}</div></div>`;
  else if (t === 'photo') specific = `<div class="ed-section"><h3>Foto do colaborador</h3><div class="prop-grid">
      ${num('radius', l.radius, { label: 'Raio (arredondada)', min: 0, max: 100 })}${range('zoom', l.zoom || 1, 'Zoom do enquadramento', 1, 5, 0.05)}
      ${range('cx', l.cx || 0, 'Posição horizontal', -1, 1, 0.05)}${range('cy', l.cy || 0, 'Posição vertical', -1, 1, 0.05)}
      <div class="full row wrap"><button class="btn btn-sm" data-pact="crop" type="button">${icon('crop', 15)}Enquadrar com o mouse</button></div></div>
      <p class="muted small" style="margin-top:10px">O enquadramento vale para todas as fotos deste layout. O cadastro pede a foto sempre que esta camada estiver visível.</p></div>`;
  else if (t === 'image') specific = `<div class="ed-section"><h3>Imagem</h3><div class="prop-grid">${num('radius', l.radius, { label: 'Cantos', min: 0, max: 200 })}${range('zoom', l.zoom || 1, 'Zoom', 0.2, 5, 0.05)}${range('cx', l.cx || 0, 'Posição X', -1, 1, 0.05)}${range('cy', l.cy || 0, 'Posição Y', -1, 1, 0.05)}</div></div>`;
  else if (t === 'shape') specific = `<div class="ed-section"><h3>Forma</h3><div class="prop-grid">
      ${num('radius', l.radius, { label: 'Cantos (retângulo)', min: 0, max: 200 })}${num('strokeWidth', l.strokeWidth, { label: 'Espessura contorno', min: 0, max: 30, step: 0.5 })}
      ${colorIn('data-p="fill"', l.fill, 'Preenchimento')}${colorIn('data-p="stroke"', l.stroke, 'Contorno')}
      <label class="inline-check full"><input type="checkbox" data-p="gradient" ${l.gradient ? 'checked' : ''}> Degradê</label>
      ${l.gradient ? `${colorIn('data-p="fill2"', l.fill2, 'Segunda cor')}${range('angle', l.angle ?? 90, 'Ângulo', 0, 360, 5)}` : ''}
      <label class="inline-check full"><input type="checkbox" data-p="dash" ${l.dash ? 'checked' : ''}> Contorno tracejado</label></div></div>`;
  return `<div class="ed-section"><input type="text" data-p="name" value="${esc(l.name)}" style="font-weight:650;height:34px;margin-bottom:12px" aria-label="Nome da camada">
    <div class="prop-grid" id="geo">${num('x', l.x, { label: 'X' })}${num('y', l.y, { label: 'Y' })}${num('w', l.w, { label: 'Largura', min: 2 })}${num('h', l.h, { label: 'Altura', min: 2 })}${num('rotation', l.rotation, { label: 'Rotação (°)', min: -360, max: 360 })}${range('opacity', l.opacity, 'Opacidade', 0, 1, 0.05)}</div></div>${specific}${shadowProps(l)}`;
}
function multiProps(list) { return `<div class="ed-section"><h3>${list.length} elementos</h3><p class="muted small">Arraste para mover em grupo. Use a barra acima para alinhar, distribuir, duplicar ou remover. Selecione um único elemento para editar as propriedades.</p></div>`; }
function renderProps() {
  const list = sel(); const l = one();
  const keep = document.activeElement?.closest?.('#props') ? document.activeElement : null;
  if (keep && keep.tagName === 'INPUT' && keep.type !== 'range') return; // não destrói o campo em edição
  $('#props').innerHTML = l ? layerProps(l) : list.length > 1 ? multiProps(list) : sampleProps();
}
function syncProps() {
  const l = one(); if (!l) return;
  $$('#props [data-p]').forEach((i) => { if (document.activeElement !== i && i.dataset.p in l && i.type !== 'checkbox') i.value = i.type === 'number' ? r1(l[i.dataset.p]) : l[i.dataset.p]; });
}
function syncGeometry() { syncProps(); }

function setPath(obj, path, value) { const keys = path.split('.'); let o = obj; keys.slice(0, -1).forEach((k) => { o = o[k]; }); o[keys.at(-1)] = value; }
const parseVal = (el) => (el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? (el.value === '' ? 0 : Number(el.value)) : el.tagName === 'SELECT' && /^\d+$/.test(el.value) ? Number(el.value) : el.value);

function onPropInput(e) {
  const el = e.target; const targets = sel(); const isChange = e.type === 'change';
  if (el.dataset.p && targets.length) {
    const v = parseVal(el); targets.forEach((l) => { l[el.dataset.p] = v; });
    if (el.dataset.p === 'name' && tab === 'layers') renderPanel();
    if (['gradient', 'shadow', 'kind', 'shape', 'font', 'fit'].includes(el.dataset.p) && isChange) { commit(); renderProps(); renderCtx(); paint(); drawOverlay(); return; }
    if (el.dataset.p === 'size' || el.dataset.p === 'zoom') syncProps();
  } else if (el.dataset.c) { setPath(config.canvas, el.dataset.c, parseVal(el)); if (isChange && el.dataset.c === 'bgGradient.on') { commit(); renderPanel(); paint(); return; } }
  else if (el.dataset.pg) {
    if (!isChange) return; const k = el.dataset.pg; const v = parseVal(el); const p = config.page;
    if (k === 'preset') { const pr = PAGE_PRESETS[v]; applyPage({ preset: v, widthMm: v === 'custom' ? p.widthMm : pr.widthMm, heightMm: v === 'custom' ? p.heightMm : pr.heightMm }); }
    else applyPage({ ...p, preset: 'custom', [k]: v });
    return;
  } else if (el.dataset.pr) {
    if (!isChange) return; const k = el.dataset.pr; const v = Number(el.value) || 0;
    config.print = { dpi: 300, offsetXMm: 0, offsetYMm: 0, ...(config.print || {}), [k]: k === 'dpi' ? v : clamp(v, -5, 5) }; commit(); return;
  } else if (el.dataset.idm) { config.idMode = !!el.checked; }
  else if (el.dataset.ask) { config.askCompany = !!el.checked; }
  else if (el.dataset.m) { meta[el.dataset.m] = parseVal(el); if (el.dataset.m === 'name') $('#layout-name').value = meta.name; }
  else if (el.dataset.s) sample.name = el.value;
  else if (el.dataset.sd) sample.data[el.dataset.sd] = el.value;
  else return;
  paint(); drawOverlay();
  if (isChange) { commit(); if (el.dataset.p === 'text' || el.dataset.p === 'value') renderProps(); renderCtx(); } else commitSoon();
}

async function propClick(e) {
  const l = one(); const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pact === 'no-bg' && l) { l.bg = ''; commit(); renderProps(); paint(); }
  else if (b.dataset.pact === 'crop' && l) enterCrop(l);
  else if (b.dataset.pact === 'sample-photo') pickFile('sample');
  else if (b.dataset.pact === 'sample-clear') { sample.photoUrl = ''; renderProps(); paint(); }
  else if (b.dataset.token && l) {
    let key = b.dataset.token;
    if (key === '__new') {
      const name = await promptDialog('Nome do campo (letras minúsculas, números e _). Ex.: turno, empresa_terceira', { title: 'Novo campo do cadastro', confirmText: 'Inserir' });
      key = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''); if (!key) return;
    }
    const ta = $('#text-input'); const ins = `{{${key}}}`; const s = ta.selectionStart ?? ta.value.length; const en = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(en); l.text = ta.value; commit(); renderProps(); paint();
  }
}

// ---------- layouts (biblioteca) ----------
const confirmDiscard = async () => !dirty || confirmDialog('Há alterações não salvas neste layout. Descartar?', { title: 'Alterações não salvas', confirmText: 'Descartar', danger: true });
async function switchLayout(id) {
  if (id === meta.id) return; if (!(await confirmDiscard())) return;
  const l = layouts.find((x) => x.id === id); if (l) openLayout(l);
}
function openLayout(l) {
  meta = { id: l.id, name: l.name, company: l.company || '', isDefault: !!l.isDefault, isNew: !!l.isNew };
  full = JSON.parse(JSON.stringify(ensureV2(l.config))); config = makeView(full); side = 'front'; syncSide(); selectedIds = []; cropId = null; past.length = 0; future.length = 0; lastSnap = snap();
  $('#layout-name').value = meta.name;
  setDirty(!!l.isNew); updateHistoryButtons(); refreshAll(); fit();
}
function syncSide() { $$('[data-side]').forEach((b) => b.classList.toggle('btn-primary', b.dataset.side === side)); }
function setSide(next) {
  if (next === side) return;
  if (editEl) finishTextEdit(); if (cropId) exitCrop(true);
  side = next; selectedIds = []; syncSide(); refreshAll(); fit();
}
function refreshAll() { renderPanel(); renderCtx(); renderProps(); applyZoom(); }

async function saveLayout() {
  if (editEl) finishTextEdit(); if (cropId) exitCrop(true);
  const btn = $('#save-layout'); setBusy(btn, true, 'Salvando…');
  try {
    if (!meta.name.trim()) throw new Error('Dê um nome ao layout (campo no topo do editor).');
    const res = await api.saveLayout({ id: meta.id, name: meta.name.trim(), company: meta.company, isDefault: meta.isDefault, config: full });
    layouts = setLayoutsCache(res.layouts); const saved = layouts.find((l) => l.id === res.layout.id);
    meta = { id: saved.id, name: saved.name, company: saved.company, isDefault: saved.isDefault, isNew: false };
    lastSnap = snap(); past.length = 0; future.length = 0; updateHistoryButtons(); setDirty(false); renderPanel(); renderProps();
    toast(`Layout salvo (versão ${saved.version}).`, 'success');
  } catch (e) { toast(e.message, 'error'); } finally { setBusy(btn, false); }
}

function newLayoutFrom(presetKey) {
  getSettings().then((st) => openLayout({ id: crypto.randomUUID(), name: `Novo layout (${PRESETS[presetKey].label})`, company: meta?.company || st.company || FALLBACK_COMPANY, isDefault: false, config: applyLogo(configFromPreset(presetKey, config?.page), st.logoUrl), isNew: true }));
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

async function libraryAction(act) {
  if (act === 'new') {
    if (!(await confirmDiscard())) return;
    $('#preset-grid').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button class="preset" data-k="${k}"><canvas width="170" height="240" data-k="${k}" style="width:100%;border-radius:8px;border:1px solid var(--border);margin-bottom:8px;background:#fff"></canvas><strong>${p.label}</strong><small>${p.hint}</small></button>`).join('');
    $('#new-dialog').showModal();
    $$('#preset-grid canvas').forEach((c) => renderBadge(c, configFromPreset(c.dataset.k), { name: 'NOME', fileName: '000', company: meta.company, data: {}, url: 'https://exemplo.com' }, { scale: 0.5, placeholders: true }));
  } else if (act === 'dup') { const copy = JSON.parse(JSON.stringify(config)); copy.layers.forEach((l) => { l.id = uid(); }); openLayout({ id: crypto.randomUUID(), name: `${meta.name} (cópia)`, company: meta.company, isDefault: false, config: copy, isNew: true }); }
  else if (act === 'del') deleteLayout();
  else if (act === 'export') downloadBlob(new Blob([JSON.stringify({ name: meta.name, company: meta.company, config }, null, 2)], { type: 'application/json' }), `layout-${meta.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`);
  else if (act === 'import') $('#import-file').click();
}

// ---------- eventos globais ----------
function bind() {
  $$('[data-side]').forEach((b) => b.addEventListener('click', () => setSide(b.dataset.side)));
  const ov = $('#overlay');
  ov.addEventListener('pointerdown', onPointerDown); ov.addEventListener('pointermove', onPointerMove); ov.addEventListener('pointerup', onPointerUp); ov.addEventListener('pointercancel', onPointerUp);
  ov.addEventListener('pointerleave', () => { if (!drag && hoverId) { hoverId = null; drawOverlay(); } });
  ov.addEventListener('dblclick', (e) => {
    const hit = hitTest(toDesign(e)); if (!hit) return;
    if (hit.type === 'text') startTextEdit(hit); else if (hit.type === 'photo' || hit.type === 'image') enterCrop(hit);
  });
  $('#viewport').addEventListener('wheel', onWheel, { passive: false });
  $('#rail').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; renderPanel(); });
  const panel = $('#panel'); panel.addEventListener('click', panelAction); panel.addEventListener('input', onPropInput); panel.addEventListener('change', onPropInput); bindLayerList(panel);
  const props = $('#props'); props.addEventListener('input', onPropInput); props.addEventListener('change', onPropInput); props.addEventListener('click', propClick);
  const ctx = $('#ctx');
  ctx.addEventListener('input', onPropInput); ctx.addEventListener('change', onPropInput);
  ctx.addEventListener('click', (e) => {
    const c = e.target.closest('[data-color]');
    if (c) { const prop = c.dataset.color; const l = one(); if (l) openColor(c, l[prop], (v) => colorProp(prop, v), { allowNone: prop === 'fill' }); return; }
    const a = e.target.closest('[data-act]'); if (a) ctxAction(a.dataset.act, a);
  });
  $('#layout-name').addEventListener('input', (e) => { meta.name = e.target.value; commitSoon(); if (tab === 'library') renderPanel(); });
  $('#grid-toggle').addEventListener('click', toggleGrid);
  $('#undo').addEventListener('click', undo); $('#redo').addEventListener('click', redo);
  $('#zoom-in').addEventListener('click', () => setZoom(zoom * 1.15)); $('#zoom-out').addEventListener('click', () => setZoom(zoom / 1.15)); $('#zoom-label').addEventListener('click', fit);
  $('#save-layout').addEventListener('click', saveLayout); $('#versions-btn').addEventListener('click', showVersions); $('#versions-close').addEventListener('click', () => $('#versions-dialog').close());
  $('#img-file').addEventListener('change', (e) => { const f = e.target.files[0]; const mode = e.target.dataset.mode; e.target.value = ''; if (f) handleFile(f, mode); });
  window.addEventListener('resize', () => { if (fitMode) fit(); });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', onKey);
  $('#preset-grid').addEventListener('click', (e) => { const b = e.target.closest('.preset'); if (!b) return; $('#new-dialog').close(); setDirty(false); newLayoutFrom(b.dataset.k); });
  $('#new-close').addEventListener('click', () => $('#new-dialog').close());
  $('#import-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!(await confirmDiscard())) return; openLayout({ id: crypto.randomUUID(), name: d.name || 'Layout importado', company: d.company || meta.company, config: d.config || d, isNew: true }); toast('Layout importado. Revise e salve.', 'success'); } catch { toast('Arquivo de layout inválido.', 'error'); }
  });
  document.addEventListener('themechange', () => paint());
}
function toggleGrid() { gridOn = !gridOn; $('#stage').classList.toggle('grid', gridOn); $('#grid-toggle').classList.toggle('on', gridOn); toast(gridOn ? 'Grade ligada: elementos encaixam de 5 em 5.' : 'Grade desligada.', 'info', 1600); }

function onKey(e) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  const mod = e.ctrlKey || e.metaKey; const key = e.key.toLowerCase();
  if (mod && key === 's') { e.preventDefault(); saveLayout(); return; }
  if (typing || document.querySelector('dialog[open]')) return;
  if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && key === 'y') { e.preventDefault(); redo(); }
  else if (mod && key === 'd') { e.preventDefault(); duplicateSelected(); }
  else if (mod && key === 'c') { copySelected(); }
  else if (mod && key === 'v') { e.preventDefault(); paste(); }
  else if (mod && key === 'a') { e.preventDefault(); setSelection(config.layers.filter((l) => l.visible && !l.locked).map((l) => l.id)); }
  else if (key === 'g' && !mod) toggleGrid();
  else if (e.key === 'Enter' && cropId) exitCrop();
  else if (e.key === 'Enter' && one()?.type === 'text') { e.preventDefault(); startTextEdit(one()); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
  else if (e.key === 'Escape') { if (cropId) exitCrop(); else setSelection([]); }
  else if (e.key.startsWith('Arrow') && selectedIds.length) {
    e.preventDefault(); const d = e.shiftKey ? 10 : 1;
    sel().filter((l) => !l.locked).forEach((l) => { if (e.key === 'ArrowLeft') l.x -= d; if (e.key === 'ArrowRight') l.x += d; if (e.key === 'ArrowUp') l.y -= d; if (e.key === 'ArrowDown') l.y += d; });
    paint(); drawOverlay(); syncGeometry(); commitSoon();
  }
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
