// דמות מונפשת להדגמת תרגילים. זוויות במעלות: 0 = למטה, חיובי = קדימה (ימינה).
(function () {
  const R = Math.PI / 180, SW = p => ({ ...p, L: p.R, R: p.L, a: p.b, b: p.a });
  const st = { t: 0, L: [0, 0], R: [0, 0], a: [0, 8], b: [0, 8] };
  const run1 = { t: 8, L: [48, -12], R: [-24, -62], a: [-45, 50], b: [30, 120] }, run2 = { t: 8, L: [8, -6], R: [4, -100], a: [-10, 85], b: [-5, 90] };
  const kn = { t: 2, L: [92, 0], R: [0, 0], a: [-40, 50], b: [40, 125] }, kn0 = { t: 2, L: [40, -45], R: [4, -6], a: [-5, 85], b: [-5, 85] };
  const kc = { t: 5, L: [8, -150], R: [0, 0], a: [-30, 60], b: [25, 110] }, kc0 = { t: 5, L: [6, -45], R: [4, -8], a: [0, 85], b: [0, 85] };
  const M = {
    run: { f: [run1, run2, SW(run1), SW(run2)], ms: 190 }, knees: { f: [kn, kn0, SW(kn), SW(kn0)], ms: 210 }, kicks: { f: [kc, kc0, SW(kc), SW(kc0)], ms: 190 },
    squat: { f: [st, { t: 38, L: [84, -22], R: [84, -22], a: [80, 85], b: [80, 85] }], ms: 1100, pin: 1 },
    lunge: { f: [{ t: 2, L: [28, -4], R: [-26, -34, 40], a: [0, 60], b: [0, 60] }, { t: 2, L: [84, 0], R: [-4, -84, 5], a: [0, 60], b: [0, 60] }], ms: 1100, pin: 1 },
    bridge: { f: [{ t: -90, L: [155, 25, 90], R: [155, 25, 90], a: [90, 90], b: [90, 90] }, { t: -124, L: [103, -4, 90], R: [103, -4, 90], a: [90, 90], b: [90, 90] }], ms: 1000, pin: 1 },
    calf: { f: [{ ...st, L: [0, 0, 90], R: [0, 0, 90] }, { ...st, L: [0, 0, 35], R: [0, 0, 35] }], ms: 900, pin: 1 },
    plank: { f: [{ t: 80, L: [-80, -80, 10], R: [-80, -80, 10], a: [0, 90], b: [0, 90] }, { t: 81, L: [-81, -81, 10], R: [-81, -81, 10], a: [0, 90], b: [0, 90] }], ms: 1600 }
  };
  const mix = (a, b, k) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * k) : a + (b - a) * k;
  const leg = l => l.length > 2 ? l : [...l, l[1] + 90];
  function joints(p) {
    const v = (o, a, n) => [o[0] + Math.sin(a * R) * n, o[1] + Math.cos(a * R) * n], hip = [0, 0], sh = v(hip, 180 - p.t, 34), hd = v(sh, 180 - p.t, 15);
    const lg = l => { const k = v(hip, l[0], 27), f = v(k, l[1], 27); return [hip, k, f, v(f, l[2], 8)]; }, ar = a => { const e = v(sh, a[0], 17); return [sh, e, v(e, a[1], 17)]; };
    return { hd, body: [hip, sh], L: lg(leg(p.L)), R: lg(leg(p.R)), a: ar(p.a), b: ar(p.b) };
  }
  const html = id => `<svg class="fig" data-move="${id}" viewBox="-6 -14 132 132" role="img" aria-label="הדגמה מונפשת"><line x1="8" x2="112" y1="111" y2="111"/><path class="far"/><path class="far"/><path/><path/><path/><circle r="8"/></svg>`;
  function draw(svg, time) {
    const m = M[svg.dataset.move], q = time / m.ms, i = Math.floor(q) % m.f.length, n = m.f[(i + 1) % m.f.length], c = m.f[i], e = q % 1, k = e * e * (3 - 2 * e);
    const p = { t: mix(c.t, n.t, k), L: mix(leg(c.L), leg(n.L), k), R: mix(leg(c.R), leg(n.R), k), a: mix(c.a, n.a, k), b: mix(c.b, n.b, k) }, j = joints(p);
    const all = [[0, j.hd[1] + 6], ...j.L, ...j.R, ...j.a, ...j.b, ...j.body], dy = 108 - Math.max(...all.map(x => x[1]));
    // בתרגילי כוח הרגל הקדמית נשארת במקום; בריצה הגוף במרכז
    const j0 = joints({ ...m.f[0], L: leg(m.f[0].L), R: leg(m.f[0].R) }), xs = Object.values({ ...j0, hd: [j0.hd] }).flat().map(x => x[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const dx = m.pin ? 60 - mid + j0.L[3][0] - j.L[3][0] : 60 - mid * (svg.dataset.move === 'plank' ? 1 : 0);
    const d = a => 'M' + a.map(x => `${(x[0] + dx).toFixed(1)} ${(x[1] + dy).toFixed(1)}`).join('L'), ps = svg.querySelectorAll('path');
    [j.R, j.b, j.body, j.L, j.a].forEach((a, x) => ps[x].setAttribute('d', d(a)));
    const h = svg.querySelector('circle'); h.setAttribute('cx', j.hd[0] + dx); h.setAttribute('cy', j.hd[1] + dy);
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  (function loop(t) { document.querySelectorAll('.fig').forEach(s => { const r = s.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) draw(s, still.matches ? 0 : t); }); requestAnimationFrame(loop); })(0);
  window.BR_FIG = html;
})();
