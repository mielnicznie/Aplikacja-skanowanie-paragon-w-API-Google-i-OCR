/* =====================================================================
 * DEMO: generuje „zdjęcie” paragonu leżącego krzywo na blacie,
 * żeby przetestować cały proces: wykrycie krawędzi → skan → odczyt.
 * ===================================================================== */
(function () {
  'use strict';

  const DEMOS = [
    {
      header: ['JERONIMO MARTINS POLSKA S.A.', 'BIEDRONKA NR 1234', 'ul. Grunwaldzka 142, 80-264 Gdańsk', 'NIP 779-10-11-327'],
      items: [
        ['Kawa ziarnista Lavazza 1kg', 1, 64.99, 'A'], ['Mleko UHT 3,2% 1L', 4, 3.99, 'C'], ['Filet z kurczaka', 1, 24.50, 'C'],
        ['Kapsułki do zmywarki Finish', 1, 39.99, 'A'], ['Woda mineralna 1,5L', 6, 2.25, 'A'], ['Czekolada gorzka 70%', 1, 7.49, 'A'],
      ],
      discount: { after: 0, value: 10.00 },
    },
    {
      header: ['ORLEN S.A.', 'Stacja Paliw nr 512', 'al. Zwycięstwa 22, 80-219 Gdańsk', 'NIP 774-00-01-454'],
      items: [['Pb95 EFECTA', 42.5, 6.20, 'A'], ['Płyn do spryskiwaczy 4L', 1, 28.99, 'A'], ['Hot-dog Classic', 1, 9.99, 'B'], ['Kawa Latte duża', 1, 12.99, 'B']],
    },
  ];
  let idx = 0;
  const fmt = (n) => n.toFixed(2).replace('.', ',');

  function drawReceipt(demo, dateStr) {
    const W = 560;
    const lineH = 34;
    const rows = demo.items.length * 2 + (demo.discount ? 1 : 0);
    const H = 300 + demo.header.length * lineH + rows * lineH + 240;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FBFAF6'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1a1a1a';
    ctx.textBaseline = 'alphabetic';
    let y = 60;
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px "Courier New", monospace';
    demo.header.forEach((h, i) => { ctx.font = (i < 2 ? 'bold 25px' : '21px') + ' "Courier New", monospace'; ctx.fillText(h, W / 2, y); y += lineH; });
    ctx.font = '21px "Courier New", monospace';
    ctx.fillText(`${dateStr}  14:32   nr wydr. 48213`, W / 2, y); y += lineH + 6;
    ctx.font = 'bold 24px "Courier New", monospace';
    ctx.fillText('PARAGON FISKALNY', W / 2, y); y += lineH;
    ctx.fillRect(30, y - 18, W - 60, 2); y += 18;
    ctx.font = '21px "Courier New", monospace';
    let sum = 0;
    demo.items.forEach(([name, qty, unit, ptu], i) => {
      const val = Math.round(qty * unit * 100) / 100;
      sum += val;
      ctx.textAlign = 'left'; ctx.fillText(name, 30, y); y += lineH;
      ctx.textAlign = 'right';
      ctx.fillText(`${String(qty).replace('.', ',')} x${fmt(unit)}   ${fmt(val)} ${ptu}`, W - 30, y); y += lineH;
      if (demo.discount && demo.discount.after === i) {
        ctx.textAlign = 'left'; ctx.fillText('Rabat', 30, y);
        ctx.textAlign = 'right'; ctx.fillText(`-${fmt(demo.discount.value)} ${ptu}`, W - 30, y); y += lineH;
        sum -= demo.discount.value;
      }
    });
    ctx.fillRect(30, y - 18, W - 60, 2); y += 16;
    ctx.textAlign = 'left'; ctx.fillText('SPRZEDAŻ OPODATKOWANA A', 30, y); y += lineH;
    ctx.font = 'bold 30px "Courier New", monospace';
    ctx.fillText('SUMA PLN', 30, y + 8);
    ctx.textAlign = 'right'; ctx.fillText(fmt(sum), W - 30, y + 8); y += lineH + 26;
    ctx.font = '21px "Courier New", monospace';
    ctx.textAlign = 'left'; ctx.fillText('Karta płatnicza', 30, y); ctx.textAlign = 'right'; ctx.fillText(fmt(sum), W - 30, y); y += lineH + 10;
    for (let x = 90; x < W - 90; x += 5) ctx.fillRect(x, y, (x * 7) % 3 === 0 ? 3 : 1.5, 46);
    return c;
  }

  function makePhoto() {
    const demo = DEMOS[idx++ % DEMOS.length];
    const d = new Date();
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const rc = drawReceipt(demo, dateStr);
    const PW = 1500, PH = Math.round(rc.height * 1.25 + 300);
    const c = document.createElement('canvas');
    c.width = PW; c.height = PH;
    const ctx = c.getContext('2d');
    // blat: ciemne drewno
    const g = ctx.createLinearGradient(0, 0, PW, PH);
    g.addColorStop(0, '#5b3b25'); g.addColorStop(1, '#3a2416');
    ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 70; i++) { ctx.fillStyle = i % 2 ? '#000' : '#8a5a3a'; ctx.fillRect(0, (i * PH) / 70 + Math.sin(i) * 6, PW, 4 + (i % 4)); }
    ctx.globalAlpha = 1;
    // paragon: obrót + cień + lekki cień światła
    ctx.save();
    ctx.translate(PW / 2, PH / 2);
    ctx.rotate(-6 * Math.PI / 180);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetX = 10; ctx.shadowOffsetY = 14;
    const s = 1.15;
    ctx.drawImage(rc, (-rc.width * s) / 2, (-rc.height * s) / 2, rc.width * s, rc.height * s);
    ctx.restore();
    const sh = ctx.createLinearGradient(0, 0, PW, 0);
    sh.addColorStop(0, 'rgba(0,0,0,0.25)'); sh.addColorStop(0.5, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.1)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, PW, PH);
    return c;
  }

  window.Demo = { makePhoto };
})();
