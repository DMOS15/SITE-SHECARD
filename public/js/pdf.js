// Geração de PDF e impressão a partir do renderizador de canvas.
import { renderForExport } from './renderer.js';
import { loadScript } from './ui.js';

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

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
