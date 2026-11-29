import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemStore } from '../api/_lib/store-mem.js';
import { setStore } from '../api/_lib/store.js';
import { schemaStatements } from '../api/_lib/schema.js';
import badges from '../api/badges/index.js';
import badgeById from '../api/badges/[id].js';
import layouts from '../api/layouts/index.js';
import layoutById from '../api/layouts/[id].js';
import { configFromPreset } from '../public/js/layout-model.js';

setStore(createMemStore());

function call(handler, { method = 'GET', url = '/', query = {}, body, headers = {} } = {}) {
  return new Promise((resolve) => {
    const req = { method, url, query, body, headers: { 'content-type': 'application/json', ...headers } };
    const res = { statusCode: 200, headers: {}, writableEnded: false, setHeader(k, v) { this.headers[k] = v; }, end(data) { this.writableEnded = true; resolve({ status: this.statusCode, json: JSON.parse(data) }); } };
    handler(req, res);
  });
}

test('schema SQL tem as 4 tabelas', () => {
  const sql = schemaStatements().join('\n');
  for (const t of ['layouts', 'layout_versions', 'badges', 'badge_versions']) assert.match(sql, new RegExp(`create table if not exists ${t}`));
});

test('crachás: criar, atualizar gera versão, restaurar versão, lixeira', async () => {
  const created = await call(badges, { method: 'POST', body: { records: [{ name: 'Ana', fileName: '100_ANA', data: { funcao: 'Op' } }] }, headers: { 'x-shecard-user': 'Maria' } });
  assert.equal(created.json.created, 1);
  const id = created.json.items[0].id;
  const upd = await call(badges, { method: 'POST', body: { name: 'Ana Paula', fileName: '100_ana' } });
  assert.equal(upd.json.updated, 1); assert.equal(upd.json.items[0].version, 2); assert.equal(upd.json.items[0].id, id);

  const detail = await call(badgeById, { query: { id, versions: '1' } });
  assert.deepEqual(detail.json.versions.map((v) => v.action), ['update', 'create']);
  assert.equal(detail.json.versions[1].author, 'Maria');

  const back = await call(badgeById, { method: 'POST', query: { id, action: 'restore-version' }, body: { version: 1 } });
  assert.equal(back.json.badge.name, 'Ana'); assert.equal(back.json.badge.version, 3);

  assert.equal((await call(badgeById, { method: 'DELETE', query: { id } })).json.deleted, 1);
  assert.equal((await call(badges, { query: { q: 'ana' } })).json.total, 0);
  assert.equal((await call(badges, { query: { trash: '1' } })).json.total, 1);
  assert.equal((await call(badgeById, { method: 'POST', query: { id, action: 'restore' }, body: {} })).json.ok, true);
});

test('validações e erros amigáveis', async () => {
  const bad = await call(badges, { method: 'POST', body: { name: 'X', fileName: 'a/b' } });
  assert.equal(bad.status, 400);
  assert.equal((await call(badges, { method: 'POST', body: '{}', headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(badgeById, { query: { id: 'nao-uuid' } })).status, 400);
  assert.equal((await call(badges, { method: 'PUT' })).status, 405);
});

test('layouts: padrão automático, versões, restauração e exclusão protegida', async () => {
  const cfg = configFromPreset('corporate');
  const a = await call(layouts, { method: 'POST', body: { name: 'A', config: cfg } });
  assert.equal(a.json.layout.isDefault, true);
  const id = a.json.layout.id;
  cfg.canvas.background = '#000000';
  const a2 = await call(layouts, { method: 'POST', body: { id, name: 'A', config: cfg, note: 'escuro' } });
  assert.equal(a2.json.layout.version, 2);
  const versions = await call(layoutById, { query: { id, versions: '1' } });
  assert.equal(versions.json.versions.length, 2);
  const r = await call(layoutById, { method: 'POST', query: { id, action: 'restore-version' }, body: { version: 1 } });
  assert.notEqual(r.json.layout.config.canvas.background, '#000000');
  assert.equal((await call(layoutById, { method: 'DELETE', query: { id } })).status, 409); // único layout
  const b = await call(layouts, { method: 'POST', body: { name: 'B', config: cfg } });
  await call(layoutById, { method: 'POST', query: { id: b.json.layout.id, action: 'default' }, body: {} });
  const list = (await call(layouts)).json.layouts;
  assert.equal(list.find((l) => l.isDefault).name, 'B');
  assert.equal((await call(layouts, { method: 'POST', body: { name: '', config: cfg } })).status, 400);
});
