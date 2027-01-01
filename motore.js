/* Foto -> sagoma in misura: motore di calcolo (nessuna dipendenza dalla pagina, si prova anche con node).
   Coordinate: foto = pixel con il centro del pixel i in i; foglio = mm, x a destra, y in basso;
   modello = mm, y in alto. Contorni pieni in senso antiorario, fori in senso orario. */
(function (root) {
'use strict';
const FOGLI = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [215.9, 279.4] };
const BORDO = 3; // mm lungo i bordi del foglio che non si guardano

// ---------- algebra ----------
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; if (k) for (let q = c; q <= n; q++) M[r][q] -= k * M[c][q]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function homography(src, dst) { // porta src[i] in dst[i]
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
  const h = solve(A, b); return h && [...h, 1];
}
const apply = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
function inside(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j];
  if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function segDist(a, b, x, y) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; let t = l ? ((x - a[0]) * dx + (y - a[1]) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); }
function loopDist(p, x, y) { let m = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) m = Math.min(m, segDist(p[j], p[i], x, y)); return m; }
function bbox(loops) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const l of loops) for (const [x, y] of l) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; }

// ---------- foglio ----------
function hull(pts) { pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = P => { const h = []; for (const p of P) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half([...pts].reverse())]; }
function bestQuad(h) { // quadrilatero di area massima dentro l'inviluppo
  if (h.length > 60) { const k = h.length / 60; h = Array.from({ length: 60 }, (_, i) => h[Math.floor(i * k)]); }
  const n = h.length; if (n < 4) return null; let best = 0, q = null; const tr = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { let a = 0, pa, b = 0, pb;
    for (let k = i + 1; k < j; k++) { const t = tr(h[i], h[j], h[k]); if (t > a) { a = t; pa = h[k]; } }
    for (let k = j + 1; k < n + i; k++) { const t = tr(h[i], h[j], h[k % n]); if (t > b) { b = t; pb = h[k % n]; } }
    if (a && b && a + b > best) { best = a + b; q = [h[i], pa, h[j], pb]; } }
  return q; }
function order(q) { // alto-sinistra, alto-destra, basso-destra, basso-sinistra
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const o = [...q].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let k = 0, m = Infinity; o.forEach((p, i) => { const s = (p[0] - cx) + (p[1] - cy); if (s < m) { m = s; k = i; } }); return [0, 1, 2, 3].map(i => o[(k + i) % 4]); }
function shrink(img, max) { const k = Math.max(1, Math.ceil(Math.max(img.w, img.h) / max)), w = Math.floor(img.w / k), h = Math.floor(img.h / k), g = new Float32Array(w * h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const o = ((y * k + v) * img.w + x * k + u) * 4; s += Math.min(d[o], d[o + 1], d[o + 2]); } g[y * w + x] = s / (k * k); }
  return { g, w, h, k }; }
function findSheet(img) {
  const S = shrink(img, 520), { g, w, h, k } = S, sorted = Float32Array.from(g).sort(), lo = sorted[Math.floor(w * h * .02)], hi = sorted[Math.floor(w * h * .98)];
  let best = null;
  for (let t = .25; t < .93; t += .06) { const thr = lo + (hi - lo) * t, lab = new Uint8Array(w * h), st = new Int32Array(w * h);
    for (let s0 = 0; s0 < w * h; s0++) { if (lab[s0] || g[s0] < thr) continue; let n = 0, sp = 0; st[sp++] = s0; lab[s0] = 1; const edge = []; let rim = 0;
      while (sp) { const i = st[--sp], x = i % w, y = (i - x) / w; n++; let e = false;
        const go = j => { if (g[j] < thr) e = true; else if (!lab[j]) { lab[j] = 1; st[sp++] = j; } };
        if (x) go(i - 1); else { e = true; rim++; } if (x < w - 1) go(i + 1); else { e = true; rim++; } if (y) go(i - w); else { e = true; rim++; } if (y < h - 1) go(i + w); else { e = true; rim++; }
        if (e) edge.push([x, y]); }
      if (n < w * h * .06) continue; const H = hull(edge), q = bestQuad(H); if (!q) continue; const qa = Math.abs(area(q)), ha = Math.abs(area(H)), L = q.map((p, i) => dist(p, q[(i + 1) % 4]));
      const r = Math.max(L[0], L[2]) / Math.max(L[1], L[3]), asp = r > 1 ? r : 1 / r;
      const score = (qa / ha) ** 3 * Math.min(1, n / qa + .25) * (1 - Math.min(.8, rim / (w + h))) * (asp > 2.6 ? .4 : 1);
      if (!best || score > best.score) best = { score, q }; } }
  if (!best || best.score < .6) return null;
  return refine(img, order(best.q.map(p => [(p[0] + .5) * k - .5, (p[1] + .5) * k - .5]))); }
