/**
 * =====================================================================
 *  PARAGONY — backend w Google Apps Script (działa na Twoim koncie Google)
 * =====================================================================
 *  Co robi:
 *   • zapisuje skany paragonów na Dysku Google (Paragony / ROK / MIESIĄC …)
 *   • prowadzi Arkusz Google „Paragony – zestawienie” (Paragony, Pozycje, Podział)
 *   • tworzy PDF ze skanów na żądanie z aplikacji
 *   • AUTOMATYCZNIE tworzy PDF za poprzedni miesiąc (1. dnia miesiąca w nocy,
 *     a gdy później dojdą zaległe paragony — aktualizuje go do 10. dnia)
 *
 *  Instalacja (raz, ok. 5 minut) — szczegóły w pliku INSTRUKCJA.md:
 *   1. script.google.com → Nowy projekt → wklej ten plik.
 *   2. Wybierz funkcję „setup” → Uruchom → zaakceptuj uprawnienia.
 *   3. Skopiuj SECRET z „Dziennika wykonania”.
 *   4. Wdróż → Nowe wdrożenie → Aplikacja internetowa:
 *        Wykonuj jako: Ja, Kto ma dostęp: Każdy → Wdróż → skopiuj URL.
 *   5. W aplikacji: Ustawienia → Synchronizacja → wklej URL i SECRET.
 * =====================================================================
 */

const ROOT_NAME = 'Paragony';
const SHEET_NAME = 'Paragony – zestawienie';
const PDF_FOLDER = 'PDF';
const PROPS = PropertiesService.getScriptProperties();

const HEAD = {
  Paragony: ['ID', 'Data', 'Sklep', 'NIP', 'Kategoria', 'Suma', 'Zapłacił(a)', 'Moje koszty', 'Podział', 'Notatka', 'Pozycji', 'Skan', 'Folder', 'Zaktualizowano', 'FileId', 'JSON'],
  Pozycje: ['ID paragonu', 'Data', 'Sklep', 'Pozycja', 'Kategoria', 'Kwota', 'Podział'],
  'Podział': ['ID paragonu', 'Data', 'Sklep', 'Kategoria', 'Osoba', 'Kwota', 'Zapłacił(a)'],
};

/* ======================= INSTALACJA ======================= */
function setup() {
  let secret = PROPS.getProperty('SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    PROPS.setProperty('SECRET', secret);
  }
  const root = rootFolder_();
  const ss = spreadsheet_();
  // codzienny wyzwalacz ok. 1:00 — sprawdza, czy trzeba zrobić PDF za poprzedni miesiąc
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'monthlyPdfTrigger') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('monthlyPdfTrigger').timeBased().everyDays(1).atHour(1).create();

  Logger.log('================ GOTOWE ================');
  Logger.log('SECRET (wklej w aplikacji):  ' + secret);
  Logger.log('Folder na Dysku:  ' + root.getUrl());
  Logger.log('Arkusz:  ' + ss.getUrl());
  Logger.log('Teraz: Wdróż → Nowe wdrożenie → Aplikacja internetowa (Wykonuj jako: Ja, Dostęp: Każdy).');
}

/** Pokazuje SECRET ponownie (gdyby zginął). */
function showSecret() { Logger.log('SECRET: ' + PROPS.getProperty('SECRET')); }

/** Generuje nowy SECRET (stary przestaje działać — wpisz nowy w aplikacji). */
function resetSecret() { PROPS.deleteProperty('SECRET'); setup(); }

/* ======================= API ======================= */
function doGet() {
  return json_({ ok: true, info: 'Paragony API działa. Aplikacja komunikuje się metodą POST.' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const secret = PROPS.getProperty('SECRET');
    if (!secret) return json_({ ok: false, error: 'Skrypt nie jest skonfigurowany — uruchom funkcję setup.' });
    if (req.secret !== secret) return json_({ ok: false, error: 'Nieprawidłowy klucz dostępu (SECRET).' });

    const lock = LockService.getScriptLock();
    lock.waitLock(60000);
    try {
      switch (req.action) {
        case 'ping': return json_(ping_());
        case 'upsertReceipt': return json_(upsertReceipt_(req));
        case 'deleteReceipt': return json_(deleteReceipt_(req.id));
        case 'listReceipts': return json_(listReceipts_());
        case 'getImage': return json_(getImage_(req.fileId));
        case 'generatePdf': return json_(generatePdf_(req));
        default: return json_({ ok: false, error: 'Nieznana akcja: ' + req.action });
      }
    } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ======================= DYSK / ARKUSZ ======================= */
function rootFolder_() {
  const id = PROPS.getProperty('ROOT_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const it = DriveApp.getRootFolder().getFoldersByName(ROOT_NAME);
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_NAME);
  PROPS.setProperty('ROOT_ID', f.getId());
  return f;
}

function child_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function spreadsheet_() {
  const id = PROPS.getProperty('SHEET_ID');
  let ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); if (DriveApp.getFileById(id).isTrashed()) ss = null; } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    DriveApp.getFileById(ss.getId()).moveTo(rootFolder_());
    PROPS.setProperty('SHEET_ID', ss.getId());
  }
  Object.keys(HEAD).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEAD[name]);
      sh.getRange(1, 1, 1, HEAD[name].length).setFontWeight('bold').setBackground('#E8F0FE');
      sh.setFrozenRows(1);
    }
  });
  const def = ss.getSheetByName('Arkusz1') || ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  const p = ss.getSheetByName('Paragony');
  p.hideColumns(15, 2); // FileId, JSON — techniczne
  return ss;
}

