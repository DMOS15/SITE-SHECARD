import { api } from '../api.js';
import { getLayouts, layoutFor, withCompany } from '../data.js';
import { renderBadge } from '../renderer.js';
import { downloadPdf, printPdf, mountBackControls } from '../pdf.js';
import { $, confirmDialog, debounce, downloadBlob, esc, fmtDateTime, hydrateIcons, icon, initShell, loadQr, toast } from '../ui.js';

const PAGE_SIZE = 50;
const state = { q: '', layoutId: '', printed: '', trash: false, page: 1, total: 0, items: [] };
const selected = new Set();
const known = new Map(); // id -> badge (para gerar PDF de seleções que atravessam páginas)
let layouts = [];

const ACTION_LABEL = { create: 'Criado', update: 'Editado', delete: 'Excluído', restore: 'Restaurado', pdf: 'PDF gerado', print: 'Impresso' };

async function load() {
  try {
    const res = await api.listBadges({ q: state.q, layoutId: state.layoutId, printed: state.printed, trash: state.trash ? 1 : '', page: state.page, limit: PAGE_SIZE });
    state.items = res.items; state.total = res.total;
    res.items.forEach((b) => known.set(b.id, b));
    render();
  } catch (e) { toast(e.message, 'error'); }
}

function render() {
  const rows = $('#rows');
  rows.innerHTML = state.items.map((b) => {
    const layoutName = b.layoutName || layoutFor(b, layouts)?.name || '—';
    return `<tr data-id="${b.id}" class="${selected.has(b.id) ? 'sel' : ''}">
      <td class="chk"><input type="checkbox" class="rc" ${selected.has(b.id) ? 'checked' : ''} aria-label="Selecionar ${esc(b.name)}"></td>
      <td><div class="cell-main"><span class="avatar">${esc((b.name || '?')[0])}</span><div><strong>${esc(b.name)}</strong><br><small class="muted">${esc(b.fileName)}${b.company ? ` · ${esc(b.company)}` : ''}</small></div></div></td>
      <td class="hide-sm"><span class="badge-tag">${esc(layoutName)}</span></td>
      <td class="hide-sm muted">${fmtDateTime(b.deletedAt || b.updatedAt)}</td>
      <td>${b.downloadCount ? `<span class="badge-tag gold" title="Último download: ${fmtDateTime(b.lastDownloadAt)}">${b.downloadCount}× baixado</span><br><small class="muted">${fmtDateTime(b.lastDownloadAt)}</small>` : '<span class="badge-tag" title="Ainda não foi baixado nem impresso">Não impresso</span>'}</td>
      <td class="hide-sm"><span class="badge-tag gold">v${b.version}</span></td>
      <td><div class="actions">${state.trash
        ? `<button class="btn btn-sm act-restore">${icon('restore', 15)}Restaurar</button>`
        : `<button class="icon-btn act-history" title="Histórico de versões" aria-label="Histórico">${icon('history', 17)}</button>
           <button class="icon-btn act-pdf" title="Baixar PDF" aria-label="Baixar PDF">${icon('download', 17)}</button>
           <a class="icon-btn" href="/?badge=${b.id}" title="Abrir para editar" aria-label="Editar">${icon('editor', 17)}</a>
           <button class="icon-btn act-del" title="Excluir" aria-label="Excluir">${icon('trash', 17)}</button>`}</div></td></tr>`;
  }).join('');
  $('#empty').hidden = state.items.length > 0;
  const pages = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  $('#page-info').textContent = `${state.total} registro(s) · página ${state.page} de ${pages}`;
  $('#prev').disabled = state.page <= 1; $('#next').disabled = state.page >= pages;
  $('#check-all').checked = state.items.length > 0 && state.items.every((b) => selected.has(b.id));
  updateBar();
}

function updateBar() {
  $('#bulkbar').hidden = selected.size === 0; $('#sel-count').textContent = selected.size;
  $('#b-print').hidden = $('#b-pdf').hidden = state.trash; $('#b-del').hidden = state.trash;
}

async function itemsFor(ids) {
  const out = [];
  for (const id of ids) {
    let b = known.get(id);
    if (!b) { try { b = (await api.getBadge(id)).badge; known.set(id, b); } catch { continue; } }
    const layout = layoutFor(b, layouts);
    if (layout) out.push({ badge: withCompany(b, layout), config: layout.config });
  }
  return out;
}

