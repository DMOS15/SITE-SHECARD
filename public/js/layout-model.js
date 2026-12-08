// Modelo de layout v2 (camadas). Código puro, sem DOM: usado no site e nos testes.

export const BASE_WIDTH = 340; // unidades de design; a altura segue a proporção da página.

export const PAGE_PRESETS = {
  a4: { label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  a5: { label: 'A5 (148 × 210 mm)', widthMm: 148, heightMm: 210 },
  a6: { label: 'A6 (105 × 148 mm)', widthMm: 105, heightMm: 148 },
  a7: { label: 'A7 (74 × 105 mm)', widthMm: 74, heightMm: 105 },
  cr80: { label: 'Cartão CR80 vertical (54 × 86 mm)', widthMm: 54, heightMm: 86 },
  cr80l: { label: 'Cartão CR80 horizontal (86 × 54 mm)', widthMm: 86, heightMm: 54 },
  square: { label: 'Quadrado (100 × 100 mm)', widthMm: 100, heightMm: 100 },
  custom: { label: 'Personalizado', widthMm: 100, heightMm: 150 },
};

export const FONTS = ['Inter', 'Montserrat', 'Poppins', 'Oswald', 'Roboto Slab', 'Playfair Display', 'Roboto Mono', 'Bebas Neue', 'Lora'];

export const BUILTIN_FIELDS = {
  nome: { label: 'Nome', type: 'text' },
  arquivo: { label: 'NOME_ARQUIVO', type: 'text' },
  empresa: { label: 'Empresa', type: 'text' },
  funcao: { label: 'Função', type: 'text' },
  setor: { label: 'Setor', type: 'text' },
  validade: { label: 'Validade ASO', type: 'date' },
  emissao: { label: 'Data de emissão', type: 'auto' },
  url: { label: 'URL do QR', type: 'auto' },
};

export const BRAND = {
  bg: '#FFFDF9', primary: '#9A6B45', dark: '#3B2A20', text: '#30241D', secondary: '#E8D8C6', border: '#E4D9CB', gold: '#C9A24B',
};

export const PALETTE = ['#FFFFFF', '#F5F0E8', '#E8D8C6', '#C9A24B', '#9A6B45', '#6B4A33', '#3B2A20', '#000000', '#1F3A5F', '#2E7D32', '#C62828', '#F9A825', '#6A1B9A', '#00838F'];

export const SHAPE_KINDS = [['rect', 'Retângulo'], ['ellipse', 'Elipse'], ['triangle', 'Triângulo'], ['diamond', 'Losango'], ['hexagon', 'Hexágono'], ['star', 'Estrela']];
export const PHOTO_SHAPES = [['circle', 'Circular'], ['rounded', 'Arredondada'], ['squircle', 'Suave'], ['square', 'Quadrada'], ['hexagon', 'Hexágono'], ['diamond', 'Losango']];

export const GRADIENT_PRESETS = [
  ['#FFFDF9', '#E8D8C6', 180], ['#3B2A20', '#9A6B45', 160], ['#1F3A5F', '#00838F', 135], ['#F9A825', '#C62828', 135], ['#FFFFFF', '#CFD8DC', 180], ['#2E7D32', '#A5D6A7', 160],
];

const r2 = (n) => Math.round(n * 100) / 100;
export const uid = () => Math.random().toString(36).slice(2, 9);

export function canvasSize(config) {
  const p = config.page || PAGE_PRESETS.a4;
  return { w: BASE_WIDTH, h: Math.round((BASE_WIDTH * p.heightMm) / p.widthMm) };
}

// ---------- camadas ----------
const common = (type, name, over = {}) => ({ id: uid(), type, name, x: 0, y: 0, w: 100, h: 40, rotation: 0, opacity: 1, visible: true, locked: false, flipX: false, shadow: false, shadowColor: 'rgba(0,0,0,0.35)', shadowBlur: 8, shadowX: 0, shadowY: 3, ...over });

export const layer = {
  text: (name, text, over = {}) => common('text', name, { w: 284, h: 34, text, font: 'Inter', size: 22, weight: 700, italic: false, color: BRAND.text, align: 'center', valign: 'middle', lineHeight: 1.15, letterSpacing: 0, uppercase: false, underline: false, shrink: true, bg: '', bgRadius: 0, padding: 0, strokeW: 0, strokeColor: '#000000', ...over }),
  qr: (name = 'QR Code', over = {}) => common('qr', name, { w: 220, h: 220, value: '{{url}}', dark: '#000000', light: '#FFFFFF', margin: 2, ...over }),
  photo: (name = 'Foto', over = {}) => common('photo', name, { w: 92, h: 92, shape: 'circle', radius: 12, borderWidth: 0, borderColor: BRAND.primary, placeholder: 'FOTO', zoom: 1, cx: 0, cy: 0, grayscale: false, ...over }),
  image: (name = 'Imagem', over = {}) => common('image', name, { w: 105, h: 32, src: '', fit: 'contain', radius: 0, zoom: 1, cx: 0, cy: 0, grayscale: false, ...over }),
  shape: (name = 'Forma', over = {}) => common('shape', name, { kind: 'rect', fill: BRAND.primary, stroke: '#000000', strokeWidth: 0, radius: 0, gradient: false, fill2: '#3B2A20', angle: 90, dash: false, ...over }),
};

export function defaultConfig(h = 480) {
  return {
    v: 2,
    page: { preset: 'a4', widthMm: 210, heightMm: 297 },
    print: { dpi: 300, offsetXMm: 0, offsetYMm: 0 },
    canvas: { background: BRAND.bg, radius: 16, borderWidth: 1, borderColor: BRAND.border, bgGradient: { on: false, color2: '#E8D8C6', angle: 180 }, bgImage: { src: '', fit: 'cover', opacity: 1, zoom: 1, cx: 0, cy: 0 } },
    layers: [],
    _h: h,
  };
}

const centerX = (w) => Math.round((BASE_WIDTH - w) / 2);

export const PRESETS = {
  corporate: {
    label: 'Corporativo', hint: 'Equilibrado',
    build: () => [
      layer.text('Empresa', "{{empresa}}", { x: 28, y: 30, size: 24, color: BRAND.primary, weight: 700, uppercase: true, letterSpacing: 1 }),
      layer.shape('Linha', { x: 120, y: 74, w: 100, h: 3, fill: BRAND.gold }),
      layer.qr('QR Code', { x: centerX(230), y: 110, w: 230, h: 230 }),
      layer.text('Nome', '{{nome}}', { x: 28, y: 372, h: 56, size: 24, uppercase: true }),
    ],
  },
  photo: {
    label: 'Com foto', hint: 'Foto + QR',
    build: () => [
      layer.shape('Faixa', { x: 0, y: 0, w: 340, h: 118, fill: BRAND.dark }),
      layer.text('Empresa', '{{empresa}}', { x: 28, y: 18, h: 28, size: 18, color: '#FFFFFF', uppercase: true, letterSpacing: 2 }),
      layer.photo('Foto', { x: centerX(110), y: 62, w: 110, h: 110, borderWidth: 4, borderColor: '#FFFFFF' }),
      layer.text('Nome', '{{nome}}', { x: 28, y: 184, h: 52, size: 22, uppercase: true }),
      layer.text('Função', '{{funcao}}', { x: 28, y: 236, h: 24, size: 13, weight: 500, color: BRAND.primary }),
      layer.qr('QR Code', { x: centerX(170), y: 280, w: 170, h: 170 }),
    ],
  },
  industrial: {
    label: 'Industrial', hint: 'Forte e direto',
    build: () => [
      layer.shape('Faixa topo', { x: 0, y: 0, w: 340, h: 70, fill: BRAND.primary }),
      layer.text('Empresa', '{{empresa}}', { x: 20, y: 14, w: 300, h: 42, size: 26, color: '#FFFFFF', font: 'Oswald', uppercase: true, letterSpacing: 2 }),
      layer.qr('QR Code', { x: centerX(210), y: 100, w: 210, h: 210 }),
      layer.shape('Faixa nome', { x: 0, y: 340, w: 340, h: 92, fill: BRAND.dark }),
      layer.text('Nome', '{{nome}}', { x: 20, y: 352, w: 300, h: 68, size: 26, color: '#FFFFFF', font: 'Oswald', uppercase: true }),
    ],
  },
  minimal: {
    label: 'Minimalista', hint: 'Espaço preciso',
    build: () => [
      layer.text('Empresa', '{{empresa}}', { x: 28, y: 30, h: 26, size: 14, weight: 500, color: BRAND.primary, uppercase: true, letterSpacing: 3 }),
      layer.qr('QR Code', { x: centerX(240), y: 100, w: 240, h: 240 }),
      layer.text('Nome', '{{nome}}', { x: 28, y: 372, h: 52, size: 22, weight: 600 }),
    ],
  },
  executive: {
    label: 'Executivo', hint: 'Mais presença',
    build: () => [
      layer.shape('Faixa dourada', { x: 0, y: 0, w: 340, h: 10, fill: BRAND.gold }),
      layer.qr('QR Code', { x: centerX(210), y: 52, w: 210, h: 210 }),
      layer.text('Empresa', '{{empresa}}', { x: 28, y: 304, h: 36, size: 22, font: 'Playfair Display', color: BRAND.primary }),
      layer.shape('Linha', { x: 140, y: 348, w: 60, h: 2, fill: BRAND.gold }),
      layer.text('Nome', '{{nome}}', { x: 28, y: 366, h: 60, size: 26, font: 'Playfair Display', weight: 600, uppercase: true }),
    ],
  },
  blank: { label: 'Em branco', hint: 'Comece do zero', build: () => [layer.qr('QR Code', { x: centerX(200), y: 140, w: 200, h: 200 })] },
};

export function configFromPreset(key = 'corporate', page = null) {
  const cfg = defaultConfig();
  if (page) cfg.page = { ...page };
  cfg.layers = (PRESETS[key] || PRESETS.corporate).build();
  delete cfg._h;
  return cfg;
}

// ---------- migração do formato antigo (planilha / posições em %) ----------
export function migrateV1(s = {}) {
  const pos = s.positions || {}; const z = s.zIndexes || {};
  const px = (key, w) => Math.round(((pos[key]?.x ?? 50) / 100) * BASE_WIDTH - w / 2);
  const py = (key, d) => Math.round(pos[key]?.y ?? d);
  const layers = [];
  const add = (l, key) => { l.z = Number(z[key]) || 1; layers.push(l); };
  if (s.showCompany !== false) add(layer.text('Empresa', '{{empresa}}', { x: px('company', 284), y: py('company', 34), w: 284, h: Math.round((s.companySize || 22) * 1.5), size: s.companySize || 22, color: s.primaryColor || BRAND.primary, align: s.alignment || 'center' }), 'company');
  if (s.showPhoto) add(layer.photo('Foto', { x: px('photo', s.photoSize || 92), y: py('photo', 88), w: s.photoSize || 92, h: s.photoSize || 92, shape: s.photoShape === 'square' ? 'square' : s.photoShape === 'rounded' ? 'rounded' : 'circle' }), 'photo');
  const qs = Math.max(100, Math.min(300, s.qrSize || 220));
  add(layer.qr('QR Code', { x: px('qr', qs), y: py('qr', 132), w: qs, h: qs }), 'qr');
  if (s.showName !== false) add(layer.text('Nome', '{{nome}}', { x: px('name', 284), y: py('name', 388), w: 284, h: Math.round((s.nameSize || 22) * 1.6), size: s.nameSize || 22, color: s.textColor || BRAND.text, align: s.alignment || 'center' }), 'name');
  if (s.showAso) add(layer.text('Validade', 'VALIDADE: {{validade}}', { x: px('aso', 284), y: py('aso', 430), w: 284, h: Math.round((s.asoSize || 16) * 1.6), size: s.asoSize || 16, weight: 500, color: s.textColor || BRAND.text }), 'aso');
  if (s.showLogo) add(layer.image('Logo', { x: px('logo', s.logoWidth || 105), y: py('logo', 438), w: s.logoWidth || 105, h: s.logoHeight || 32, src: s.logoData || '', opacity: (s.logoOpacity ?? 100) / 100 }), 'logo');
  layers.sort((a, b) => a.z - b.z).forEach((l) => delete l.z);
  const cfg = defaultConfig();
  cfg.canvas = { background: s.backgroundColor || BRAND.bg, radius: s.radius ?? 16, borderWidth: s.borderWidth ?? 1, borderColor: s.borderColor || BRAND.border };
  cfg.layers = layers; delete cfg._h;
  return cfg;
}

/** Aceita v1 (string JSON ou objeto) ou v2 e devolve sempre v2 completo. */
export function ensureV2(input) {
  let cfg = input;
  if (typeof cfg === 'string') { try { cfg = JSON.parse(cfg); } catch { cfg = null; } }
  if (!cfg || typeof cfg !== 'object') return configFromPreset('corporate');
  if (cfg.v !== 2) cfg = Array.isArray(cfg.layers) ? cfg : migrateV1(cfg);
  const base = defaultConfig();
  const out = { v: 2, page: { ...base.page, ...(cfg.page || {}) }, canvas: { ...base.canvas, ...(cfg.canvas || {}), bgGradient: { ...base.canvas.bgGradient, ...(cfg.canvas?.bgGradient || {}) }, bgImage: { ...base.canvas.bgImage, ...(cfg.canvas?.bgImage || {}) } }, print: { ...base.print, ...(cfg.print || {}) }, layers: [], askCompany: !!cfg.askCompany, idMode: !!cfg.idMode };
  const norm = (arr) => (arr || []).map((l) => ({ ...(layer[l.type]?.(l.name || l.type) || common(l.type || 'shape', l.name || '')), ...l, id: l.id || uid() }));
  out.layers = norm(cfg.layers);
  // Verso: layouts antigos (sem verso salvo) ganham o verso padrão "Regras de Ouro", editável.
  if (cfg.back && Array.isArray(cfg.back.layers)) out.back = { canvas: { ...base.canvas, ...(cfg.back.canvas || {}), bgGradient: { ...base.canvas.bgGradient, ...(cfg.back.canvas?.bgGradient || {}) }, bgImage: { ...base.canvas.bgImage, ...(cfg.back.canvas?.bgImage || {}) } }, layers: norm(cfg.back.layers) };
  else out.back = defaultBack(out.page);
  return out;
}


// ---------- verso padrão: "SHE CARD – Regras de Ouro" (opção 2 da ordem de serviço da Jundtécnica) ----------
// Montado só com elementos editáveis (formas, textos e imagens). Grade de projeto 540 x 856 (CR80 retrato),
// encaixada e centralizada em qualquer tamanho de página.
const svgUrl = (inner) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40" fill="none" stroke="#5B4713" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}`;
const GEAR = (cx, cy, r, n) => { let d = ''; for (let i = 0; i < n * 2; i += 1) { const a = (Math.PI * i) / n; const rad = i % 2 ? r * 0.78 : r; d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`; } return `<path d="${d}Z" fill="#5B4713"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.35).toFixed(1)}" fill="#D9A93A" stroke="none"/>`; };
export const BACK_ICONS = [
  '<rect x="-9" y="-10" width="18" height="20"/><rect x="-4" y="-13" width="8" height="5" fill="#5B4713"/><path d="M-5-1h6M-5 4h5M1 5l3 3 6-7"/>',
  `${GEAR(-3, -5, 9, 8)}${GEAR(8, 3, 6, 7)}<path d="M-12 9Q-4 4 3 10L-2 13Q-8 12-12 13Z" fill="#5B4713"/>`,
  '<rect x="-13" y="-2" width="14" height="10" fill="#5B4713"/><rect x="-9" y="-6" width="6" height="4"/><path d="M7-15V-6"/><circle cx="7" cy="-4" r="2.6" fill="#5B4713"/><path d="M7-2V5M7 0l5-3M7 0l-4-4M7 5l4 6M7 5l-4 5"/>',
  '<path d="M3-17-9 3h7l-3 14L9-4H1Z" fill="#3B2F10" stroke="none"/>',
  '<path d="M0-15 12-10V1Q11 11 0 16-11 11-12 1V-10Z"/><path d="M-5-4-1 0 6-8"/><text x="0" y="6.5" font-size="4.2" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#5B4713" stroke="none">SAFETY</text><text x="0" y="10.5" font-size="4.2" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#5B4713" stroke="none">STANDARD</text>',
];
const HELMET_SVG = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -30 60 60"><g fill="#6D7F3C" stroke="#6D7F3C" stroke-linecap="round"><path d="M-21-2A21 21 0 0 1 21-2Z" stroke="none"/><rect x="-26" y="-3" width="52" height="6" stroke="none"/><rect x="-3" y="-22" width="6" height="17" fill="#fff" stroke="none"/><path d="M-17 6Q-17 26 0 27 17 26 17 6" fill="none" stroke-width="4"/><circle cx="-6" cy="12" r="2" stroke="none"/><circle cx="6" cy="12" r="2" stroke="none"/></g></svg>')}`;

export const BACK_BODY = [
  ['PERMISSÃO DE TRABALHO', 240.5, 20.7, ['Necessário a abertura da permissão de trabalho para atividades não', 'rotineiras ou atividades de alto risco. Para toda permissão de trabalho é', 'necessário a realização da análise de risco – WLMRA.']],
  ['LOTOTO - Bloqueio, Etiquetagem e Teste', 342, 20.8, ['Ao intervir em máquinas, equipamentos ou energias diretas, necessário o', 'bloqueio da fonte de energia para a eliminação do contato aos perigos', 'de movimentos, agarramentos ou choques elétricos.']],
  ['TRABALHO EM ALTURA', 446, 19.9, ['Somente realize trabalho em altura se for habilitado (NR-35), com', 'Permissão de Trabalho e WLMRA autorizadas, portando os EPI’s e meios', 'de acesso adequados.']],
  ['ELETRICIDADE', 549, 20.7, ['Todos os serviços com eletricidade serão executados exclusivamente por', 'profissionais autorizados, com treinamento de NR-10 atualizado e', 'portando os EPI’s adequados.']],
  ['SEGURANÇA DOS TORRADORES', 651, 20.4, ['Em emergências com torradores, o sistema automático deve operar sem', 'intervenção humana, sem interrupções ou manipulações que comprometam', 'o funcionamento seguro do Safety Standard.']],
];

/** Verso padrão (canvas + camadas editáveis) para a página dada. */
export function defaultBack(page = PAGE_PRESETS.cr80) {
  const { w: CW, h: CH } = canvasSize({ page });
  const k = Math.min(CW / 540, CH / 856); const ox = (CW - 540 * k) / 2; const oy = (CH - 856 * k) / 2;
  const X = (v) => r2(ox + v * k); const Y = (v) => r2(oy + v * k); const S = (v) => r2(v * k);
  const OLIVE = '#6D7F3C'; const INK = '#2F2D22'; const F = 'Oswald';
  const T = (name, text, cx, cy, w, size, weight, over = {}) => layer.text(name, text, { x: X(cx - w / 2), y: Y(cy - size * 0.75), w: S(w), h: S(size * 1.5), size: r2(size * k), font: F, weight, color: INK, uppercase: false, shrink: true, ...over });
  const layers = [
    layer.shape('Faixa verde', { x: X(0), y: Y(0), w: S(540), h: S(154), fill: OLIVE }),
    layer.shape('Furo do cordão', { x: X(194), y: Y(46), w: S(146), h: S(38), kind: 'rect', radius: S(19), fill: '#FFFFFF', stroke: '#3F4A22', strokeWidth: 1 }),
    layer.shape('Círculo capacete', { x: X(420), y: Y(23), w: S(74), h: S(74), kind: 'ellipse', fill: '#FFFFFF' }),
    layer.image('Capacete', { x: X(432), y: Y(35), w: S(50), h: S(50), src: HELMET_SVG, fit: 'contain' }),
    T('SHE CARD', 'SHE CARD', 267, 127, 300, 54, 700, { color: '#FFFFFF', letterSpacing: r2(2.2 * k) }),
    layer.shape('Caixa amarela', { x: X(17), y: Y(168), w: S(500), h: S(574), fill: '#F7D555', radius: S(22) }),
    T('Regras de Ouro', 'REGRAS DE OURO', 270, 196, 480, 34.7, 500),
  ];
  BACK_BODY.forEach(([head, y, hs, lines], i) => {
    layers.push(T(`Título ${i + 1}`, head, 270, y, 480, hs, 500));
    layers.push(layer.text(`Texto ${i + 1}`, lines.join('\n'), { x: X(25), y: Y(y + 11), w: S(490), h: S(66), size: r2(17.4 * k), font: F, weight: 400, color: INK, lineHeight: r2(21.5 / 17.4), valign: 'top', shrink: true }));
  });
  [60, 129, 198, 267, 335].forEach((cx, i) => {
    layers.push(layer.shape(`Ícone ${i + 1} fundo`, { x: X(cx - 30), y: Y(751), w: S(60), h: S(60), kind: 'ellipse', fill: '#D9A93A', stroke: '#8B6914', strokeWidth: r2(2.5 * k) }));
    layers.push(layer.image(`Ícone ${i + 1}`, { x: X(cx - 22), y: Y(759), w: S(44), h: S(44), src: svgUrl(BACK_ICONS[i]), fit: 'contain' }));
  });
  layers.push(layer.image('Logo JDE Peet’s', { x: X(373), y: Y(745), w: S(134), h: S(58), src: '/assets/jde-peets-escuro.png', fit: 'contain' }));
  layers.push(T('Keurig Dr Pepper', 'A KEURIG DR PEPPER COMPANY', 440, 811, 134, 8, 500, { color: '#3F3A31', letterSpacing: r2(0.3 * k) }));
  return { canvas: { background: '#FFFFFF', radius: 0, borderWidth: 0, borderColor: '#FFFFFF', bgGradient: { on: false, color2: '#E8D8C6', angle: 180 }, bgImage: { src: '', fit: 'cover', opacity: 1, zoom: 1, cx: 0, cy: 0 } }, layers };
}

// ---------- campos dinâmicos ----------
const TOKEN = /\{\{\s*([a-z0-9_]+)\s*\}\}/gi;

export function tokensIn(config) {
  const found = new Set();
  for (const l of config.layers || []) {
    if (!l.visible) continue;
    const src = l.type === 'text' ? l.text : l.type === 'qr' ? l.value : '';
    for (const m of String(src || '').matchAll(TOKEN)) found.add(m[1].toLowerCase());
  }
  return [...found];
}

export function hasPhoto(config) { return (config.layers || []).some((l) => l.type === 'photo' && l.visible); }

export function fieldLabel(key) { return BUILTIN_FIELDS[key]?.label || key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); }

