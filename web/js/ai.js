/* =====================================================================
 * ANALIZA AI — Google Gemini API (klucz z Google AI Studio)
 * Klucz trzymany jest tylko w pamięci telefonu; zapytanie idzie
 * bezpośrednio z telefonu do Google (bez pośredników).
 * ===================================================================== */
(function () {
  'use strict';

  const BASE = 'https://generativelanguage.googleapis.com/v1beta';

  async function fetchRetry(url, options, retries = 3) {
    let delay = 1200;
    for (let a = 0; ; a++) {
      let res;
      try {
        res = await fetch(url, options);
      } catch (e) {
        if (a < retries) { await sleep(delay); delay *= 2; continue; }
        throw new Error('Brak połączenia z Gemini API.');
      }
      if (res.ok) return res;
      if ((res.status === 429 || res.status >= 500) && a < retries) { await sleep(delay); delay *= 2; continue; }
      let msg = `HTTP ${res.status}`;
      try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch {}
      if (res.status === 400 && /api key/i.test(msg)) msg = 'Nieprawidłowy klucz Gemini API.';
      if (res.status === 404) msg = `Model nie istnieje lub jest niedostępny: ${msg}`;
      throw new Error(msg);
    }
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function listModels(apiKey) {
    const res = await fetchRetry(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey } }, 1);
    const j = await res.json();
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/i.test(m.name) && !/embedding|tts|image-generation|live/i.test(m.name))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
  }

  async function analyzeReceipt(jpegDataUrl, { apiKey, model, categories, people, today }) {
    if (!apiKey) throw new Error('Brak klucza Gemini API — wpisz go w Ustawieniach albo użyj trybu OCR.');
    const base64 = jpegDataUrl.split(',')[1];
    const prompt = `Jesteś ekspertem od polskich paragonów fiskalnych. Przeanalizuj zdjęcie (skan) paragonu.
Zwróć:
- store: krótka, potoczna nazwa sklepu (np. "Biedronka" zamiast "Jeronimo Martins Polska S.A.").
- date: data zakupu w formacie YYYY-MM-DD (jeśli nieczytelna: ${today}).
- nip: NIP sprzedawcy (same cyfry) lub pusty tekst.
- total: kwota "SUMA PLN" z paragonu.
- items: WSZYSTKIE pozycje. price = końcowa wartość pozycji w PLN PO odjęciu rabatów/opustów dotyczących tej pozycji (nie twórz osobnych pozycji dla rabatów). qty = ilość.
  Nazwy pozycji popraw do czytelnej formy (rozwiń skróty, popraw wielkość liter), ale bez zmyślania.
- category każdej pozycji i mainCategory całego paragonu WYŁĄCZNIE z listy: [${categories.join(', ')}].
Suma price wszystkich pozycji powinna być równa total — sprawdź to.`;

    const payload = {
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: base64 } }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            store: { type: 'STRING' }, date: { type: 'STRING' }, nip: { type: 'STRING' },
            total: { type: 'NUMBER' }, mainCategory: { type: 'STRING' },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: { name: { type: 'STRING' }, qty: { type: 'NUMBER' }, price: { type: 'NUMBER' }, category: { type: 'STRING' } },
                required: ['name', 'price', 'category'],
              },
            },
          },
          required: ['store', 'date', 'total', 'mainCategory', 'items'],
        },
      },
    };

    const res = await fetchRetry(`${BASE}/models/${encodeURIComponent(model || 'gemini-flash-latest')}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
    });
    const j = await res.json();
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('');
    if (!text) {
      const reason = j?.promptFeedback?.blockReason || j?.candidates?.[0]?.finishReason || 'brak treści';
      throw new Error(`Pusta odpowiedź Gemini (${reason}).`);
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('Gemini zwróciło niepoprawny JSON.'); }
    return {
      store: String(parsed.store || '').trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date || '') ? parsed.date : today,
      nip: String(parsed.nip || '').replace(/\D/g, ''),
      total: Math.round((Number(parsed.total) || 0) * 100) / 100,
      mainCategory: parsed.mainCategory,
      items: (parsed.items || []).map((it) => ({
        name: String(it.name || 'Produkt').trim(),
        qty: Number(it.qty) || undefined,
        price: Math.round((Number(it.price) || 0) * 100) / 100,
        category: it.category,
      })),
    };
  }

  window.AI = { analyzeReceipt, listModels };
})();