const lumAt = (img, x, y) => { const W = img.w, H = img.h, d = img.data; if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return NaN; const i = Math.min(W - 2, x | 0), j = Math.min(H - 2, y | 0), fx = x - i, fy = y - j, o = (j * W + i) * 4;
  const v = o => d[o] * .3 + d[o + 1] * .59 + d[o + 2] * .11; return (v(o) * (1 - fx) + v(o + 4) * fx) * (1 - fy) + (v(o + W * 4) * (1 - fx) + v(o + W * 4 + 4) * fx) * fy; };
function fitLine(P) { // minimi quadrati con pesi che scartano i punti fuori posto
  let W = P.map(() => 1), L; for (let it = 0; it < 12; it++) { let s = 0, mx = 0, my = 0, xx = 0, xy = 0, yy = 0; P.forEach((p, i) => { s += W[i]; mx += W[i] * p[0]; my += W[i] * p[1]; }); mx /= s; my /= s;
    P.forEach((p, i) => { const a = p[0] - mx, b = p[1] - my; xx += W[i] * a * a; xy += W[i] * a * b; yy += W[i] * b * b; }); const t = .5 * Math.atan2(2 * xy, xx - yy); L = { x: mx, y: my, dx: Math.cos(t), dy: Math.sin(t) };
    const r = P.map(p => Math.abs((p[0] - mx) * L.dy - (p[1] - my) * L.dx)), sc = Math.max(.3, [...r].sort((a, b) => a - b)[r.length >> 1] * 2.5); W = r.map(v => v < sc * 2 ? 1 / (1 + (v / sc) ** 2) : 1e-6); }
  return L; }
function cross(a, b) { const d = a.dx * b.dy - a.dy * b.dx; if (Math.abs(d) < 1e-6) return null; const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / d; return [a.x + t * a.dx, a.y + t * a.dy]; }
function refine(img, q) { // bordi del foglio con precisione inferiore al pixel
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4, lines = [], R = Math.max(5, Math.round(Math.max(img.w, img.h) * .009));
  for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4], l = dist(a, b); let nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; if ((a[0] - cx) * nx + (a[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const P = []; for (let s = 0; s < 160; s++) { const t = .04 + .92 * s / 159, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, v = [];
      for (let r = -R; r <= R; r += .5) { let m = 0; for (const z of [-1, 0, 1]) m += lumAt(img, x + nx * r + (b[0] - a[0]) / l * z, y + ny * r + (b[1] - a[1]) / l * z); v.push(m / 3); }
      let bi = -1, bg = 6; for (let i = 3; i < v.length - 3; i++) { const g = (v[i - 1] + v[i - 2] + v[i - 3] - v[i + 1] - v[i + 2] - v[i + 3]) / 3; if (g > bg) { bg = g; bi = i; } }
      if (bi < 0) continue; const G = i => (v[i - 1] + v[i - 2] + v[i - 3] - v[i + 1] - v[i + 2] - v[i + 3]) / 3; let f = 0;
      if (bi > 3 && bi < v.length - 4) { const g0 = G(bi - 1), g1 = G(bi), g2 = G(bi + 1), d = g0 - 2 * g1 + g2; if (d < 0) f = Math.max(-1, Math.min(1, .5 * (g0 - g2) / d)); }
      const r = -R + (bi + f) * .5; P.push([x + nx * r, y + ny * r]); }
    lines.push(P.length > 40 ? fitLine(P) : { x: a[0], y: a[1], dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l }); }
  return q.map((p, i) => { const c = cross(lines[(i + 3) % 4], lines[i]); return c && dist(c, p) < R * 3 ? c : p; }); }
function aspect(q, W, H) { // larghezza/altezza reale del foglio, dalla prospettiva (Zhang, "Whiteboard scanning")
  const [m1, m2, m4, m3] = q.map(p => [p[0] - W / 2, p[1] - H / 2, 1]), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k2 = dt(cr(m1, m4), m3) / dt(cr(m2, m4), m3), k3 = dt(cr(m1, m4), m2) / dt(cr(m3, m4), m2), n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]), F = Math.max(W, H), flat = (dist(q[0], q[1]) + dist(q[3], q[2])) / (dist(q[0], q[3]) + dist(q[1], q[2]));
  if (!(f2 > (.4 * F) ** 2 && f2 < (4 * F) ** 2)) return flat; return Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2)); }
function sheetSize(q, W, H, fmt) { const [a, b] = FOGLI[fmt] || FOGLI.A4; return aspect(q, W, H) > 1 ? [b, a] : [a, b]; }

