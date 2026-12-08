// Verso padrão do crachá: "SHE CARD – Regras de Ouro" (opção 2 da ordem de serviço da Jundtécnica).
// Desenhado em vetor (canvas) numa grade de 540 x 856 (1 unidade = 0,1 mm, cartão CR80 retrato 54 x 85,6 mm).
import { loadImage } from './renderer.js';

const W = 540; const H = 856;
const OLIVE = '#6D7F3C'; const YELLOW = '#F7D555'; const INK = '#2F2D22'; const GOLD = '#D9A93A'; const GOLD_DK = '#8B6914'; const GLYPH = '#5B4713';
const LOGO = '/assets/jde-peets-escuro.png';

export const BACK_TEXT = {
  title: 'REGRAS DE OURO',
  sections: [
    { head: 'PERMISSÃO DE TRABALHO', hw: 210, y: 240.5, lines: ['Necessário a abertura da permissão de trabalho para atividades não', 'rotineiras ou atividades de alto risco. Para toda permissão de trabalho é', 'necessário a realização da análise de risco – WLMRA.'] },
    { head: 'LOTOTO - Bloqueio, Etiquetagem e Teste', hw: 318, y: 342, lines: ['Ao intervir em máquinas, equipamentos ou energias diretas, necessário o', 'bloqueio da fonte de energia para a eliminação do contato aos perigos', 'de movimentos, agarramentos ou choques elétricos.'] },
    { head: 'TRABALHO EM ALTURA', hw: 173, y: 446, lines: ['Somente realize trabalho em altura se for habilitado (NR-35), com', 'Permissão de Trabalho e WLMRA autorizadas, portando os EPI’s e meios', 'de acesso adequados.'] },
    { head: 'ELETRICIDADE', hw: 112, y: 549, lines: ['Todos os serviços com eletricidade serão executados exclusivamente por', 'profissionais autorizados, com treinamento de NR-10 atualizado e', 'portando os EPI’s adequados.'] },
    { head: 'SEGURANÇA DOS TORRADORES', hw: 246, y: 651, lines: ['Em emergências com torradores, o sistema automático deve operar sem', 'intervenção humana, sem interrupções ou manipulações que comprometam', 'o funcionamento seguro do Safety Standard.'] },
  ],
};

const font = (w, s) => `${w} ${s}px "Oswald", "Arial Narrow", sans-serif`;
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
/** Escreve o texto centralizado com a largura exata `target` (tamanho calculado pela medida). */
function fitCenter(ctx, text, cx, cy, target, weight, color, spacing = 0) {
  ctx.font = font(weight, 100); if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  const size = Math.min(60, Math.max(8, (target / Math.max(1, ctx.measureText(text).width)) * 100));
  ctx.font = font(weight, size); if ('letterSpacing' in ctx) ctx.letterSpacing = `${(spacing * size) / 100}px`;
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, cx, cy);
  return size;
}

function helmet(ctx, cx, cy, s) { // capacete (verde sobre círculo branco)
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.fillStyle = OLIVE; ctx.strokeStyle = OLIVE; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -2, 21, Math.PI, 0); ctx.closePath(); ctx.fill(); // cúpula
  ctx.fillRect(-26, -3, 52, 6); // aba
  ctx.fillStyle = '#fff'; ctx.fillRect(-3, -22, 6, 17); // faixa central
  ctx.fillStyle = OLIVE; ctx.beginPath(); ctx.moveTo(-17, 6); ctx.quadraticCurveTo(-17, 26, 0, 27); ctx.quadraticCurveTo(17, 26, 17, 6); ctx.lineWidth = 4; ctx.stroke(); // rosto/queixo
  ctx.beginPath(); ctx.arc(-6, 12, 2, 0, 7); ctx.arc(6, 12, 2, 0, 7); ctx.fill();
  ctx.restore();
}

function gear(ctx, x, y, r, teeth = 8) {
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i += 1) { const a = (Math.PI * i) / teeth; const rad = i % 2 ? r * 0.78 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, 7); ctx.fill(); ctx.restore();
}

