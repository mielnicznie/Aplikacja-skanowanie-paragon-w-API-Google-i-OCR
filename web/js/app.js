/* =====================================================================
 * PARAGONY — główna logika aplikacji
 * ===================================================================== */
(function () {
  'use strict';

  const APP_VERSION = '2.1.1';
  const SETTINGS_KEY = 'paragony_settings_v2';
  const ME = 'me';

  const DEFAULT_CATEGORIES = ['Spożywcze', 'Paliwo i auto', 'Biuro i firma', 'Dom i chemia', 'Gastronomia', 'Elektronika', 'Zdrowie', 'Inne'];
  const DEFAULT_SETTINGS = {
    mode: 'ai', geminiApiKey: '', geminiModel: 'gemini-flash-latest', modelList: [],
    scriptUrl: '', scriptSecret: '', autoSync: true, folderScheme: 'year/month', syncInfo: null,
    filter: 'enhanced',
    categories: DEFAULT_CATEGORIES.slice(),
    people: [{ id: ME, name: 'Ja' }],
    learned: {}, storeDefaults: {}, settlements: [],
  };
  const TITLES = { scan: 'Paragony', history: 'Historia', reports: 'Raporty', settings: 'Ustawienia' };
  const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

  const S = { settings: null, receipts: [], tab: 'scan', ed: null, bulk: new Set([ME]), syncing: false };

  /* ---------------- Narzędzia ---------------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pln = (v) => (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' zł';
  const num2 = (v) => (Number(v) || 0).toFixed(2).replace('.', ',');
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const parseNum = (s) => { const n = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^0-9.-]/g, '')); return isFinite(n) ? r2(n) : 0; };
  function isoDate(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const today = () => isoDate();
  const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1] || m} ${y}`; };
  function monthRange(ym) { const [y, m] = ym.split('-').map(Number); return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))]; }
  const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return isoDate(d).slice(0, 7); };
  const syncConfigured = () => !!(S.settings.scriptUrl && S.settings.scriptSecret);
  const storeKey = (s) => String(s || '').toLowerCase().replace(/[^a-ząćęłńóśźż0-9]/g, '');

  function toast(message, type = 'info', ms = 3800) {
    const styles = { success: 'bg-slate-900 border-emerald-500/40', error: 'bg-red-600 border-red-400/50', warning: 'bg-amber-500 border-amber-300/50', info: 'bg-slate-900 border-slate-700' };
    const icons = { success: '✓', error: '!', warning: '⚠', info: 'i' };
    const t = document.createElement('div');
    t.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl border shadow-xl text-xs font-semibold text-white transition-all duration-300 opacity-0 -translate-y-2 ${styles[type] || styles.info}`;
    t.innerHTML = `<span class="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0 text-[11px] font-bold">${icons[type] || 'i'}</span><span class="leading-snug">${esc(message)}</span>`;
    $('toast-container').appendChild(t);
    requestAnimationFrame(() => t.classList.remove('opacity-0', '-translate-y-2'));
    setTimeout(() => { t.classList.add('opacity-0', '-translate-y-2'); setTimeout(() => t.remove(), 300); }, ms);
  }

  let confirmCb = null;
  function confirmBox({ title, message, ok = 'OK', danger = false, onOk }) {
    $('cf-title').textContent = title;
    $('cf-msg').textContent = message;
    const b = $('cf-ok');
    b.textContent = ok;
    b.className = `py-3 text-[17px] font-semibold active:bg-slate-200/60 ${danger ? 'text-ios-red' : 'text-ios-blue'}`;
    confirmCb = onOk;
    b.onclick = () => { const cb = confirmCb; closeConfirm(); cb && cb(); };
    $('confirm-modal').classList.remove('hidden');
  }
  function closeConfirm() { $('confirm-modal').classList.add('hidden'); confirmCb = null; }

  async function shareOrDownload(blob, filename) {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function dataUrlToBlob(dataUrl) {
    const [h, b] = dataUrl.split(',');
    const mime = (h.match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const bin = atob(b);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  /* ---------------- Ustawienia ---------------- */
  function loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch {}
    S.settings = { ...DEFAULT_SETTINGS, ...s };
    if (!Array.isArray(S.settings.categories) || !S.settings.categories.length) S.settings.categories = DEFAULT_CATEGORIES.slice();
    if (!Array.isArray(S.settings.people) || !S.settings.people.some((p) => p.id === ME)) S.settings.people = [{ id: ME, name: 'Ja' }, ...(S.settings.people || []).filter((p) => p.id !== ME)];
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(S.settings)); } catch { toast('Nie udało się zapisać ustawień.', 'error'); }
  }
  const people = () => S.settings.people;
  const personName = (id) => (people().find((p) => p.id === id) || { name: 'Usunięta osoba' }).name;

  /* ---------------- Podział kosztów ---------------- */
  const equalShares = (ids) => { const o = {}; ids.forEach((id) => { o[id] = 100 / ids.length; }); return o; };
  const sharedIds = (item) => Object.keys(item.shares || {}).filter((k) => item.shares[k] > 0);

  // rozdziela kwotę na osoby co do grosza (metoda największej reszty)
  function splitAmounts(price, shares) {
    const ids = Object.keys(shares || {}).filter((k) => shares[k] > 0);
    if (!ids.length) return { [ME]: r2(price) };
    // kwoty ujemne (np. zwrot kaucji) dzielimy jak dodatnie i odwracamy znak
    if (price < 0) {
      const pos = splitAmounts(-price, shares);
      Object.keys(pos).forEach((k) => { pos[k] = -pos[k]; });
      return pos;
    }
    const totalPct = ids.reduce((s, k) => s + shares[k], 0);
    const cents = Math.round(price * 100);
    const raw = ids.map((k) => ({ k, v: (cents * shares[k]) / totalPct }));
    let used = 0;
    raw.forEach((r) => { r.f = Math.floor(r.v); used += r.f; });
    raw.sort((a, b) => (b.v - b.f) - (a.v - a.f));
    for (let i = 0; i < cents - used; i++) raw[i % raw.length].f++;
    const out = {};
    raw.forEach((r) => { out[r.k] = r.f / 100; });
    return out;
  }

  function receiptAmounts(items) {
    const tot = {};
    items.forEach((it) => {
      const a = splitAmounts(Number(it.price) || 0, it.shares);
      Object.entries(a).forEach(([k, v]) => { tot[k] = r2((tot[k] || 0) + v); });
    });
    return tot;
  }
  const itemsTotal = (items) => r2(items.reduce((s, it) => s + (Number(it.price) || 0), 0));

  /* ---------------- Ścieżka folderu (podgląd) ---------------- */
  function folderPath(date, cat) {
    const [y, m] = (date || today()).split('-');
    const root = (S.settings.syncInfo && S.settings.syncInfo.rootName) || 'Paragony';
    switch (S.settings.folderScheme) {
      case 'year/month/category': return [root, y, m, cat].join(' / ');
      case 'category/year-month': return [root, cat, `${y}-${m}`].join(' / ');
      default: return [root, y, m].join(' / ');
    }
  }

  /* ---------------- Nawigacja ---------------- */
  const TAB_ORDER = ['scan', 'history', 'reports', 'settings'];
  function tab(name) {
    const prev = S.tab;
    S.tab = name;
    const dir = TAB_ORDER.indexOf(name) >= TAB_ORDER.indexOf(prev) ? 'from-right' : 'from-left';
    TAB_ORDER.forEach((t) => {
      const el = $(`tab-${t}`);
      el.classList.toggle('hidden', t !== name);
      el.classList.remove('from-right', 'from-left');
    });
    const cur = $(`tab-${name}`);
    if (prev && prev !== name) { void cur.offsetWidth; cur.classList.add(dir); }
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    $('nav-ind').style.transform = `translateX(calc(${TAB_ORDER.indexOf(name)} * (100% + 0.25rem)))`;
    $('header-title').textContent = TITLES[name];
    $('header-mini').textContent = TITLES[name];
    if (name === 'history') { fillFilters(); renderHistory(true); }
    if (name === 'reports') { fillFilters(); renderReports(); }
    if (name === 'settings') renderSettings();
    if (name === 'scan') { renderMonthBanner(); renderHome(); }
    window.scrollTo({ top: 0 });
  }

  // liczby „dobiegające” do wartości (np. sumy w raportach)
  function countUp(el, value) {
    if (!el) return;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const from = Number(el.dataset.v || 0);
    el.dataset.v = value;
    if (reduce || Math.abs(value - from) < 0.01) { el.textContent = pln(value); return; }
    const t0 = performance.now(), dur = 550;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = pln(from + (value - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function receiptRow(r, prefix = '') {
    return `
      <div onclick="App.openDetail('${r.id}')" class="row press">
        <div class="w-10 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
          ${r.thumb ? `<img src="${r.thumb}" alt="" class="w-full h-full object-cover object-top" loading="lazy" />` : ''}
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-[16px] font-medium truncate">${prefix}${esc(r.store)}</p>
          <p class="text-[13px] text-slate-500 truncate">${esc(niceDate(r.date))} · ${esc(r.mainCategory)}</p>
        </div>
        <div class="text-right shrink-0">
          <p class="text-[16px] font-semibold tabular-nums">${pln(r.total)}</p>
          ${r.myCost !== r.total ? `<p class="text-[13px] text-ios-green tabular-nums">moje ${pln(r.myCost)}</p>` : ''}
        </div>
        <svg class="w-4 h-4 text-slate-300 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/></svg>
      </div>`;
  }

  function niceDate(d) {
    if (!d) return '';
    const t = today();
    const y = isoDate(new Date(Date.now() - 864e5));
    if (d === t) return 'Dziś';
    if (d === y) return 'Wczoraj';
    const [yy, mm, dd] = d.split('-');
    const m = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'][+mm - 1];
    return `${+dd} ${m}${yy !== t.slice(0, 4) ? ' ' + yy : ''}`;
  }

  function renderHome() {
    const m = today().slice(0, 7);
    const list = S.receipts.filter((r) => (r.date || '').startsWith(m));
    $('home-month').textContent = monthLabel(m);
    countUp($('home-total'), r2(list.reduce((s, r) => s + r.total, 0)));
    countUp($('home-my'), r2(list.reduce((s, r) => s + (r.myCost || 0), 0)));
    const recent = S.receipts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 3);
    $('home-recent').innerHTML = recent.length ? `
      <div class="flex items-baseline justify-between px-1 mb-1.5">
        <h2 class="text-[20px] font-bold">Ostatnie</h2>
        <button type="button" onclick="App.tab('history')" class="text-[15px] text-ios-blue">Wszystkie</button>
      </div>
      <div class="list">${recent.map(receiptRow).join('')}</div>` : '';
    $('home-demo').classList.toggle('hidden', S.receipts.length > 0);
  }

  /* ---------------- Tryb rozpoznawania ---------------- */
  function setMode(m) {
    S.settings.mode = m; saveSettings(); renderMode();
  }
  function renderMode() {
    const order = ['ai', 'ocr', 'manual'];
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === S.settings.mode));
    $('seg-thumb').style.transform = `translateX(${order.indexOf(S.settings.mode) * 100}%)`;
    const hints = {
      ai: S.settings.geminiApiKey ? 'Najdokładniej odczyta pozycje, rabaty i kaucje.' : 'Dodaj klucz Gemini w Ustawieniach — do tego czasu czytam bez internetu.',
      ocr: 'Działa bez internetu. Sprawdź pozycje po odczycie.',
      manual: 'Zdjęcie zostanie zapisane, pozycje wpiszesz sam.',
    };
    $('mode-hint').textContent = hints[S.settings.mode];
  }

  /* ---------------- Skanowanie ---------------- */
  function loading(on, title, sub, pct) {
    $('scan-loading').classList.toggle('hidden', !on);
    if (on) {
      $('scan-hero').classList.add('hidden');
      $('editor').classList.add('hidden');
      $('month-pdf-banner').classList.add('hidden');
      if (title) $('scan-loading-title').textContent = title;
      $('scan-loading-sub').textContent = sub || '';
      $('scan-progress').style.width = (pct == null ? 0 : Math.round(pct * 100)) + '%';
    }
  }

  async function onFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      loading(true, 'Wczytuję zdjęcie…', 'Szukam krawędzi paragonu');
      const src = await Scanner.loadImageFile(file);
      loading(false);
      await scanFromCanvas(src);
    } catch (err) {
      loading(false); showHero();
      toast(err.message || 'Nie udało się wczytać zdjęcia.', 'error');
    }
  }

  async function loadDemo() {
    const src = Demo.makePhoto();
    await scanFromCanvas(src);
  }

  async function scanFromCanvas(src) {
    const res = await ScanUI.open(src, { filter: S.settings.filter });
    if (!res) { showHero(); return; }
    if (res.filter !== S.settings.filter) { S.settings.filter = res.filter; saveSettings(); }
    const scan = scanPayload(res.canvas);
    const data = await recognize(res.warped, res.canvas, res.filter);
    openEditor({ ...data, ...scan, srcCanvas: res.source, quad: res.quad, warped: res.warped });
  }

  function scanPayload(canvas) {
    return {
      scanDataUrl: Scanner.canvasToJpeg(canvas, 0.85),
      thumb: Scanner.makeThumb(canvas, 220),
      w: canvas.width, h: canvas.height,
    };
  }

  async function recognize(warped, filtered, filterName) {
    const st = S.settings;
    let mode = st.mode;
    if (mode === 'ai' && !st.geminiApiKey) mode = 'ocr';
    let data = null;
    if (mode === 'ai') {
      try {
        loading(true, 'Gemini czyta paragon…', 'Pozycje, rabaty, kategorie', 0.4);
        // do AI wysyłamy lekki skan w szarości (max 1100 px szer.) — mniej danych, szybsza odpowiedź
        const gray = Scanner.applyFilter(warped, 'gray');
        const input = Scanner.scaledCopy(gray, 1100 * Math.max(1, gray.height / gray.width)).canvas;
        data = await AI.analyzeReceipt(Scanner.canvasToJpeg(input, 0.8), { apiKey: st.geminiApiKey, model: st.geminiModel, categories: st.categories, today: today() });
        data.source = 'ai';
        recordUsage(data.usage);
      } catch (err) {
        toast(`AI: ${err.message} Próbuję OCR offline…`, 'warning', 5000);
        mode = 'ocr';
      }
    }
    if (mode === 'ocr') {
      try {
        loading(true, 'Odczytuję tekst (OCR)…', 'Przy pierwszym użyciu pobieram silnik OCR', 0.05);
        const text = await OCR.recognize(Scanner.applyFilter(warped, 'gray'), (status, p) => {
          const label = /recogniz/i.test(status) ? 'Rozpoznaję tekst…' : /load|initializ/i.test(status) ? 'Ładuję silnik OCR…' : status;
          loading(true, 'Odczytuję tekst (OCR)…', label, /recogniz/i.test(status) ? 0.3 + p * 0.7 : p * 0.3);
        });
        data = OCR.parseReceiptText(text);
        data.source = 'ocr';
        if (!data.items.length) toast('OCR nie znalazł pozycji — uzupełnij je ręcznie lub użyj AI.', 'warning', 5000);
      } catch (err) {
        toast(`OCR: ${err.message}`, 'error', 5000);
      }
    }
    loading(false);
    if (!data) data = { source: 'manual', items: [] };
    return normalizeRecognized(data);
  }

  // licznik zużycia Gemini (tokeny i szacowany koszt) per miesiąc
  function recordUsage(u) {
    if (!u) return;
    const usd = AI.estimateUsd(u);
    const m = today().slice(0, 7);
    const all = S.settings.aiUsage || (S.settings.aiUsage = {});
    const cur = all[m] || (all[m] = { calls: 0, input: 0, output: 0, thoughts: 0, usd: 0 });
    cur.calls++; cur.input += u.input; cur.output += u.output; cur.thoughts += u.thoughts; cur.usd += usd;
    saveSettings();
    toast(`Gemini: ${u.input + u.output + u.thoughts} tokenów (~${(usd * 4).toFixed(3).replace('.', ',')} zł). W tym miesiącu: ${cur.calls} skanów, ~${(cur.usd * 4).toFixed(2).replace('.', ',')} zł`, 'info', 5000);
  }

  function normalizeRecognized(d) {
    const cats = S.settings.categories;
    const store = (d.store || '').trim();
    const def = S.settings.storeDefaults[storeKey(store)];
    const defPeople = def && def.people && def.people.every((id) => people().some((p) => p.id === id)) ? def.people : [ME];
    const storeCat = Categorizer.storeCategory(store, cats);
    let items = (d.items || []).filter((it) => it && it.name).map((it) => {
      const learned = S.settings.learned[Categorizer.normalizeName(it.name)];
      let category = learned && cats.includes(learned) ? learned
        : cats.includes(it.category) ? it.category
        : Categorizer.categorizeItem(it.name, store, cats, null) || storeCat || (cats.includes('Inne') ? 'Inne' : cats[0]);
      return { id: uid(), name: it.name, price: r2(it.price), category, shares: equalShares(defPeople) };
    });
    if (!items.length && d.total > 0) {
      items = [{ id: uid(), name: 'Zakupy', price: r2(d.total), category: storeCat || cats[0], shares: equalShares(defPeople) }];
    }
    if (!items.length) items = [{ id: uid(), name: '', price: 0, category: storeCat || cats[0], shares: equalShares(defPeople) }];
    const main = cats.includes(d.mainCategory) ? d.mainCategory : Categorizer.mainCategoryOf(items, storeCat || cats[0]);
    return {
      store, date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : today(), nip: d.nip || '',
      declaredTotal: r2(d.total || 0), mainCategory: main, items, source: d.source,
      payerId: def && people().some((p) => p.id === def.payerId) ? def.payerId : ME,
    };
  }

  function manualWithoutPhoto() {
    openEditor({ ...normalizeRecognized({ source: 'manual', items: [] }), scanDataUrl: '', thumb: '' });
  }

  /* ---------------- Edytor ---------------- */
  function showHero() {
    $('scan-hero').classList.remove('hidden');
    $('editor').classList.add('hidden');
    $('scan-loading').classList.add('hidden');
    renderMonthBanner();
  }

  function openEditor(data) {
    S.ed = {
      id: data.id || null, isEdit: !!data.id, store: data.store || '', date: data.date || today(), nip: data.nip || '',
      mainCategory: data.mainCategory, payerId: data.payerId || ME, note: data.note || '', items: data.items || [],
      declaredTotal: data.declaredTotal || 0, source: data.source || 'manual',
      scanDataUrl: data.scanDataUrl || '', thumb: data.thumb || '', w: data.w, h: data.h,
      srcCanvas: data.srcCanvas || null, quad: data.quad || null, warped: data.warped || null,
      createdAt: data.createdAt, prevSync: data.prevSync,
    };
    S.bulk = new Set(sharedIds(S.ed.items[0] || { shares: { [ME]: 100 } }));
    if (!S.bulk.size) S.bulk.add(ME);
    $('scan-hero').classList.add('hidden');
    $('scan-loading').classList.add('hidden');
    $('month-pdf-banner').classList.add('hidden');
    $('editor').classList.remove('hidden');
    $('editor-banner').classList.toggle('hidden', !S.ed.isEdit);
    $('ed-store').value = S.ed.store;
    $('ed-date').value = S.ed.date;
    $('ed-note').value = S.ed.note;
    $('ed-maincat').innerHTML = catOptions(S.ed.mainCategory);
    $('ed-payer').innerHTML = people().map((p) => `<option value="${p.id}" ${p.id === S.ed.payerId ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const srcLabels = { ai: 'Odczytano przez Gemini AI', ocr: 'Odczytano przez OCR offline — sprawdź pozycje', manual: 'Wpis ręczny', backup: 'Z kopii' };
    $('ed-source').textContent = srcLabels[S.ed.source] || '';
    $('editor-img').src = S.ed.thumb || S.ed.scanDataUrl || '';
    $('editor-img').classList.toggle('hidden', !S.ed.scanDataUrl);
    $('editor-noimg').classList.toggle('hidden', !!S.ed.scanDataUrl);
    $('btn-recrop').classList.toggle('hidden', !S.ed.scanDataUrl);
    $('btn-reread').classList.toggle('hidden', !S.ed.scanDataUrl);
    $('btn-save-label').textContent = S.ed.isEdit ? 'Zapisz zmiany' : (syncConfigured() && S.settings.autoSync ? 'Zapisz i wyślij na Dysk' : 'Zapisz paragon');
    renderBulk(); renderItems(); renderSummary();
    window.scrollTo({ top: 0 });
  }

  function discardEditor() { S.ed = null; showHero(); }

  function catOptions(sel) {
    const cats = S.settings.categories.slice();
    if (sel && !cats.includes(sel)) cats.push(sel);
    return cats.map((c) => `<option value="${esc(c)}" ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  function edMeta(field, value) {
    if (!S.ed) return;
    S.ed[field] = value;
    if (field === 'mainCategory' || field === 'date') renderSummary();
    if (field === 'payerId') renderSummary();
  }

  function renderBulk() {
    $('ed-bulk-people').innerHTML = people().map((p) => `
      <button type="button" onclick="App.bulkToggle('${p.id}')" class="person-chip ${S.bulk.has(p.id) ? 'on' : ''}">${esc(p.name)}</button>`).join('') +
      (people().length < 2 ? `<button type="button" onclick="App.tab('settings')" class="text-[11px] text-ios-blue font-semibold px-1">+ dodaj osoby w Ustawieniach</button>` : '');
  }
  function bulkToggle(pid) {
    if (S.bulk.has(pid)) { if (S.bulk.size > 1) S.bulk.delete(pid); } else S.bulk.add(pid);
    renderBulk();
  }
  function applyBulk() {
    const ids = [...S.bulk];
    S.ed.items.forEach((it) => { it.shares = equalShares(ids); it.custom = false; });
    renderItems(); renderSummary();
    toast(ids.length === 1 ? `Wszystko przypisano: ${personName(ids[0])}` : `Podzielono po równo: ${ids.map(personName).join(', ')}`, 'info');
  }

  function renderItems() {
    const list = $('ed-items');
    $('ed-count').textContent = `${S.ed.items.length} poz.`;
    list.innerHTML = S.ed.items.map((it, i) => {
      const ids = sharedIds(it);
      const amounts = splitAmounts(Number(it.price) || 0, it.shares);
      const multi = people().length > 1;
      return `
      <div class="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
        <div class="flex items-center gap-2">
          <span class="w-5 h-5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">${i + 1}</span>
          <input type="text" value="${esc(it.name)}" placeholder="Nazwa pozycji" onchange="App.itSet('${it.id}','name',this.value)" class="input py-1.5 text-xs font-semibold flex-1 min-w-0" />
          <button type="button" onclick="App.itDel('${it.id}')" aria-label="Usuń" class="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">✕</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="relative">
            <input type="text" inputmode="decimal" value="${num2(it.price)}" onchange="App.itSet('${it.id}','price',this.value)" onfocus="this.select()" class="input py-1.5 text-xs font-bold text-right pr-7 tabular-nums" />
            <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400">zł</span>
          </div>
          <select onchange="App.itSet('${it.id}','category',this.value)" class="input py-1.5 text-xs">${catOptions(it.category)}</select>
        </div>
        ${multi ? `
        ${people().length === 2 ? `
        <div class="split-seg">
          ${people().map((p) => `<button type="button" onclick="App.itOnly('${it.id}','${p.id}')" class="${!it.custom && ids.length === 1 && ids[0] === p.id ? 'on' : ''}">${esc(p.name)}</button>`).join('')}
          <button type="button" onclick="App.itAll('${it.id}')" class="${!it.custom && ids.length === 2 ? 'on' : ''}">Po równo</button>
          <button type="button" onclick="App.itCustom('${it.id}')" class="${it.custom ? 'on' : ''}">%</button>
        </div>` : `
        <div class="flex flex-wrap items-center gap-1.5 pt-1">
          ${people().map((p) => `<button type="button" onclick="App.itToggle('${it.id}','${p.id}')" class="person-chip sm ${ids.includes(p.id) ? 'on' : ''}">${esc(p.name)}</button>`).join('')}
          <button type="button" onclick="App.itAll('${it.id}')" class="text-[12px] font-medium text-ios-blue px-1">wszyscy</button>
          <button type="button" onclick="App.itCustom('${it.id}')" class="text-[12px] font-medium text-ios-blue px-1">${it.custom ? 'po równo' : 'własny %'}</button>
        </div>`}
        ${ids.length > 1 && !it.custom ? `<p class="text-[12px] text-slate-500 px-0.5">${ids.map((pid) => `${esc(personName(pid))} ${num2(amounts[pid] || 0)} zł`).join(' · ')}</p>` : ''}
        ${it.custom && ids.length > 1 ? `
        <div class="grid grid-cols-2 gap-1.5">
          ${ids.map((pid) => `<label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600"><span class="truncate flex-1">${esc(personName(pid))}</span>
            <input type="text" inputmode="decimal" value="${Math.round(it.shares[pid] * 10) / 10}" onchange="App.itPct('${it.id}','${pid}',this.value)" class="input py-1 w-16 text-right text-xs" />%</label>`).join('')}
        </div>` : ''}` : ''}
      </div>`;
    }).join('');
  }

  const findItem = (id) => S.ed.items.find((x) => x.id === id);
  function itSet(id, field, value) {
    const it = findItem(id); if (!it) return;
    if (field === 'price') it.price = parseNum(value); // ujemna = zwrot kaucji / korekta
    else it[field] = value;
    if (field === 'price') renderItems();
    renderSummary();
  }
  function itToggle(id, pid) {
    const it = findItem(id); if (!it) return;
    const ids = sharedIds(it);
    const next = ids.includes(pid) ? ids.filter((x) => x !== pid) : [...ids, pid];
    if (!next.length) return;
    it.shares = equalShares(next); it.custom = false;
    renderItems(); renderSummary();
  }
  // szybkie wybory: cała pozycja na jedną osobę / po równo na wszystkich
  function itOnly(id, pid) {
    const it = findItem(id); if (!it) return;
    it.shares = { [pid]: 100 }; it.custom = false;
    renderItems(); renderSummary();
  }
  function itAll(id) {
    const it = findItem(id); if (!it) return;
    it.shares = equalShares(people().map((p) => p.id)); it.custom = false;
    renderItems(); renderSummary();
  }
  function itCustom(id) {
    const it = findItem(id); if (!it) return;
    it.custom = !it.custom;
    // własny % ma sens dla kilku osób — jeśli wybrana jest jedna, dołączamy wszystkich
    if (it.custom && sharedIds(it).length < 2) it.shares = equalShares(people().map((p) => p.id));
    if (!it.custom) it.shares = equalShares(sharedIds(it));
    renderItems(); renderSummary();
  }
  function itPct(id, pid, value) {
    const it = findItem(id); if (!it) return;
    const v = Math.max(0, Math.min(100, parseNum(value)));
    const others = sharedIds(it).filter((x) => x !== pid);
    it.shares[pid] = v;
    // reszta procentów rozkłada się proporcjonalnie na pozostałe osoby
    const rest = 100 - v;
    const oldSum = others.reduce((s, k) => s + it.shares[k], 0);
    others.forEach((k) => { it.shares[k] = oldSum > 0 ? (it.shares[k] / oldSum) * rest : rest / others.length; });
    if (v === 0 && others.length) delete it.shares[pid];
    renderItems(); renderSummary();
  }
  function itDel(id) { S.ed.items = S.ed.items.filter((x) => x.id !== id); renderItems(); renderSummary(); }
  function addItem(name = '', price = 0) {
    S.ed.items.push({ id: uid(), name, price, category: S.ed.mainCategory || S.settings.categories[0], shares: equalShares([...S.bulk]) });
    renderItems(); renderSummary();
  }
  function addDifference() {
    const diff = r2(S.ed.declaredTotal - itemsTotal(S.ed.items));
    if (diff > 0) addItem('Pozostałe / nierozpoznane', diff);
    else if (diff < 0) addItem('Zwrot kaucji / korekta', diff);
  }

  function renderSummary() {
    if (!S.ed) return;
    const total = itemsTotal(S.ed.items);
    const am = receiptAmounts(S.ed.items);
    $('sum-total').textContent = pln(total);
    const ids = people().map((p) => p.id).filter((id) => am[id] || id === ME);
    $('sum-people').innerHTML = ids.map((id) => `
      <div class="flex items-baseline justify-between py-2">
        <span class="text-[15px] ${id === ME ? 'text-ios-green font-medium' : 'text-slate-600'}">${id === ME ? 'Moja część' : esc(personName(id))}</span>
        <span class="text-[15px] tabular-nums ${id === ME ? 'text-ios-green font-semibold' : ''}">${pln(am[id] || 0)}</span>
      </div>`).join('');
    $('sum-path').textContent = folderPath(S.ed.date, S.ed.mainCategory);
    // kontrola sumy
    const chk = $('ed-check');
    if (S.ed.declaredTotal > 0) {
      const diff = r2(S.ed.declaredTotal - total);
      chk.classList.remove('hidden');
      chk.className = Math.abs(diff) < 0.01
        ? 'rounded-2xl px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800'
        : 'rounded-2xl px-4 py-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2';
      chk.innerHTML = Math.abs(diff) < 0.01
        ? `✓ Suma pozycji zgadza się z paragonem (${pln(total)})`
        : `<p><b>Suma pozycji ${pln(total)}</b> ≠ zapłacono wg paragonu <b>${pln(S.ed.declaredTotal)}</b> (różnica ${pln(diff)}).</p>
           ${diff < 0 ? '<p>Na paragonie może być zwrot kaucji za butelki lub rabat, którego nie ma w pozycjach.</p>' : ''}
           <button type="button" onclick="App.addDifference()" class="chip-btn bg-white">${diff > 0 ? 'Dodaj różnicę jako pozycję' : `Dodaj zwrot kaucji / korektę (${pln(diff)})`}</button>`;
    } else chk.classList.add('hidden');
  }

  function zoomEditorImage() { if (S.ed && S.ed.scanDataUrl) openZoom(S.ed.scanDataUrl); }

  async function recrop() {
    if (!S.ed || !S.ed.scanDataUrl) return;
    let src = S.ed.srcCanvas, quad = S.ed.quad;
    if (!src) { src = await Scanner.loadImageDataUrl(S.ed.scanDataUrl); quad = Scanner.defaultQuad(src.width, src.height, 0); }
    const res = await ScanUI.open(src, { filter: S.settings.filter, quad: quad ? quad.map((p) => ({ ...p })) : null });
    $('editor').classList.remove('hidden');
    if (!res) return;
    Object.assign(S.ed, scanPayload(res.canvas), { srcCanvas: res.source, quad: res.quad, warped: res.warped });
    $('editor-img').src = S.ed.thumb;
    toast('Zaktualizowano skan. Możesz odczytać pozycje ponownie.', 'success');
  }

  async function reread() {
    if (!S.ed || !S.ed.scanDataUrl) return;
    const keep = S.ed;
    const warped = keep.warped || await Scanner.loadImageDataUrl(keep.scanDataUrl);
    const data = await recognize(warped, warped, 'enhanced');
    openEditor({ ...keep, ...data, id: keep.id, isEdit: keep.isEdit, createdAt: keep.createdAt, prevSync: keep.prevSync, note: keep.note });
  }

  async function saveReceipt() {
    const e = S.ed; if (!e) return;
    e.store = $('ed-store').value.trim();
    e.date = $('ed-date').value || today();
    if (!e.store) { toast('Wpisz nazwę sklepu.', 'warning'); $('ed-store').focus(); return; }
    const items = e.items.filter((it) => it.name.trim() || it.price !== 0).map((it) => ({
      id: it.id, name: (it.name || 'Pozycja').trim(), price: r2(it.price), category: it.category,
      shares: Object.fromEntries(Object.entries(it.shares || { [ME]: 100 }).filter(([, v]) => v > 0)),
    }));
    if (!items.length) { toast('Dodaj przynajmniej jedną pozycję.', 'warning'); return; }

    const btn = $('btn-save'); btn.disabled = true;
    try {
      const id = e.id || uid();
      const amounts = receiptAmounts(items);
      const now = new Date().toISOString();
      const r = {
        id, store: e.store, date: e.date, nip: e.nip, mainCategory: e.mainCategory, payerId: e.payerId, note: (e.note || '').trim(),
        items, total: itemsTotal(items), declaredTotal: e.declaredTotal, amounts, myCost: amounts[ME] || 0,
        thumb: e.thumb || '', w: e.w || 0, h: e.h || 0, hasImage: !!e.scanDataUrl, source: e.source,
        createdAt: e.createdAt || now, updatedAt: now,
        sync: { ...(e.prevSync || {}), status: 'unsent', error: '' },
      };
      if (e.scanDataUrl) await DB.put('images', { id, scan: e.scanDataUrl });
      await DB.put('receipts', r);
      const idx = S.receipts.findIndex((x) => x.id === id);
      if (idx >= 0) S.receipts[idx] = r; else S.receipts.unshift(r);

      // nauka: kategorie pozycji i domyślny podział dla sklepu
      Categorizer.learn(S.settings.learned, items);
      const counts = {};
      items.forEach((it) => { const k = sharedIds(it).sort().join(','); counts[k] = (counts[k] || 0) + it.price; });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (top) S.settings.storeDefaults[storeKey(e.store)] = { people: top[0].split(','), payerId: e.payerId };
      saveSettings();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

      S.ed = null;
      showHero();
      toast(e.id ? 'Zapisano zmiany.' : 'Zapisano paragon.', 'success');
      tab('history');
      if (syncConfigured() && S.settings.autoSync) processQueue();
      else updateSyncPill();
    } catch (err) {
      toast('Błąd zapisu: ' + err.message, 'error');
    } finally { btn.disabled = false; }
  }

  /* ---------------- Synchronizacja ---------------- */
  function serialize(r) {
    const { thumb, ...rest } = r;
    const names = {};
    people().forEach((p) => { names[p.id] = p.name; });
    return {
      receipt: rest,
      view: {
        payer: personName(r.payerId),
        amounts: Object.entries(r.amounts || {}).map(([k, v]) => ({ name: names[k] || k, amount: v })),
        items: r.items.map((it) => ({ name: it.name, price: it.price, category: it.category,
          people: Object.entries(splitAmounts(it.price, it.shares)).map(([k, v]) => ({ name: names[k] || k, amount: v })) })),
      },
    };
  }

  async function processQueue({ silent = false } = {}) {
    if (!syncConfigured() || S.syncing || !navigator.onLine) { updateSyncPill(); return; }
    S.syncing = true; updateSyncPill();
    let ok = 0, fail = 0;
    try {
      const dq = await DB.kvGet('deleteQueue', []);
      const remaining = [];
      for (const id of dq) {
        try { await Sync.call(S.settings, 'deleteReceipt', { id }); } catch (e) { remaining.push(id); }
      }
      await DB.kvSet('deleteQueue', remaining);

      for (const r of S.receipts.filter((x) => x.sync?.status !== 'synced')) {
        try {
          const img = r.hasImage ? await DB.get('images', r.id) : null;
          const res = await Sync.call(S.settings, 'upsertReceipt', {
            ...serialize(r), scheme: S.settings.folderScheme,
            image: img && img.scan ? img.scan.split(',')[1] : null,
          });
          r.sync = { status: 'synced', fileId: res.fileId || '', fileUrl: res.fileUrl || '', folderPath: res.folderPath || '', at: new Date().toISOString() };
          ok++;
        } catch (err) {
          r.sync = { ...(r.sync || {}), status: 'error', error: err.message };
          fail++;
        }
        await DB.put('receipts', r);
        updateSyncPill();
      }
    } finally {
      S.syncing = false; updateSyncPill();
      if (S.tab === 'history') renderHistory();
    }
    if (!silent || fail) {
      if (ok) toast(`Wysłano na Dysk Google: ${ok}`, 'success');
      if (fail) toast(`Nie wysłano ${fail} paragon(ów). Spróbuję ponownie później.`, 'warning');
    }
  }

  function updateSyncPill() {
    const dot = $('sync-dot'), text = $('sync-text');
    const unsent = S.receipts.filter((r) => r.sync?.status !== 'synced').length;
    if (!syncConfigured()) { dot.className = 'w-2 h-2 rounded-full bg-amber-400'; text.textContent = 'Na telefonie'; return; }
    if (S.syncing) { dot.className = 'w-2 h-2 rounded-full bg-ios-blue animate-pulse'; text.textContent = 'Wysyłanie…'; return; }
    if (unsent) { dot.className = 'w-2 h-2 rounded-full bg-amber-500'; text.textContent = `Do wysłania: ${unsent}`; return; }
    dot.className = 'w-2 h-2 rounded-full bg-ios-green'; text.textContent = 'Zapisano';
  }

  function onSyncPill() {
    if (!syncConfigured()) { tab('settings'); toast('Podłącz skrypt Google, aby zapisywać na Dysku i w Arkuszu.', 'info'); return; }
    processQueue();
  }

  async function testSync() {
    saveSettingsFromUI();
    if (!syncConfigured()) { toast('Wpisz adres skryptu i klucz.', 'warning'); return; }
    try {
      toast('Łączę ze skryptem Google…', 'info', 2000);
      const res = await Sync.call(S.settings, 'ping', {}, 30000);
      S.settings.syncInfo = { sheetUrl: res.sheetUrl, folderUrl: res.folderUrl, rootName: res.rootName, email: res.email };
      saveSettings(); renderSettings();
      toast('Połączono z Google! Wysyłam zaległe paragony.', 'success');
      processQueue();
    } catch (e) { toast(e.message, 'error', 6000); }
  }
  const syncNow = () => processQueue();

  async function restoreFromGoogle() {
    if (!syncConfigured()) { toast('Najpierw podłącz skrypt Google.', 'warning'); return; }
    try {
      toast('Pobieram listę paragonów z Google…', 'info');
      const res = await Sync.call(S.settings, 'listReceipts', {}, 60000);
      const have = new Set(S.receipts.map((r) => r.id));
      const fresh = (res.receipts || []).filter((r) => r && r.id && !have.has(r.id));
      let n = 0;
      for (const r of fresh) {
        r.sync = { ...(r.sync || {}), status: 'synced' };
        if (r.sync.fileId) {
          try {
            const img = await Sync.call(S.settings, 'getImage', { fileId: r.sync.fileId }, 60000);
            if (img.base64) {
              const dataUrl = 'data:image/jpeg;base64,' + img.base64;
              await DB.put('images', { id: r.id, scan: dataUrl });
              const c = await Scanner.loadImageDataUrl(dataUrl);
              r.thumb = Scanner.makeThumb(c, 220); r.hasImage = true;
            }
          } catch {}
        }
        await DB.put('receipts', r); S.receipts.push(r); n++;
        if (n % 5 === 0) toast(`Przywrócono ${n}/${fresh.length}…`, 'info', 1500);
      }
      toast(n ? `Przywrócono ${n} paragonów.` : 'Wszystko już jest w telefonie.', 'success');
      fillFilters(); updateSyncPill();
    } catch (e) { toast(e.message, 'error'); }
  }

  /* ---------------- Historia ---------------- */
  function months() {
    return [...new Set(S.receipts.map((r) => (r.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  }
  function fillFilters() {
    const ms = months();
    const keep = (id, html) => { const el = $(id); const v = el.value; el.innerHTML = html; if ([...el.options].some((o) => o.value === v)) el.value = v; };
    const mOpts = ms.map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join('');
    keep('h-month', `<option value="ALL">Wszystkie miesiące</option>${mOpts}`);
    keep('r-month', `<option value="ALL">Cały okres</option>${mOpts}`);
    const cats = new Set(S.settings.categories); S.receipts.forEach((r) => cats.add(r.mainCategory));
    keep('h-cat', `<option value="ALL">Wszystkie kategorie</option>` + [...cats].map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join(''));
    const pOpts = people().map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    keep('h-person', `<option value="ALL">Wszystkie osoby</option>${pOpts}`);
    keep('pdf-person', `<option value="ALL">Wszyscy</option>${pOpts}`);
    if (!$('pdf-from').value) pdfPreset('this');
  }

  function filtered() {
    const q = ($('h-search').value || '').trim().toLowerCase();
    const m = $('h-month').value || 'ALL', c = $('h-cat').value || 'ALL', p = $('h-person').value || 'ALL';
    return S.receipts.filter((r) => {
      if (m !== 'ALL' && !(r.date || '').startsWith(m)) return false;
      if (c !== 'ALL' && r.mainCategory !== c && !r.items.some((i) => i.category === c)) return false;
      if (p !== 'ALL' && !((r.amounts || {})[p] > 0) && r.payerId !== p) return false;
      if (q && !(r.store || '').toLowerCase().includes(q) && !r.items.some((i) => (i.name || '').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  function syncBadge(r) {
    if (!syncConfigured() && r.sync?.status !== 'synced') return '';
    const s = r.sync?.status;
    if (s === 'synced') return '<span class="badge bg-emerald-50 text-emerald-700 border-emerald-200/70"><i class="bg-emerald-500"></i>Na Dysku</span>';
    if (s === 'error') return `<span class="badge bg-red-50 text-red-700 border-red-200/70"><i class="bg-red-500"></i>Błąd wysyłki</span>`;
    return '<span class="badge bg-amber-50 text-amber-700 border-amber-200/70"><i class="bg-amber-500"></i>Czeka na wysłanie</span>';
  }

  function renderHistory(animate) {
    const list = filtered();
    const sum = r2(list.reduce((s, r) => s + r.total, 0)), my = r2(list.reduce((s, r) => s + (r.myCost || 0), 0));
    $('h-count').textContent = list.length ? `${list.length} · ${pln(sum)} · moje ${pln(my)}` : '';
    const el = $('h-list');
    if (!list.length) {
      el.innerHTML = `<div class="empty"><svg class="w-12 h-12 text-slate-300 mx-auto" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"/></svg><p class="text-[17px] font-semibold mt-2">Brak paragonów</p><p class="text-[15px] text-slate-500">Zeskanowane paragony pojawią się tutaj.</p></div>`;
      return;
    }
    const groups = [];
    list.forEach((r) => {
      const m = (r.date || '').slice(0, 7);
      if (!groups.length || groups[groups.length - 1].m !== m) groups.push({ m, items: [] });
      groups[groups.length - 1].items.push(r);
    });
    el.innerHTML = groups.map((g) => `
      <div>
        <div class="flex items-baseline justify-between px-1 mb-1.5">
          <h2 class="section-title">${monthLabel(g.m)}</h2>
          <span class="text-[13px] text-slate-500 tabular-nums">${pln(r2(g.items.reduce((s, r) => s + r.total, 0)))}</span>
        </div>
        <div class="list">${g.items.map((r) => receiptRow(r, syncDot(r))).join('')}</div>
      </div>`).join('');
    if (animate) { el.classList.remove('stagger'); void el.offsetWidth; el.classList.add('stagger'); }
  }

  function syncDot(r) {
    if (!syncConfigured()) return '';
    const s = r.sync?.status;
    const c = s === 'synced' ? 'bg-ios-green' : s === 'error' ? 'bg-ios-red' : 'bg-amber-400';
    const t = s === 'synced' ? 'Na Dysku Google' : s === 'error' ? 'Błąd wysyłki' : 'Czeka na wysłanie';
    return `<span class="inline-block w-2 h-2 rounded-full ${c} mr-1.5 align-middle" title="${t}"></span>`;
  }

  async function openDetail(id) {
    const r = S.receipts.find((x) => x.id === id); if (!r) return;
    const img = r.hasImage ? await DB.get('images', id) : null;
    $('d-title').textContent = r.store;
    $('d-meta').textContent = `${niceDate(r.date)} · ${r.mainCategory}`;
    const parts = Object.entries(r.amounts || {}).filter(([, v]) => v);
    const syncTxt = r.sync?.status === 'synced' ? `Na Dysku${r.sync.fileUrl ? ` · <a class="text-ios-blue" href="${esc(r.sync.fileUrl)}" target="_blank" rel="noopener">otwórz</a>` : ''}`
      : r.sync?.status === 'error' ? `<span class="text-ios-red">Błąd: ${esc(r.sync.error)}</span>` : syncConfigured() ? 'Czeka na wysłanie' : '';
    $('d-body').innerHTML = `
      ${img && img.scan ? `<button type="button" onclick="App.zoomReceipt('${id}')" class="block w-full rounded-2xl overflow-hidden bg-white press"><img src="${img.scan}" alt="" class="w-full max-h-64 object-cover object-top" /></button>` : ''}
      <div class="list">
        <div class="row"><span class="flex-1 text-[16px]">Razem</span><span class="text-[17px] font-semibold tabular-nums">${pln(r.total)}</span></div>
        ${parts.map(([k, v]) => `<div class="row"><span class="flex-1 text-[16px] ${k === ME ? 'text-ios-green font-medium' : ''}">${k === ME ? 'Moja część' : esc(personName(k))}</span><span class="text-[16px] tabular-nums">${pln(v)}</span></div>`).join('')}
        <div class="row"><span class="flex-1 text-[16px]">Zapłacił(a)</span><span class="text-[16px] text-slate-500">${esc(personName(r.payerId))}</span></div>
        ${r.note ? `<div class="row"><span class="flex-1 text-[16px]">Notatka</span><span class="text-[15px] text-slate-500 truncate max-w-[60%]">${esc(r.note)}</span></div>` : ''}
        ${syncTxt ? `<div class="row"><span class="flex-1 text-[16px]">Dysk Google</span><span class="text-[15px] text-slate-500 text-right">${syncTxt}</span></div>` : ''}
      </div>
      <div>
        <h3 class="section-title px-1 mb-1.5">Pozycje · ${r.items.length}</h3>
        <div class="list">
          ${r.items.map((it) => {
            const a = splitAmounts(it.price, it.shares);
            const split = Object.keys(a).length > 1 || !a[ME] ? Object.entries(a).map(([k, v]) => `${esc(personName(k))} ${num2(v)}`).join(', ') : '';
            return `<div class="row"><div class="flex-1 min-w-0"><p class="text-[15px] truncate">${esc(it.name)}</p>
              <p class="text-[13px] text-slate-500 truncate">${esc(it.category)}${split ? ' · ' + split : ''}</p></div>
              <p class="text-[15px] tabular-nums shrink-0 ${it.price < 0 ? 'text-ios-green' : ''}">${pln(it.price)}</p></div>`;
          }).join('')}
        </div>
      </div>`;
    $('d-footer').innerHTML = `
      <button type="button" onclick="App.editReceipt('${id}')" class="btn-soft py-3">Edytuj</button>
      ${img && img.scan ? `<button type="button" onclick="App.shareScan('${id}')" class="btn-soft py-3">Udostępnij</button>` : '<span></span>'}
      ${syncConfigured() ? `<button type="button" onclick="App.resync('${id}')" class="btn-soft py-3">${r.sync?.status === 'synced' ? 'Wyślij ponownie' : 'Wyślij na Dysk'}</button>` : ''}
      <button type="button" onclick="App.deleteReceipt('${id}')" class="btn-soft py-3 text-ios-red ${syncConfigured() ? '' : 'col-span-2'}">Usuń</button>`;
    $('detail-modal').classList.remove('hidden');
  }
  function closeDetail() {
    const m = $('detail-modal');
    if (m.classList.contains('hidden')) return;
    m.classList.add('closing');
    setTimeout(() => { m.classList.add('hidden'); m.classList.remove('closing'); }, 220);
  }

  async function zoomReceipt(id) { const img = await DB.get('images', id); if (img) openZoom(img.scan); }
  function openZoom(src) { $('zoom-img').src = src; $('zoom-modal').classList.remove('hidden'); }
  function closeZoom() { $('zoom-modal').classList.add('hidden'); }

  async function shareScan(id) {
    const r = S.receipts.find((x) => x.id === id); const img = await DB.get('images', id);
    if (img) await shareOrDownload(dataUrlToBlob(img.scan), `${r.date}_${(r.store || 'paragon').replace(/[^\w-]+/g, '_')}.jpg`);
  }

  async function editReceipt(id) {
    const r = S.receipts.find((x) => x.id === id); if (!r) return;
    const img = r.hasImage ? await DB.get('images', id) : null;
    closeDetail(); tab('scan');
    openEditor({
      ...r, items: r.items.map((it) => ({ ...it, shares: { ...it.shares } })),
      scanDataUrl: img ? img.scan : '', thumb: r.thumb, prevSync: r.sync, source: r.source,
    });
  }

  async function resync(id) {
    const r = S.receipts.find((x) => x.id === id); if (!r) return;
    r.sync = { ...(r.sync || {}), status: 'unsent' };
    await DB.put('receipts', r);
    closeDetail();
    processQueue();
  }

  function deleteReceipt(id) {
    const r = S.receipts.find((x) => x.id === id); if (!r) return;
    confirmBox({
      title: 'Usunąć paragon?', danger: true, ok: 'Usuń',
      message: `„${r.store}” (${pln(r.total)}) zostanie usunięty z telefonu${r.sync?.status === 'synced' ? ' oraz z Arkusza i Dysku Google (do kosza)' : ''}.`,
      onOk: async () => {
        S.receipts = S.receipts.filter((x) => x.id !== id);
        await DB.del('receipts', id); await DB.del('images', id);
        if (r.sync?.status === 'synced' || r.sync?.fileId) {
          const dq = await DB.kvGet('deleteQueue', []); dq.push(id); await DB.kvSet('deleteQueue', dq);
          processQueue({ silent: true });
        }
        closeDetail(); fillFilters(); renderHistory(); updateSyncPill();
        toast('Usunięto paragon.', 'info');
      },
    });
  }

  function exportCsv() {
    const list = filtered().slice().reverse();
    if (!list.length) { toast('Brak paragonów do eksportu.', 'warning'); return; }
    const ppl = people();
    const head = ['Data', 'Sklep', 'NIP', 'Kategoria paragonu', 'Zapłacił(a)', 'Pozycja', 'Kategoria pozycji', 'Kwota (PLN)', ...ppl.map((p) => `Udział: ${p.name} (PLN)`), 'Suma paragonu (PLN)', 'Notatka', 'Link do skanu'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [head.map(q).join(';')];
    list.forEach((r) => r.items.forEach((it) => {
      const a = splitAmounts(it.price, it.shares);
      rows.push([r.date, r.store, r.nip || '', r.mainCategory, personName(r.payerId), it.name, it.category, num2(it.price),
        ...ppl.map((p) => num2(a[p.id] || 0)), num2(r.total), r.note || '', r.sync?.fileUrl || ''].map(q).join(';'));
    }));
    shareOrDownload(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `paragony_${today()}.csv`);
  }

  /* ---------------- Raporty ---------------- */
  function balances() {
    // saldo łączne względem mnie: + = osoba jest mi winna, − = ja jestem winien
    const b = {};
    people().forEach((p) => { if (p.id !== ME) b[p.id] = 0; });
    S.receipts.forEach((r) => {
      const a = r.amounts || {};
      if (r.payerId === ME) Object.entries(a).forEach(([k, v]) => { if (k !== ME && k in b) b[k] += v; });
      else if (r.payerId in b) b[r.payerId] -= a[ME] || 0;
    });
    (S.settings.settlements || []).forEach((s) => { if (s.personId in b) b[s.personId] -= s.amount; });
    Object.keys(b).forEach((k) => { b[k] = r2(b[k]); });
    return b;
  }

  function renderReports() {
    const m = $('r-month').value || 'ALL';
    const list = S.receipts.filter((r) => m === 'ALL' || (r.date || '').startsWith(m));
    const total = r2(list.reduce((s, r) => s + r.total, 0));
    const my = r2(list.reduce((s, r) => s + (r.myCost || 0), 0));
    countUp($('k-total'), total);
    $('k-count').textContent = `${list.length} paragonów`;
    countUp($('k-my'), my);
    $('k-my-pct').textContent = total ? `${Math.round((my / total) * 100)}% całości` : '—';

    const bal = balances();
    const per = {};
    list.forEach((r) => Object.entries(r.amounts || {}).forEach(([k, v]) => { per[k] = r2((per[k] || 0) + v); }));
    const others = people().filter((p) => p.id !== ME);
    $('r-settle').innerHTML = others.length ? others.map((p) => {
      const v = bal[p.id] || 0;
      const txt = Math.abs(v) < 0.01 ? '<span class="text-slate-500">rozliczeni</span>'
        : v > 0 ? `<span class="text-emerald-700">${esc(p.name)} oddaje Tobie <b>${pln(v)}</b></span>`
        : `<span class="text-red-600">Oddajesz ${esc(p.name)} <b>${pln(-v)}</b></span>`;
      return `<div class="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
        <div class="flex items-center justify-between gap-2 text-xs">${txt}
          ${Math.abs(v) >= 0.01 ? `<button type="button" onclick="App.settle('${p.id}')" class="chip-btn bg-white shrink-0">Rozliczone</button>` : ''}</div>
        <p class="text-[11px] text-slate-500">Udział ${esc(p.name)} w wybranym okresie: ${pln(per[p.id] || 0)}</p></div>`;
    }).join('') : `<p class="text-xs text-slate-500">Dodaj osoby w Ustawieniach, żeby dzielić koszty.</p>`;

    const byCat = {};
    list.forEach((r) => r.items.forEach((it) => {
      const c = it.category || r.mainCategory;
      byCat[c] = byCat[c] || { total: 0, my: 0 };
      byCat[c].total += it.price;
      byCat[c].my += splitAmounts(it.price, it.shares)[ME] || 0;
    }));
    const entries = Object.entries(byCat).sort((a, b) => b[1].total - a[1].total);
    const max = Math.max(1, ...entries.map(([, v]) => v.total));
    $('r-cats').innerHTML = entries.length ? entries.map(([c, v]) => `
      <div class="space-y-1.5">
        <div class="flex items-baseline justify-between gap-2"><span class="text-xs font-bold truncate">${esc(c)}</span>
          <span class="text-right shrink-0"><span class="text-xs font-extrabold text-emerald-700 tabular-nums">${pln(v.my)}</span><span class="text-[11px] text-slate-400 tabular-nums"> / ${pln(v.total)}</span></span></div>
        <div class="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full bg-slate-300 rounded-full overflow-hidden" style="width:${Math.max(4, (v.total / max) * 100)}%">
            <div class="h-full bg-emerald-500" style="width:${v.total ? (v.my / v.total) * 100 : 0}%"></div></div></div>
      </div>`).join('') : '<p class="text-center py-4 text-xs text-slate-400">Brak danych w wybranym okresie.</p>';
  }

  function settle(pid) {
    const v = balances()[pid] || 0;
    confirmBox({
      title: 'Oznaczyć jako rozliczone?', ok: 'Rozliczone',
      message: v > 0 ? `${personName(pid)} oddał(a) Ci ${pln(v)}.` : `Oddałeś/aś ${personName(pid)} ${pln(-v)}.`,
      onOk: () => { S.settings.settlements.push({ personId: pid, amount: v, date: today() }); saveSettings(); renderReports(); },
    });
  }

  /* ---------------- PDF ---------------- */
  function pdfPreset(kind) {
    if (kind === 'this') { const [a, b] = monthRange(today().slice(0, 7)); $('pdf-from').value = a; $('pdf-to').value = b; }
    if (kind === 'prev') { const [a, b] = monthRange(prevMonth()); $('pdf-from').value = a; $('pdf-to').value = b; }
    if (kind === 'all') {
      const ds = S.receipts.map((r) => r.date).filter(Boolean).sort();
      $('pdf-from').value = ds[0] || today(); $('pdf-to').value = ds[ds.length - 1] || today();
    }
  }

  function pdfFromHistory() {
    const m = $('h-month').value;
    tab('reports');
    if (m && m !== 'ALL') { const [a, b] = monthRange(m); $('pdf-from').value = a; $('pdf-to').value = b; }
    $('pdf-from').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function makePdf(where, opts = {}) {
    const from = opts.from || $('pdf-from').value, to = opts.to || $('pdf-to').value;
    const layout = opts.layout || $('pdf-layout').value;
    const person = opts.person || $('pdf-person').value || 'ALL';
    if (!from || !to || from > to) { toast('Wybierz poprawny zakres dat.', 'warning'); return; }
    const list = S.receipts
      .filter((r) => r.date >= from && r.date <= to && (person === 'ALL' || (r.amounts || {})[person] > 0))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    const sameMonth = from.slice(0, 7) === to.slice(0, 7) && monthRange(from.slice(0, 7))[0] === from && monthRange(from.slice(0, 7))[1] === to;
    const name = `Paragony_${sameMonth ? from.slice(0, 7) : `${from}_${to}`}${person !== 'ALL' ? '_' + personName(person).replace(/\s+/g, '_') : ''}.pdf`;

    if (where === 'drive') {
      if (!syncConfigured()) { toast('Podłącz skrypt Google w Ustawieniach.', 'warning'); return; }
      await processQueue({ silent: true });
      try {
        toast('Tworzę PDF na Dysku Google…', 'info', 2500);
        const ids = list.filter((r) => r.hasImage && r.sync?.status === 'synced').map((r) => r.id);
        if (!ids.length) { toast('Brak wysłanych skanów w tym okresie.', 'warning'); return; }
        const res = await Sync.call(S.settings, 'generatePdf', { from, to, layout, ids, name }, 180000);
        confirmBox({ title: 'PDF gotowy na Dysku', message: `${res.name} (${res.count} skanów)`, ok: 'Otwórz', onOk: () => window.open(res.url, '_blank') });
      } catch (e) { toast(e.message, 'error', 6000); }
      return;
    }

    const withImg = list.filter((r) => r.hasImage);
    if (!withImg.length) { toast('Brak skanów w wybranym okresie.', 'warning'); return; }
    try {
      toast(`Składam PDF z ${withImg.length} skanów…`, 'info', 2000);
      const scans = [];
      for (const r of withImg) { const img = await DB.get('images', r.id); if (img) scans.push({ dataUrl: img.scan, w: r.w, h: r.h }); }
      const blob = await PDFBuilder.buildPdf(scans, { layout, title: name.replace('.pdf', '') });
      if (sameMonth) await DB.kvSet('pdfDone:' + from.slice(0, 7), true);
      renderMonthBanner();
      await shareOrDownload(blob, name);
    } catch (e) { toast('Błąd PDF: ' + e.message, 'error'); }
  }

  async function renderMonthBanner() {
    const el = $('month-pdf-banner');
    if (S.tab !== 'scan' || S.ed || syncConfigured()) { el.classList.add('hidden'); return; }
    const pm = prevMonth();
    const count = S.receipts.filter((r) => (r.date || '').startsWith(pm) && r.hasImage).length;
    if (!count || await DB.kvGet('pdfDone:' + pm, false)) { el.classList.add('hidden'); return; }
    el.className = 'rounded-3xl p-4 bg-blue-50 border border-blue-200 flex items-center justify-between gap-3';
    el.innerHTML = `<div class="min-w-0"><p class="text-sm font-bold text-blue-900">PDF za ${monthLabel(pm)}</p><p class="text-[11px] text-blue-800">${count} skanów czeka na zestawienie miesięczne</p></div>
      <button type="button" onclick="App.monthPdf()" class="btn-primary px-4 py-2.5 text-xs shrink-0">Utwórz</button>`;
  }
  function monthPdf() { const [a, b] = monthRange(prevMonth()); makePdf('local', { from: a, to: b, layout: 'compact', person: 'ALL' }); }

  /* ---------------- Ustawienia ---------------- */
  function renderSettings() {
    const st = S.settings;
    $('s-script-url').value = st.scriptUrl;
    $('s-script-secret').value = st.scriptSecret;
    $('s-autosync').checked = !!st.autoSync;
    $('s-scheme').value = st.folderScheme;
    $('s-gemini-key').value = st.geminiApiKey;
    $('s-filter').value = st.filter;
    const models = st.modelList && st.modelList.length ? st.modelList : [
      { id: 'gemini-flash-latest', label: 'Gemini Flash (najnowszy)' }, { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite (najnowszy)' },
      { id: 'gemini-pro-latest', label: 'Gemini Pro (najnowszy)' },
    ];
    const ms = models.some((m) => m.id === st.geminiModel) ? models : [{ id: st.geminiModel, label: st.geminiModel }, ...models];
    $('s-gemini-model').innerHTML = ms.map((m) => `<option value="${esc(m.id)}" ${m.id === st.geminiModel ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
    const info = st.syncInfo;
    $('s-sync-status').textContent = syncConfigured() ? (info ? `Połączono${info.email ? ': ' + info.email : ''}` : 'Skonfigurowano — kliknij Testuj') : 'Nie połączono — dane tylko w telefonie';
    const links = $('s-sync-links');
    if (syncConfigured() && info && (info.sheetUrl || info.folderUrl)) {
      links.className = 'flex flex-wrap gap-2';
      links.innerHTML = `${info.sheetUrl ? `<a href="${esc(info.sheetUrl)}" target="_blank" rel="noopener" class="chip-btn">Arkusz Google ↗</a>` : ''}${info.folderUrl ? `<a href="${esc(info.folderUrl)}" target="_blank" rel="noopener" class="chip-btn">Folder na Dysku ↗</a>` : ''}`;
    } else links.className = 'hidden';

    $('s-people').innerHTML = people().map((p) => `
      <div class="flex items-center gap-2">
        <input type="text" value="${esc(p.name)}" onchange="App.renamePerson('${p.id}', this.value)" class="input flex-1 ${p.id === ME ? 'font-bold' : ''}" />
        ${p.id === ME ? '<span class="text-[11px] text-slate-400 w-14 text-center">to Ty</span>' : `<button type="button" onclick="App.removePerson('${p.id}')" class="w-14 py-2 rounded-xl bg-red-50 text-ios-red text-xs font-semibold">Usuń</button>`}
      </div>`).join('');
    $('s-cats').innerHTML = st.categories.map((c, i) => `
      <span class="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-full bg-slate-100 text-xs font-semibold">${esc(c)}
        <button type="button" onclick="App.removeCategory(${i})" class="w-4 h-4 rounded-full bg-slate-300/70 text-slate-600 text-[10px]">✕</button></span>`).join('');
    $('s-version').textContent = `Wersja ${APP_VERSION}`;
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((e) => { $('s-storage').textContent = `${S.receipts.length} paragonów · zajęte ok. ${(e.usage / 1048576).toFixed(1)} MB`; });
    }
    const u = (st.aiUsage || {})[today().slice(0, 7)];
    $('mode-usage').textContent = u
      ? `W tym miesiącu: ${u.calls} skanów przez Gemini · ${(u.input + u.output + u.thoughts).toLocaleString('pl-PL')} tokenów · ok. ${(u.usd * 4).toFixed(2).replace('.', ',')} zł (na darmowym kluczu 0 zł)`
      : 'Licznik zużycia Gemini pojawi się po pierwszym skanie.';
  }

  function saveSettingsFromUI() {
    const st = S.settings;
    const prevKey = st.geminiApiKey;
    st.scriptUrl = $('s-script-url').value.trim();
    st.scriptSecret = $('s-script-secret').value.trim();
    st.autoSync = $('s-autosync').checked;
    st.folderScheme = $('s-scheme').value;
    st.geminiApiKey = $('s-gemini-key').value.trim();
    st.geminiModel = $('s-gemini-model').value || st.geminiModel;
    st.filter = $('s-filter').value;
    if (prevKey !== st.geminiApiKey && st.geminiApiKey && st.mode !== 'ai') st.mode = 'ai';
    saveSettings(); renderMode(); updateSyncPill();
  }

  function toggleKey() {
    const i = $('s-gemini-key'); const show = i.type === 'password';
    i.type = show ? 'text' : 'password'; $('btn-toggle-key').textContent = show ? 'Ukryj' : 'Pokaż';
  }

  async function loadModels() {
    saveSettingsFromUI();
    if (!S.settings.geminiApiKey) { toast('Wpisz najpierw klucz Gemini.', 'warning'); return; }
    try {
      const list = await AI.listModels(S.settings.geminiApiKey);
      if (!list.length) throw new Error('Brak dostępnych modeli.');
      S.settings.modelList = list; saveSettings(); renderSettings();
      toast(`Klucz działa. Dostępne modele: ${list.length}`, 'success');
    } catch (e) { toast(e.message, 'error'); }
  }

  function addPerson() {
    const name = $('s-new-person').value.trim(); if (!name) return;
    S.settings.people.push({ id: uid(), name }); saveSettings();
    $('s-new-person').value = ''; renderSettings(); fillFilters();
    toast(`Dodano: ${name}`, 'success');
  }
  function renamePerson(id, name) {
    const p = people().find((x) => x.id === id); if (!p || !name.trim()) return;
    p.name = name.trim(); saveSettings(); fillFilters();
  }
  function removePerson(id) {
    const used = S.receipts.some((r) => (r.amounts || {})[id] > 0 || r.payerId === id);
    confirmBox({
      title: `Usunąć ${personName(id)}?`, danger: true, ok: 'Usuń',
      message: used ? 'Ta osoba występuje w zapisanych paragonach — będzie tam widoczna jako „Usunięta osoba”.' : 'Osoba zostanie usunięta z listy.',
      onOk: () => { S.settings.people = people().filter((p) => p.id !== id); saveSettings(); renderSettings(); fillFilters(); },
    });
  }
  function addCategory() {
    const name = $('s-new-cat').value.trim(); if (!name) return;
    if (S.settings.categories.some((c) => c.toLowerCase() === name.toLowerCase())) { toast('Taka kategoria już istnieje.', 'warning'); return; }
    S.settings.categories.push(name); saveSettings(); $('s-new-cat').value = ''; renderSettings();
  }
  function removeCategory(i) {
    if (S.settings.categories.length <= 1) return;
    S.settings.categories.splice(i, 1); saveSettings(); renderSettings();
  }

  async function exportBackup() {
    const images = await DB.getAll('images');
    const { scriptSecret, geminiApiKey, ...safeSettings } = S.settings;
    const data = { app: 'paragony', version: APP_VERSION, exportedAt: new Date().toISOString(), settings: safeSettings, receipts: S.receipts, images };
    await shareOrDownload(new Blob([JSON.stringify(data)], { type: 'application/json' }), `paragony_kopia_${today()}.json`);
  }

  async function importBackup(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'paragony' || !Array.isArray(data.receipts)) throw new Error('To nie jest kopia tej aplikacji.');
      const have = new Set(S.receipts.map((r) => r.id));
      let n = 0;
      for (const r of data.receipts) { if (!have.has(r.id)) { await DB.put('receipts', r); S.receipts.push(r); n++; } }
      for (const img of data.images || []) { if (!have.has(img.id)) await DB.put('images', img); }
      if (data.settings) {
        const st = S.settings;
        (data.settings.people || []).forEach((p) => { if (!st.people.some((x) => x.id === p.id)) st.people.push(p); });
        (data.settings.categories || []).forEach((c) => { if (!st.categories.includes(c)) st.categories.push(c); });
        Object.assign(st.learned, data.settings.learned || {});
        saveSettings();
      }
      toast(`Zaimportowano ${n} paragonów.`, 'success'); renderSettings(); fillFilters(); updateSyncPill();
    } catch (err) { toast('Import nieudany: ' + err.message, 'error'); }
  }

  function clearLocal() {
    confirmBox({
      title: 'Wyczyścić dane lokalne?', danger: true, ok: 'Wyczyść',
      message: 'Usunie wszystkie paragony i skany z tego telefonu. Ustawienia, osoby i pliki na Dysku Google zostaną.',
      onOk: async () => {
        await DB.clear('receipts'); await DB.clear('images'); await DB.kvSet('deleteQueue', []);
        S.receipts = []; S.settings.settlements = []; saveSettings();
        fillFilters(); renderSettings(); updateSyncPill(); toast('Wyczyszczono.', 'info');
      },
    });
  }

  /* ---------------- Service worker / start ---------------- */
  function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            confirmBox({ title: 'Nowa wersja aplikacji', message: 'Dostępna jest aktualizacja. Załadować ją teraz?', ok: 'Odśwież', onOk: () => location.reload() });
          }
        });
      });
    }).catch(() => {});
  }

  async function init() {
    loadSettings();
    try {
      S.receipts = (await DB.getAll('receipts')) || [];
    } catch (e) {
      S.receipts = [];
      toast('Pamięć przeglądarki niedostępna (tryb prywatny?). Dane nie zostaną zapisane.', 'error', 7000);
    }
    renderMode();
    fillFilters();
    tab('scan');
    updateSyncPill();
    registerSW();
    // nagłówek jak w iOS: duży tytuł chowa się przy przewijaniu, pojawia się mały
    const onScroll = () => $('app-header').classList.toggle('scrolled', window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    window.addEventListener('online', () => processQueue({ silent: true }));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') processQueue({ silent: true }); });
    setTimeout(() => processQueue({ silent: true }), 1500);
  }

  window.App = {
    init, tab, toast, setMode, onFile, loadDemo, manualWithoutPhoto, discardEditor, edMeta,
    bulkToggle, applyBulk, itSet, itToggle, itOnly, itAll, itCustom, itPct, itDel, addItem, addDifference,
    zoomEditorImage, recrop, reread, saveReceipt,
    onSyncPill, testSync, syncNow, restoreFromGoogle,
    renderHistory, openDetail, closeDetail, zoomReceipt, closeZoom, shareScan, editReceipt, resync, deleteReceipt, exportCsv,
    renderReports, settle, pdfPreset, pdfFromHistory, makePdf, monthPdf,
    saveSettingsFromUI, toggleKey, loadModels, addPerson, renamePerson, removePerson, addCategory, removeCategory,
    exportBackup, importBackup, clearLocal, closeConfirm,
  };
  document.addEventListener('DOMContentLoaded', init);
})();
