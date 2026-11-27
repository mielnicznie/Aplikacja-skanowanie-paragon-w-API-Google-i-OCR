/* =====================================================================
 * SYNCHRONIZACJA Z GOOGLE (Apps Script na Twoim koncie)
 * Telefon wysyła paragon (dane + skan) do Twojego skryptu, który:
 * zapisuje skan na Dysku, dopisuje wiersze do Arkusza i generuje PDF.
 * Nie ma logowania co godzinę ani żadnego obcego serwera.
 * ===================================================================== */
(function () {
  'use strict';

  async function call(settings, action, payload = {}, timeoutMs = 90000) {
    const url = (settings.scriptUrl || '').trim();
    if (!url) throw new Error('Brak adresu skryptu Google (Ustawienia → Synchronizacja).');
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) throw new Error('Adres skryptu powinien zaczynać się od https://script.google.com/');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        // text/plain = brak zapytania preflight CORS (Apps Script go nie obsługuje)
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ secret: settings.scriptSecret || '', action, ...payload }),
        redirect: 'follow',
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Przekroczono czas oczekiwania na Google.' : 'Brak połączenia ze skryptem Google.');
    } finally { clearTimeout(t); }
    const text = await res.text();
    let j;
    try { j = JSON.parse(text); } catch {
      if (/<html/i.test(text)) throw new Error('Skrypt zwrócił stronę HTML — sprawdź, czy wdrożenie ma dostęp „Każdy” (Anyone).');
      throw new Error('Niepoprawna odpowiedź skryptu.');
    }
    if (!j.ok) throw new Error(j.error || 'Błąd skryptu Google.');
    return j;
  }

  window.Sync = { call };
})();