// ---------- foto raddrizzata e oggetto ----------
function rectify(img, q, size) {
  const ppm = Math.min(8, Math.sqrt(4.2e6 / (size[0] * size[1]))), w = Math.round(size[0] * ppm), h = Math.round(size[1] * ppm), [A, B] = size, H = homography([[0, 0], [A, 0], [A, B], [0, B]], q);
  if (!H) return null; const out = new Uint8ClampedArray(w * h * 4), d = img.data, W = img.w, HH = img.h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [u, v] = apply(H, (x + .5) / ppm, (y + .5) / ppm), o = (y * w + x) * 4; out[o + 3] = 255; if (u < 0 || v < 0 || u > W - 1 || v > HH - 1) { out[o] = out[o + 1] = out[o + 2] = 255; continue; }
    const i = Math.min(W - 2, u | 0), j = Math.min(HH - 2, v | 0), fx = u - i, fy = v - j, s = (j * W + i) * 4, t = s + W * 4, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
    for (let k = 0; k < 3; k++) out[o + k] = d[s + k] * a + d[s + 4 + k] * b + d[t + k] * c + d[t + 4 + k] * e; }
  return { data: out, w, h, ppm, size }; }
function blur(src, w, h, r) { if (r < 1) return src; let a = Float32Array.from(src), b = new Float32Array(w * h); for (let p = 0; p < 2; p++) {
  for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } } } return a; }
function darkness(R) { // quanto ogni punto e piu scuro della carta li attorno (0 = carta, 1 = nero): toglie le ombre larghe
  const { data: d, w, h, ppm } = R, c = Math.round(6 * ppm), gw = Math.ceil(w / c), gh = Math.ceil(h / c), pap = [];
  for (let k = 0; k < 3; k++) { const G = new Float64Array(gw * gh), hist = new Uint32Array(256);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { hist.fill(0); let n = 0; for (let y = j * c; y < Math.min(h, j * c + c); y += 2) for (let x = i * c; x < Math.min(w, i * c + c); x += 2) { hist[d[(y * w + x) * 4 + k]]++; n++; } let s = 0, v = 255; for (; v > 0; v--) { s += hist[v]; if (s > n * .35) break; } G[j * gw + i] = Math.max(1, v); }
    // superficie quadratica robusta: quella della carta, non quella dell'oggetto
    const base = (i, j) => { const x = i / gw - .5, y = j / gh - .5; return [1, x, y, x * x, x * y, y * y]; }, W = new Float64Array(gw * gh).fill(1), srt = Float64Array.from(G).sort(), top = srt[Math.floor(srt.length * .8)]; for (let i = 0; i < G.length; i++) if (G[i] < top * .6) W[i] = .02;
    let C = [top, 0, 0, 0, 0, 0]; const ev = i => { const b = base(i % gw, Math.floor(i / gw)); return b.reduce((s, v, q) => s + v * C[q], 0); };
    for (let it = 0; it < 10; it++) { const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), B = new Array(6).fill(0); for (let i = 0; i < G.length; i++) { const b = base(i % gw, Math.floor(i / gw)); for (let p = 0; p < 6; p++) { B[p] += W[i] * b[p] * G[i]; for (let q = 0; q < 6; q++) A[p][q] += W[i] * b[p] * b[q]; } } C = solve(A, B) || C; for (let i = 0; i < G.length; i++) { const r = G[i] / Math.max(1, ev(i)) - 1; W[i] = r < 0 ? 1 / (1 + (r / .03) ** 2) ** 2 : 1 / (1 + (r / .1) ** 2); } }
    const ok = new Uint8Array(G.length); for (let i = 0; i < G.length; i++) { const e = Math.max(1, ev(i)); ok[i] = G[i] > e * .88 ? 1 : 0; if (!ok[i]) G[i] = e; }
    for (let it = 0; it < 60; it++) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const o = j * gw + i; if (ok[o]) continue; let s = 0, n = 0; if (i) { s += G[o - 1]; n++; } if (i < gw - 1) { s += G[o + 1]; n++; } if (j) { s += G[o - gw]; n++; } if (j < gh - 1) { s += G[o + gw]; n++; } G[o] = s / n; }
    pap.push(G); }
  const D = new Float32Array(w * h), m = Math.ceil(BORDO * ppm);
  for (let y = m; y < h - m; y++) { const gy = Math.min(gh - 1, Math.max(0, (y + .5) / c - .5)), j = Math.min(gh - 2, gy | 0), fy = gy - j; for (let x = m; x < w - m; x++) { const gx = Math.min(gw - 1, Math.max(0, (x + .5) / c - .5)), i = Math.min(gw - 2, gx | 0), fx = gx - i, g = j * gw + i, o = (y * w + x) * 4; let v = 1;
    for (let k = 0; k < 3; k++) { const G = pap[k], p = (G[g] * (1 - fx) + G[g + 1] * fx) * (1 - fy) + (G[g + gw] * (1 - fx) + G[g + gw + 1] * fx) * fy, r = d[o + k] / p; if (r < v) v = r; } D[y * w + x] = 1 - v; } }
  return D; }
