/* =====================================================================
 * PDF ZE SKANÓW PARAGONÓW (jsPDF) — tylko wycinki skanów, bez dodatków
 *  - 'single'  : jeden paragon na stronę A4, wyśrodkowany
 *  - 'compact' : kilka wąskich paragonów obok siebie (oszczędza strony)
 * ===================================================================== */
(function () {
  'use strict';

  const A4 = { w: 210, h: 297 };

  function imageSize(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  /**
   * @param {Array<{dataUrl:string, w?:number, h?:number, caption?:string}>} scans
   * @param {{layout?:'single'|'compact', margin?:number, captions?:boolean, title?:string}} opts
   * @returns {Promise<Blob>}
   */
  async function buildPdf(scans, opts = {}) {
    const { jsPDF } = window.jspdf;
    const layout = opts.layout || 'compact';
    const M = opts.margin ?? 8;
    const GAP = 5;
    const capH = opts.captions ? 5 : 0;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    if (opts.title) doc.setProperties({ title: opts.title, creator: 'Paragony PWA' });
    const cw = A4.w - 2 * M, ch = A4.h - 2 * M;

    const list = [];
    for (const s of scans) {
      if (!s.dataUrl) continue;
      let w = s.w, h = s.h;
      if (!w || !h) { const sz = await imageSize(s.dataUrl); if (!sz) continue; w = sz.w; h = sz.h; }
      list.push({ ...s, w, h });
    }
    if (!list.length) throw new Error('Brak skanów do umieszczenia w PDF.');

    let first = true;
    const newPage = () => { if (!first) doc.addPage(); first = false; };
    const draw = (s, x, y, w, h) => {
      doc.addImage(s.dataUrl, 'JPEG', x, y, w, h, undefined, 'FAST');
      doc.setDrawColor(210); doc.setLineWidth(0.2); doc.rect(x, y, w, h);
      if (capH && s.caption) {
        doc.setFontSize(7); doc.setTextColor(110);
        doc.text(String(s.caption).slice(0, 60), x, y + h + 3.5);
      }
    };

    if (layout === 'single') {
      for (const s of list) {
        newPage();
        const sc = Math.min(cw / s.w, (ch - capH) / s.h);
        const w = s.w * sc, h = s.h * sc;
        draw(s, M + (cw - w) / 2, M, w, h);
      }
    } else {
      // pakowanie półkowe: wspólna szerokość kolumny, wysokość max = strona
      const colW = (cw - 2 * GAP) / 3; // 3 kolumny wąskich paragonów
      const boxes = list.map((s) => {
        let w = colW, h = (s.h / s.w) * colW;
        if (s.w / s.h > 0.9) { w = Math.min(cw, cw * 0.66); h = (s.h / s.w) * w; } // szerokie dokumenty (faktury)
        if (h > ch - capH) { const k = (ch - capH) / h; h *= k; w *= k; }
        return { s, w, h };
      });
      let x = M, y = M, shelfH = 0;
      newPage();
      for (const b of boxes) {
        if (x + b.w > M + cw + 0.01) { x = M; y += shelfH + GAP; shelfH = 0; }
        if (y + b.h + capH > M + ch + 0.01) { newPage(); x = M; y = M; shelfH = 0; }
        draw(b.s, x, y, b.w, b.h);
        x += b.w + GAP;
        shelfH = Math.max(shelfH, b.h + capH);
      }
    }
    return doc.output('blob');
  }

  window.PDFBuilder = { buildPdf };
})();