function folderFor_(dateStr, category, scheme) {
  const [y, m] = String(dateStr).split('-');
  const root = rootFolder_();
  const cat = String(category || 'Inne').replace(/[\/\\]/g, '-');
  if (scheme === 'year/month/category') return { folder: child_(child_(child_(root, y), m), cat), path: [ROOT_NAME, y, m, cat].join(' / ') };
  if (scheme === 'category/year-month') return { folder: child_(child_(root, cat), y + '-' + m), path: [ROOT_NAME, cat, y + '-' + m].join(' / ') };
  return { folder: child_(child_(root, y), m), path: [ROOT_NAME, y, m].join(' / ') };
}

function toDate_(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); }
function money_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function fmt_(n) { return money_(n).toFixed(2).replace('.', ','); }

function deleteRowsById_(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) sheet.deleteRow(i + 2);
}

function findRow_(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const vals = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(id)) return { row: i + 2, values: vals[i] };
  return null;
}

/* ======================= AKCJE ======================= */
function ping_() {
  const ss = spreadsheet_();
  return { ok: true, sheetUrl: ss.getUrl(), folderUrl: rootFolder_().getUrl(), rootName: ROOT_NAME, email: Session.getEffectiveUser().getEmail() };
}

function upsertReceipt_(req) {
  const r = req.receipt, v = req.view || {};
  if (!r || !r.id || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) throw new Error('Niepoprawne dane paragonu.');
  const ss = spreadsheet_();
  const sp = ss.getSheetByName('Paragony'), si = ss.getSheetByName('Pozycje'), sd = ss.getSheetByName('Podział');
  const prev = findRow_(sp, r.id);
  const { folder, path } = folderFor_(r.date, r.mainCategory, req.scheme);

  let fileId = prev ? String(prev.values[14] || '') : '';
  let fileUrl = prev ? String(prev.values[11] || '') : '';
  if (req.image) {
    if (fileId) { try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) {} }
    const safeStore = String(r.store || 'Paragon').replace(/[\\\/:*?"<>|]+/g, '_').slice(0, 40);
    const blob = Utilities.newBlob(Utilities.base64Decode(req.image), 'image/jpeg', `${r.date}_${safeStore}_${fmt_(r.total)}zl.jpg`);
    const file = folder.createFile(blob);
    file.setDescription(`${r.store} | ${r.date} | suma ${fmt_(r.total)} zł | ${(v.amounts || []).map((a) => a.name + ': ' + fmt_(a.amount)).join(', ')}`);
    fileId = file.getId(); fileUrl = file.getUrl();
  }

  deleteRowsById_(sp, r.id); deleteRowsById_(si, r.id); deleteRowsById_(sd, r.id);
  const date = toDate_(r.date);
  const split = (v.amounts || []).map((a) => `${a.name}: ${fmt_(a.amount)}`).join('; ');
  const stored = Object.assign({}, r, { sync: { status: 'synced', fileId, fileUrl, folderPath: path } });
  sp.appendRow([r.id, date, r.store, r.nip || '', r.mainCategory, money_(r.total), v.payer || '', money_(r.myCost), split, r.note || '',
    (r.items || []).length, fileUrl, path, new Date(), fileId, JSON.stringify(stored)]);
  const itemRows = (v.items || []).map((it) => [r.id, date, r.store, it.name, it.category, money_(it.price), (it.people || []).map((p) => `${p.name}: ${fmt_(p.amount)}`).join('; ')]);
  if (itemRows.length) si.getRange(si.getLastRow() + 1, 1, itemRows.length, itemRows[0].length).setValues(itemRows);
  const splitRows = (v.amounts || []).filter((a) => a.amount > 0).map((a) => [r.id, date, r.store, r.mainCategory, a.name, money_(a.amount), v.payer || '']);
  if (splitRows.length) sd.getRange(sd.getLastRow() + 1, 1, splitRows.length, splitRows[0].length).setValues(splitRows);

  [sp, si, sd].forEach((sh) => {
    if (sh.getLastRow() > 2) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).sort({ column: 2, ascending: true });
    sh.getRange('B2:B').setNumberFormat('yyyy-mm-dd');
  });
  sp.getRange('F2:F').setNumberFormat('#,##0.00 "zł"'); sp.getRange('H2:H').setNumberFormat('#,##0.00 "zł"');
  si.getRange('F2:F').setNumberFormat('#,##0.00 "zł"'); sd.getRange('F2:F').setNumberFormat('#,##0.00 "zł"');
  return { ok: true, fileId, fileUrl, folderPath: path };
}