function autoThreshold(D) { const n = 200, H = new Float64Array(n); let N = 0; for (let i = 0; i < D.length; i += 3) { H[Math.min(n - 1, Math.floor(D[i] * n))]++; N++; } let S = 0; for (let i = 0; i < n; i++) S += i * H[i];
  let b = 0, sb = 0, best = -1, t = 60; for (let i = 0; i < n; i++) { b += H[i]; sb += i * H[i]; if (!b || b === N) continue; const v = b * (N - b) * (sb / b - (S - sb) / (N - b)) ** 2; if (v > best) { best = v; t = i; } }
  let c = 0, s = 0; for (let i = t + 1; i < n; i++) c += H[i]; for (let i = t + 1; i < n; i++) { s += H[i]; if (s >= c / 2) { return Math.min(.6, Math.max(.1, i / n / 2)); } } return .3; }

// ---------- contorni ----------
function contours(f, w, h, iso) { // zone con f > iso; coordinate in celle; pieno a sinistra (y verso l'alto)
  const nx = new Map(), B = (i, j) => 2 * (j * w + i), L = (i, j) => 2 * (j * w + i) + 1;
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const o = j * w + i, a = f[o] > iso, b = f[o + 1] > iso, c = f[o + w + 1] > iso, d = f[o + w] > iso, k = a | b << 1 | c << 2 | d << 3; if (!k || k === 15) continue;
    const bo = B(i, j), to = B(i, j + 1), le = L(i, j), ri = L(i + 1, j), mid = (k === 5 || k === 10) && (f[o] + f[o + 1] + f[o + w] + f[o + w + 1]) / 4 > iso;
    switch (k) { case 1: nx.set(bo, le); break; case 2: nx.set(ri, bo); break; case 4: nx.set(to, ri); break; case 8: nx.set(le, to); break; case 3: nx.set(ri, le); break; case 6: nx.set(to, bo); break; case 12: nx.set(le, ri); break; case 9: nx.set(bo, to); break;
      case 7: nx.set(to, le); break; case 14: nx.set(le, bo); break; case 13: nx.set(bo, ri); break; case 11: nx.set(ri, to); break;
      case 5: if (mid) { nx.set(bo, ri); nx.set(to, le); } else { nx.set(bo, le); nx.set(to, ri); } break;
      case 10: if (mid) { nx.set(le, bo); nx.set(ri, to); } else { nx.set(ri, bo); nx.set(le, to); } } }
  const pt = e => { const o = e >> 1, i = o % w, j = (o - i) / w, v = e & 1, p = f[o], q = f[v ? o + w : o + 1]; let t = (iso - p) / (q - p); t = Math.min(.999, Math.max(.001, t)); return v ? [i, j + t] : [i + t, j]; };
  const out = []; while (nx.size) { const s = nx.keys().next().value, P = []; let e = s; while (nx.has(e)) { P.push(pt(e)); const n = nx.get(e); nx.delete(e); e = n; } if (P.length > 2 && e === s) out.push(P); } return out; }
function simplify(p, tol) { const n = p.length; if (n < 8) return p; let far = 0, m = 0; for (let i = 1; i < n; i++) { const d = dist(p[0], p[i]); if (d > m) { m = d; far = i; } }
  const dp = P => { const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]]; while (st.length) { const [a, b] = st.pop(); let m = tol, k = -1; for (let i = a + 1; i < b; i++) { const d = segDist(P[a], P[b], P[i][0], P[i][1]); if (d > m) { m = d; k = i; } } if (k >= 0) { keep[k] = 1; st.push([a, k], [k, b]); } } return P.filter((_, i) => keep[i]); };
  const A = dp(p.slice(0, far + 1)), C = dp([...p.slice(far), p[0]]); return clean([...A.slice(0, -1), ...C.slice(0, -1)]); }
function clean(p) { // toglie punti doppi o allineati: la triangolazione li salterebbe e la mesh resterebbe aperta
  let ch = true; while (ch && p.length > 3) { ch = false; const q = []; for (let i = 0; i < p.length; i++) { const a = q.length ? q[q.length - 1] : p[p.length - 1], b = p[i], c = p[(i + 1) % p.length]; if (dist(a, b) < 1e-4 || Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-7) { ch = true; continue; } q.push(b); } p = q; } return p; }
