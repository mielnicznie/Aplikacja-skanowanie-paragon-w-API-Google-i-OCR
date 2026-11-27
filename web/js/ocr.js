/* =====================================================================
 * OCR OFFLINE (Tesseract.js, język polski) + PARSER POLSKICH PARAGONÓW
 * Biblioteka i model językowy (~2–4 MB) pobierają się przy pierwszym
 * użyciu i zostają w pamięci telefonu — później działa bez internetu.
 * ===================================================================== */
(function () {
  'use strict';

  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let loadPromise = null;
  let workerPromise = null;
  let progressCb = null;

  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT_URL;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loadPromise = null; reject(new Error('Nie udało się pobrać silnika OCR (sprawdź internet przy pierwszym użyciu).')); };
      document.head.appendChild(s);
    });
    return loadPromise;
  }

  async function getWorker() {
    await loadLib();
    if (!workerPromise) {
      workerPromise = window.Tesseract.createWorker('pol', 1, {
        logger: (m) => { if (progressCb && m && typeof m.progress === 'number') progressCb(m.status, m.progress); },
      }).then(async (w) => {
        await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
        return w;
      }).catch((e) => { workerPromise = null; throw e; });
    }
    return workerPromise;
  }

  async function recognize(canvas, onProgress) {
    progressCb = onProgress || null;
    const worker = await getWorker();
    // OCR lepiej czyta tekst przy szerokości ~1600 px
    let input = canvas;
    if (canvas.width < 1200) {
      const s = 1600 / canvas.width;
      const c = document.createElement('canvas');
      c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, c.width, c.height);
      input = c;
    }
    const { data } = await worker.recognize(input);
    progressCb = null;
    return data.text || '';
  }

  /* ---------------- Parser ---------------- */
  const PRICE = '(-?\\d{1,5}[,.]\\s?\\d{2})';
  const reEndPrice = new RegExp('^(.*?)[\\s.:*=]+' + PRICE + '\\s*(?:z[łl]|pln)?\\s*[A-GŻ]?\\s*[*]?\\s*$', 'i');
  const reQtyLine = new RegExp('^(.*?)\\s*(\\d+(?:[,.]\\d{1,3})?)\\s*(?:szt\\.?|kg|op\\.?|l)?\\s*[x×*]\\s*' + PRICE + '\\s*=?\\s*' + PRICE + '\\s*[A-GŻ]?\\s*$', 'i');
  const reNoise = /(\bnip\b|\bul\.|\bal\.|\btel\b|\bkasa\b|\bkasjer|\bnr\s*(sys|par|wydr)|godz|\bwww\.|e-?mail|niefiskalny|paragon fiskalny|#\d|\bbon\b|sprzedawca|kod pocztowy)/i;
  const reDiscount = /(rabat|opust|upust|obni[żz]ka|promocja|zni[żz]ka|kupon)/i;
  const reEnd = /(podsuma|sprzeda[żz]\s*opodat|suma\s*ptu|ptu\s*[a-g]\b|^\s*suma\b|\bsuma\s*pln|razem\b|do\s*zap[łl]aty|got[óo]wka|karta\b|reszta)/i;
  const reTotal = /(?:suma\s*(?:pln)?|do\s*zap[łl]aty|razem)\s*[:]?\s*(?:pln)?\s*(\d{1,5}[,.]\s?\d{2})/i;

  function toNum(s) {
    if (s == null) return 0;
    const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }

  function cleanName(s) {
    return String(s || '')
      .replace(/\s{2,}/g, ' ')
      .replace(/[|_~^`]+/g, '')
      .replace(/\s+\d+(?:[,.]\d+)?\s*(?:szt\.?|kg)?\s*[x×*]\s*$/i, '')
      .replace(/^[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9]+/, '')
      .replace(/[\s.*:=-]+$/, '')
      .replace(/\s+[A-GX|]\s*[|-]?$/, '') // litera stawki PTU na końcu nazwy (np. „Banany luz F”)
      .trim();
  }

  const letters = (s) => (String(s).match(/[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/g) || []).length;

  function parseDate(text) {
    let m = text.match(/(20\d{2})[-.\/](\d{1,2})[-.\/](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = text.match(/(\d{1,2})[-.\/](\d{1,2})[-.\/](20\d{2})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return null;
  }

  function parseReceiptText(text) {
    const raw = String(text || '').replace(/\r/g, '');
    const lines = raw.split('\n').map((l) => l.replace(/\t/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);

    const nipM = raw.match(/NIP[:\s]*([\d\s-]{10,14})/i);
    const nip = nipM ? nipM[1].replace(/\D/g, '').slice(0, 10) : '';
    const date = parseDate(raw);

    // Sklep: rozpoznana sieć lub pierwsza sensowna linia nagłówka
    let store = window.Categorizer.guessChain(raw.slice(0, 600)) || window.Categorizer.guessChain(raw);
    if (!store) {
      const headerEnd = lines.findIndex((l) => /nip|paragon/i.test(l));
      const header = lines.slice(0, headerEnd > 0 ? Math.min(headerEnd, 6) : 4);
      const cand = header.find((l) => letters(l) >= 3 && !/\b(ul|al|pl)\.|\d{2}-\d{3}|tel/i.test(l));
      store = cand ? cleanName(cand).slice(0, 40) : '';
    }

    let start = lines.findIndex((l) => /paragon\s*fiskalny/i.test(l));
    if (start < 0) start = lines.findIndex((l) => /nip/i.test(l));
    start = start < 0 ? 0 : start + 1;
    let end = lines.length;
    for (let i = start; i < lines.length; i++) { if (reEnd.test(lines[i])) { end = i; break; } }

    let total = 0;
    for (const l of lines.slice(Math.max(0, end - 1))) {
      const m = l.match(reTotal);
      if (m) { total = toNum(m[1]); break; }
    }
    // „DO ZAPŁATY” (po zwrocie kaucji) ma pierwszeństwo przed „SUMA PLN”
    const payM = raw.match(/do\s*zap[łl]aty[\s:|.]*(\d{1,5}[,.]\s?\d{2})/i);
    let paid = payM ? toNum(payM[1]) : 0;
    if (paid && total && paid > total) paid = 0; // błędny odczyt
    const depositM = raw.match(/zwrot\s*kaucj[^\n]*?(-\s?\d{1,5}[,.]\d{2})/i) || raw.match(/opakowania\s*zwrotne\s*suma[^\n]*?(-\s?\d{1,5}[,.]\d{2})/i);
    let deposit = depositM ? toNum(depositM[1]) : 0;
    // linia kaucji bywa nieczytelna — wtedy zwrot = DO ZAPŁATY − SUMA PLN
    if (!deposit && paid && total && paid < total && /kaucj|zwrotne|opakowan/i.test(raw)) deposit = Math.round((paid - total) * 100) / 100;

    const items = [];
    let pendingName = '';
    for (let i = start; i < end; i++) {
      // typowe pomyłki OCR w liniach ilości: „l x3,49” / „I*3,49” zamiast „1 x3,49”
      const line = lines[i]
        .replace(/(^|\s)[lI|!](?=\s?[x×*]\s?\d)/g, '$11')
        .replace(/(\d)\s*[xX×]\s*(?=\d)/g, '$1 x')
        .replace(/(\d),\s(\d{2})\b/g, '$1,$2');
      if (reNoise.test(line) && !/\d[,.]\d{2}\s*[A-G]?\s*$/i.test(line)) { pendingName = ''; continue; }

      if (reDiscount.test(line)) {
        const m = line.match(new RegExp(PRICE + '\\s*[A-GŻ]?\\s*$'));
        if (m && items.length) {
          const v = Math.abs(toNum(m[1]));
          const last = items[items.length - 1];
          last.price = Math.max(0, Math.round((last.price - v) * 100) / 100);
          last.discount = (last.discount || 0) + v;
        }
        continue;
      }

      let m = line.match(reQtyLine);
      if (m) {
        let name = cleanName(m[1]);
        if (letters(name) < 2) name = pendingName;
        const price = toNum(m[4]);
        if (name && price !== 0) items.push({ name, price, qty: toNum(m[2]), unitPrice: toNum(m[3]) });
        pendingName = '';
        continue;
      }
      m = line.match(reEndPrice);
      if (m) {
        let name = cleanName(m[1]);
        if (letters(name) < 2 || /^[\d\s,.]*[x×*]\s*\d/i.test(name)) name = pendingName;
        const price = toNum(m[2]);
        if (name && price > 0 && letters(name) >= 2) items.push({ name, price });
        pendingName = '';
        continue;
      }
      // linia bez ceny — nazwa produktu, której cena jest w następnej linii
      pendingName = letters(line) >= 3 ? cleanName(line) : '';
    }

    if (deposit < 0) items.push({ name: 'Zwrot kaucji', price: deposit });
    const sum = Math.round(items.reduce((s, it) => s + it.price, 0) * 100) / 100;
    return { store, date, nip, total: paid || total || sum, items, rawText: raw };
  }

  window.OCR = { recognize, parseReceiptText, loadLib };
})();
