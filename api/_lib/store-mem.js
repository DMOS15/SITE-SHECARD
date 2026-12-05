// Armazenamento em memória/arquivo JSON, usado em desenvolvimento e nos testes.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { HttpError } from './model.js';

export function createMemStore({ file = null } = {}) {
  const db = { badges: [], badgeVersions: [], layouts: [], layoutVersions: [], settings: {} };
  if (file && existsSync(file)) {
    try { Object.assign(db, JSON.parse(readFileSync(file, 'utf8'))); } catch { /* começa vazio */ }
  }
  const persist = () => { if (file) writeFileSync(file, JSON.stringify(db)); };
  const now = () => new Date().toISOString();
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const live = (b) => !b.deletedAt;

  function logBadge(b, action, author) {
    db.badgeVersions.push({ id: db.badgeVersions.length + 1, badgeId: b.id, version: b.version, action, snapshot: clone(b), author: author || '', createdAt: now() });
  }

  return {
    kind: 'memory',
    async ping() { return true; },

    async listBadges({ q = '', page = 1, limit = 50, trash = false, layoutId = '', printed = '' } = {}) {
      const term = q.trim().toLowerCase();
      let items = db.badges.filter((b) => (trash ? !!b.deletedAt : !b.deletedAt));
      if (term) items = items.filter((b) => `${b.name} ${b.company} ${b.fileName} ${Object.values(b.data).join(' ')}`.toLowerCase().includes(term));
      if (layoutId) items = items.filter((b) => b.layoutId === layoutId);
      const dl = (b) => db.badgeVersions.filter((v) => v.badgeId === b.id && (v.action === 'pdf' || v.action === 'print'));
      if (printed === 'yes') items = items.filter((b) => dl(b).length); else if (printed === 'no') items = items.filter((b) => !dl(b).length);
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const total = items.length;
      const start = (page - 1) * limit;
      const pageItems = clone(items.slice(start, start + limit)).map((b) => { const ev = dl(b); return { ...b, downloadCount: ev.length, lastDownloadAt: ev.length ? ev[ev.length - 1].createdAt : null }; });
      return { items: pageItems, total };
    },
    async getBadge(id) { return clone(db.badges.find((b) => b.id === id) || null); },
    async upsertBadges(list, author) {
      const out = []; let created = 0; let updated = 0;
      for (const rec of list) {
        const byId = db.badges.find((b) => b.id === rec.id && live(b));
        const byFile = db.badges.find((b) => live(b) && b.fileName.toLowerCase() === rec.fileName.toLowerCase());
        const existing = byId || byFile;
        if (existing) {
          const clash = db.badges.find((b) => live(b) && b.id !== existing.id && b.fileName.toLowerCase() === rec.fileName.toLowerCase());
          if (clash) throw new HttpError(409, `NOME_ARQUIVO já existe: ${rec.fileName}`);
          Object.assign(existing, { ...rec, id: existing.id, version: existing.version + 1, updatedAt: now() });
          logBadge(existing, 'update', author); updated += 1; out.push(clone(existing));
        } else {
          const b = { ...rec, version: 1, createdAt: now(), updatedAt: now(), deletedAt: null };
          db.badges.push(b); logBadge(b, 'create', author); created += 1; out.push(clone(b));
        }
      }
      persist();
      return { items: out, created, updated };
    },
    async deleteBadges(ids, author) {
      let n = 0;
      for (const b of db.badges) if (ids.includes(b.id) && live(b)) { b.deletedAt = now(); b.version += 1; logBadge(b, 'delete', author); n += 1; }
      persist(); return n;
    },
    async restoreBadge(id, author) {
      const b = db.badges.find((x) => x.id === id && x.deletedAt);
      if (!b) throw new HttpError(404, 'Crachá não encontrado na lixeira.');
      if (db.badges.find((x) => live(x) && x.fileName.toLowerCase() === b.fileName.toLowerCase())) throw new HttpError(409, 'Já existe um crachá ativo com este NOME_ARQUIVO.');
      b.deletedAt = null; b.version += 1; b.updatedAt = now(); logBadge(b, 'restore', author); persist(); return clone(b);
    },
    async badgeVersions(id) {
      return clone(db.badgeVersions.filter((v) => v.badgeId === id).sort((a, b) => b.id - a.id));
    },
    async restoreBadgeVersion(id, version, author) {
      const v = db.badgeVersions.find((x) => x.badgeId === id && x.version === version && x.action !== 'pdf' && x.action !== 'print');
      const b = db.badges.find((x) => x.id === id);
      if (!v || !b) throw new HttpError(404, 'Versão não encontrada.');
      const s = clone(v.snapshot);
      Object.assign(b, { name: s.name, company: s.company, data: s.data, photoUrl: s.photoUrl, url: s.url, layoutId: s.layoutId, layoutName: s.layoutName, layoutSnapshot: s.layoutSnapshot, deletedAt: null, version: b.version + 1, updatedAt: now() });
      logBadge(b, 'restore', author); persist(); return clone(b);
    },
    async logEvent(ids, type, author) {
      for (const b of db.badges) if (ids.includes(b.id)) db.badgeVersions.push({ id: db.badgeVersions.length + 1, badgeId: b.id, version: b.version, action: type, snapshot: {}, author: author || '', createdAt: now() });
      persist();
    },

    async listLayouts() { return clone(db.layouts.filter(live).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))); },
    async getLayout(id) { return clone(db.layouts.find((l) => l.id === id && live(l)) || null); },
    async saveLayout(rec, author) {
      let l = db.layouts.find((x) => x.id === rec.id && live(x));
      if (l) Object.assign(l, { name: rec.name, company: rec.company, config: rec.config, version: l.version + 1, updatedAt: now() });
      else { l = { id: rec.id, name: rec.name, company: rec.company, isDefault: false, config: rec.config, version: 1, createdAt: now(), updatedAt: now(), deletedAt: null }; db.layouts.push(l); }
      if (rec.isDefault || !db.layouts.some((x) => live(x) && x.isDefault)) { db.layouts.forEach((x) => { x.isDefault = false; }); l.isDefault = true; }
      db.layoutVersions.push({ id: db.layoutVersions.length + 1, layoutId: l.id, version: l.version, name: l.name, config: clone(l.config), author: author || '', note: rec.note || '', createdAt: now() });
      persist(); return clone(l);
    },
    async deleteLayout(id) {
      const l = db.layouts.find((x) => x.id === id && live(x));
      if (!l) throw new HttpError(404, 'Layout não encontrado.');
      if (db.layouts.filter(live).length <= 1) throw new HttpError(409, 'Mantenha pelo menos um layout.');
      l.deletedAt = now();
      if (l.isDefault) { l.isDefault = false; const next = db.layouts.find(live); if (next) next.isDefault = true; }
      persist();
    },
    async setDefaultLayout(id) {
      const l = db.layouts.find((x) => x.id === id && live(x));
      if (!l) throw new HttpError(404, 'Layout não encontrado.');
      db.layouts.forEach((x) => { x.isDefault = x.id === id; }); persist(); return clone(l);
    },
    async layoutVersions(id) { return clone(db.layoutVersions.filter((v) => v.layoutId === id).sort((a, b) => b.id - a.id).map(({ config, ...rest }) => rest)); },
    async restoreLayoutVersion(id, version, author) {
      const v = db.layoutVersions.find((x) => x.layoutId === id && x.version === version);
      if (!v) throw new HttpError(404, 'Versão não encontrada.');
      return this.saveLayout({ id, name: v.name, company: db.layouts.find((l) => l.id === id)?.company || '', config: v.config, note: `Restaurado da versão ${version}` }, author);
    },

    async getSettings() { return clone(db.settings || {}); },
    async saveSettings(value) { db.settings = clone(value); persist(); return clone(db.settings); },

    async stats() {
      const month = new Date().toISOString().slice(0, 7);
      const act = db.badges.filter(live);
      return {
        total: act.length,
        thisMonth: act.filter((b) => b.createdAt.startsWith(month)).length,
        trash: db.badges.filter((b) => b.deletedAt).length,
        layouts: db.layouts.filter(live).length,
        pdfThisMonth: db.badgeVersions.filter((v) => (v.action === 'pdf' || v.action === 'print') && v.createdAt.startsWith(month)).length,
        lastActivity: db.badgeVersions.at(-1)?.createdAt || null,
      };
    },
    _db: db,
    _id: randomUUID,
  };
}
