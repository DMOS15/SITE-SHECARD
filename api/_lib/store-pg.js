// Armazenamento em Postgres (Neon via Vercel). Usa apenas o driver HTTP serverless.
import { neon } from '@neondatabase/serverless';
import { HttpError } from './model.js';
import { schemaStatements } from './schema.js';

const BADGE_COLS = `id, file_name as "fileName", name, company, data, photo_url as "photoUrl", url,
  layout_id as "layoutId", layout_name as "layoutName", layout_snapshot as "layoutSnapshot", version,
  created_at as "createdAt", updated_at as "updatedAt", deleted_at as "deletedAt"`;
const LAYOUT_COLS = `id, name, company, is_default as "isDefault", config, version, created_at as "createdAt", updated_at as "updatedAt"`;

const BADGE_RECORD = `(id uuid, file_name text, name text, company text, data jsonb, photo_url text, url text, layout_id uuid, layout_name text, layout_snapshot jsonb)`;
const mapBadge = (r) => ({ id: r.id, fileName: r.file_name, name: r.name, company: r.company, data: r.data, photoUrl: r.photo_url, url: r.url, layoutId: r.layout_id, layoutName: r.layout_name, layoutSnapshot: r.layout_snapshot, version: r.version, createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at });
const toRecord = (b) => ({ id: b.id, file_name: b.fileName, name: b.name, company: b.company, data: b.data, photo_url: b.photoUrl, url: b.url, layout_id: b.layoutId, layout_name: b.layoutName, layout_snapshot: b.layoutSnapshot });

