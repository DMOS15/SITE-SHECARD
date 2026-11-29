// Migra o histórico e os layouts do Google Apps Script antigo para a API nova.
// Uso:  node scripts/migrate-from-sheets.mjs <URL_DO_APPS_SCRIPT> <URL_DO_SITE_NOVO> [senha] [seu nome]
// Ex.:  node scripts/migrate-from-sheets.mjs https://script.google.com/macros/s/XXXX/exec https://shecard.vercel.app minhaSenha "Maria"
import { ensureV2 } from '../public/js/layout-model.js';

const [oldUrl, newUrl, password = '', author = 'Migração'] = process.argv.slice(2);
if (!oldUrl || !newUrl) { console.error('Informe a URL do Apps Script e a URL do site novo.'); process.exit(1); }
const base = newUrl.replace(/\/$/, '');
let cookie = '';

async function call(path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', 'x-shecard-user': encodeURIComponent(author), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(`${path}: ${data.error || res.status}`);
  return { data, res };
}

if (password) { const { res } = await call('/api/auth', { password, name: author }); cookie = (res.headers.get('set-cookie') || '').split(';')[0]; }

console.log('Lendo dados antigos…');
const old = await (await fetch(oldUrl, { cache: 'no-store' })).json();
if (!old.ok) throw new Error(old.error || 'O Apps Script recusou a leitura.');
const idMap = new Map(); // id antigo do layout -> id novo (uuid)
const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v || '');

for (const l of old.layouts || []) {
  const id = isUuid(l.id) ? l.id : crypto.randomUUID(); idMap.set(l.id, id);
  const config = ensureV2(l.template || {});
  const { data } = await call('/api/layouts', { id, name: l.nome || 'Layout', company: l.empresa || '', isDefault: !!l.isDefault, config, note: 'Migrado do Google Sheets' });
  console.log(`  layout “${l.nome}” → v${data.layout.version}`);
}

const records = (old.records || []).map((r) => {
  let tpl = {}; try { tpl = JSON.parse(r.layoutTemplate || '{}'); } catch { /* ignora */ }
  return {
    name: r.name, fileName: r.fileName, company: r.company, url: r.url,
    data: r.asoValidUntil ? { validade: String(r.asoValidUntil).slice(0, 10) } : {},
    photoUrl: r.photoData || '', layoutId: idMap.get(r.layoutId) || null, layoutName: r.layoutName || '',
  };
});
let created = 0; let updated = 0; let skipped = 0;
for (let i = 0; i < records.length; i += 50) {
  try { const { data } = await call('/api/badges', { records: records.slice(i, i + 50) }); created += data.created; updated += data.updated; skipped += data.errors.length; }
  catch (e) { console.warn(`  lote ${i / 50 + 1} falhou: ${e.message}`); skipped += 50; }
  process.stdout.write(`\r  crachás: ${Math.min(i + 50, records.length)}/${records.length}`);
}
console.log(`\nConcluído: ${created} criado(s), ${updated} atualizado(s), ${skipped} ignorado(s).`);
