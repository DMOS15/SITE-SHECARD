import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, canvasSize, configFromPreset, ensureV2, fillTemplate, formFields, hasPhoto, tokensIn, toIsoDate } from '../public/js/layout-model.js';

test('todos os presets geram camadas válidas e QR Code', () => {
  for (const key of Object.keys(PRESETS)) {
    const cfg = configFromPreset(key);
    assert.equal(cfg.v, 2);
    assert.ok(cfg.layers.some((l) => l.type === 'qr'), `${key} sem QR`);
    assert.equal(new Set(cfg.layers.map((l) => l.id)).size, cfg.layers.length);
  }
});

test('altura do canvas acompanha a proporção da página', () => {
  assert.deepEqual(canvasSize(configFromPreset('corporate')), { w: 340, h: 481 });
  const cr80 = configFromPreset('corporate', { preset: 'cr80', widthMm: 54, heightMm: 86 });
  assert.equal(canvasSize(cr80).h, Math.round((340 * 86) / 54));
});

test('campos do formulário vêm dos tokens usados no layout', () => {
  const cfg = configFromPreset('photo');
  assert.ok(hasPhoto(cfg));
  assert.deepEqual(formFields(cfg).map((f) => f.key), ['funcao']);
  cfg.layers.find((l) => l.name === 'Função').visible = false;
  assert.deepEqual(formFields(cfg), []);
});

test('preenchimento de campos e datas', () => {
  const badge = { name: 'Ana', fileName: '1', data: { validade: '2027-12-31', turno: 'Noite' } };
  assert.equal(fillTemplate('{{nome}} | {{validade}} | {{turno}} | {{vazio}}', badge), 'Ana | 31/12/2027 | Noite | ');
  assert.equal(toIsoDate('10/09/2027'), '2027-09-10');
  assert.equal(toIsoDate('2027-09-10'), '2027-09-10');
});

test('layout antigo (planilha) é migrado para camadas', () => {
  const v1 = { showPhoto: true, showAso: true, qrSize: 200, primaryColor: '#112233', positions: { qr: { x: 50, y: 100 } } };
  const cfg = ensureV2(JSON.stringify(v1));
  assert.equal(cfg.v, 2);
  const qr = cfg.layers.find((l) => l.type === 'qr');
  assert.equal(qr.w, 200); assert.equal(qr.x, 70); assert.equal(qr.y, 100);
  assert.ok(cfg.layers.some((l) => l.type === 'photo'));
  assert.deepEqual(tokensIn(cfg).sort(), ['empresa', 'nome', 'url', 'validade']);
  assert.equal(ensureV2('lixo').v, 2);
});

test('layouts antigos ganham o verso padrão editável e o verso salvo é preservado', async () => {
  const { ensureV2, defaultBack } = await import('../public/js/layout-model.js');
  const old = ensureV2({ v: 2, page: { widthMm: 210, heightMm: 297 }, layers: [] });
  assert.ok(old.back.layers.length > 20);
  assert.ok(old.back.layers.some((l) => l.type === 'text' && l.text === 'REGRAS DE OURO'));
  const custom = { canvas: {}, layers: [{ type: 'text', name: 'x', text: 'MEU VERSO' }] };
  const kept = ensureV2({ v: 2, layers: [], back: custom });
  assert.equal(kept.back.layers.length, 1);
  assert.equal(kept.back.layers[0].text, 'MEU VERSO');
  assert.ok(defaultBack({ widthMm: 54, heightMm: 86 }).layers.length > 20);
});