export function createPgStore(connectionString) {
  const sql = neon(connectionString);
  const q = (text, params = []) => sql.query(text, params);
  let ready = null;
  const ensure = () => (ready ||= (async () => {
    for (const stmt of schemaStatements()) await q(stmt);
  })().catch((e) => { ready = null; throw e; }));

  const run = async (text, params) => { await ensure(); return q(text, params); };
  const mapUnique = (e) => { if (e?.code === '23505') throw new HttpError(409, 'NOME_ARQUIVO já existe.'); throw e; };

  async function logVersions(rows, action, author) {
    if (!rows.length) return;
    const payload = rows.map((b) => ({ badge_id: b.id, version: b.version, action, snapshot: b }));
    await q(`insert into badge_versions (badge_id, version, action, snapshot, author)
             select (x->>'badge_id')::uuid, (x->>'version')::int, x->>'action', x->'snapshot', $2
             from jsonb_array_elements($1::jsonb) x`, [JSON.stringify(payload.map((p) => ({ ...p, action }))), author || '']);
  }

  return {
    kind: 'postgres',
    async ping() { await run('select 1'); return true; },

    async listBadges({ q: term = '', page = 1, limit = 50, trash = false, layoutId = '', printed = '' } = {}) {
      const params = []; const where = [trash ? 'deleted_at is not null' : 'deleted_at is null'];
      if (term.trim()) { params.push(`%${term.trim().toLowerCase()}%`); where.push(`lower(name || ' ' || company || ' ' || file_name || ' ' || data::text) like $${params.length}`); }
      if (layoutId) { params.push(layoutId); where.push(`layout_id = $${params.length}`); }
      const hasDl = `exists (select 1 from badge_versions e where e.badge_id = badges.id and e.action in ('pdf','print'))`;
      if (printed === 'yes') where.push(hasDl); else if (printed === 'no') where.push(`not ${hasDl}`);
      const w = where.join(' and ');
      const total = await run(`select count(*)::int as n from badges where ${w}`, params);
      const lim = Math.min(200, Math.max(1, limit));
      const items = await q(`select ${BADGE_COLS},
        (select count(*)::int from badge_versions e where e.badge_id = badges.id and e.action in ('pdf','print')) as "downloadCount",
        (select max(e.created_at) from badge_versions e where e.badge_id = badges.id and e.action in ('pdf','print')) as "lastDownloadAt"
        from badges where ${w} order by updated_at desc limit ${lim} offset ${(Math.max(1, page) - 1) * lim}`, params);
      return { items, total: total[0].n };
    },
    async getBadge(id) { return (await run(`select ${BADGE_COLS} from badges where id = $1`, [id]))[0] || null; },

    async upsertBadges(list, author) {
      await ensure();
      const ids = list.map((b) => b.id);
      const files = list.map((b) => b.fileName.toLowerCase());
      const existing = await q(`select id, lower(file_name) as f from badges where deleted_at is null and (id = any($1::uuid[]) or lower(file_name) = any($2::text[]))`, [ids, files]);
      const byFile = new Map(existing.map((e) => [e.f, e.id])); const byId = new Set(existing.map((e) => e.id));
      const toUpdate = []; const toInsert = [];
      for (const b of list) {
        const target = byId.has(b.id) ? b.id : byFile.get(b.fileName.toLowerCase());
        if (target) toUpdate.push({ ...b, id: target }); else toInsert.push(b);
      }
      let inserted = []; let updated = [];
      try {
        if (toInsert.length) inserted = await q(`insert into badges (id, file_name, name, company, data, photo_url, url, layout_id, layout_name, layout_snapshot)
          select id, file_name, name, company, data, photo_url, url, layout_id, layout_name, layout_snapshot from jsonb_to_recordset($1::jsonb) as r${BADGE_RECORD}
          returning ${BADGE_COLS}`, [JSON.stringify(toInsert.map(toRecord))]);
        if (toUpdate.length) updated = (await q(`update badges b set file_name = r.file_name, name = r.name, company = r.company, data = r.data, photo_url = r.photo_url,
          url = r.url, layout_id = r.layout_id, layout_name = r.layout_name, layout_snapshot = r.layout_snapshot, version = b.version + 1, updated_at = now()
          from jsonb_to_recordset($1::jsonb) as r${BADGE_RECORD} where b.id = r.id
          returning b.*`, [JSON.stringify(toUpdate.map(toRecord))])).map(mapBadge);
      } catch (e) { mapUnique(e); }
      await logVersions(inserted, 'create', author);
      await logVersions(updated, 'update', author);
      return { items: [...inserted, ...updated], created: inserted.length, updated: updated.length };
    },
    async deleteBadges(ids, author) {
      const rows = await run(`update badges set deleted_at = now(), version = version + 1 where id = any($1::uuid[]) and deleted_at is null returning ${BADGE_COLS}`, [ids]);
      await logVersions(rows, 'delete', author); return rows.length;
    },
    async restoreBadge(id, author) {
      let rows;
      try { rows = await run(`update badges set deleted_at = null, version = version + 1, updated_at = now() where id = $1 and deleted_at is not null returning ${BADGE_COLS}`, [id]); } catch (e) { mapUnique(e); }
      if (!rows?.length) throw new HttpError(404, 'Crachá não encontrado na lixeira.');
      await logVersions(rows, 'restore', author); return rows[0];
    },
    async badgeVersions(id) {
      return run(`select id, badge_id as "badgeId", version, action, snapshot, author, created_at as "createdAt" from badge_versions where badge_id = $1 order by id desc limit 200`, [id]);
    },
    async restoreBadgeVersion(id, version, author) {
      const v = (await run(`select snapshot from badge_versions where badge_id = $1 and version = $2 and action in ('create','update','restore') order by id desc limit 1`, [id, version]))[0];
      if (!v) throw new HttpError(404, 'Versão não encontrada.');
      const s = v.snapshot;
      let rows;
      try {
        rows = await q(`update badges set name=$2, company=$3, data=$4::jsonb, photo_url=$5, url=$6, layout_id=$7, layout_name=$8, layout_snapshot=$9::jsonb, deleted_at=null, version=version+1, updated_at=now()
          where id=$1 returning ${BADGE_COLS}`, [id, s.name, s.company, JSON.stringify(s.data || {}), s.photoUrl || '', s.url || '', s.layoutId || null, s.layoutName || '', s.layoutSnapshot ? JSON.stringify(s.layoutSnapshot) : null]);
      } catch (e) { mapUnique(e); }
      if (!rows.length) throw new HttpError(404, 'Crachá não encontrado.');
      await logVersions(rows, 'restore', author); return rows[0];
    },
    async logEvent(ids, type, author) {
      await run(`insert into badge_versions (badge_id, version, action, snapshot, author) select id, version, $2, '{}'::jsonb, $3 from badges where id = any($1::uuid[])`, [ids, type, author || '']);
    },

    async listLayouts() { return run(`select ${LAYOUT_COLS} from layouts where deleted_at is null order by is_default desc, name`); },
    async getLayout(id) { return (await run(`select ${LAYOUT_COLS} from layouts where id = $1 and deleted_at is null`, [id]))[0] || null; },
    async saveLayout(rec, author) {
      await ensure();
      const rows = await q(`insert into layouts (id, name, company, config) values ($1, $2, $3, $4::jsonb)
        on conflict (id) do update set name = excluded.name, company = excluded.company, config = excluded.config, version = layouts.version + 1, updated_at = now(), deleted_at = null
        returning ${LAYOUT_COLS}`, [rec.id, rec.name, rec.company, JSON.stringify(rec.config)]);
      const l = rows[0];
      const hasDefault = (await q('select 1 from layouts where is_default and deleted_at is null limit 1')).length > 0;
      if (rec.isDefault || !hasDefault) { await q('update layouts set is_default = (id = $1)', [l.id]); l.isDefault = true; }
      await q(`insert into layout_versions (layout_id, version, name, config, author, note) values ($1, $2, $3, $4::jsonb, $5, $6)`, [l.id, l.version, l.name, JSON.stringify(l.config), author || '', rec.note || '']);
      return l;
    },
    async deleteLayout(id) {
      const count = (await run('select count(*)::int as n from layouts where deleted_at is null'))[0].n;
      if (count <= 1) throw new HttpError(409, 'Mantenha pelo menos um layout.');
      const rows = await q(`update layouts set deleted_at = now(), is_default = false where id = $1 and deleted_at is null returning id`, [id]);
      if (!rows.length) throw new HttpError(404, 'Layout não encontrado.');
      await q(`update layouts set is_default = true where id = (select id from layouts where deleted_at is null order by updated_at desc limit 1) and not exists (select 1 from layouts where is_default and deleted_at is null)`);
    },
    async setDefaultLayout(id) {
      const l = await this.getLayout(id);
      if (!l) throw new HttpError(404, 'Layout não encontrado.');
      await q('update layouts set is_default = (id = $1) where deleted_at is null', [id]); return { ...l, isDefault: true };
    },
    async layoutVersions(id) { return run(`select id, layout_id as "layoutId", version, name, author, note, created_at as "createdAt" from layout_versions where layout_id = $1 order by id desc limit 100`, [id]); },
    async restoreLayoutVersion(id, version, author) {
      const v = (await run('select name, config from layout_versions where layout_id = $1 and version = $2 order by id desc limit 1', [id, version]))[0];
      if (!v) throw new HttpError(404, 'Versão não encontrada.');
      const cur = await this.getLayout(id);
      return this.saveLayout({ id, name: v.name, company: cur?.company || '', config: v.config, note: `Restaurado da versão ${version}` }, author);
    },

    async getSettings() { const r = await run("select value from settings where key = 'app'"); return r[0]?.value || {}; },
    async saveSettings(value) {
      await run(`insert into settings (key, value) values ('app', $1::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify(value)]);
      return value;
    },

    async stats() {
      const r = (await run(`select
        (select count(*)::int from badges where deleted_at is null) as total,
        (select count(*)::int from badges where deleted_at is null and created_at >= date_trunc('month', now())) as "thisMonth",
        (select count(*)::int from badges where deleted_at is not null) as trash,
        (select count(*)::int from layouts where deleted_at is null) as layouts,
        (select count(*)::int from badge_versions where action in ('pdf','print') and created_at >= date_trunc('month', now())) as "pdfThisMonth",
        (select max(created_at) from badge_versions) as "lastActivity"`))[0];
      return r;
    },
  };
}