function outline(R, D, o) { // contorno dell'oggetto piu grande, in mm sul foglio (y in basso)
  const { w, h, ppm } = R, r = Math.round((o.smooth || 0) * ppm), F = blur(D, w, h, Math.max(1, r)), m = Math.ceil(BORDO * ppm); for (let i = 0; i < w; i++) F[i] = F[(h - 1) * w + i] = 0; for (let j = 0; j < h; j++) F[j * w] = F[j * w + w - 1] = 0;
  const L = contours(F, w, h, o.thr).map(p => p.map(([x, y]) => [(x + .5) / ppm, (y + .5) / ppm])), mm = L.map(area), min = o.minHole ?? 3; let k = -1; mm.forEach((a, i) => { if (a > 0 && (k < 0 || a > mm[k])) k = i; });
  if (k < 0 || mm[k] < 15) return null; const out = L[k], holes = L.filter((p, i) => mm[i] < -min && inside(out, p[0][0], p[0][1])), [x0, y0, x1, y1] = bbox([out]), e = BORDO + .6;
  return { outer: simplify(out, .035), holes: holes.map(p => simplify(p, .035)), touches: x0 < e || y0 < e || x1 > R.size[0] - e || y1 > R.size[1] - e, others: mm.filter((a, i) => i !== k && a > 30).length }; }
function caliper(ms) { // misure col calibro [{a,b,mm}] -> scala x, y
  ms = ms.filter(m => m.mm > 0 && dist(m.a, m.b) > 1); if (!ms.length) return [1, 1]; const u = ms.reduce((s, m) => s + m.mm / dist(m.a, m.b), 0) / ms.length; if (ms.length < 2) return [u, u];
  let a = 0, b = 0, c = 0, p = 0, q = 0; for (const m of ms) { const l = m.mm * m.mm, X = (m.a[0] - m.b[0]) ** 2 / l, Y = (m.a[1] - m.b[1]) ** 2 / l; a += X * X; b += X * Y; c += Y * Y; p += X; q += Y; } const d = a * c - b * b; if (d < .15 * (a + c) ** 2 / 4) return [u, u];
  const sx = (p * c - q * b) / d, sy = (a * q - b * p) / d; if (!(sx > .6 && sy > .6 && sx < 1.6 && sy < 1.6)) return [u, u]; return [Math.sqrt(sx), Math.sqrt(sy)]; }
const circle = (x, y, r, n = 72) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]);
function toModel(o, edit) { // contorno + ritocchi -> forma in mm del modello, centrata, y in alto
  const [sx, sy] = caliper(edit.measures || []), t = (edit.rot || 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), T = ([x, y]) => { x *= sx; y *= -sy; return [x * c - y * s, x * s + y * c]; }; const b = bbox([o.outer.map(T)]), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, M = p => { const q = T(p); return [q[0] - cx, q[1] - cy]; };
  const skip = new Set(edit.off || []), rounds = [], bad = []; let holes = o.holes.filter((_, i) => !skip.has(i)).map(p => p.map(M).reverse()); const outer = o.outer.map(M).reverse();
  for (const r of edit.rounds || []) { const [x, y] = M(r.p), R = r.d / 2; holes = holes.filter(p => !inside(p, x, y)); if (!(R > 0) || !inside(outer, x, y) || loopDist(outer, x, y) < R + .4 || rounds.some(q => dist(q, [x, y]) < R + q[2] + .4) || holes.some(p => loopDist(p, x, y) < R + .4)) { bad.push(r); continue; } rounds.push([x, y, R]); }
  return { outer, holes, rounds, bad, scale: [sx, sy], size: [b[2] - b[0], b[3] - b[1]] }; }

// ---------- distanza dal bordo, per i giochi e gli alloggiamenti ----------
function field(loops, reach, step) { const [a, b, c, d] = bbox(loops), pad = reach + 3 * step, x0 = a - pad, y0 = b - pad, w = Math.ceil((c - a + 2 * pad) / step) + 1, h = Math.ceil((d - b + 2 * pad) / step) + 1, f = new Float32Array(w * h).fill(reach + 2 * step), R = reach + 2 * step;
  for (const p of loops) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const u = p[j], v = p[i], i0 = Math.max(0, Math.floor((Math.min(u[0], v[0]) - R - x0) / step)), i1 = Math.min(w - 1, Math.ceil((Math.max(u[0], v[0]) + R - x0) / step)), j0 = Math.max(0, Math.floor((Math.min(u[1], v[1]) - R - y0) / step)), j1 = Math.min(h - 1, Math.ceil((Math.max(u[1], v[1]) + R - y0) / step));
    for (let y = j0; y <= j1; y++) for (let x = i0; x <= i1; x++) { const q = segDist(u, v, x0 + x * step, y0 + y * step), o = y * w + x; if (q < f[o]) f[o] = q; } }
  for (let y = 0; y < h; y++) { const Y = y0 + y * step, X = []; for (const p of loops) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const u = p[j], v = p[i]; if ((u[1] > Y) !== (v[1] > Y)) X.push(u[0] + (v[0] - u[0]) * (Y - u[1]) / (v[1] - u[1])); } X.sort((p, q) => p - q); for (let k = 0; k + 1 < X.length; k += 2) for (let x = Math.max(0, Math.ceil((X[k] - x0) / step)); x < w && x0 + x * step <= X[k + 1]; x++) f[y * w + x] *= -1; }
  return { f, w, h, x0, y0, step }; }
