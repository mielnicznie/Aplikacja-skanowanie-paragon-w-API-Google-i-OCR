/* =====================================================================
 * AUTOMATYCZNE KATEGORIE — słownik słów kluczowych + sklepy + nauka
 * z poprawek użytkownika (działa offline, także po analizie AI)
 * ===================================================================== */
(function () {
  'use strict';

  const KEYWORDS = {
    'Paliwo i auto': ['pb95', 'pb 95', 'pb98', 'benzyna', 'diesel', 'olej napędowy', ' on ', 'lpg', 'paliwo', 'efecta', 'verva', 'v-power', 'ultimate', 'adblue',
      'spryskiwacz', 'myjnia', 'autostrada', 'parking', 'olej silnikowy', 'wycieraczk', 'opony', 'autogaz', 'dystrybutor'],
    'Gastronomia': ['latte', 'cappuccino', 'espresso', 'americano', 'flat white', 'hot-dog', 'hot dog', 'hotdog', 'burger', 'pizza', 'kebab', 'frytki', 'obiad',
      'lunch', 'napiwek', 'zestaw', 'wrap', 'nuggets', 'sushi', 'zapiekanka', 'pierogi', 'deser', 'kawa na wynos'],
    'Zdrowie': ['apteka', 'ibuprom', 'apap', 'paracetamol', 'witamin', 'plaster', 'tabl', 'syrop', 'maseczk', 'krople', 'probiotyk', 'nurofen', 'ibuprofen',
      'magnez', 'gripex', 'test ciążowy', 'termometr', 'opatrun'],
    'Elektronika': ['kabel', 'ładowark', 'ladowark', 'słuchawk', 'sluchawk', 'bateri', 'usb', 'hdmi', 'mysz', 'klawiatur', 'powerbank', 'pendrive', 'karta pamięci',
      'router', 'smartfon', 'telefon', 'laptop', 'monitor', 'żarówka smart', 'głośnik', 'etui'],
    'Biuro i firma': ['papier ksero', 'ksero', 'długopis', 'dlugopis', 'zeszyt', 'segregator', 'toner', 'tusz', 'koperta', 'karteczki', 'notes', 'zszywacz',
      'marker', 'teczka', 'folia do laminowania', 'kalkulator'],
    'Dom i chemia': ['płyn', 'plyn', 'proszek', 'kapsułki', 'kapsulki', 'finish', 'domestos', 'ręcznik pap', 'recznik pap', 'papier toal', 'worki', 'gąbk',
      'mydło', 'mydlo', 'szampon', 'żel pod', 'pasta do zęb', 'dezodorant', 'żarówk', 'zarowk', 'ziemia', 'doniczk', 'zmywak', 'perwoll', 'vizir', 'persil',
      'ariel', 'lenor', 'cillit', 'ajax', 'chusteczki', 'wkręt', 'farba', 'pędzel', 'taśma', 'listwa', 'odplamiacz', 'świeczk', 'pieluch'],
    'Spożywcze': ['mleko', 'chleb', 'bułk', 'bulk', 'bagietk', 'ser ', 'serek', 'jogurt', 'masło', 'maslo', 'jaja', 'jajk', 'kurczak', 'filet', 'mięso', 'mieso',
      'szynk', 'kiełbas', 'kielbas', 'parówk', 'pomidor', 'ogór', 'ziemniak', 'jabłk', 'jablk', 'banan', 'cebula', 'marchew', 'papryka', 'sałat', 'woda',
      'sok ', 'piwo', 'wino', 'wódka', 'cukier', 'mąka', 'maka', 'makaron', 'ryż', 'ryz', 'kawa', 'herbat', 'czekolad', 'ciastk', 'chips', 'napój', 'napoj',
      'cola', 'pepsi', 'jogurt', 'śmietan', 'smietan', 'twaróg', 'twarog', 'pieczywo', 'owoc', 'warzyw', 'płatki', 'olej', 'oliwa', 'przyprawa', 'ketchup',
      'majonez', 'musztarda', 'lody', 'baton', 'cukierk', 'orzech', 'tuńczyk', 'łosoś', 'ryba', 'wędlin', 'pizza mroż', 'kefir', 'drożdż'],
  };

  const STORES = [
    { re: /orlen|lotos|\bbp\b|shell|circle\s*k|moya|amic|stacja paliw|avia\b/i, cat: 'Paliwo i auto' },
    { re: /apteka|dbam o zdrowie|gemini apteka|doz\b|ziko/i, cat: 'Zdrowie' },
    { re: /media\s*expert|rtv\s*euro|euro\s*agd|x-kom|komputronik|media\s*markt|neonet|saturn/i, cat: 'Elektronika' },
    { re: /castorama|leroy|merlin|\bobi\b|bricomarche|ikea|jysk|pepco|action\b|rossmann|hebe|super-?pharm|douglas|\bdm\b/i, cat: 'Dom i chemia' },
    { re: /mcdonald|\bkfc\b|starbucks|costa coffee|burger king|pizza hut|subway|north fish|bistro|restauracja|kawiarnia|pizzeria|bar mleczny/i, cat: 'Gastronomia' },
    { re: /biedronka|jeronimo|lidl|[żz]abka|kaufland|auchan|carrefour|\bdino\b|netto|aldi|stokrotka|lewiatan|polomarket|intermarch|makro|selgros|frisco|spo[łl]em|delikatesy|chata polska|topaz|mila\b|groszek/i, cat: 'Spożywcze' },
    { re: /empik|smyk|decathlon|reserved|zara|h&m|ccc\b|deichmann|sinsay|cropp|house\b|4f\b|martes/i, cat: 'Inne' },
  ];

  const CHAINS = [
    [/jeronimo\s*martins|biedronka/i, 'Biedronka'], [/lidl/i, 'Lidl'], [/[żz]abka/i, 'Żabka'], [/kaufland/i, 'Kaufland'],
    [/auchan/i, 'Auchan'], [/carrefour/i, 'Carrefour'], [/\bdino\b/i, 'Dino'], [/netto/i, 'Netto'], [/\baldi\b/i, 'Aldi'],
    [/stokrotka/i, 'Stokrotka'], [/lewiatan/i, 'Lewiatan'], [/polomarket/i, 'POLOmarket'], [/intermarch/i, 'Intermarché'],
    [/rossmann/i, 'Rossmann'], [/\bhebe\b/i, 'Hebe'], [/super-?pharm/i, 'Super-Pharm'], [/orlen/i, 'ORLEN'], [/lotos/i, 'Lotos'],
    [/shell/i, 'Shell'], [/circle\s*k/i, 'Circle K'], [/\bmoya\b/i, 'Moya'], [/castorama/i, 'Castorama'], [/leroy\s*merlin/i, 'Leroy Merlin'],
    [/\bobi\b/i, 'OBI'], [/ikea/i, 'IKEA'], [/pepco/i, 'Pepco'], [/media\s*expert/i, 'Media Expert'], [/rtv\s*euro\s*agd/i, 'RTV Euro AGD'],
    [/mcdonald/i, "McDonald's"], [/\bkfc\b/i, 'KFC'], [/starbucks/i, 'Starbucks'], [/decathlon/i, 'Decathlon'], [/empik/i, 'Empik'],
    [/makro/i, 'Makro'], [/selgros/i, 'Selgros'], [/action\b/i, 'Action'], [/jysk/i, 'JYSK'], [/\bdm\b.*drogerie|drogerie\s*markt/i, 'dm'],
  ];

  function normalizeName(s) {
    return String(s || '').toLowerCase().replace(/\d+([,.]\d+)?\s*(g|kg|ml|l|szt|%)\b/g, ' ').replace(/[^a-ząćęłńóśźż ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function pick(catName, categories) {
    if (categories.includes(catName)) return catName;
    const low = catName.toLowerCase().split(' ')[0];
    const similar = categories.find((c) => c.toLowerCase().includes(low));
    return similar || null;
  }

  function storeCategory(store, categories) {
    for (const s of STORES) if (s.re.test(store || '')) return pick(s.cat, categories);
    return null;
  }

  function guessChain(text) {
    for (const [re, name] of CHAINS) if (re.test(text)) return name;
    return null;
  }

  // Zwraca kategorię dla pozycji (lub null)
  function categorizeItem(name, store, categories, learned) {
    const key = normalizeName(name);
    if (learned && key && learned[key] && categories.includes(learned[key])) return learned[key];
    const hay = ' ' + String(name || '').toLowerCase() + ' ';
    // specjalny przypadek: kawa na stacji/w kawiarni = gastronomia
    const storeCat = storeCategory(store, categories);
    for (const [cat, words] of Object.entries(KEYWORDS)) {
      if (words.some((w) => hay.includes(w))) {
        const c = pick(cat, categories);
        if (c) {
          if (c === pick('Spożywcze', categories) && storeCat && storeCat === pick('Gastronomia', categories)) return storeCat;
          return c;
        }
      }
    }
    return storeCat;
  }

  function mainCategoryOf(items, fallback) {
    const byCat = {};
    items.forEach((it) => { byCat[it.category] = (byCat[it.category] || 0) + (Number(it.price) || 0); });
    const best = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : fallback;
  }

  function learn(learned, items) {
    items.forEach((it) => {
      const k = normalizeName(it.name);
      if (k && k.length >= 3) learned[k] = it.category;
    });
    const keys = Object.keys(learned);
    if (keys.length > 3000) keys.slice(0, keys.length - 3000).forEach((k) => delete learned[k]);
    return learned;
  }

  window.Categorizer = { categorizeItem, storeCategory, mainCategoryOf, learn, normalizeName, guessChain };
})();
