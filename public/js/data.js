// Camada de dados do site: cache de layouts + utilitários para resolver o layout de cada crachá.
import { api } from './api.js';
import { PAGE_PRESETS, configFromPreset, ensureV2 } from './layout-model.js';

let layoutsCache = null;
let settingsCache = null;

export async function getSettings(force = false) {
  if (!settingsCache || force) {
    try { settingsCache = await api.getSettings(); } catch { settingsCache = { settings: {}, fallbackBaseUrl: '' }; }
  }
  return settingsCache.settings;
}
export const setSettingsCache = (settings) => { settingsCache = { ...(settingsCache || {}), settings }; };

/** Preenche as logos vazias do layout com a logo padrão das Configurações. */
export function applyLogo(config, logoUrl, { overwrite = false } = {}) {
  if (!logoUrl || !config?.layers) return config;
  config.layers.forEach((l) => { if (l.type === 'image' && /logo/i.test(l.name || '') && (overwrite || !l.src)) l.src = logoUrl; });
  return config;
}

export async function getLayouts(force = false) {
  if (!layoutsCache || force) {
    let list = await api.listLayouts();
    if (!list.length) { // primeira execução: cria o layout padrão
      const st = await getSettings();
      const cfg = applyLogo(configFromPreset('corporate', PAGE_PRESETS[st.defaultPage] ? { preset: st.defaultPage, widthMm: PAGE_PRESETS[st.defaultPage].widthMm, heightMm: PAGE_PRESETS[st.defaultPage].heightMm } : null), st.logoUrl);
      const res = await api.saveLayout({ name: 'Corporativo', company: st.company || "JDE PEET'S", isDefault: true, config: cfg });
      list = res.layouts;
    }
    layoutsCache = list.map((l) => ({ ...l, config: ensureV2(l.config) }));
  }
  return layoutsCache;
}
export const setLayoutsCache = (list) => { layoutsCache = list.map((l) => ({ ...l, config: ensureV2(l.config) })); return layoutsCache; };

export const defaultLayout = (layouts) => layouts.find((l) => l.isDefault) || layouts[0] || null;

/** Layout (e empresa) a usar para um crachá salvo. */
export function layoutFor(badge, layouts) {
  const found = layouts.find((l) => l.id === badge.layoutId) || defaultLayout(layouts);
  return found;
}

export function withCompany(badge, layout) {
  return { ...badge, company: badge.company || layout?.company || '' };
}

export const lastLayoutId = () => localStorage.getItem('shecard_layout') || '';
export const rememberLayout = (id) => localStorage.setItem('shecard_layout', id || '');