/** Campos extras que o formulário precisa pedir para este layout. */
export function formFields(config) {
  return tokensIn(config)
    .filter((k) => !['nome', 'arquivo', 'empresa', 'url', 'emissao'].includes(k))
    .map((key) => ({ key, label: fieldLabel(key), type: BUILTIN_FIELDS[key]?.type || 'text' }));
}

export function formatDate(value) {
  const t = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : t;
}

export function resolveToken(key, badge, config = null) {
  const k = key.toLowerCase();
  if (k === 'nome') return badge.name || '';
  if (k === 'arquivo') return badge.fileName || '';
  if (k === 'empresa') return badge.company || config?.company || '';
  if (k === 'url') return badge.url || '';
  if (k === 'emissao') return new Date(badge.createdAt || Date.now()).toLocaleDateString('pt-BR');
  const v = badge.data?.[k] ?? '';
  return BUILTIN_FIELDS[k]?.type === 'date' ? formatDate(v) : String(v);
}

export function fillTemplate(text, badge, config = null) {
  return String(text ?? '').replace(TOKEN, (_, key) => resolveToken(key, badge, config));
}

/** Converte data ISO <-> dd/mm/aaaa para importação em massa. */
export function toIsoDate(value) {
  const t = String(value || '').trim();
  if (!t) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (!m) return t;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}