async function generate(ids, kind) {
  const dlg = $('#progress-dialog'); $('#pg-title').textContent = kind === 'print' ? 'Preparando impressão…' : 'Gerando PDF…'; $('#pg-bar').style.width = '0';
  if (kind !== 'print') dlg.showModal();
  try {
    const items = await itemsFor(ids);
    if (!items.length) throw new Error('Nenhum crachá válido para gerar.');
    const onProgress = (i, n) => { $('#pg-bar').style.width = `${Math.round((i / n) * 100)}%`; $('#pg-text').textContent = `${Math.min(i + 1, n)} de ${n}`; };
    if (kind === 'print') await printPdf(items, { onProgress });
    else await downloadPdf(items, items.length === 1 ? `Cracha_${items[0].badge.fileName}.pdf` : `Crachas_${items.length}.pdf`, { onProgress });
    api.logEvent(ids, kind === 'print' ? 'print' : 'pdf');
    if (kind !== 'print') toast(`PDF com ${items.length} crachá(s) gerado.`, 'success');
  } catch (e) { toast(e.message, 'error'); } finally { if (dlg.open) dlg.close(); }
}

async function removeBadges(ids) {
  const ok = await confirmDialog(`Mover ${ids.length} crachá(s) para a lixeira?\nVocê poderá restaurá-los depois.`, { title: 'Excluir crachás', confirmText: 'Mover para a lixeira', danger: true });
  if (!ok) return;
  try { await api.deleteBadges(ids); ids.forEach((id) => selected.delete(id)); toast('Movido para a lixeira.', 'success'); await load(); } catch (e) { toast(e.message, 'error'); }
}

// ---------- gaveta de versões ----------
function summarize(prev, cur) {
  if (!prev) return '';
  const diffs = [];
  if (prev.name !== cur.name) diffs.push(`Nome: “${prev.name}” → “${cur.name}”`);
  if (prev.fileName !== cur.fileName) diffs.push(`NOME_ARQUIVO: ${prev.fileName} → ${cur.fileName}`);
  if ((prev.photoUrl || '') !== (cur.photoUrl || '')) diffs.push('Foto alterada');
  if ((prev.layoutName || '') !== (cur.layoutName || '')) diffs.push(`Layout: ${prev.layoutName || '—'} → ${cur.layoutName || '—'}`);
  const keys = new Set([...Object.keys(prev.data || {}), ...Object.keys(cur.data || {})]);
  keys.forEach((k) => { if ((prev.data?.[k] || '') !== (cur.data?.[k] || '')) diffs.push(`${k}: ${prev.data?.[k] || '—'} → ${cur.data?.[k] || '—'}`); });
  return diffs.join(' · ');
}

async function openDrawer(id) {
  const b = known.get(id); if (!b) return;
  $('#dr-title').textContent = b.name; $('#dr-sub').textContent = `${b.fileName} · versão atual v${b.version} · ${b.downloadCount ? `baixado ${b.downloadCount}×` : 'nunca baixado'}`;
  $('#dr-edit').href = `/?badge=${id}`;
  $('#drawer').classList.add('open'); $('#scrim').classList.add('on'); $('#drawer').setAttribute('aria-hidden', 'false');
  const layout = layoutFor(b, layouts);
  if (layout) renderBadge($('#dr-canvas'), layout.config, withCompany(b, layout), { scale: 1.6, placeholders: true });
  $('#timeline').innerHTML = '<p class="muted">Carregando…</p>';
  try {
    const { versions } = await api.getBadge(id, true);
    const edits = versions.filter((v) => ['create', 'update', 'restore'].includes(v.action));
    $('#timeline').innerHTML = versions.map((v) => {
      const idx = edits.findIndex((e) => e.id === v.id);
      const prev = idx >= 0 ? edits[idx + 1]?.snapshot : null;
      const canRestore = ['create', 'update', 'restore'].includes(v.action) && v.version !== b.version && !b.deletedAt;
      return `<div class="tl-item ${v.action}"><div class="tl-title">${ACTION_LABEL[v.action] || v.action}${['create', 'update', 'restore', 'delete'].includes(v.action) ? ` · v${v.version}` : ''}</div>
        <div class="tl-meta">${fmtDateTime(v.createdAt)}${v.author ? ` · ${esc(v.author)}` : ''}</div>
        ${summarize(prev, v.snapshot) ? `<div class="small" style="margin-top:4px">${esc(summarize(prev, v.snapshot))}</div>` : ''}
        ${canRestore ? `<button class="btn btn-sm" style="margin-top:8px" data-restore="${v.version}">${icon('restore', 14)}Restaurar esta versão</button>` : ''}</div>`;
    }).join('') || '<p class="muted">Sem registros.</p>';
    $('#timeline').querySelectorAll('[data-restore]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!(await confirmDialog(`Restaurar a versão ${btn.dataset.restore}? Será criada uma nova versão com esses dados.`, { title: 'Restaurar versão', confirmText: 'Restaurar' }))) return;
      try { const r = await api.restoreBadgeVersion(id, Number(btn.dataset.restore)); known.set(id, r.badge); toast('Versão restaurada.', 'success'); await load(); openDrawer(id); } catch (e) { toast(e.message, 'error'); }
    }));
  } catch (e) { $('#timeline').innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
}
function closeDrawer() { $('#drawer').classList.remove('open'); $('#scrim').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); }

