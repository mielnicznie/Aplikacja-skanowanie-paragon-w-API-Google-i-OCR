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

  // „Myślenie” modelu to najdroższa część zapytania (liczona jak tokeny wyjściowe),
  // a do przepisania paragonu nie jest potrzebne — wyłączamy je albo ustawiamy minimum.
  function thinkingVariants(model) {
    const m = String(model || '').toLowerCase();
    if (/gemini-2\.5-pro/.test(m)) return [{ thinkingBudget: 128 }, null];
    if (/gemini-2\.5/.test(m)) return [{ thinkingBudget: 0 }, null];
    if (/gemini-2\.0|gemini-1\./.test(m)) return [null];
    // Gemini 3.x oraz aliasy *-latest
    return [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, { thinkingBudget: 0 }, null];
  }

  async function analyzeReceipt(jpegDataUrl, { apiKey, model, categories, today }) {
    if (!apiKey) throw new Error('Brak klucza Gemini API — wpisz go w Ustawieniach albo użyj trybu OCR.');
    const base64 = jpegDataUrl.split(',')[1];
    model = model || 'gemini-flash-latest';
    // Krótki prompt i krótkie klucze JSON = mniej tokenów wejściowych i wyjściowych
    const prompt = `Polski paragon fiskalny. Zwróć JSON:
s=krótka nazwa sklepu (np. Lidl, Biedronka – nie nazwa spółki); d=data RRRR-MM-DD (brak: ${today});
t=kwota faktycznie zapłacona: „DO ZAPŁATY”, a gdy jej brak – „SUMA PLN”;
i=WSZYSTKIE pozycje: n=czytelna nazwa (rozwiń skróty, bez zmyślania), p=wartość końcowa PO rabatach/opustach danej pozycji (rabatów nie wypisuj osobno), c=kategoria.
Zwrot kaucji / opakowania zwrotne przyjęte (np. „Zwrot kaucji”) = osobna pozycja z UJEMNĄ ceną, c="${categories.includes('Inne') ? 'Inne' : categories[0]}". Kaucja doliczona za opakowania = pozycja dodatnia.
Pomiń linie podsum, PTU, płatności i części niefiskalne. Suma p musi równać się t.`;

    const baseConfig = {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          s: { type: 'STRING' }, d: { type: 'STRING' }, t: { type: 'NUMBER' },
          i: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { n: { type: 'STRING' }, p: { type: 'NUMBER' }, c: { type: 'STRING', enum: categories } },
              required: ['n', 'p', 'c'],
            },
          },
        },
        required: ['s', 'd', 't', 'i'],
      },
    };

    let res, lastErr;
    for (const thinking of thinkingVariants(model)) {
      const generationConfig = thinking ? { ...baseConfig, thinkingConfig: thinking } : baseConfig;
      try {
        res = await fetchRetry(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: base64 } }] }], generationConfig }),
        });
        break;
      } catch (e) {
        lastErr = e;
        // model nie obsługuje tego ustawienia myślenia — próbujemy następnego wariantu
        if (!/thinking|budget|level/i.test(e.message)) throw e;
      }
    }
    if (!res) throw lastErr;
    const j = await res.json();
    const u = j.usageMetadata || {};
    const usage = { model, input: u.promptTokenCount || 0, output: u.candidatesTokenCount || 0, thoughts: u.thoughtsTokenCount || 0 };
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('');
    if (!text) {
      const reason = j?.promptFeedback?.blockReason || j?.candidates?.[0]?.finishReason || 'brak treści';
      throw new Error(`Pusta odpowiedź Gemini (${reason}).`);
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('Gemini zwróciło niepoprawny JSON.'); }
    return {
      store: String(parsed.s || '').trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.d || '') ? parsed.d : today,
      total: Math.round((Number(parsed.t) || 0) * 100) / 100,
      items: (parsed.i || []).map((it) => ({
        name: String(it.n || 'Produkt').trim(),
        price: Math.round((Number(it.p) || 0) * 100) / 100,
        category: it.c,
      })),
      usage,
    };
  }

  // Cennik (USD za 1 mln tokenów, płatny poziom; ai.google.dev/pricing, XI 2026).
  // Na darmowym poziomie klucza z AI Studio koszt wynosi 0 zł (do limitów dziennych).
  function priceFor(model) {
    const m = String(model || '').toLowerCase();
    if (/pro/.test(m)) return [2.00, 12.00];
    if (/gemini-3(\.\d)?-flash-lite|flash-lite-latest/.test(m)) return [0.25, 1.50];
    if (/flash-lite/.test(m)) return [0.10, 0.40];          // 2.x Flash-Lite
    if (/2\.5-flash/.test(m)) return [0.30, 2.50];
    if (/2\.0-flash/.test(m)) return [0.10, 0.40];
    return [0.50, 3.00];                                      // Gemini 3 Flash / flash-latest
  }
  function estimateUsd(u) {
    const [pi, po] = priceFor(u.model);
    return (u.input * pi + (u.output + u.thoughts) * po) / 1e6;
  }

  window.AI = { analyzeReceipt, listModels, estimateUsd };
})();
