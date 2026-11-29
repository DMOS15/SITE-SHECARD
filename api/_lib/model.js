import { randomUUID } from 'node:crypto';

export const MAX_CONFIG_BYTES = 1_500_000;
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);

export function isUuid(v) {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export function baseUrl() {
  const raw = process.env.BADGE_BASE_URL || 'https://dmos15.github.io/treinamentos-colaboradores/colaboradores/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function badgeUrlFor(fileName) {
  return `${baseUrl()}${encodeURIComponent(fileName)}.html`;
}

/** Valida e normaliza um crachá recebido do cliente. Lança Error com mensagem amigável. */
export function normalizeBadge(input = {}) {
  const fileName = str(input.fileName, 120);
  const name = str(input.name, 160);
  if (!fileName) throw new HttpError(400, 'NOME_ARQUIVO é obrigatório.');
  if (!name) throw new HttpError(400, 'Nome do colaborador é obrigatório.');
  if (/[\\/:*?"<>|#%]/.test(fileName)) throw new HttpError(400, `NOME_ARQUIVO contém caracteres inválidos: ${fileName}`);
  const data = input.data && typeof input.data === 'object' && !Array.isArray(input.data) ? input.data : {};
  const cleanData = {};
  for (const [k, v] of Object.entries(data).slice(0, 40)) cleanData[str(k, 40)] = str(v, 300);
  let snapshot = null;
  if (input.layoutSnapshot && typeof input.layoutSnapshot === 'object') {
    if (JSON.stringify(input.layoutSnapshot).length > MAX_CONFIG_BYTES) throw new HttpError(400, 'Layout muito grande.');
    snapshot = input.layoutSnapshot;
  }
  return {
    id: isUuid(input.id) ? input.id : randomUUID(),
    fileName,
    name,
    company: str(input.company, 160),
    data: cleanData,
    photoUrl: str(input.photoUrl, 900_000),
    url: str(input.url, 600) || badgeUrlFor(fileName),
    layoutId: isUuid(input.layoutId) ? input.layoutId : null,
    layoutName: str(input.layoutName, 120),
    layoutSnapshot: snapshot,
  };
}

export function normalizeLayout(input = {}) {
  const name = str(input.name, 120);
  if (!name) throw new HttpError(400, 'Dê um nome ao layout.');
  const config = input.config;
  if (!config || typeof config !== 'object' || !Array.isArray(config.layers)) throw new HttpError(400, 'Configuração de layout inválida.');
  if (JSON.stringify(config).length > MAX_CONFIG_BYTES) throw new HttpError(400, 'Layout muito grande (reduza o tamanho das imagens).');
  return {
    id: isUuid(input.id) ? input.id : randomUUID(),
    name,
    company: str(input.company, 160),
    isDefault: Boolean(input.isDefault),
    config,
    note: str(input.note, 300),
  };
}