// ---------- CSV ----------
async function exportCsv() {
  const btn = $('#export-csv'); btn.disabled = true;
  try {
    const all = []; let page = 1;
    for (;;) { const r = await api.listBadges({ q: state.q, layoutId: state.layoutId, printed: state.printed, trash: state.trash ? 1 : '', page, limit: 200 }); all.push(...r.items); if (all.length >= r.total || !r.items.length) break; page += 1; }
    const keys = [...new Set(all.flatMap((b) => Object.keys(b.data || {})))];
    const head = ['Nome', 'NOME_ARQUIVO', 'Empresa', 'Layout', ...keys, 'URL', 'Versão', 'Vezes baixado', 'Último download', 'Criado em', 'Atualizado em'];
    const rows = all.map((b) => [b.name, b.fileName, b.company, b.layoutName, ...keys.map((k) => b.data?.[k] || ''), b.url, b.version, b.downloadCount || 0, b.lastDownloadAt ? fmtDateTime(b.lastDownloadAt) : '', fmtDateTime(b.createdAt), fmtDateTime(b.updatedAt)]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n');
    downloadBlob(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }), `historico-shecard-${new Date().toISOString().slice(0, 10)}.csv`);
  } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
}

function bind() {
  const reload = debounce(() => { state.page = 1; load(); }, 250);
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; reload(); });
  $('#layout-filter').addEventListener('change', (e) => { state.layoutId = e.target.value; reload(); });
  const setTab = (trash) => { state.trash = trash; state.page = 1; selected.clear(); $('#tab-active').classList.toggle('on', !trash); $('#tab-trash').classList.toggle('on', trash); load(); };
  $('#tab-active').addEventListener('click', () => setTab(false)); $('#tab-trash').addEventListener('click', () => setTab(true));
  $('#printed-filter').addEventListener('change', (e) => { state.printed = e.target.value; reload(); });
  $('#refresh').addEventListener('click', load);
  $('#prev').addEventListener('click', () => { state.page -= 1; load(); }); $('#next').addEventListener('click', () => { state.page += 1; load(); });
  $('#check-all').addEventListener('change', (e) => { state.items.forEach((b) => (e.target.checked ? selected.add(b.id) : selected.delete(b.id))); render(); });
  $('#rows').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr'); if (!tr) return; const id = tr.dataset.id;
    if (e.target.closest('.act-history')) openDrawer(id);
    else if (e.target.closest('.act-pdf')) generate([id], 'pdf');
    else if (e.target.closest('.act-del')) removeBadges([id]);
    else if (e.target.closest('.act-restore')) { try { await api.restoreBadge(id); toast('Crachá restaurado.', 'success'); load(); } catch (ex) { toast(ex.message, 'error'); } }
  });
  $('#rows').addEventListener('change', (e) => { if (!e.target.classList.contains('rc')) return; const id = e.target.closest('tr').dataset.id; if (e.target.checked) selected.add(id); else selected.delete(id); e.target.closest('tr').classList.toggle('sel', e.target.checked); updateBar(); $('#check-all').checked = state.items.every((b) => selected.has(b.id)); });
  $('#b-pdf').addEventListener('click', () => generate([...selected], 'pdf'));
  $('#b-print').addEventListener('click', () => generate([...selected], 'print'));
  $('#b-del').addEventListener('click', () => removeBadges([...selected]));
  $('#b-clear').addEventListener('click', () => { selected.clear(); render(); });
  $('#export-csv').addEventListener('click', exportCsv);
  $('#dr-close').addEventListener('click', closeDrawer); $('#scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
}

async function main() {
  hydrateIcons();
  const shell = await initShell('historico'); if (!shell.health) return;
  try {
    await loadQr(); layouts = await getLayouts();
    $('#layout-filter').insertAdjacentHTML('beforeend', layouts.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join(''));
    bind(); await load();
  } catch (e) { toast(e.message, 'error', 8000); }
}
mountBackControls(document.querySelector('.pager'), () => {
  const first = [...selected].map((id) => known.get(id)).find(Boolean) || state.items[0];
  return (first ? layoutFor(first, layouts) : layouts.find((l) => l.isDefault) || layouts[0])?.config;
});
main();
