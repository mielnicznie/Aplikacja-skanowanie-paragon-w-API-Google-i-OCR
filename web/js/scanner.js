/* =====================================================================
 * SKANER DOKUMENTÓW (w stylu TurboScan) — czysty JavaScript, bez OpenCV
 *  - wczytanie zdjęcia z poprawną orientacją
 *  - automatyczne wykrycie krawędzi paragonu (4 narożniki)
 *  - prostowanie perspektywy (homografia + interpolacja dwuliniowa)
 *  - filtry: Oryginał / Wybielony / Szarość / Czarno-biały
 * ===================================================================== */
(function () {
  'use strict';

  const MAX_SOURCE_SIDE = 2400;   // maks. bok zdjęcia źródłowego (pamięć iOS)
  const MAX_OUT_WIDTH = 1400;     // maks. szerokość gotowego skanu
  const MAX_OUT_HEIGHT = 4200;    // maks. wysokość (długie paragony)

  /* ---------------- Wczytywanie obrazu ---------------- */
  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth, h = img.naturalHeight;
          const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(w, h));
          w = Math.round(w * scale); h = Math.round(h * scale);
          const c = makeCanvas(w, h);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h); // Safari stosuje orientację EXIF automatycznie
          URL.revokeObjectURL(url);
          resolve(c);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Nie udało się wczytać zdjęcia (nieobsługiwany format?).')); };
      img.src = url;
    });
  }

  function loadImageDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = makeCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = () => reject(new Error('Błędny obraz.'));
      img.src = dataUrl;
    });
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function rotateCanvas90(src, clockwise = true) {
    const c = makeCanvas(src.height, src.width);
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((clockwise ? 90 : -90) * Math.PI / 180);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }

  function scaledCopy(src, maxSide) {
    const s = Math.min(1, maxSide / Math.max(src.width, src.height));
    const c = makeCanvas(src.width * s, src.height * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return { canvas: c, scale: c.width / src.width };
  }

  /* ---------------- Narzędzia obrazu ---------------- */
  function integralImage(gray, w, h) {
    const W = w + 1;
    const ii = new Float64Array(W * (h + 1));
    for (let y = 1; y <= h; y++) {
      let row = 0;
      const o = (y - 1) * w;
      for (let x = 1; x <= w; x++) {
        row += gray[o + x - 1];
        ii[y * W + x] = ii[(y - 1) * W + x] + row;
      }
    }
    return ii;
  }

  function boxBlur(gray, w, h, r) {
    const ii = integralImage(gray, w, h);
    const W = w + 1;
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = ii[y1 * W + x1] - ii[y0 * W + x1] - ii[y1 * W + x0] + ii[y0 * W + x0];
        out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
      }
    }
    return out;
  }

  function otsu(values) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < values.length; i++) hist[Math.max(0, Math.min(255, values[i] | 0))]++;
    const total = values.length;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, thr = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  }

  /* ---------------- Geometria ---------------- */
  function convexHull(points) {
    const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    if (pts.length < 3) return pts;
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }

  function triArea(a, b, c) {
    return Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
  }

  // Największy czworokąt wpisany w wielokąt wypukły (brute force na zredukowanym zbiorze)
  function maxAreaQuad(hull) {
    let pts = hull;
    if (pts.length > 90) {
      const step = pts.length / 90;
      const red = [];
      for (let i = 0; i < 90; i++) red.push(pts[Math.floor(i * step)]);
      pts = red;
    }
    const n = pts.length;
    if (n < 4) return null;
    let best = -1, bestQ = null;
    for (let i = 0; i < n; i++) {
      for (let k = i + 2; k < n; k++) {
        if (i === 0 && k === n - 1) continue;
        let bj = -1, ba = -1;
        for (let j = i + 1; j < k; j++) {
          const a = triArea(pts[i], pts[j], pts[k]);
          if (a > ba) { ba = a; bj = j; }
        }
        let bl = -1, bb = -1;
        for (let l = k + 1; l < n + i; l++) {
          const p = pts[l % n];
          const a = triArea(pts[i], pts[k], p);
          if (a > bb) { bb = a; bl = l % n; }
        }
        if (bj < 0 || bl < 0) continue;
        const area = ba + bb;
        if (area > best) { best = area; bestQ = [pts[i], pts[bj], pts[k], pts[bl]]; }
      }
    }
    return bestQ;
  }

  // Sortuje narożniki: lewy-górny, prawy-górny, prawy-dolny, lewy-dolny
  function orderQuad(q) {
    const cx = q.reduce((s, p) => s + p.x, 0) / 4;
    const cy = q.reduce((s, p) => s + p.y, 0) / 4;
    const sorted = q.slice().sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    // po atan2 kolejność: od lewej (−π) zgodnie z ruchem wskazówek (oś y w dół)
    let tl = 0, min = Infinity;
    sorted.forEach((p, i) => { if (p.x + p.y < min) { min = p.x + p.y; tl = i; } });
    const res = [];
    for (let i = 0; i < 4; i++) res.push(sorted[(tl + i) % 4]);
    return res.map((p) => ({ x: p.x, y: p.y }));
  }

  function defaultQuad(w, h, inset = 0.04) {
    const dx = w * inset, dy = h * inset;
    return [{ x: dx, y: dy }, { x: w - dx, y: dy }, { x: w - dx, y: h - dy }, { x: dx, y: h - dy }];
  }

  function polygonArea(q) {
    let a = 0;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], n = q[(i + 1) % q.length];
      a += p.x * n.y - n.x * p.y;
    }
    return Math.abs(a) / 2;
  }

  /* ---------------- Wykrywanie paragonu ---------------- */
  function detectDocument(srcCanvas) {
    try {
      const { canvas: small, scale } = scaledCopy(srcCanvas, 360);
      const w = small.width, h = small.height;
      const data = small.getContext('2d').getImageData(0, 0, w, h).data;

      // „Biel” = minimum z kanałów RGB: papier jest jasny i mało nasycony,
      // więc odcina się od drewnianych/kolorowych blatów lepiej niż sama jasność.
      const white = new Float32Array(w * h);
      for (let i = 0, p = 0; i < white.length; i++, p += 4) {
        white[i] = Math.min(data[p], data[p + 1], data[p + 2]);
      }
      const blurred = boxBlur(white, w, h, 2);
      const thr = otsu(blurred);

      // Kontrast między tłem a papierem musi być sensowny
      let hi = 0, lo = 0, nHi = 0, nLo = 0;
      for (let i = 0; i < blurred.length; i++) {
        if (blurred[i] > thr) { hi += blurred[i]; nHi++; } else { lo += blurred[i]; nLo++; }
      }
      if (!nHi || !nLo || (hi / nHi - lo / nLo) < 25) return null;

      const mask = new Uint8Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = blurred[i] > thr ? 1 : 0;

      // Zamknięcie morfologiczne (łata dziury po tekście na krawędziach)
      const closed = erode(dilate(mask, w, h, 2), w, h, 2);

      // Największa spójna składowa
      const labels = new Int32Array(w * h);
      const stack = new Int32Array(w * h);
      let bestLabel = 0, bestSize = 0, label = 0;
      for (let i = 0; i < closed.length; i++) {
        if (!closed[i] || labels[i]) continue;
        label++;
        let sp = 0, size = 0;
        stack[sp++] = i; labels[i] = label;
        while (sp) {
          const idx = stack[--sp]; size++;
          const x = idx % w, y = (idx / w) | 0;
          if (x > 0 && closed[idx - 1] && !labels[idx - 1]) { labels[idx - 1] = label; stack[sp++] = idx - 1; }
          if (x < w - 1 && closed[idx + 1] && !labels[idx + 1]) { labels[idx + 1] = label; stack[sp++] = idx + 1; }
          if (y > 0 && closed[idx - w] && !labels[idx - w]) { labels[idx - w] = label; stack[sp++] = idx - w; }
          if (y < h - 1 && closed[idx + w] && !labels[idx + w]) { labels[idx + w] = label; stack[sp++] = idx + w; }
        }
        if (size > bestSize) { bestSize = size; bestLabel = label; }
      }
      const frac = bestSize / (w * h);
      if (frac < 0.03 || frac > 0.97) return null;

      // Punkty brzegowe składowej -> otoczka wypukła -> największy czworokąt
      const boundary = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (labels[i] !== bestLabel) continue;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
              labels[i - 1] !== bestLabel || labels[i + 1] !== bestLabel ||
              labels[i - w] !== bestLabel || labels[i + w] !== bestLabel) {
            boundary.push({ x: x + 0.5, y: y + 0.5 });
          }
        }
      }
      const hull = convexHull(boundary);
      const quad = maxAreaQuad(hull);
      if (!quad) return null;
      const ordered = orderQuad(quad);
      // czworokąt powinien pokrywać większość składowej (inaczej kształt jest dziwny)
      if (polygonArea(ordered) < bestSize * 0.6) return null;
      return ordered.map((p) => ({
        x: Math.max(0, Math.min(srcCanvas.width, p.x / scale)),
        y: Math.max(0, Math.min(srcCanvas.height, p.y / scale)),
      }));
    } catch (e) {
      console.warn('detectDocument', e);
      return null;
    }
  }

  function dilate(mask, w, h, r) {
    // separowalnie: poziomo, potem pionowo
    const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && !v; k++) v = mask[y * w + k];
        tmp[y * w + x] = v;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && !v; k++) v = tmp[k * w + x];
        out[y * w + x] = v;
      }
    }
    return out;
  }

  function erode(mask, w, h, r) {
    const inv = new Uint8Array(w * h);
    for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
    const d = dilate(inv, w, h, r);
    for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
    return d;
  }

  /* ---------------- Prostowanie perspektywy ---------------- */
  function solveLinear(A, b) {
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      [b[c], b[piv]] = [b[piv], b[c]];
      const d = A[c][c];
      if (Math.abs(d) < 1e-12) throw new Error('Zdegenerowany czworokąt');
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = A[r][c] / d;
        if (!f) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]);
  }

  // Homografia: punkt (u,v) w docelowym prostokącie -> (x,y) w źródle
  function homography(dst, src) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const { x: u, y: v } = dst[i];
      const { x, y } = src[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
    }
    return solveLinear(A, b);
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function warpPerspective(srcCanvas, quad) {
    const [tl, tr, br, bl] = quad;
    let W = Math.max(dist(tl, tr), dist(bl, br));
    let H = Math.max(dist(tl, bl), dist(tr, br));
    const s = Math.min(1, MAX_OUT_WIDTH / W, MAX_OUT_HEIGHT / H);
    W = Math.max(50, Math.round(W * s));
    H = Math.max(50, Math.round(H * s));

    const hm = homography(
      [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }],
      [tl, tr, br, bl]
    );
    const sw = srcCanvas.width, sh = srcCanvas.height;
    const src = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data;
    const out = makeCanvas(W, H);
    const octx = out.getContext('2d');
    const od = octx.createImageData(W, H);
    const o = od.data;
    const [h0, h1, h2, h3, h4, h5, h6, h7] = hm;
    let p = 0;
    for (let v = 0; v < H; v++) {
      const vv = v + 0.5;
      for (let u = 0; u < W; u++) {
        const uu = u + 0.5;
        const den = h6 * uu + h7 * vv + 1;
        let x = (h0 * uu + h1 * vv + h2) / den - 0.5;
        let y = (h3 * uu + h4 * vv + h5) / den - 0.5;
        if (x < 0) x = 0; else if (x > sw - 1.001) x = sw - 1.001;
        if (y < 0) y = 0; else if (y > sh - 1.001) y = sh - 1.001;
        const x0 = x | 0, y0 = y | 0;
        const fx = x - x0, fy = y - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        o[p] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
        o[p + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
        o[p + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
        o[p + 3] = 255;
        p += 4;
      }
    }
    octx.putImageData(od, 0, 0);
    return out;
  }

  /* ---------------- Filtry skanu ---------------- */
  // Szacuje jasność „papieru” w każdym miejscu (usuwa cienie i nierówne światło)
  function estimateBackground(lum, w, h) {
    const B = 8;
    const sw = Math.ceil(w / B), sh = Math.ceil(h / B);
    const small = new Float32Array(sw * sh);
    for (let by = 0; by < sh; by++) {
      for (let bx = 0; bx < sw; bx++) {
        let m = 0;
        const y1 = Math.min(h, (by + 1) * B), x1 = Math.min(w, (bx + 1) * B);
        for (let y = by * B; y < y1; y++) for (let x = bx * B; x < x1; x++) { const v = lum[y * w + x]; if (v > m) m = v; }
        small[by * sw + bx] = m;
      }
    }
    // maks. w sąsiedztwie (usuwa resztki tekstu), potem rozmycie
    const mx = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      let m = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < sh && xx >= 0 && xx < sw) { const v = small[yy * sw + xx]; if (v > m) m = v; }
      }
      mx[y * sw + x] = m;
    }
    const bl = boxBlur(mx, sw, sh, 3);
    return { bl, sw, sh, B };
  }

  function sampleBg(bg, x, y) {
    const { bl, sw, sh, B } = bg;
    let fx = x / B - 0.5, fy = y / B - 0.5;
    if (fx < 0) fx = 0; if (fy < 0) fy = 0;
    if (fx > sw - 1) fx = sw - 1; if (fy > sh - 1) fy = sh - 1;
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
    const ax = fx - x0, ay = fy - y0;
    return bl[y0 * sw + x0] * (1 - ax) * (1 - ay) + bl[y0 * sw + x1] * ax * (1 - ay) +
           bl[y1 * sw + x0] * (1 - ax) * ay + bl[y1 * sw + x1] * ax * ay;
  }

  function applyFilter(srcCanvas, mode) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const out = makeCanvas(w, h);
    const octx = out.getContext('2d');
    octx.drawImage(srcCanvas, 0, 0);
    if (mode === 'original') return out;

    const img = octx.getImageData(0, 0, w, h);
    const d = img.data;
    const n = w * h;
    const lum = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) lum[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
    const bg = estimateBackground(lum, w, h);

    // znormalizowana luminancja (papier ≈ 255)
    const norm = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const b = Math.max(40, sampleBg(bg, x, y));
        norm[i] = Math.min(255, (lum[i] / b) * 255);
      }
    }

    if (mode === 'enhanced') {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x, p = i * 4;
          const f = 255 / Math.max(40, sampleBg(bg, x, y));
          for (let c = 0; c < 3; c++) {
            let v = d[p + c] * f;
            v = (v - 30) * 1.18;            // kontrast + punkt czerni
            d[p + c] = v < 0 ? 0 : v > 255 ? 255 : v;
          }
        }
      }
    } else if (mode === 'gray') {
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        let v = norm[i];
        v = 255 * Math.pow(Math.max(0, (v - 25) / 230), 1.6); // przyciemnia tekst, wybiela tło
        v = v > 255 ? 255 : v;
        d[p] = d[p + 1] = d[p + 2] = v;
      }
    } else if (mode === 'bw') {
      const mean = boxBlur(norm, w, h, Math.max(8, Math.round(w / 60)));
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const v = norm[i];
        const black = v < mean[i] - 10 || v < 120;
        const val = black && v < 235 ? 0 : 255;
        d[p] = d[p + 1] = d[p + 2] = val;
      }
    }
    octx.putImageData(img, 0, 0);
    return out;
  }

  function canvasToJpeg(canvas, quality = 0.85) {
    return canvas.toDataURL('image/jpeg', quality);
  }

  function makeThumb(canvas, maxW = 240) {
    // miniaturka o szerokości maxW (wysokość ograniczona, by długie paragony nie ważyły dużo)
    const s = Math.min(1, maxW / canvas.width, (maxW * 3) / canvas.height);
    const c = makeCanvas(canvas.width * s, canvas.height * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  }

  window.Scanner = {
    loadImageFile, loadImageDataUrl, rotateCanvas90, scaledCopy, makeCanvas,
    detectDocument, defaultQuad, orderQuad, warpPerspective, applyFilter,
    canvasToJpeg, makeThumb,
  };
})();