function level(F, off) { const g = new Float32Array(F.f.length); for (let i = 0; i < g.length; i++) g[i] = -F.f[i]; for (let i = 0; i < F.w; i++) g[i] = g[(F.h - 1) * F.w + i] = -1e3; for (let j = 0; j < F.h; j++) g[j * F.w] = g[j * F.w + F.w - 1] = -1e3;
  return contours(g, F.w, F.h, -off).map(p => simplify(p.map(([x, y]) => [F.x0 + x * F.step, F.y0 + y * F.step]), .03)).filter(p => Math.abs(area(p)) > .5); }
const stepFor = loops => { const b = bbox(loops); return Math.max(.2, Math.max(b[2] - b[0], b[3] - b[1]) / 900); };
const offset = (loops, off) => Math.abs(off) < 1e-3 ? loops : level(field(loops, Math.abs(off) + .5, stepFor(loops)), off);

// ---------- solidi ----------
let TRI = null; // function(contorno, fori) -> [[i,j,k]...] : THREE.ShapeUtils.triangulateShape
function tris(outer, holes) { const V = [...outer, ...holes.flat()], T = TRI(outer, holes); if (T.length !== V.length + 2 * holes.length - 2) throw new Error('triangulation'); return T.map(t => { const q = t.map(i => V[i]); return area(q) < 0 ? [q[0], q[2], q[1]] : q; }); }
class Mesh { constructor() { this.p = []; }
  t(a, b, c) { this.p.push(...a, ...b, ...c); }
  cap(T, z, up) { for (const [a, b, c] of T) up ? this.t([...a, z], [...b, z], [...c, z]) : this.t([...a, z], [...c, z], [...b, z]); }
  wall(l, z0, z1) { for (let i = 0; i < l.length; i++) this.quad(l[i], l[(i + 1) % l.length], z0, z1); } // pieno a sinistra del verso
  quad(a, b, z0, z1) { this.t([...a, z0], [...b, z0], [...b, z1]); this.t([...a, z0], [...b, z1], [...a, z1]); } }
const rev = p => [...p].reverse();
function roundRect(x0, y0, x1, y1, r) { const o = []; r = Math.min(r, (x1 - x0) / 2 - .1, (y1 - y0) / 2 - .1); for (const [cx, cy, a] of [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]]) for (let i = 0; i <= 8; i++) { const t = (a + i / 8) * Math.PI / 2; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return clean(o); }
function copy(S, o) { // copia del pezzo
  let L = offset([S.outer, ...S.holes], o.grow || 0), out = L.filter(p => area(p) > 0).sort((a, b) => area(b) - area(a))[0]; if (!out) throw new Error('empty'); const holes = [...L.filter(p => area(p) < 0 && inside(out, p[0][0], p[0][1])), ...S.rounds.map(([x, y, r]) => rev(circle(x, y, r)))], M = new Mesh(), T = tris(out, holes);
  M.cap(T, 0, false); M.cap(T, o.thick, true); M.wall(out, 0, o.thick); for (const h of holes) M.wall(h, 0, o.thick); return { pos: new Float32Array(M.p), warn: [] }; }
function pocketField(S, gap, lift, extra) { const st = stepFor([S.outer]), F = field([S.outer], gap + Math.max(lift, extra) + 1, st); return F; }
function tray(S, o) { // vassoio: alloggiamento con la sagoma esterna
  const R = o.notch > 0 ? o.notch / 2 : 0, F = pocketField(S, o.gap, 0, R + 1), b = bbox([S.outer]); if (R) { // incavi per le dita sui due lati lunghi
    const hor = b[2] - b[0] >= b[3] - b[1], m = crossing(S.outer, hor), C = hor ? [[0, m[0]], [0, m[1]]] : [[m[0], 0], [m[1], 0]]; for (let j = 0; j < F.h; j++) for (let i = 0; i < F.w; i++) { const x = F.x0 + i * F.step, y = F.y0 + j * F.step, k = j * F.w + i; for (const c of C) F.f[k] = Math.min(F.f[k], Math.hypot(x - c[0], y - c[1]) - R + o.gap); } }
  const P = level(F, o.gap).filter(p => area(p) > 0), q = bbox(P), m = o.wall, out = roundRect(q[0] - m, q[1] - m, q[2] + m, q[3] + m, 4), H = o.floor + o.depth, M = new Mesh();
  M.cap(tris(out, []), 0, false); M.wall(out, 0, H); M.cap(tris(out, P.map(rev)), H, true); for (const p of P) { M.wall(rev(p), o.floor, H); M.cap(tris(p, []), o.floor, true); } return { pos: new Float32Array(M.p), warn: [] }; }
