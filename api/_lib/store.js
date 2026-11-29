import { createMemStore } from './store-mem.js';

let instance = null;

export async function getStore() {
  if (instance) return instance;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { createPgStore } = await import('./store-pg.js');
    instance = createPgStore(url);
  } else if (!process.env.VERCEL) {
    instance = createMemStore({ file: process.env.SHECARD_DEV_FILE || null });
  } else {
    throw new Error('DATABASE_URL não configurada. Conecte um banco Postgres (Neon) ao projeto na Vercel.');
  }
  return instance;
}

/** Usado nos testes para injetar um armazenamento. */
export function setStore(store) { instance = store; }