const GLYPHS = [
  (ctx) => { // prancheta com visto (permissão de trabalho)
    ctx.strokeRect(-9, -10, 18, 20); ctx.fillRect(-4, -13, 8, 5); ctx.beginPath(); ctx.moveTo(-5, -1); ctx.lineTo(1, -1); ctx.moveTo(-5, 4); ctx.lineTo(0, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1, 5); ctx.lineTo(4, 8); ctx.lineTo(10, 1); ctx.stroke();
  },
  (ctx) => { // engrenagens + mão (lototo)
    gear(ctx, -3, -5, 9); gear(ctx, 8, 3, 6, 7);
    ctx.beginPath(); ctx.moveTo(-12, 9); ctx.quadraticCurveTo(-4, 4, 3, 10); ctx.lineTo(-2, 13); ctx.quadraticCurveTo(-8, 12, -12, 13); ctx.closePath(); ctx.fill();
  },
  (ctx) => { // pasta + pessoa em queda (trabalho em altura)
    ctx.fillRect(-13, -2, 14, 10); ctx.strokeRect(-9, -6, 6, 4);
    ctx.beginPath(); ctx.moveTo(7, -13); ctx.lineTo(7, -6); ctx.stroke();
    ctx.beginPath(); ctx.arc(7, -4, 2.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -2); ctx.lineTo(7, 5); ctx.moveTo(7, 0); ctx.lineTo(12, -3); ctx.moveTo(7, 0); ctx.lineTo(3, -4); ctx.moveTo(7, 5); ctx.lineTo(11, 11); ctx.moveTo(7, 5); ctx.lineTo(3, 10); ctx.stroke();
  },
  (ctx) => { // raio (eletricidade)
    ctx.fillStyle = '#3B2F10'; ctx.beginPath(); ctx.moveTo(3, -17); ctx.lineTo(-9, 3); ctx.lineTo(-2, 3); ctx.lineTo(-5, 17); ctx.lineTo(9, -4); ctx.lineTo(1, -4); ctx.closePath(); ctx.fill();
  },
  (ctx) => { // escudo "Safety Standard"
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(12, -10); ctx.lineTo(12, 1); ctx.quadraticCurveTo(11, 11, 0, 16); ctx.quadraticCurveTo(-11, 11, -12, 1); ctx.lineTo(-12, -10); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(-1, 0); ctx.lineTo(6, -8); ctx.stroke();
    ctx.font = 'bold 4.2px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SAFETY', 0, 5.5); ctx.fillText('STANDARD', 0, 9.5);
  },
];

/** Desenha o verso em `canvas` com as dimensões do cartão (px). `rotate180` gira a arte (duplex em outra borda). */
export async function renderBack(canvas, { widthMm = 53.98, heightMm = 85.6, dpi = 300, rotate180 = false } = {}) {
  canvas.width = Math.round((widthMm / 25.4) * dpi); canvas.height = Math.round((heightMm / 25.4) * dpi);
  const ctx = canvas.getContext('2d');
  if (document.fonts?.load) await Promise.race([Promise.all([document.fonts.load(font(700, 20), 'Aç'), document.fonts.load(font(500, 20), 'Aç'), document.fonts.load(font(400, 20), 'Aç')]), new Promise((r) => setTimeout(r, 2500))]);
  const logo = await loadImage(LOGO);
  // Encaixa a arte (proporção do CR80) sem deformar, centralizada em qualquer tamanho de página.
  const k = Math.min(canvas.width / W, canvas.height / H);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, (canvas.width - W * k) / 2, (canvas.height - H * k) / 2);
  if (rotate180) { ctx.translate(W, H); ctx.rotate(Math.PI); }
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  // faixa superior
  ctx.fillStyle = OLIVE; ctx.fillRect(0, 0, W, 154);
  ctx.fillStyle = '#fff'; rr(ctx, 194, 46, 146, 38, 19); ctx.fill(); ctx.strokeStyle = '#3F4A22'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(457, 60, 37, 0, Math.PI * 2); ctx.fill();
  helmet(ctx, 457, 62, 0.85);
  fitCenter(ctx, 'SHE CARD', 267, 127, 232, 700, '#fff', 4);
  // caixa amarela
  ctx.fillStyle = YELLOW; rr(ctx, 17, 168, 500, 574, 22); ctx.fill();
  fitCenter(ctx, BACK_TEXT.title, 270, 196, 237, 500, INK);
  // textos: o corpo usa um único tamanho, calculado para a linha mais larga caber em 472 unidades
  ctx.font = font(400, 100); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const widest = Math.max(...BACK_TEXT.sections.flatMap((s) => s.lines.map((t) => ctx.measureText(t).width)));
  const bodySize = (472 / widest) * 100;
  for (const s of BACK_TEXT.sections) {
    fitCenter(ctx, s.head, 270, s.y, s.hw, 500, INK);
    ctx.font = font(400, bodySize); ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    s.lines.forEach((t, i) => ctx.fillText(t, 270, s.y + 22 + i * 21.5));
  }
  // ícones dourados
  [60, 129, 198, 267, 335].forEach((x, i) => {
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(x, 781, 30, 0, 7); ctx.fill();
    ctx.strokeStyle = GOLD_DK; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = GOLD_DK; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, 781, 26, 0, 7); ctx.stroke();
    ctx.save(); ctx.translate(x, 781); ctx.fillStyle = GLYPH; ctx.strokeStyle = GLYPH; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; GLYPHS[i](ctx); ctx.restore();
  });
  // logo JDE Peet's
  if (logo) ctx.drawImage(logo, 373, 745, 134, (134 * logo.height) / logo.width);
  ctx.font = font(500, 8); if ('letterSpacing' in ctx) ctx.letterSpacing = '0.3px'; ctx.fillStyle = '#3F3A31'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('A KEURIG DR PEPPER COMPANY', 440, 811, 134);
  return canvas;
}

/** O verso vale para qualquer página (a arte é encaixada sem deformar). */
export const backApplies = (page) => !!page;