function crossing(p, hor) { const X = []; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i], u = hor ? 0 : 1, v = 1 - u; if ((a[u] > 0) !== (b[u] > 0)) X.push(a[v] + (b[v] - a[v]) * (0 - a[u]) / (b[u] - a[u])); } return X.length ? [Math.min(...X), Math.max(...X)] : [0, 0]; }
function cut(T, Y) { // taglia i triangoli lungo y = Y; X = ascisse dei punti sul taglio
  const lo = [], hi = [], X = new Set(), P = (a, b) => { if (a[1] > b[1] || (a[1] === b[1] && a[0] > b[0])) [a, b] = [b, a]; const x = a[0] + (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1]); X.add(x); return [x, Y]; };
  for (const t of T) { const n = t.filter(p => p[1] < Y).length; if (n === 3) lo.push(t); else if (!n) hi.push(t); else { const k = t.findIndex(p => (p[1] < Y) === (n === 1)), a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], u = P(a, b), v = P(a, c), [one, two] = n === 1 ? [lo, hi] : [hi, lo]; one.push([a, u, v]); two.push([u, b, c], [u, c, v]); } }
  return { lo, hi, X, P }; }
function hanger(S, o) { // supporto a muro: l'attrezzo si infila dietro il labbro in basso, si solleva e si sfila in avanti
  const b0 = bbox([S.outer]), lift = Math.min(o.lip, (b0[3] - b0[1]) * .5), F = pocketField(S, o.gap, lift, 0), { f, w, h, step } = F, k = Math.round((lift + 1) / step), g = new Float32Array(f); // salita: unione della sagoma spostata in alto
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { let m = f[j * w + i]; for (let q = Math.max(0, j - k); q < j; q++) { const v = f[q * w + i]; if (v < m) m = v; } g[j * w + i] = m; } F.f = g;
  const P = level(F, o.gap).filter(p => area(p) > 0), q = bbox(P), m = o.wall, width = q[2] - q[0] + 2 * m, wide = width >= 50, x0 = q[0] - m, x1 = q[2] + m, y0 = q[1] - m, y1 = q[3] + (wide ? 14 : 26), ym = q[3] + 7, out = roundRect(x0, y0, x1, y1, 4);
  const cx = (x0 + x1) / 2, r = o.screw / 2, sc = (wide ? [[x0 + 10, ym], [x1 - 10, ym]] : [[cx, ym], [cx, ym + 12]]).map(c => rev(circle(c[0], c[1], r, 48)));
  const zf = o.floor, H = zf + o.depth, Z = H + o.front; let Y = b0[1] - o.gap + lift + .01234; while ([...out, ...P.flat()].some(p => Math.abs(p[1] - Y) < 1e-5)) Y += .00037;
  const M = new Mesh(); M.cap(tris(out, sc), 0, false); for (const s of sc) M.wall(s, 0, H);
  const top = cut(tris(out, [...P.map(rev), ...sc]), Y), lid = cut(tris(out, []), Y), X = new Set(top.X); M.cap(top.hi, H, true); M.cap(lid.lo, Z, true);
  for (const p of P) { const T = tris(p, []), c = cut(T, Y); M.cap(T, zf, true); M.cap(c.lo, H, false); for (const x of c.X) X.add(x); const l = rev(p); for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if ((a[1] < Y) === (b[1] < Y)) M.quad(a, b, zf, H); else { const e = c.P(a, b); M.t([...a, zf], [...b, zf], [...e, H]); M.t([...a, zf], [...e, H], [...a, H]); M.t([...b, zf], [...b, H], [...e, H]); } } }
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length], A = a[1] < Y, B = b[1] < Y; if (A && B) { M.quad(a, b, 0, H); M.quad(a, b, H, Z); } else if (!A && !B) M.quad(a, b, 0, H); else { const e = lid.P(a, b); M.t([...a, 0], [...b, 0], [...e, H]); M.t([...a, 0], [...e, H], [...a, H]); M.t([...b, 0], [...b, H], [...e, H]); A ? M.quad(a, e, H, Z) : M.quad(e, b, H, Z); } }
  const lo = [...X].sort((a, b) => a - b), hi = [...lid.X].sort((a, b) => a - b); let i = lo.length - 1, j = hi.length - 1; // fronte del labbro, rivolto in alto
  while (i > 0 || j > 0) if (j === 0 || (i > 0 && lo[i - 1] >= hi[j - 1])) { M.t([lo[i], Y, H], [lo[i - 1], Y, H], [hi[j], Y, Z]); i--; } else { M.t([lo[i], Y, H], [hi[j - 1], Y, Z], [hi[j], Y, Z]); j--; }
  let span = 0; for (const p of P) { const s = []; for (let n = 0, e = p.length - 1; n < p.length; e = n++) if ((p[e][1] < Y) !== (p[n][1] < Y)) s.push(p[e][0] + (p[n][0] - p[e][0]) * (Y - p[e][1]) / (p[n][1] - p[e][1])); s.sort((a, b) => a - b); for (let n = 0; n + 1 < s.length; n += 2) span = Math.max(span, s[n + 1] - s[n]); }
  return { pos: new Float32Array(M.p), warn: span > 60 ? ['bridge'] : [], span, lift }; }