function deleteReceipt_(id) {
  const ss = spreadsheet_();
  const sp = ss.getSheetByName('Paragony');
  const prev = findRow_(sp, id);
  if (prev && prev.values[14]) { try { DriveApp.getFileById(String(prev.values[14])).setTrashed(true); } catch (e) {} }
  ['Paragony', 'Pozycje', 'Podział'].forEach((n) => deleteRowsById_(ss.getSheetByName(n), id));
  return { ok: true };
}

function allReceipts_() {
  const sp = spreadsheet_().getSheetByName('Paragony');
  const last = sp.getLastRow();
  if (last < 2) return [];
  return sp.getRange(2, 16, last - 1, 1).getValues().map((row) => { try { return JSON.parse(row[0]); } catch (e) { return null; } }).filter(Boolean);
}

function listReceipts_() { return { ok: true, receipts: allReceipts_() }; }

function getImage_(fileId) {
  const known = allReceipts_().some((r) => r.sync && r.sync.fileId === fileId);
  if (!known) throw new Error('Nieznany plik.');
  return { ok: true, base64: Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes()) };
}

/* ======================= PDF ======================= */
function generatePdf_(req) {
  let list = allReceipts_().filter((r) => r.sync && r.sync.fileId);
  if (Array.isArray(req.ids) && req.ids.length) { const set = {}; req.ids.forEach((i) => { set[i] = true; }); list = list.filter((r) => set[r.id]); }
  else list = list.filter((r) => r.date >= req.from && r.date <= req.to);
  const name = req.name || `Paragony_${req.from}_${req.to}.pdf`;
  const file = buildPdf_(list, name, req.layout || 'compact');
  return { ok: true, url: file.getUrl(), name: file.getName(), count: list.length };
}

function buildPdf_(receipts, name, layout) {
  if (!receipts.length) throw new Error('Brak zsynchronizowanych skanów w tym okresie.');
  receipts.sort((a, b) => (a.date + (a.createdAt || '')).localeCompare(b.date + (b.createdAt || '')));
  const doc = DocumentApp.create('tmp_' + name.replace(/\.pdf$/i, ''));
  const body = doc.getBody();
  const PW = 595.28, PH = 841.89, M = 22;
  body.setPageWidth(PW).setPageHeight(PH).setMarginTop(M).setMarginBottom(M).setMarginLeft(M).setMarginRight(M);
  const cw = PW - 2 * M, ch = PH - 2 * M - 16;
  let par = body.getParagraphs()[0];
  par.setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1);

  receipts.forEach((r, i) => {
    let blob;
    try { blob = DriveApp.getFileById(r.sync.fileId).getBlob(); } catch (e) { return; }
    const w0 = Number(r.w) || 600, h0 = Number(r.h) || 1200;
    let w, h;
    if (layout === 'single') {
      const k = Math.min(cw / w0, ch / h0); w = w0 * k; h = h0 * k;
      if (i > 0) { body.appendPageBreak(); par = body.appendParagraph(''); }
      par.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    } else {
      // „kilka na stronę”: obrazy w jednym akapicie zawijają się jak tekst (3 kolumny)
      const colW = (cw - 18) / 3;
      w = colW; h = (h0 / w0) * colW;
      if (w0 / h0 > 0.9) { w = cw * 0.66; h = (h0 / w0) * w; }
      if (h > ch) { const k = ch / h; w *= k; h *= k; }
    }
    par.appendInlineImage(blob).setWidth(Math.floor(w)).setHeight(Math.floor(h));
    if (layout !== 'single') par.appendText('  ');
  });
  doc.saveAndClose();

  const pdfFolder = child_(rootFolder_(), PDF_FOLDER);
  const old = pdfFolder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  const pdf = pdfFolder.createFile(DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName(name));
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdf;
}

/* ======================= AUTOMAT MIESIĘCZNY ======================= */
function monthlyPdfTrigger() {
  const tz = Session.getScriptTimeZone() || 'Europe/Warsaw';
  const now = new Date();
  const day = Number(Utilities.formatDate(now, tz, 'd'));
  if (day > 10) return;
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const ym = Utilities.formatDate(prev, tz, 'yyyy-MM');
  const list = allReceipts_().filter((r) => r.sync && r.sync.fileId && String(r.date).indexOf(ym) === 0);
  if (!list.length) return;
  // podpis zestawu: jeśli od ostatniego PDF nic się nie zmieniło — nie generuj ponownie
  const sig = list.map((r) => r.id + ':' + (r.updatedAt || '')).sort().join('|');
  const digest = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, sig));
  if (PROPS.getProperty('PDF_' + ym) === digest) return;
  buildPdf_(list, `Paragony_${ym}.pdf`, 'compact');
  PROPS.setProperty('PDF_' + ym, digest);
}

/** Ręczne wygenerowanie PDF za poprzedni miesiąc (do testów z edytora skryptu). */
function testMonthlyPdf() {
  const now = new Date();
  const ym = Utilities.formatDate(new Date(now.getFullYear(), now.getMonth() - 1, 1), Session.getScriptTimeZone(), 'yyyy-MM');
  PROPS.deleteProperty('PDF_' + ym);
  monthlyPdfTrigger();
  Logger.log('Sprawdź folder Paragony / PDF.');
}
