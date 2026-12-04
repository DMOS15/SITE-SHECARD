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
  out.layers = (cfg.layers || []).map((l) => ({ ...(layer[l.type]?.(l.name || l.type) || common(l.type || 'shape', l.name || '')), ...l, id: l.id || uid() }));
  return out;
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
