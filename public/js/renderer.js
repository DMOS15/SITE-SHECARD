// Renderizador único do crachá (canvas 2D). Preview, editor, impressão e PDF usam exatamente este código.
import { canvasSize, fillTemplate } from './layout-model.js';

const imageCache = new Map();
const qrCache = new Map();

export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) return imageCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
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
  for (let i = 0; i < 60; i += 1) {
    ctx.font = fontStr(l, size);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${l.letterSpacing || 0}px`;
    const lines = wrap(ctx, text, l.w);
    const height = lines.length * size * (l.lineHeight || 1.15);
    const widest = Math.max(...lines.map((s) => ctx.measureText(s).width), 0);
    if (!l.shrink || size <= min || (height <= l.h + 0.5 && widest <= l.w + 0.5)) return { lines, size };
    size -= 1;
  }
  ctx.font = fontStr(l, size);
  return { lines: wrap(ctx, text, l.w), size };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
}

function shapePath(ctx, l) {
  if (l.shape === 'circle') { ctx.beginPath(); ctx.ellipse(l.w / 2, l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2); }
  else roundRectPath(ctx, 0, 0, l.w, l.h, l.shape === 'rounded' ? l.radius : l.shape === 'square' ? 0 : l.radius);
}

function drawCover(ctx, img, w, h, fit = 'cover') {
  const s = fit === 'cover' ? Math.max(w / img.width, h / img.height) : Math.min(w / img.width, h / img.height);
  const dw = img.width * s; const dh = img.height * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function drawLayer(ctx, l, badge, config, images, opts) {
  ctx.save();
  ctx.translate(l.x + l.w / 2, l.y + l.h / 2);
  if (l.rotation) ctx.rotate((l.rotation * Math.PI) / 180);
  ctx.translate(-l.w / 2, -l.h / 2);
  ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity ?? 1));

  if (l.type === 'shape') {
    ctx.fillStyle = l.fill; ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth || 0;
    if (l.kind === 'ellipse') { ctx.beginPath(); ctx.ellipse(l.w / 2, l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2); }
    else if (l.kind === 'line') { ctx.beginPath(); ctx.rect(0, 0, l.w, l.h); }
    else roundRectPath(ctx, 0, 0, l.w, l.h, l.radius || 0);
    if (l.fill && l.fill !== 'transparent') ctx.fill();
    if (l.strokeWidth > 0) ctx.stroke();
  } else if (l.type === 'text') {
    const text = fillTemplate(l.text, badge, config);
    const shown = l.uppercase ? text.toLocaleUpperCase('pt-BR') : text;
    if (shown.trim() || opts.placeholders) {
      const content = shown.trim() ? shown : (opts.placeholders ? ' ' : '');
      const { lines, size } = fitText(ctx, l, content);
      ctx.fillStyle = l.color; ctx.textBaseline = 'top';
      const lh = size * (l.lineHeight || 1.15);
      const total = lines.length * lh;
      const top = l.valign === 'top' ? 0 : l.valign === 'bottom' ? l.h - total : (l.h - total) / 2;
      ctx.textAlign = l.align || 'center';
      const ax = l.align === 'left' ? 0 : l.align === 'right' ? l.w : l.w / 2;
      lines.forEach((line, i) => ctx.fillText(line, ax, top + i * lh + (lh - size) / 2 - size * 0.04));
    }
  } else if (l.type === 'qr') {
    const value = fillTemplate(l.value, badge, config).trim();
    const side = Math.min(l.w, l.h);
    ctx.fillStyle = l.light; ctx.fillRect(0, 0, l.w, l.h);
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
    ctx.save(); shapePath(ctx, l); ctx.clip();
    if (img) drawCover(ctx, img, l.w, l.h, 'cover');
    else if (opts.placeholders) {
      ctx.fillStyle = '#E6DED4'; ctx.fillRect(0, 0, l.w, l.h);
      ctx.fillStyle = '#A8998A'; ctx.font = `600 ${Math.max(9, l.w * 0.14)}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(l.placeholder || 'FOTO', l.w / 2, l.h / 2);
    }
    ctx.restore();
    if (l.borderWidth > 0) { ctx.save(); ctx.translate(0, 0); shapePath(ctx, l); ctx.lineWidth = l.borderWidth * 2; ctx.strokeStyle = l.borderColor; ctx.clip(); ctx.stroke(); ctx.restore(); }
  } else if (l.type === 'image') {
    const img = images.get(l.src || '');
    if (img) {
      ctx.save(); roundRectPath(ctx, 0, 0, l.w, l.h, l.radius || 0); ctx.clip(); drawCover(ctx, img, l.w, l.h, l.fit); ctx.restore();
    } else if (opts.placeholders) {
      ctx.strokeStyle = '#B5A798'; ctx.setLineDash([4, 3]); ctx.strokeRect(0.5, 0.5, l.w - 1, l.h - 1);
      ctx.fillStyle = '#B5A798'; ctx.font = '600 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('IMAGEM', l.w / 2, l.h / 2);
    }
  }
  ctx.restore();
}

/**
 * Desenha o crachá no canvas. `scale` = pixels por unidade de design.
 * opts.placeholders: mostra espaços reservados (foto/imagem vazias) — use true só no editor/preview.
 */
export async function renderBadge(canvas, config, badge, { scale = 1, placeholders = false } = {}) {
  const { w, h } = canvasSize(config);
  await ensureFonts(config);
  const sources = new Set([badge.photoUrl, ...config.layers.filter((l) => l.type === 'image').map((l) => l.src)].filter(Boolean));
  const images = new Map(await Promise.all([...sources].map(async (s) => [s, await loadImage(s)])));
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const c = config.canvas;
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, c.radius || 0); ctx.clip();
  ctx.fillStyle = c.background; ctx.fillRect(0, 0, w, h);
  for (const l of config.layers) if (l.visible) drawLayer(ctx, l, badge, config, images, { placeholders });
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
