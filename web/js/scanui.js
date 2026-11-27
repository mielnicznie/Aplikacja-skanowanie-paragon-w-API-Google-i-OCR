/* =====================================================================
 * EKRAN SKANERA: dopasowanie narożników (z lupą) + wybór filtra
 * ScanUI.open(canvas, {filter}) -> Promise<{ canvas, filter, warped } | null>
 * ===================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  const st = {
    src: null, quad: null, k: 1, ox: 0, oy: 0, drag: -1,
    warped: null, result: null, filter: 'enhanced', resolve: null, step: 'crop',
  };

  function open(srcCanvas, opts = {}) {
    st.src = srcCanvas;
    st.filter = opts.filter || 'enhanced';
    st.quad = opts.quad || Scanner.detectDocument(srcCanvas) || Scanner.defaultQuad(srcCanvas.width, srcCanvas.height);
    $('scanner').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    showCrop();
    return new Promise((resolve) => { st.resolve = resolve; });
  }

  function close(value) {
    $('scanner').classList.add('hidden');
    document.body.style.overflow = '';
    const r = st.resolve; st.resolve = null;
    if (r) r(value);
  }

  function showCrop() {
    st.step = 'crop';
    $('sc-title').textContent = 'Dopasuj krawędzie';
    $('sc-crop-tools').classList.remove('hidden');
    $('sc-filter-tools').classList.add('hidden');
    $('sc-result').classList.add('hidden');
    $('sc-canvas').classList.remove('hidden');
    $('sc-svg').classList.remove('hidden');
    requestAnimationFrame(layout);
  }

  function layout() {
    const stage = $('sc-stage');
    const W = stage.clientWidth, H = stage.clientHeight, pad = 28;
    const k = Math.min((W - 2 * pad) / st.src.width, (H - 2 * pad) / st.src.height);
    st.k = k;
    const cw = st.src.width * k, ch = st.src.height * k;
    st.ox = (W - cw) / 2; st.oy = (H - ch) / 2;
    const c = $('sc-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
    c.style.width = cw + 'px'; c.style.height = ch + 'px';
    c.style.left = st.ox + 'px'; c.style.top = st.oy + 'px';
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(st.src, 0, 0, c.width, c.height);
    drawOverlay();
  }

  const toScreen = (p) => ({ x: st.ox + p.x * st.k, y: st.oy + p.y * st.k });

  function drawOverlay() {
    const svg = $('sc-svg');
    const pts = st.quad.map(toScreen);
    const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
    const W = $('sc-stage').clientWidth, H = $('sc-stage').clientHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `
      <defs><mask id="scm"><rect width="${W}" height="${H}" fill="white"/><polygon points="${poly}" fill="black"/></mask></defs>
      <rect width="${W}" height="${H}" fill="rgba(0,0,0,0.45)" mask="url(#scm)"/>
      <polygon points="${poly}" fill="rgba(0,122,255,0.12)" stroke="#0A84FF" stroke-width="2.5" stroke-linejoin="round"/>
      ${pts.map((p, i) => `
        <circle cx="${p.x}" cy="${p.y}" r="26" fill="transparent" data-h="${i}"/>
        <circle cx="${p.x}" cy="${p.y}" r="${st.drag === i ? 15 : 12}" fill="rgba(255,255,255,0.25)" stroke="#fff" stroke-width="3" pointer-events="none"/>
      `).join('')}`;
  }

  function nearestHandle(x, y) {
    let best = -1, bd = 48;
    st.quad.map(toScreen).forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  function stagePoint(e) {
    const r = $('sc-stage').getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function drawLoupe(pt) {
    const l = $('sc-loupe');
    const size = 120, zoom = 2.2;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    l.width = size * dpr; l.height = size * dpr;
    const ctx = l.getContext('2d');
    const q = st.quad[st.drag];
    const srcSize = size / (st.k * zoom);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, l.width, l.height);
    ctx.drawImage(st.src, q.x - srcSize / 2, q.y - srcSize / 2, srcSize, srcSize, 0, 0, l.width, l.height);
    ctx.strokeStyle = '#0A84FF'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(l.width / 2, 0); ctx.lineTo(l.width / 2, l.height); ctx.moveTo(0, l.height / 2); ctx.lineTo(l.width, l.height / 2); ctx.stroke();
    let lx = pt.x - size / 2, ly = pt.y - size - 50;
    if (ly < 8) ly = pt.y + 50;
    lx = Math.max(8, Math.min($('sc-stage').clientWidth - size - 8, lx));
    l.style.left = lx + 'px'; l.style.top = ly + 'px';
    l.classList.remove('hidden');
  }

  function onDown(e) {
    if (st.step !== 'crop') return;
    const p = stagePoint(e);
    st.drag = nearestHandle(p.x, p.y);
    if (st.drag < 0) return;
    e.preventDefault();
    $('sc-svg').setPointerCapture?.(e.pointerId);
    st.grab = { dx: toScreen(st.quad[st.drag]).x - p.x, dy: toScreen(st.quad[st.drag]).y - p.y };
    drawOverlay(); drawLoupe(p);
  }
  function onMove(e) {
    if (st.drag < 0) return;
    e.preventDefault();
    const p = stagePoint(e);
    const x = (p.x + st.grab.dx - st.ox) / st.k, y = (p.y + st.grab.dy - st.oy) / st.k;
    st.quad[st.drag] = { x: Math.max(0, Math.min(st.src.width, x)), y: Math.max(0, Math.min(st.src.height, y)) };
    drawOverlay(); drawLoupe(p);
  }
  function onUp() {
    if (st.drag < 0) return;
    st.drag = -1;
    $('sc-loupe').classList.add('hidden');
    drawOverlay();
  }

  function rotate() {
    st.src = Scanner.rotateCanvas90(st.src, true);
    st.quad = Scanner.detectDocument(st.src) || Scanner.defaultQuad(st.src.width, st.src.height);
    layout();
  }
  function auto() {
    const q = Scanner.detectDocument(st.src);
    if (q) { st.quad = q; layout(); }
    else window.App?.toast('Nie wykryto krawędzi — ustaw narożniki ręcznie.', 'warning');
  }
  function full() { st.quad = Scanner.defaultQuad(st.src.width, st.src.height, 0); layout(); }

  function busy(on, text) {
    $('sc-busy').textContent = text || 'Przetwarzam…';
    $('sc-busy').classList.toggle('hidden', !on);
  }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

  async function next() {
    busy(true, 'Prostuję skan…');
    await nextFrame();
    try {
      const q = Scanner.orderQuad(st.quad);
      st.warped = Scanner.warpPerspective(st.src, q);
      st.quad = q;
      await renderFilter();
      st.step = 'filter';
      $('sc-title').textContent = 'Wybierz wygląd skanu';
      $('sc-crop-tools').classList.add('hidden');
      $('sc-filter-tools').classList.remove('hidden');
      $('sc-canvas').classList.add('hidden');
      $('sc-svg').classList.add('hidden');
      $('sc-result').classList.remove('hidden');
    } catch (e) {
      window.App?.toast('Nie udało się wyprostować: ' + e.message, 'error');
    } finally { busy(false); }
  }

  async function renderFilter() {
    st.result = Scanner.applyFilter(st.warped, st.filter);
    $('sc-result').src = st.result.toDataURL('image/jpeg', 0.8);
    document.querySelectorAll('#sc-filters [data-f]').forEach((b) => {
      const on = b.dataset.f === st.filter;
      b.classList.toggle('bg-white', on); b.classList.toggle('text-black', on);
    });
  }

  async function filter(f) {
    st.filter = f;
    busy(true, 'Nakładam filtr…');
    await nextFrame();
    try { await renderFilter(); } finally { busy(false); }
  }

  function done() {
    close({ canvas: st.result, warped: st.warped, filter: st.filter, source: st.src, quad: st.quad });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const svg = $('sc-svg');
    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', () => { if (!$('scanner').classList.contains('hidden') && st.step === 'crop') layout(); });
  });

  window.ScanUI = { open, cancel: () => close(null), rotate, auto, full, next, back: showCrop, filter, done };
})();
