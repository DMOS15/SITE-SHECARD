// Renderizador único do crachá (canvas 2D). Preview, editor, impressão e PDF usam exatamente este código.
import { canvasSize, fillTemplate } from './layout-model.js';

const imageCache = new Map();
const qrCache = new Map();

export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) return imageCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imageCache.set(src, p);
  return p;
}

function qrMatrix(text, ecc = 'H') {
  const key = `${ecc}|${text}`;
  if (qrCache.has(key)) return qrCache.get(key);
  if (typeof QRCode === 'undefined') return null; // biblioteca ainda não carregou
  const holder = document.createElement('div');
  const level = QRCode.CorrectLevel[ecc] ?? QRCode.CorrectLevel.H;
  let model = null;
  try { model = new QRCode(holder, { text, width: 32, height: 32, correctLevel: level })._oQRCode; } catch { return null; }
  const count = model.getModuleCount();
  const rows = [];
  for (let r = 0; r < count; r += 1) { const row = []; for (let c = 0; c < count; c += 1) row.push(model.isDark(r, c)); rows.push(row); }
  const result = { count, rows };
  qrCache.set(key, result);
  return result;
}

const fontStr = (l, size) => `${l.italic ? 'italic ' : ''}${l.weight || 400} ${size}px "${l.font || 'Inter'}", system-ui, sans-serif`;

export async function ensureFonts(config) {
  if (!document.fonts?.load) return;
  const jobs = [];
  for (const l of config.layers) if (l.type === 'text' && l.visible) jobs.push(document.fonts.load(fontStr(l, 16), 'AaÇã0'));
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 2500))]);
}

function wrap(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    if (!words.length) { lines.push(''); continue; }
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) {
        if (!line && ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) { if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { lines.push(chunk); chunk = ch; } else chunk += ch; }
          line = chunk;
        } else line = test;
      } else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

