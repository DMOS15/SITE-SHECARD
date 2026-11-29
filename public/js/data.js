// Camada de dados do site: cache de layouts + utilitários para resolver o layout de cada crachá.
import { api } from './api.js';
import { configFromPreset, ensureV2 } from './layout-model.js';

let layoutsCache = null;

export async function getLayouts(force = false) {
  if (!layoutsCache || force) {
    let list = await api.listLayouts();
    if (!list.length) { // primeira execução: cria o layout padrão
      const cfg = configFromPreset('corporate');
      const res = await api.saveLayout({ name: 'Corporativo', company: "JDE PEET'S", isDefault: true, config: cfg });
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
