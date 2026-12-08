// Geração de PDF e impressão a partir do renderizador de canvas.
import { renderForExport } from './renderer.js';
import { loadScript, toast } from './ui.js';

// Opções do verso (guardadas no navegador): desligado por padrão (só a frente); "girar 180°" corrige duplex que vira pela outra borda.
export const backOptions = {
  get on() { return localStorage.getItem('shecard_back_v2') === '1'; }, set on(v) { localStorage.setItem('shecard_back_v2', v ? '1' : '0'); },
  get rotate() { return localStorage.getItem('shecard_back_rot') === '1'; }, set rotate(v) { localStorage.setItem('shecard_back_rot', v ? '1' : '0'); },
};

/** Monta os controles do verso antes de `host`. `getConfig()` devolve o layout cujo verso será impresso em "Só verso". */
export function mountBackControls(host, getConfig) {
  if (!host) return;
  const el = document.createElement('div'); el.className = 'back-opts';
  el.innerHTML = `<label class="row" style="gap:8px"><input type="checkbox" id="bk-on"> <span>Imprimir também o verso (frente e verso no mesmo PDF)</span></label>
    <label class="row muted small" style="gap:8px;margin-top:4px"><input type="checkbox" id="bk-rot"> <span>Girar o verso 180° (se a Zebra imprimir o verso de cabeça para baixo)</span></label>
    <div class="row wrap" style="gap:8px;margin-top:8px"><strong class="small">Só verso (cartões pré-impressos):</strong><input type="number" id="bk-n" value="50" min="1" max="500" style="width:70px" aria-label="Quantidade de cópias"><span class="small">cópias</span>
      <button type="button" class="btn btn-sm" id="bk-pdf">Baixar PDF do verso</button><button type="button" class="btn btn-sm" id="bk-print">Imprimir só o verso</button></div>`;
  host.before(el);
  const on = el.querySelector('#bk-on'); const rot = el.querySelector('#bk-rot');
  on.checked = backOptions.on; rot.checked = backOptions.rotate;
  on.addEventListener('change', () => { backOptions.on = on.checked; }); rot.addEventListener('change', () => { backOptions.rotate = rot.checked; });
  const run = async (kind) => {
    const config = getConfig?.(); const n = Math.max(1, Math.min(500, Number(el.querySelector('#bk-n').value) || 1));
    if (!config) return;
    const btn = el.querySelector(kind === 'print' ? '#bk-print' : '#bk-pdf'); btn.disabled = true;
    try { if (kind === 'print') await printBackOnly(config, n); else await downloadBackOnly(config, n); } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
  };
  el.querySelector('#bk-pdf').addEventListener('click', () => run('pdf')); el.querySelector('#bk-print').addEventListener('click', () => run('print'));
}

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

/** Renderiza o verso do layout (aplica "girar 180°" se marcado). */
async function renderBackCanvas(config, badge, dpi) {
  const backCfg = { ...config, canvas: config.back.canvas, layers: config.back.layers };
  let back = await renderForExport(backCfg, badge, dpi);
  if (backOptions.rotate) { const r = document.createElement('canvas'); r.width = back.width; r.height = back.height; const rc = r.getContext('2d'); rc.translate(r.width, r.height); rc.rotate(Math.PI); rc.drawImage(back, 0, 0); back.width = back.height = 0; back = r; }
  return back;
}

/** PDF só com o verso do layout, repetido `copies` vezes (uma página por cartão em branco). */
export async function buildBackOnlyPdf(config, copies = 1) {
  if (!config?.back?.layers) throw new Error('Este layout não tem verso.');
  await loadScript(JSPDF, () => window.jspdf?.jsPDF);
  const { jsPDF } = window.jspdf;
  const pr = config.print || {}; const dpi = Math.min(1200, Math.max(150, Number(pr.dpi) || 300));
  const { widthMm: w, heightMm: h } = config.page; const orientation = w > h ? 'landscape' : 'portrait';
  const back = await renderBackCanvas(config, { name: '', fileName: '', company: '', data: {} }, dpi);
  const pdf = new jsPDF({ unit: 'mm', format: [w, h], orientation, compress: true });
  for (let i = 0; i < copies; i += 1) {
    if (i) pdf.addPage([w, h], orientation);
    pdf.addImage(back, 'PNG', Number(pr.offsetXMm) || 0, Number(pr.offsetYMm) || 0, w, h, 'verso', 'FAST'); // mesmo bitmap reaproveitado: PDF leve
  }
  back.width = back.height = 0;
  return pdf;
}
export async function downloadBackOnly(config, copies) { (await buildBackOnlyPdf(config, copies)).save(`Verso_${copies}x.pdf`); }
export async function printBackOnly(config, copies) {
  const win = window.open('', '_blank');
  try { const pdf = await buildBackOnlyPdf(config, copies); pdf.autoPrint(); const url = pdf.output('bloburl'); if (win) win.location.href = url; else window.open(url, '_blank'); } catch (e) { win?.close(); throw e; }
}

/** items: [{ badge, config }]. Retorna um objeto jsPDF com uma página por crachá. */
export async function buildPdf(items, { dpi, onProgress = () => {} } = {}) {
  await loadScript(JSPDF, () => window.jspdf?.jsPDF);
  const { jsPDF } = window.jspdf;
  let pdf = null;
  for (let i = 0; i < items.length; i += 1) {
    const { badge, config } = items[i];
    onProgress(i, items.length);
    const pr = config.print || {};
    const useDpi = dpi || Math.min(1200, Math.max(150, Number(pr.dpi) || 300));
    const canvas = await renderForExport(config, badge, useDpi);
    const { widthMm: w, heightMm: h } = config.page;
    const orientation = w > h ? 'landscape' : 'portrait';
    if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [w, h], orientation, compress: true });
    else pdf.addPage([w, h], orientation);
    // Calibração: desloca a arte (mm) para compensar a margem da impressora; o tamanho da página/arte não muda.
    pdf.addImage(canvas, 'PNG', Number(pr.offsetXMm) || 0, Number(pr.offsetYMm) || 0, w, h, undefined, 'FAST');
    canvas.width = canvas.height = 0; // libera memória
    // Verso logo após a frente (frente, verso, frente, verso…): vale para duplex e para 2 passadas.
    if (backOptions.on && config.back?.layers) {
      const back = await renderBackCanvas(config, badge, useDpi);
      pdf.addPage([w, h], orientation);
      pdf.addImage(back, 'PNG', Number(pr.offsetXMm) || 0, Number(pr.offsetYMm) || 0, w, h, undefined, 'FAST');
      back.width = back.height = 0;
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress(items.length, items.length);
  return pdf;
}

export async function downloadPdf(items, filename = 'Crachas.pdf', opts) {
  const pdf = await buildPdf(items, opts);
  pdf.save(filename);
}

export async function printPdf(items, opts) {
  const win = window.open('', '_blank'); // abre antes do trabalho assíncrono para não ser bloqueado
  try {
    const pdf = await buildPdf(items, opts);
    pdf.autoPrint();
    const url = pdf.output('bloburl');
    if (win) win.location.href = url; else window.open(url, '_blank');
  } catch (e) { win?.close(); throw e; }
}