export function fitText(ctx, l, text) {
  let size = l.size;
  const min = Math.max(6, Math.round(l.size * 0.4));
  const pad = l.padding || 0;
  const boxW = Math.max(1, l.w - pad * 2); const boxH = Math.max(1, l.h - pad * 2);
  for (let i = 0; i < 60; i += 1) {
    ctx.font = fontStr(l, size);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${l.letterSpacing || 0}px`;
    const lines = wrap(ctx, text, boxW);
    const height = lines.length * size * (l.lineHeight || 1.15);
    const widest = Math.max(...lines.map((s) => ctx.measureText(s).width), 0);
    if (!l.shrink || size <= min || (height <= boxH + 0.5 && widest <= boxW + 0.5)) return { lines, size };
    size -= 1;
  }
  ctx.font = fontStr(l, size);
  return { lines: wrap(ctx, text, boxW), size };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
}

function starPath(ctx, w, h, points = 5, inner = 0.45) {
  const cx = w / 2; const cy = h / 2; ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const a = (Math.PI * i) / points - Math.PI / 2; const k = i % 2 ? inner : 1;
    const x = cx + Math.cos(a) * (w / 2) * k; const y = cy + Math.sin(a) * (h / 2) * k;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

/** Contorno de uma forma de moldura (foto) ou de forma gráfica dentro da caixa 0,0,w,h. */
export function outlinePath(ctx, kind, w, h, radius = 0) {
  if (kind === 'circle' || kind === 'ellipse') { ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
  else if (kind === 'triangle') { ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); }
  else if (kind === 'diamond') { ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w, h / 2); ctx.lineTo(w / 2, h); ctx.lineTo(0, h / 2); ctx.closePath(); }
  else if (kind === 'hexagon') { ctx.beginPath(); [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]].forEach(([px, py], i) => (i ? ctx.lineTo(px * w, py * h) : ctx.moveTo(px * w, py * h))); ctx.closePath(); }
  else if (kind === 'star') starPath(ctx, w, h);
  else if (kind === 'squircle') roundRectPath(ctx, 0, 0, w, h, Math.min(w, h) * 0.32);
  else if (kind === 'square') roundRectPath(ctx, 0, 0, w, h, 0);
  else roundRectPath(ctx, 0, 0, w, h, radius || 0); // rect / rounded
}

function gradientFor(ctx, w, h, c1, c2, angle = 90) {
  const a = ((angle - 90) * Math.PI) / 180; const cx = w / 2; const cy = h / 2;
  const len = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
  const dx = (Math.cos(a) * len) / 2; const dy = (Math.sin(a) * len) / 2;
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  return g;
}

/** Métricas do enquadramento (cover + zoom + deslocamento). cx/cy ∈ [-1, 1]. */
export function coverMetrics(img, w, h, zoom = 1, cx = 0, cy = 0, fit = 'cover') {
  const base = fit === 'contain' ? Math.min(w / img.width, h / img.height) : Math.max(w / img.width, h / img.height);
  const s = base * Math.max(0.2, zoom || 1);
  const dw = img.width * s; const dh = img.height * s;
  const offX = Math.max(0, (dw - w) / 2); const offY = Math.max(0, (dh - h) / 2);
  return { s, dw, dh, offX, offY, x: (w - dw) / 2 - (cx || 0) * offX, y: (h - dh) / 2 - (cy || 0) * offY };
}

function drawFramed(ctx, img, l, fit) {
  const m = coverMetrics(img, l.w, l.h, l.zoom, l.cx, l.cy, fit);
  ctx.save();
  if (l.flipX) { ctx.translate(l.w, 0); ctx.scale(-1, 1); }
  if (l.grayscale && 'filter' in ctx) ctx.filter = 'grayscale(1)';
  ctx.drawImage(img, m.x, m.y, m.dw, m.dh);
  ctx.restore();
}

function setShadow(ctx, l, scale) {
  if (!l.shadow) return false;
  ctx.shadowColor = l.shadowColor || 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = (l.shadowBlur ?? 8) * scale;
  ctx.shadowOffsetX = (l.shadowX ?? 0) * scale; ctx.shadowOffsetY = (l.shadowY ?? 3) * scale;
  return true;
}
const clearShadow = (ctx) => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };

function drawLayer(ctx, l, badge, config, images, opts) {
  const scale = opts.scale || 1;
  ctx.save();
  ctx.translate(l.x + l.w / 2, l.y + l.h / 2);
  if (l.rotation) ctx.rotate((l.rotation * Math.PI) / 180);
  ctx.translate(-l.w / 2, -l.h / 2);
  ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity ?? 1));

  if (l.type === 'shape') {
    const fill = l.gradient ? gradientFor(ctx, l.w, l.h, l.fill, l.fill2 || l.fill, l.angle ?? 90) : l.fill;
    ctx.fillStyle = fill; ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth || 0;
    outlinePath(ctx, l.kind === 'line' ? 'rect' : l.kind, l.w, l.h, l.radius);
    setShadow(ctx, l, scale);
    if (l.fill && l.fill !== 'transparent') ctx.fill();
    clearShadow(ctx);
    if (l.strokeWidth > 0) { if (l.dash) ctx.setLineDash([l.strokeWidth * 2.5, l.strokeWidth * 2]); ctx.stroke(); ctx.setLineDash([]); }
  } else if (l.type === 'text') {
    const text = fillTemplate(l.text, badge, config);
    const shown = l.uppercase ? text.toLocaleUpperCase('pt-BR') : text;
    if (l.bg && l.bg !== 'transparent') { ctx.fillStyle = l.bg; roundRectPath(ctx, 0, 0, l.w, l.h, l.bgRadius || 0); ctx.fill(); }
    if (shown.trim() || opts.placeholders) {
      const content = shown.trim() ? shown : (opts.placeholders ? ' ' : '');
      const { lines, size } = fitText(ctx, l, content);
      const pad = l.padding || 0;
      ctx.fillStyle = l.color; ctx.textBaseline = 'top';
      const lh = size * (l.lineHeight || 1.15);
      const total = lines.length * lh;
      const top = l.valign === 'top' ? pad : l.valign === 'bottom' ? l.h - total - pad : (l.h - total) / 2;
      ctx.textAlign = l.align || 'center';
      const ax = l.align === 'left' ? pad : l.align === 'right' ? l.w - pad : l.w / 2;
      setShadow(ctx, l, scale);
      lines.forEach((line, i) => {
        const y = top + i * lh + (lh - size) / 2 - size * 0.04;
        if (l.strokeW > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = l.strokeW * 2; ctx.strokeStyle = l.strokeColor || '#000'; ctx.strokeText(line, ax, y); }
        ctx.fillText(line, ax, y);
      });
      clearShadow(ctx);
      if (l.underline) { // sublinhado simples por linha
        ctx.fillStyle = l.color; ctx.textBaseline = 'top';
        lines.forEach((line, i) => {
          const wdt = ctx.measureText(line).width; const y = top + i * lh + lh * 0.92;
          const x0 = l.align === 'left' ? pad : l.align === 'right' ? l.w - pad - wdt : (l.w - wdt) / 2;
          ctx.fillRect(x0, y, wdt, Math.max(0.8, size * 0.06));
        });
      }
    }
  } else if (l.type === 'qr') {
    const value = fillTemplate(l.value, badge, config).trim();
    const side = Math.min(l.w, l.h);
    setShadow(ctx, l, scale);
    ctx.fillStyle = l.light; ctx.fillRect(0, 0, l.w, l.h);
    clearShadow(ctx);
    const m = value ? qrMatrix(value, l.ecc || 'H') : null;
    if (m) {
      const unit = side / (m.count + (l.margin ?? 2) * 2);
      const ox = (l.w - side) / 2 + (l.margin ?? 2) * unit; const oy = (l.h - side) / 2 + (l.margin ?? 2) * unit;
      const path = new Path2D();
      for (let r = 0; r < m.count; r += 1) for (let c = 0; c < m.count; c += 1) if (m.rows[r][c]) path.rect(ox + c * unit, oy + r * unit, unit + 0.001, unit + 0.001);
      ctx.fillStyle = l.dark; ctx.fill(path);
    } else if (opts.placeholders) {
      ctx.strokeStyle = '#999'; ctx.setLineDash([4, 3]); ctx.strokeRect(1, 1, l.w - 2, l.h - 2);
    }
  } else if (l.type === 'photo') {
    const img = images.get(badge.photoUrl || '');
    if (l.shadow) { setShadow(ctx, l, scale); ctx.fillStyle = '#fff'; outlinePath(ctx, l.shape, l.w, l.h, l.radius); ctx.fill(); clearShadow(ctx); }
    ctx.save(); outlinePath(ctx, l.shape, l.w, l.h, l.radius); ctx.clip();
    if (img) drawFramed(ctx, img, l, 'cover');
    else if (opts.placeholders) {
      ctx.fillStyle = '#E6DED4'; ctx.fillRect(0, 0, l.w, l.h);
      // silhueta
      ctx.fillStyle = '#C9BCAD';
      ctx.beginPath(); ctx.arc(l.w / 2, l.h * 0.38, l.w * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(l.w / 2, l.h * 0.92, l.w * 0.34, l.h * 0.34, 0, Math.PI, 0); ctx.fill();
    }
    ctx.restore();
    if (l.borderWidth > 0) { ctx.save(); outlinePath(ctx, l.shape, l.w, l.h, l.radius); ctx.lineWidth = l.borderWidth * 2; ctx.strokeStyle = l.borderColor; ctx.clip(); ctx.stroke(); ctx.restore(); }
  } else if (l.type === 'image') {
    const img = images.get(l.src || '');
    if (img) {
      if (l.shadow) { setShadow(ctx, l, scale); ctx.fillStyle = '#fff'; roundRectPath(ctx, 0, 0, l.w, l.h, l.radius || 0); ctx.fill(); clearShadow(ctx); }
      ctx.save(); roundRectPath(ctx, 0, 0, l.w, l.h, l.radius || 0); ctx.clip(); drawFramed(ctx, img, l, l.fit); ctx.restore();
    } else if (opts.placeholders) {
      ctx.strokeStyle = '#B5A798'; ctx.setLineDash([4, 3]); ctx.strokeRect(0.5, 0.5, l.w - 1, l.h - 1);
      ctx.fillStyle = '#B5A798'; ctx.font = '600 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('IMAGEM', l.w / 2, l.h / 2);
    }
  }
  ctx.restore();
}

async function drawBackground(ctx, c, w, h, images) {
  ctx.fillStyle = c.background; ctx.fillRect(0, 0, w, h);
  if (c.bgGradient?.on) { ctx.fillStyle = gradientFor(ctx, w, h, c.background, c.bgGradient.color2 || c.background, c.bgGradient.angle ?? 180); ctx.fillRect(0, 0, w, h); }
  const img = c.bgImage?.src ? images.get(c.bgImage.src) : null;
  if (img) {
    ctx.save(); ctx.globalAlpha = c.bgImage.opacity ?? 1;
    const m = coverMetrics(img, w, h, c.bgImage.zoom || 1, c.bgImage.cx || 0, c.bgImage.cy || 0, c.bgImage.fit || 'cover');
    ctx.drawImage(img, m.x, m.y, m.dw, m.dh); ctx.restore();
  }
}

/**
 * Desenha o crachá no canvas. `scale` = pixels por unidade de design.
 * opts.placeholders: mostra espaços reservados (foto/imagem vazias) — use true só no editor/preview.
 * opts.hideLayerId: não desenha essa camada (usado na edição de texto direto no canvas).
 */
export async function renderBadge(canvas, config, badge, { scale = 1, placeholders = false, hideLayerId = null } = {}) {
  const { w, h } = canvasSize(config);
  await ensureFonts(config);
  const sources = new Set([badge.photoUrl, config.canvas.bgImage?.src, ...config.layers.filter((l) => l.type === 'image').map((l) => l.src)].filter(Boolean));
  const images = new Map(await Promise.all([...sources].map(async (s) => [s, await loadImage(s)])));
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const c = config.canvas;
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, c.radius || 0); ctx.clip();
  await drawBackground(ctx, c, w, h, images);
  for (const l of config.layers) if (l.visible && l.id !== hideLayerId) drawLayer(ctx, l, badge, config, images, { placeholders, scale });
  ctx.restore();
  if (c.borderWidth > 0) { roundRectPath(ctx, c.borderWidth / 2, c.borderWidth / 2, w - c.borderWidth, h - c.borderWidth, Math.max(0, (c.radius || 0) - c.borderWidth / 2)); ctx.strokeStyle = c.borderColor; ctx.lineWidth = c.borderWidth; ctx.stroke(); }
  return canvas;
}

/** Canvas de alta resolução para exportação. */
export async function renderForExport(config, badge, dpi = 300) {
  const px = (config.page.widthMm / 25.4) * dpi;
  const scale = px / canvasSize(config).w;
  return renderBadge(document.createElement('canvas'), config, badge, { scale, placeholders: false });
}