// ---------- controlli ed esportazione ----------
function check(pos) { const E = new Map(), K = i => pos[i].toFixed(4) + ',' + pos[i + 1].toFixed(4) + ',' + pos[i + 2].toFixed(4); let V = 0; for (let b = 0; b < pos.length; b += 9) { const k = [K(b), K(b + 3), K(b + 6)]; for (let i = 0; i < 3; i++) { const a = k[i], c = k[(i + 1) % 3]; if (a === c) continue; const r = c + '|' + a; if (E.get(r) > 0) { E.get(r) === 1 ? E.delete(r) : E.set(r, E.get(r) - 1); } else E.set(a + '|' + c, (E.get(a + '|' + c) || 0) + 1); }
    V += pos[b] * (pos[b + 4] * pos[b + 8] - pos[b + 5] * pos[b + 7]) - pos[b + 1] * (pos[b + 3] * pos[b + 8] - pos[b + 5] * pos[b + 6]) + pos[b + 2] * (pos[b + 3] * pos[b + 7] - pos[b + 4] * pos[b + 6]); } const B = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { const k = i % 3; B[k] = Math.min(B[k], pos[i]); B[k + 3] = Math.max(B[k + 3], pos[i]); } return { open: E.size, volume: V / 6, size: [B[3] - B[0], B[4] - B[1], B[5] - B[2]], box: B }; }
function toSTL(pos, name) { const T = pos.length / 9, buf = new ArrayBuffer(84 + 50 * T), v = new DataView(buf), hd = 'Foto in sagoma ' + name; for (let i = 0; i < Math.min(80, hd.length); i++) v.setUint8(i, hd.charCodeAt(i) & 127); v.setUint32(80, T, true); let o = 84;
  for (let t = 0; t < T; t++) { const p = pos.subarray(t * 9, t * 9 + 9), u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], q = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], l = Math.hypot(...n) || 1; for (const c of n) { v.setFloat32(o, c / l, true); o += 4; } for (const c of p) { v.setFloat32(o, c, true); o += 4; } o += 2; } return buf; }

// ---------- foto finta, per l'esempio e per le prove ----------
function fakePhoto(c) { // c: {W,H,quad,size,shape(x,y)->bool,color,light(u,v),shadow:[dx,dy,soft],noise,ss}
  const { W, H, quad, size: [A, B] } = c, inv = homography(quad, [[0, 0], [A, 0], [A, B], [0, B]]), d = new Uint8ClampedArray(W * H * 4), n = c.ss || 3; let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647 - .5, col = c.color || [45, 48, 55];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = [0, 0, 0]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [u, v] = apply(inv, x - .5 + (i + .5) / n, y - .5 + (j + .5) / n); let k; if (u < 0 || v < 0 || u > A || v > B) k = [122, 92, 66]; else if (c.shape(u, v)) k = col; else { let g = 1; if (c.shadow && c.shape(u - c.shadow[0], v - c.shadow[1])) g = 1 - c.shadow[2]; k = [238 * g, 236 * g, 228 * g]; } for (let q = 0; q < 3; q++) s[q] += k[q]; }
    const l = (c.light ? c.light(x / W, y / H) : 1) / (n * n), o = (y * W + x) * 4, e = (rnd() + rnd()) * (c.noise || 0); for (let q = 0; q < 3; q++) d[o + q] = s[q] * l + e; d[o + 3] = 255; } return { data: d, w: W, h: H }; }

const API = { FOGLI, BORDO, homography, apply, area, inside, dist, loopDist, bbox, findSheet, refine, order, aspect, sheetSize, rectify, darkness, autoThreshold, outline, caliper, toModel, offset, copy, tray, hanger, check, toSTL, fakePhoto, circle, setTriangulate: f => TRI = f };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Motore = API;
})(typeof window !== 'undefined' ? window : globalThis);
