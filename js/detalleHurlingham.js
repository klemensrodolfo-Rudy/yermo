// Lo propio de la zona de Hurlingham (ver detalle3d.js): vías y andenes, la estación Hurlingham (San Martín) con su pasarela,
// Rubén Darío (Urquiza), la esquina de la iglesia Santa Trinidad, la plaza Ravenscroft y las veredas del barrio.
// Las posiciones salen del mapa; las formas, de fotos de la calle. Los cercos, cables y faroles de plaza son aproximados.
import * as THREE from 'three';

const E0 = [0, 0];
const dirOf = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
// ejes de la esquina de la iglesia: a por Pedro de Mendoza, b por Isabel la Católica
const church = (Z, G) => { const L = Z.hitos.find((h) => h.kind === 'santaTrinidad'); return L && { L, P: (a, b, y = 0) => [L.x + 0.5 + L.u[0] * a + L.v[0] * b, G + y, L.z + 0.5 + L.u[1] * a + L.v[1] * b] }; };

export function hurlinghamGround(H) {
  const { Z, G, gr, props, pc, strip, flatPoly, walk, pairs, cell } = H, near = (x, z, m) => Math.hypot(x - Z.x, z - Z.z) < Z.r + m;
  // vías: balasto, durmientes y los dos rieles (trocha ancha, 1,676 m); la del Urquiza lleva el tercer riel
  for (const r of Z.rails) {
    const all = pairs(r.p), ps = []; // en tramos de 20 m, sólo lo que está cerca
    for (let i = 1; i < all.length; i++) { const [ux, uz, L] = dirOf(all[i - 1], all[i]), n = Math.max(1, Math.round(L / 20)); for (let k = i > 1 ? 1 : 0; k <= n; k++) ps.push([all[i - 1][0] + ux * L * k / n, all[i - 1][1] + uz * L * k / n]); }
    for (let i = 1; i < ps.length; i++) { const A = ps[i - 1], B = ps[i], mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2; if (!near(mx, mz, 60)) continue; const [ux, uz, L] = dirOf(A, B), yaw = -Math.atan2(uz, ux);
      strip([A, B], -1.75, 1.75, 0.05, 12);
      const c = r.s ? '#5f4f45' : '#7d7a76'; for (const o of [-0.838, 0.838]) props.box(mx - uz * o, G + 0.10, mz + ux * o, L + 0.05, 0.13, 0.07, yaw, pc(c)); const x0 = Z.gates.some((g) => Math.hypot(g[0] - mx, g[1] - mz) < 17); if (r.e && !x0) props.box(mx - uz * 1.45, G + 0.2, mz + ux * 1.45, L + 0.05, 0.12, 0.13, yaw, pc('#6f6a5e')); }
    walk(ps, 0.72, 0.3, (x, z, ux, uz) => { if (near(x, z, 10)) H.mark(x, z, -uz, ux, 2.6, 0.26, 13, 0.062); });
  }
  // pasos a nivel: losetas de hormigón entre los rieles
  for (const [x, z, a, hw] of Z.gates) H.mark(x, z, Math.cos(a + 1.5708), Math.sin(a + 1.5708), hw * 2 + 1, 2.6, 3, 0.071);
  // la esquina de la iglesia: vereda de baldosa roja, jardín y senderito hasta la puerta de la torre
  const C = church(Z, G); if (C) { const q = (a0, a1, b0, b1, y, k) => flatPoly([[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => { const p = C.P(a, b); return [p[0], p[2]]; }), y, k); q(4.4, 6.7, 4.4, 28, 0.05, 10); q(6.7, 28, 4.4, 6.7, 0.05, 10); q(6.7, 16.6, 6.7, 26, 0.04, 4); flatPoly([[5.5, 5.5], [9.6, 6.4], [6.4, 9.6]].map(([a, b]) => { const p = C.P(a, b); return [p[0], p[2]]; }), 0.055, 10); flatPoly([[8.2, 7.4], [12.6, 7.9], [12.6, 9.3], [7.4, 8.4]].map(([a, b]) => { const p = C.P(a, b); return [p[0], p[2]]; }), 0.06, 8); }
}

export function hurlinghamScene(H) {
  const { Z, G, props, fine, walls, texts, pc, lin, lathe, pairs, walk, lenOf, roads, cell, isRoad, hash, instBy, M, crown, mLeaf, D } = H;
  // un marco local: u hacia la derecha mirando la pared, v hacia afuera
  const frame = (cx, cz, nx, nz) => { const T = [nz, -nx]; return { nx, nz, T, yaw: Math.atan2(nx, nz), P: (u, v, y) => [cx + T[0] * u + nx * v, G + y, cz + T[1] * u + nz * v] }; };
  const wall = (F, p, st, col, trim, L, Hh, bay = 3, fl = 1, uv = null, sd = 0.37) => { const a = new THREE.Vector3(...p[0]), e1 = new THREE.Vector3(...p[1]).sub(a), e2 = new THREE.Vector3(...p[3]).sub(a), n = e1.clone().cross(e2).normalize(), ux = e1.clone().normalize(); walls.quad(...p, n.toArray(), { aDim: [L, Hh, 0, st], aPar: [bay, 3, sd, fl], aCol: lin(col), aTrim: lin(trim) }, uv || p.flatMap((q) => { const v = new THREE.Vector3(...q).sub(a), u = v.dot(ux); return [u, Math.sqrt(Math.max(0, v.lengthSq() - u * u))]; })); };
  const box = (F, u, v, y, w, h, d, c, e = E0, bag = props) => bag.box(...F.P(u, v, y), w, h, d, F.yaw, pc(c, e), true);
  const win = (F, u, v, y, w, h, bars = 1) => { box(F, u, v + 0.02, y, w + 0.22, h + 0.22, 0.08, '#efede6'); box(F, u, v + 0.07, y, w, h, 0.02, '#20272c', [0.10, 0]); for (let k = 1; k < Math.round(w / 0.28) && bars; k++) box(F, u - w / 2 + k * w / Math.round(w / 0.28), v + 0.12, y, 0.025, h, 0.025, '#2e3438', E0, fine); box(F, u, v + 0.10, y, 0.05, h, 0.04, '#d9d7d0'); box(F, u, v + 0.10, y + h * 0.12, w, 0.05, 0.04, '#d9d7d0'); box(F, u, v + 0.10, y - h / 2 - 0.14, w + 0.4, 0.09, 0.2, '#e4e1d8'); };

  // ---------- estación Hurlingham (1888): revoque blanco, zócalo gris, tejas y dos alas con hastial ----------
  {
    const W = 22, DP = 12.1, h = 4.3, wh = '#f2f0ea', tr = '#ffffff', tj = '#bd6138', gy = '#4d5255';
    const front = frame(-320.45, -208.55, 0.979, -0.205), back = frame(-332.35, -206.15, -0.979, 0.205);
    for (const [F, near] of [[front, 1], [back, 0]]) {
      const out = near ? 0.9 : 0.25, P = F.P;
      wall(F, [P(-6, 0, 0), P(6, 0, 0), P(6, 0, h), P(-6, 0, h)], 4, wh, tr, 12, h);
      for (const s of [-1, 1]) { const u0 = s < 0 ? -W / 2 : 6, u1 = s < 0 ? -6 : W / 2, um = (u0 + u1) / 2;
        wall(F, [P(u0, out, 0), P(u1, out, 0), P(u1, out, h), P(u0, out, h)], 4, wh, tr, 5, h); wall(F, [P(u0, out, h), P(u1, out, h), P(um, out, h + 2.5), P(um, out, h + 2.5)], 4, '#dfddd6', tr, 5, 2.5);
        const ii = s < 0 ? u1 : u0; wall(F, s < 0 ? [P(ii, out, 0), P(ii, 0, 0), P(ii, 0, h), P(ii, out, h)] : [P(ii, 0, 0), P(ii, out, 0), P(ii, out, h), P(ii, 0, h)], 4, wh, tr, out, h);
        // hastial con listones, faldones de teja y tabla de borde
        for (let k = -4; k <= 4; k++) { const hh = 2.5 * (1 - Math.abs(k * 0.5) / 2.5) - 0.15; if (hh > 0.2) box(F, um + k * 0.5, out + 0.03, h + hh / 2, 0.13, hh, 0.06, tr); } box(F, um, out + 0.04, h, 5.2, 0.2, 0.1, tr);
        for (const q of [-1, 1]) { const e = um + q * 2.95, y1 = h - 0.42, yr = h + 2.62, vf = out + 0.45, vb = -DP / 2 + 0.3; wall(F, q < 0 ? [P(e, vb, y1), P(e, vf, y1), P(um, vf, yr), P(um, vb, yr)] : [P(e, vf, y1), P(e, vb, y1), P(um, vb, yr), P(um, vf, yr)], 7, tj, tj, vf - vb, 4.2); props.quad(...(q < 0 ? [P(e, vf, y1 - 0.2), P(um, vf, yr - 0.2), P(um, vf, yr + 0.05), P(e, vf, y1 + 0.05)] : [P(um, vf, yr - 0.2), P(e, vf, y1 - 0.2), P(e, vf, y1 + 0.05), P(um, vf, yr + 0.05)]), [F.nx, 0, F.nz], pc(tr)); }
        win(F, um, out, 2.05, 1.15, 1.95); box(F, um + s * 1.6, out + 0.2, 2.5, 0.8, 0.55, 0.35, '#c9c8c2');
        for (const e of [u0 + 0.16, u1 - 0.16]) for (let k = 0; k < 8; k++) box(F, e + (k % 2 ? 0 : (e < um ? 0.06 : -0.06)), out + 0.02, 0.95 + k * 0.42, k % 2 ? 0.32 : 0.46, 0.38, 0.06, '#e3e0d7', E0, fine);
        box(F, um, out + 0.03, 0.36, 5.06, 0.72, 0.08, gy);
      }
      box(F, 0, 0.03, 0.36, 12, 0.72, 0.08, gy);
      // galería: alero de tejas sobre ménsulas negras
      const y0 = 4.05, y1 = 3.15, v1 = near ? 2.7 : 3.4; wall(F, [P(-5.95, v1, y1), P(5.95, v1, y1), P(5.95, 0, y0), P(-5.95, 0, y0)], 7, tj, tj, 11.9, 2.9); box(F, 0, v1, y1 - 0.08, 11.95, 0.2, 0.08, '#2f3335'); props.quad(P(5.95, v1, y1 - 0.06), P(-5.95, v1, y1 - 0.06), P(-5.95, 0, y0 - 0.06), P(5.95, 0, y0 - 0.06), [0, -1, 0], pc('#6b5a48', [0.25, 0.05])); for (const u of [-5.7, -1.6, 1.9, 5.7]) { props.tube(P(u, 0.05, 2.4), P(u, v1 - 0.5, y1 + 0.02), 0.07, 0.06, pc('#24282a'), 5); props.tube(P(u, 0.05, 3.5), P(u, v1 - 0.1, y1 + 0.02), 0.06, 0.05, pc('#24282a'), 5); }
      // el paso al andén, y las ventanas del cuerpo central
      box(F, -3.4, 0.05, 1.45, 2.5, 2.9, 0.06, '#15191b', [0.35, 0]); for (const s of [-1.35, 1.35]) box(F, -3.4 + s, 0.12, 1.5, 0.22, 3, 0.16, '#efede6'); box(F, -3.4, 0.12, 3.02, 2.95, 0.22, 0.16, '#efede6'); for (const s of [-0.95, 0.95]) for (let k = 0; k < 4; k++) box(F, -3.4 + s, 0.1, 0.5 + k * 0.62, 0.5, 0.5, 0.05, k < 1 ? '#2d3b40' : '#6d8086', [0.3, 0], fine); for (const u of [0.4, 2.8, 4.9]) win(F, u, 0, 2.0, 1.0, 1.75);
      texts.push({ s: 'Hurlingham', c: P(1.1, v1 + 0.08, y1 + 0.06), nx: F.nx, nz: F.nz, h: 0.5, col: '#ffffff', bg: '#0f7ba8', max: 3, min: 3, glow: 0.6 });
      // buhardilla del medio con la ventana redonda
      { const v = near ? 0.55 : 0.3, yb = h - 0.1; wall(F, [P(-1.5, v, yb), P(1.5, v, yb), P(1.5, v, yb + 0.7), P(-1.5, v, yb + 0.7)], 4, wh, tr, 3, 0.7); wall(F, [P(-1.5, v, yb + 0.7), P(1.5, v, yb + 0.7), P(0, v, yb + 2.0), P(0, v, yb + 2.0)], 4, wh, tr, 3, 1.3); const c = P(0, v + 0.04, yb + 0.95), t = []; for (let k = 0; k < 18; k++) { const a = k / 18 * 6.2832, b = (k + 1) / 18 * 6.2832, q = (r, g, o) => P(Math.cos(g) * r, v + o, yb + 0.95 + Math.sin(g) * r); props.tri([P(0, v + 0.08, yb + 0.95), q(0.38, a, 0.08), q(0.38, b, 0.08)], [F.nx, 0, F.nz], pc('#1f262a', [0.3, 0])); props.quad(q(0.38, a, 0.1), q(0.52, a, 0.1), q(0.52, b, 0.1), q(0.38, b, 0.1), [F.nx, 0, F.nz], pc('#ffffff')); }
        for (const q of [-1, 1]) wall(F, q < 0 ? [P(-1.8, -3, yb + 0.45), P(-1.8, v + 0.3, yb + 0.45), P(0, v + 0.3, yb + 2.12), P(0, -3, yb + 2.12)] : [P(1.8, v + 0.3, yb + 0.45), P(1.8, -3, yb + 0.45), P(0, -3, yb + 2.12), P(0, v + 0.3, yb + 2.12)], 7, tj, tj, 3.5, 2.4); }
      wall(F, [P(-11.3, 0.45, h - 0.15), P(11.3, 0.45, h - 0.15), P(11.3, -DP / 2, h + 3.4), P(-11.3, -DP / 2, h + 3.4)], 7, tj, tj, 22.6, 7.5);
    }
    // costados: el hastial grande
    for (const s of [-1, 1]) { const P = front.P, u = s * W / 2, A = [P(u, 0.9, 0), P(u, -DP - 0.25, 0)], q = s > 0 ? A : A.reverse(); const top = (y) => q.map(([x, , z]) => [x, G + y, z]); const [t0, t1] = top(h); wall(front, [q[0], q[1], t1, t0], 4, wh, tr, 13, h); const pk = P(u, -DP / 2, h + 3.3); wall(front, [t0, t1, pk, pk], 4, wh, tr, 13, 3.3); }
    { const c = front.P(-6.2, -4.6, h + 3.4); props.box(c[0], c[1], c[2], 0.9, 2.6, 0.7, front.yaw, pc('#cfccc4')); props.box(c[0], c[1] + 1.35, c[2], 1.1, 0.2, 0.9, front.yaw, pc('#b9b5ab')); const m = front.P(8, 6, 0); props.tube([m[0], G, m[2]], [m[0], G + 9, m[2]], 0.07, 0.04, pc('#6d7276'), 6); }
  }

  // ---------- andenes ----------
  const slab = (ps, hw) => { for (let i = 1; i < ps.length; i++) { const [ux, uz, L] = dirOf(ps[i - 1], ps[i]), n = Math.max(1, Math.round(L / 12)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n * L, x = ps[i - 1][0] + ux * t, z = ps[i - 1][1] + uz * t, yaw = -Math.atan2(uz, ux), l = L / n + 0.04; props.box(x, G + 0.51, z, l, 1.02, hw * 2, yaw, pc('#a5a29b')); for (const s of [-1, 1]) { props.box(x - uz * s * (hw - 0.12), G + 1.03, z + ux * s * (hw - 0.12), l, 0.05, 0.3, yaw, pc('#c4c1b9')); props.box(x - uz * s * (hw - 0.5), G + 1.03, z + ux * s * (hw - 0.5), l, 0.015, 0.14, yaw, pc('#d8a416')); } } } };
  const canopy = (ps, s0, s1, hw, y, col) => { let acc = 0; for (let i = 1; i < ps.length; i++) { const [ux, uz, L] = dirOf(ps[i - 1], ps[i]), a = Math.max(0, s0 - acc), b = Math.min(L, s1 - acc); acc += L; if (b - a < 2) continue; const P = (s, o, h) => [ps[i - 1][0] + ux * s - uz * o, G + h, ps[i - 1][1] + uz * s + ux * o]; for (const q of [-1, 1]) { const A = [P(a, 0, y + 0.3), P(b, 0, y + 0.3), P(b, q * hw, y), P(a, q * hw, y)]; wall(null, q < 0 ? [A[3], A[2], A[1], A[0]] : [A[2], A[3], A[0], A[1]], 9, col, col, b - a, hw, 3, 1); } for (let s = a + 2; s < b; s += 5) { props.tube(P(s, 0, 1), P(s, 0, y + 0.2), 0.08, 0.08, pc('#3d4a50'), 6); for (const q of [-1, 1]) props.tube(P(s, 0, y - 0.7), P(s, q * hw * 0.9, y - 0.02), 0.045, 0.04, pc('#3d4a50'), 5); } const m = P((a + b) / 2, 0, y + 0.12); props.box(m[0], m[1] - 0.12, m[2], b - a, 0.05, 0.12, -Math.atan2(uz, ux), pc('#fff3df', [4, 0]), true); } };
  const nameBoard = (x, z, ux, uz, s, bg) => { for (const q of [-1.1, 1.1]) props.tube([x + ux * q, G + 1, z + uz * q], [x + ux * q, G + 3.1, z + uz * q], 0.05, 0.05, pc('#3a4146'), 5); props.box(x, G + 2.85, z, 3, 0.6, 0.08, -Math.atan2(uz, ux), pc(bg), true); for (const f of [-1, 1]) texts.push({ s, c: [x - uz * f * 0.06, G + 2.85, z + ux * f * 0.06], nx: -uz * f, nz: ux * f, h: 0.5, col: '#ffffff', bg, max: 2.8, min: 2.8, glow: 0.5 }); };
  for (const pl of Z.plats) {
    if (!pl.tren) continue; const ps = pairs(pl.p);
    if (pl.w) { slab(ps, 2.1); const L = lenOf(ps), sm = ps[0][0] < -200, name = sm ? 'HURLINGHAM' : 'RUBÉN DARÍO', bg = sm ? '#0f7ba8' : '#8e1f2b'; canopy(ps, L * (sm ? 0.46 : 0.35), L * (sm ? 0.72 : 0.62), 2.0, 3.7, sm ? '#8b979c' : '#7f8a90'); walk(ps, L / 3.2, L * 0.18, (x, z, ux, uz) => nameBoard(x, z, ux, uz, name, bg)); walk(ps, 14, 6, (x, z, ux, uz) => { props.box(x - uz * 1.3, G + 1.45, z + ux * 1.3, 1.9, 0.07, 0.42, -Math.atan2(uz, ux), pc('#5a4632')); props.tube([x, G + 1, z], [x, G + 5, z], 0.05, 0.04, pc('#4a5358'), 5); props.box(x, G + 5, z, 0.7, 0.08, 0.22, -Math.atan2(uz, ux), pc('#fff1dc', [5, 0]), true); }); continue; }
    // Rubén Darío: andén central con su edificio de mosaico amarillo y el murete de hormigón
    const A = [48.4, -374.6], B = [-29.9, -465.4], [ux, uz, L] = dirOf(A, B), yaw = -Math.atan2(uz, ux), P = (s, o, y) => [A[0] + ux * s - uz * o, G + y, A[1] + uz * s + ux * o]; slab([A, B], 2.25);
    for (let s = 1; s < L; s += 1.6) for (const q of [-1, 1]) { const m = P(s, q * 2.35, 0.55); fine.box(...m, 0.22, 0.75, 0.3, yaw, pc('#b9b6ae')); }
    const s0 = 3, s1 = 31, hw = 1.95, y0 = 1.02, hh = 3.1, mz = '#c3c09c', pg = '#74858d';
    for (const q of [-1, 1]) { const a = P(q > 0 ? s1 : s0, q * hw, y0), b = P(q > 0 ? s0 : s1, q * hw, y0); wall(null, q > 0 ? [b, a, [a[0], a[1] + hh, a[2]], [b[0], b[1] + hh, b[2]]].map((v, k, l) => l[k]) : [b, a, [a[0], a[1] + hh, a[2]], [b[0], b[1] + hh, b[2]]], 8, mz, pg, s1 - s0, hh, 3.6); }
    for (const s of [s0, s1]) { const f = s === s0 ? 1 : -1, a = P(s, f * hw, y0), b = P(s, -f * hw, y0); wall(null, [b, a, [a[0], a[1] + hh, a[2]], [b[0], b[1] + hh, b[2]]], 8, mz, pg, hw * 2, hh, 3.6); const d = P(s - f * 0.04, 0, y0 + 1.1); props.box(d[0], d[1], d[2], 0.08, 2.2, 1.5, yaw, pc('#1c2226', [0.5, 0])); }
    { const m = P((s0 + s1) / 2 + 2, 0, y0 + hh + 0.22); props.box(...m, s1 - s0 + 9, 0.5, 5.6, yaw, pc('#7b8c95'), true); for (const q of [0.5, 1.5]) for (const o of [-2.82, 2.82]) { const e = P((s0 + s1) / 2 + 2, o, y0 + hh + q * 0.24); fine.box(...e, s1 - s0 + 9, 0.05, 0.05, yaw, pc('#5e6d75')); } }
    for (let s = s0 + 3; s < s1 - 2; s += 5.5) for (const q of [-1, 1]) { const m = P(s, q * (hw + 0.03), y0 + 1.7); props.box(...m, 1.5, 1.1, 0.05, yaw, pc('#1d2429', [0.35, 0])); }
    for (let s = s1 + 3; s < L - 1; s += 1.55) { const m = P(s, 2.15, 1.75); props.box(...m, 1.42, 1.45, 0.12, yaw, pc('#b4b1a9')); fine.box(...P(s + 0.77, 2.2, 1.8), 0.1, 1.6, 0.22, yaw, pc('#c4c1b9')); }
    canopy([P(s1 + 4, 0, 0), P(s1 + 24, 0, 0)].map((p) => [p[0], p[2]]), 0, 20, 2.0, 3.7, '#7f8a90'); for (const s of [s1 + 10, s1 + 45, s1 + 74]) { const m = P(s, -1.2, 0); nameBoard(m[0], m[2], ux, uz, 'RUBÉN DARÍO', '#8e1f2b'); }
    for (const q of [-1, 1]) texts.push({ s: 'RUBÉN DARÍO', c: P(s0 + 6, q * 2.86, y0 + hh + 0.24), nx: -uz * q, nz: ux * q, h: 0.42, col: '#ffffff', bg: '#8e1f2b', max: 3.2, min: 3.2, glow: 0.6 });
    for (let s = s1 + 6; s < L; s += 13) { const m = P(s, -1.7, 0); props.tube([m[0], G + 1, m[2]], [m[0], G + 5.2, m[2]], 0.05, 0.04, pc('#6d7276'), 5); lathe(props, m[0], G + 5.2, m[2], [[0.1, 0], [0.42, 0.28], [0.42, 0.34], [0, 0.4]], pc('#fff1dc', [3.5, 0.1]), 10); }
  }

  // ---------- la pasarela peatonal sobre las vías del San Martín: reticulado de hierro y techo curvo de chapa ----------
  for (const b of Z.bridges) {
    const [A, B] = pairs(b), run = (p, q, y0, y1) => { const [ux, uz, L] = dirOf(p, q), n = Math.max(2, Math.round(L / 2.1)), P = (s, o, y) => [p[0] + ux * s - uz * o, G + y0 + (y1 - y0) * s / L + y, p[1] + uz * s + ux * o], ir = pc('#4d5a63');
      for (let k = 0; k <= n; k++) { const s = k / n * L; for (const o of [-1.15, 1.15]) { props.tube(P(s, o, 0), P(s, o, 2.35), 0.06, 0.06, ir, 4); if (k < n) { const s2 = (k + 1) / n * L; fine.tube(P(s, o, k % 2 ? 0.05 : 2.3), P(s2, o, k % 2 ? 2.3 : 0.05), 0.045, 0.045, ir, 4); } } }
      for (const o of [-1.15, 1.15]) for (const y of [0, 1.05, 2.35]) props.tube(P(0, o, y), P(L, o, y), 0.07, 0.07, ir, 4); if (y0 === y1) props.quad(P(0, -1.1, 0.06), P(L, -1.1, 0.06), P(L, 1.1, 0.06), P(0, 1.1, 0.06), [0, 1, 0], pc('#a9a69e')); else { const st = Math.round(Math.abs(y1 - y0) / 0.18); for (let k = 0; k < st; k++) { const c = P((k + 0.5) / st * L, 0, 0.02); props.box(c[0], c[1], c[2], L / st + 0.06, 0.09, 2.2, -Math.atan2(uz, ux), pc('#8f8c85')); } }
      for (let k = 0; k < 7; k++) { const a0 = Math.PI * k / 7, a1 = Math.PI * (k + 1) / 7, q0 = [Math.cos(a0) * 1.35, 2.35 + Math.sin(a0) * 0.75], q1 = [Math.cos(a1) * 1.35, 2.35 + Math.sin(a1) * 0.75]; wall(null, [P(0, q1[0], q1[1]), P(L, q1[0], q1[1]), P(L, q0[0], q0[1]), P(0, q0[0], q0[1])].reverse(), 9, '#93a2ab', '#93a2ab', L, 0.7, 3, 1, [0, 0.7, L, 0.7, L, 0, 0, 0]); } };
    run(A, B, 5.7, 5.7); run([A[0] + 0.5, A[1] + 11.4], [A[0], A[1] + 1], 0, 5.7); const [ux, uz, L] = dirOf(A, B); run([B[0] + 1.6, B[1] + 10], [B[0] - 0.2, B[1] + 1], 1, 5.7);
    for (const s of [0.6, L * 0.5, L - 0.6]) for (const o of [-1.1, 1.1]) props.tube([A[0] + ux * s - uz * o, G, A[1] + uz * s + ux * o], [A[0] + ux * s - uz * o, G + 5.7, A[1] + uz * s + ux * o], 0.13, 0.11, pc('#4d5a63'), 6);
  }

  // ---------- la esquina de la iglesia ----------
  const C = church(Z, G);
  if (C) {
    const { L: K, P } = C, br = '#86452f', W4 = (a0, b0, a1, b1, h0, h1, st, col, fl, L) => { const A = P(a0, b0, h0), B = P(a1, b1, h0); wall(null, [A, B, [B[0], G + h1, B[2]], [A[0], G + h1, A[2]]], st, col, '#ece8df', L, h1 - h0, 2.7, fl, null, 0.62); };
    // la casa de ladrillo sobre Isabel la Católica, con techo de tejas a dos aguas y galería
    const a0 = 7.5, a1 = 12.6, b0 = 13.4, b1 = 25.6, h = 3.1; const F = [[a0, b0, a0, b1], [a0, b1, a1, b1], [a1, b1, a1, b0], [a1, b0, a0, b0]]; const o = P(10, 19, 0);
    for (const [q0, q1, q2, q3] of F) { const A = P(q0, q1), B = P(q2, q3), m = [(A[0] + B[0]) / 2 - o[0], (A[2] + B[2]) / 2 - o[2]], e = [B[0] - A[0], B[2] - A[2]], L = Math.hypot(...e); if (-e[1] * m[0] + e[0] * m[1] > 0 ? true : false) W4(q0, q1, q2, q3, 0, h, 0, br, 17, L); else W4(q2, q3, q0, q1, 0, h, 0, br, 17, L); }
    const am = (a0 + a1) / 2, rf = (p) => { const A = new THREE.Vector3(...p[0]), n = new THREE.Vector3(...p[1]).sub(A).cross(new THREE.Vector3(...p[3]).sub(A)); wall(null, n.y > 0 ? p : [p[1], p[0], p[3], p[2]], 7, '#8d5a40', '#8d5a40', 13, 3.2); };
    rf([P(a0 - 0.5, b0 - 0.4, h - 0.25), P(a0 - 0.5, b1 + 0.4, h - 0.25), P(am, b1 + 0.4, h + 1.75), P(am, b0 - 0.4, h + 1.75)]); rf([P(a1 + 0.5, b1 + 0.4, h - 0.25), P(a1 + 0.5, b0 - 0.4, h - 0.25), P(am, b0 - 0.4, h + 1.75), P(am, b1 + 0.4, h + 1.75)]); rf([P(a0 - 0.3, b0 - 2, h - 0.75), P(a0 - 0.3, b0, h - 0.75), P(a1, b0, h - 0.1), P(a1, b0 - 2, h - 0.1)]);
    for (const b of [b0, b1]) for (const f of [1]) { const t = [P(a0, b, h), P(a1, b, h), P(am, b, h + 1.7)]; props.tri(t, [0, 0, 0].map((_, k) => (k === 1 ? 0 : (k ? K.v[1] : K.v[0]) * (b === b0 ? -1 : 1))), pc(br)); } for (const a of [a0 + 0.1, a1 - 0.2]) { const c = P(a, b0 - 1.8, 1.2); props.box(...c, 0.28, 2.4, 0.28, 0, pc(br)); }
    // reja negra sobre murito blanco, con el portón en la ochava
    const fen = (a, b, c, d, gate) => { const A = P(a, b), B = P(c, d), L = Math.hypot(B[0] - A[0], B[2] - A[2]), yaw = -Math.atan2(B[2] - A[2], B[0] - A[0]), mx = (A[0] + B[0]) / 2, mz = (A[2] + B[2]) / 2; if (!gate) props.box(mx, G + 0.32, mz, L, 0.64, 0.24, yaw, pc('#eeece6')); const y0 = gate ? 0.1 : 0.7; for (const y of [y0, 1.35, 2.15]) props.box(mx, G + y, mz, L, 0.05, 0.05, yaw, pc('#141618')); for (let s = 0; s <= L; s += 0.13) fine.box(A[0] + (B[0] - A[0]) * s / L, G + (y0 + 2.2) / 2, A[2] + (B[2] - A[2]) * s / L, 0.02, 2.2 - y0, 0.02, yaw, pc('#141618')); for (const p of [A, B]) props.box(p[0], G + 1.15, p[2], 0.1, 2.3, 0.1, yaw, pc('#141618')); };
    fen(6.8, 13.3, 6.8, 9.2); fen(6.8, 9.2, 9.2, 6.8, 1); fen(9.2, 6.8, 12.4, 6.8);
    // limonero, plantas y el árbol de la vereda
    instBy(crown(311, 40, 1.1, 1.1, 0.4), mLeaf, [P(11, 11.3, 1.7)], (p) => [p[0], p[2]], (X, p) => { X.position.set(...p); X.rotation.set(0, 0, 0); X.scale.setScalar(1); }, (c) => c.set('#5d8a34')); for (let k = 0; k < 16; k++) { const p = P(11 + (hash(k) - 0.5) * 2, 11.3 + (hash(k + 9) - 0.5) * 2, 1.2 + hash(k + 4) * 1.2); lathe(fine, ...p, [[0, 0], [0.06, 0.05], [0, 0.12]], pc('#e8c21a'), 6); } props.tube(P(11, 11.3, 0), P(11, 11.3, 1.4), 0.07, 0.05, pc('#5a4632'));
    H.extraTrees = [P(14.5, 5.3), P(23, 5.3)];
    // poste de la esquina con la base pintada de verde, como todos los de la zona
    const p = P(5.4, 8.5); props.tube([p[0], G, p[2]], [p[0], G + 8, p[2]], 0.14, 0.1, pc('#7a6a56'), 7); props.tube([p[0], G, p[2]], [p[0], G + 2, p[2]], 0.15, 0.145, pc('#3f9c78'), 7);
  }

  // ---------- la plaza Ravenscroft y las otras ----------
  for (const [x, z] of Z.pt.banco) { const y = hash(x + z) < 0.5 ? 0 : 1.57; props.box(x, G + 0.45, z, 2, 0.12, 0.5, y, pc('#bdb9b0')); for (const s of [-0.75, 0.75]) props.box(x + Math.cos(y) * s, G + 0.2, z - Math.sin(y) * s, 0.2, 0.42, 0.42, y, pc('#a9a59b')); }
  for (const [x, z] of Z.pt.juegos) { // cúpula para trepar, tobogán y hamacas
    const col = ['#d8332a', '#f0b31c', '#2f7fc2', '#38a04a']; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI; let q = null; for (let j = 0; j <= 10; j++) { const t = j / 10 * Math.PI, r = 2.6, p = [x + Math.cos(a) * Math.cos(t) * r, G + Math.sin(t) * 2.3, z + Math.sin(a) * Math.cos(t) * r]; if (q) props.tube(q, p, 0.035, 0.035, pc(col[k % 4]), 5); q = p; } }
    const sx = x + 6, sz = z + 1; props.box(sx, G + 1.5, sz, 1.1, 0.08, 1.1, 0, pc('#38a04a')); for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) props.tube([sx + a, G, sz + b], [sx + a, G + 2.5, sz + b], 0.05, 0.05, pc('#2f7fc2'), 5); props.quad([sx + 0.4, G + 1.5, sz + 0.5], [sx - 0.4, G + 1.5, sz + 0.5], [sx - 0.4, G + 0.25, sz + 3], [sx + 0.4, G + 0.25, sz + 3], [0, 0.9, 0.45], pc('#d8332a')); for (let k = 0; k < 5; k++) props.box(sx, G + 0.25 + k * 0.28, sz - 0.6 - (4 - k) * 0.18, 0.9, 0.05, 0.16, 0, pc('#f0b31c'));
    const hx = x - 1, hz = z + 6; for (const s of [-2.4, 2.4]) { props.tube([hx + s, G, hz - 0.9], [hx + s, G + 2.5, hz], 0.05, 0.05, pc('#2f7fc2'), 5); props.tube([hx + s, G, hz + 0.9], [hx + s, G + 2.5, hz], 0.05, 0.05, pc('#2f7fc2'), 5); } props.tube([hx - 2.4, G + 2.5, hz], [hx + 2.4, G + 2.5, hz], 0.05, 0.05, pc('#2f7fc2'), 5); for (const s of [-1.3, 0, 1.3]) { for (const e of [-0.2, 0.2]) fine.tube([hx + s + e, G + 2.5, hz], [hx + s + e, G + 0.55, hz], 0.012, 0.012, pc('#55595c'), 4); props.box(hx + s, G + 0.53, hz, 0.5, 0.05, 0.24, 0, pc('#d8332a')); }
  }
  for (const [x, z, n] of Z.pt.memoria) {
    if (/Cabildo/.test(n)) { // paredón colonial blanco con mayólica azul, mirando a la plaza
      const F = frame(x, z, -1, 0), wh = '#f0eee8'; box(F, 0, 0, 1.3, 3.4, 2.6, 0.5, wh); box(F, 0, 0.27, 1.55, 1.7, 1.4, 0.04, '#dfe4ea'); for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if (hash(i * 5 + j) < 0.75) box(F, -0.68 + i * 0.27, 0.3, 1.02 + j * 0.27, 0.2, 0.16, 0.02, '#3d5f96', E0, fine); for (const s of [-1, 1]) { box(F, s * 2.1, 0, 0.95, 0.9, 1.9, 0.55, wh); lathe(props, ...F.P(s * 2.1, 0, 1.9), [[0.12, 0], [0.24, 0.12], [0.2, 0.42], [0.05, 0.62]], pc(wh), 10); } for (let k = -5; k <= 5; k++) box(F, k * 0.28, 0, 2.6 + 0.42 * Math.cos(k / 5 * 1.5), 0.29, 0.84 * Math.cos(k / 5 * 1.5) + 0.02, 0.5, wh); box(F, 0, 0, 0.12, 5.4, 0.24, 1.3, '#cbc7bc');
    } else { const madre = /Madre/.test(n), st = pc(madre ? '#d9d6cd' : '#b8b2a4'), br = pc(madre ? '#ece9e2' : '#5b4a34'); props.box(x, G + 0.15, z, 2.6, 0.3, 2.6, 0, pc('#b9b5ab')); props.box(x, G + 0.95, z, madre ? 1 : 1.8, 1.4, 0.9, 0, st); if (madre) { lathe(props, x, G + 1.65, z, [[0.38, 0], [0.34, 0.5], [0.2, 0.95], [0.26, 1.2], [0.1, 1.42], [0.09, 1.48], [0.14, 1.6], [0.1, 1.78], [0, 1.82]], br, 12); lathe(props, x + 0.2, G + 2.55, z + 0.18, [[0, 0], [0.14, 0.1], [0.1, 0.3], [0, 0.42]], br, 8); } else for (const s of [-0.45, 0.45]) lathe(props, x + s, G + 1.65, z, [[0.24, 0], [0.26, 0.18], [0.08, 0.32], [0.13, 0.46], [0.13, 0.6], [0, 0.72]], br, 10); }
  }
  // paradas de colectivo: refugio verde de la zona
  for (const [x, z] of Z.pt.parada) { if (isRoad(cell(x, z))) continue; const y = Math.abs(x) > 60 && Math.abs(x) < 90 ? 1.57 : 0, c = Math.cos(y), s = Math.sin(y), q = (a, b, h) => [x + a * c + b * s, G + h, z - a * s + b * c]; for (const a of [-1.5, 1.5]) for (const b of [-0.6, 0.6]) props.tube(q(a, b, 0), q(a, b, 2.4), 0.05, 0.05, pc('#2fae4a'), 5); props.box(...q(0, 0, 2.46), 3.6, 0.12, 1.7, y, pc('#e6e8e6'), true); props.box(...q(0, 0.6, 1.3), 3, 1.4, 0.04, y, pc('#9fc3b4', [0.1, 0.05])); props.box(...q(0, 0.3, 0.48), 2.4, 0.07, 0.36, y, pc('#2fae4a')); }
  // faroles bajos de los senderos: poste gris con pantalla en cono
  const lampAt = []; for (const r of roads) if (r.k === 3) walk(r.ps, 24, 6, (x, z, ux, uz) => { const X = x - uz * 1.7, W = z + ux * 1.7; if (cell(X, W) !== 2 || lampAt.some((l) => Math.hypot(l[0] - X, l[1] - W) < 14)) return; lampAt.push([X, W]); }); H.plazaLamps = lampAt;
  for (const [x, z] of lampAt) { props.tube([x, G, z], [x, G + 3.7, z], 0.06, 0.05, pc('#5d666b'), 6); for (let k = 0; k < 4; k++) { const a = k * 1.571; fine.tube([x, G + 3.7, z], [x + Math.cos(a) * 0.36, G + 4.25, z + Math.sin(a) * 0.36], 0.02, 0.02, pc('#4b5358'), 4); } lathe(props, x, G + 4.25, z, [[0, 0], [0.36, 0.01]], pc('#fff2dd', [4.5, 0]), 10); lathe(props, x, G + 4.28, z, [[0.42, 0], [0.42, 0.07], [0, 0.2]], pc('#4b5358'), 10); }
  // palmeras de la estación
  for (const [x, z, h] of [[-297, -186, 8.5], [-306, -262, 7.5], [-318, -283, 7]]) { if (isRoad(cell(x, z))) continue; props.tube([x, G, z], [x + 0.2, G + h, z], 0.42, 0.34, pc('#6b563d'), 9); for (let k = 0; k < 34; k++) { const a = hash(k * 3.1) * 6.283, up = 0.75 - hash(k * 5.7) * 1.35, l = 3.4 + hash(k) * 0.8; let q = [x + 0.2, G + h, z]; for (let j = 1; j <= 5; j++) { const t = j / 5, r = l * t, p = [x + 0.2 + Math.cos(a) * r * 0.92, G + h + up * r - t * t * 2.1, z + Math.sin(a) * r * 0.92], w = 0.34 * (1.15 - t), sx = -Math.sin(a) * w, sz = Math.cos(a) * w; props.quad([q[0] - sx, q[1] - 0.12, q[2] - sz], [q[0] + sx, q[1] - 0.12, q[2] + sz], [p[0] + sx * 0.8, p[1] - 0.12, p[2] + sz * 0.8], [p[0] - sx * 0.8, p[1] - 0.12, p[2] - sz * 0.8], [0, 1, 0], pc(up < -0.35 ? '#7d6f45' : '#4f6b34')); q = p; } } }

  // ---------- veredas del barrio: postes con cables, y cercos en los frentes con jardín (aproximados) ----------
  const inPark = (() => { const A = Z.areas.map((a) => pairs(a.p)); return (x, z) => A.some((p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }); })();
  const railNear = (x, z) => Z.rails.some((r) => { const p = pairs(r.p); for (let i = 1; i < p.length; i++) { const [ux, uz, L] = dirOf(p[i - 1], p[i]), s = Math.max(0, Math.min(L, (x - p[i - 1][0]) * ux + (z - p[i - 1][1]) * uz)); if (Math.hypot(p[i - 1][0] + ux * s - x, p[i - 1][1] + uz * s - z) < 9) return true; } return false; });
  const wires = [];
  for (const r of roads) { if (r.k || !r.g || r.w > 5.5) continue; const len = lenOf(r.ps); let last = null;
    walk(r.ps, 27, 8, (x, z, ux, uz) => { const o = r.w + 1.3, X = x - uz * o, W = z + ux * o; if (Math.hypot(X - Z.x, W - Z.z) > Z.r || isRoad(cell(X, W))) { last = null; return; } const h = 7.6 + hash(X) * 0.8; props.tube([X, G, W], [X + (hash(W) - 0.5) * 0.25, G + h, W], 0.13, 0.09, pc('#6f5f4c'), 7); props.tube([X, G, W], [X, G + 1.7, W], 0.14, 0.137, pc(hash(X + W) < 0.6 ? '#3f9c78' : '#c9c6bc'), 7); props.box(X, G + h - 0.35, W, 1.1, 0.09, 0.09, Math.atan2(ux, uz), pc('#5d4f3e')); const T = [X, h, W, ux, uz]; if (last) for (const [q, y] of [[-0.5, -0.3], [0, -0.3], [0.5, -0.3], [0.1, -1.1], [0.1, -1.4]]) { let a = null; for (let k = 0; k <= 6; k++) { const t = k / 6, p = [last[0] + (X - last[0]) * t - uz * q, G + last[1] + (h - last[1]) * t + y - Math.sin(t * Math.PI) * 0.55, last[2] + (W - last[2]) * t + ux * q]; if (a) wires.push(...a, ...p); a = p; } } last = T; });
    for (const sd of [-1, 1]) walk(r.ps, 9, 6, (x, z, ux, uz, s) => { if (s > len - 7) return; const o = r.w + 3.75, X = x - uz * o * sd, W = z + ux * o * sd, ox = X - uz * sd * 0.9, oz = W + ux * sd * 0.9; if (Math.hypot(X - Z.x, W - Z.z) > Z.r - 6 || cell(X, W) !== 2 && cell(X, W) !== 0 || cell(ox, oz) !== 2 || inPark(ox, oz) || railNear(X, W)) return; for (const e of [-3.8, 3.8]) if (![0, 2].includes(cell(X + ux * e, W + uz * e))) return; if (Z.hitos.some((h) => Math.hypot(h.x - X, h.z - W) < 34)) return;
      const k = hash(Math.round(X) * 1.7 + Math.round(W) * 3.1), yaw = -Math.atan2(uz, ux), seg = (c, w, y, h, d, col) => props.box(X + ux * c, G + y, W + uz * c, w, h, d, yaw, pc(col)), gate = 1.5;
      if (k < 0.34) { for (const [c, w] of [[-1.9, 5.0], [3.7, 1.6]]) seg(c, w, 0.35, 0.7, 0.2, k < 0.15 ? '#dcd6c8' : '#8a6150'); for (const y of [0.75, 1.75]) seg(-0.05, 8.9, y, 0.05, 0.05, '#1b1e20'); for (let q = -4.4; q <= 4.4; q += 0.15) fine.box(X + ux * q, G + 1.25, W + uz * q, 0.02, 1.05, 0.02, yaw, pc('#1b1e20')); }
      else if (k < 0.58) { seg(-1.2, 6.4, 0.85, 1.7, 0.75, k < 0.46 ? '#3f5a2b' : '#4a6531'); seg(3.6, 1.6, 0.95, 1.9, 0.06, '#4a3626'); }
      else if (k < 0.85) { seg(-1.0, 6.9, 1.0, 2.0, 0.18, ['#d8d2c4', '#e8e3d8', '#b9a98e', '#8a6150'][Math.floor(k * 40) % 4]); seg(-1.0, 7.0, 2.04, 0.08, 0.28, '#a8523a'); seg(3.55, 2.0, 1.0, 2.0, 0.07, k < 0.7 ? '#4a3626' : '#2e3a35'); }
      else { for (let q = -4.4; q <= 4.4; q += 1.1) fine.box(X + ux * q, G + 0.6, W + uz * q, 0.09, 1.2, 0.09, yaw, pc('#cfcabd')); } }); }
  // arbolitos de los jardines y fondos, donde el mapa no tiene nada (aproximados)
  H.gardens = []; for (let x = Z.x - Z.r; x < Z.x + Z.r; x += 11) for (let z = Z.z - Z.r; z < Z.z + Z.r; z += 11) { const X = x + hash(x * 1.3 + z) * 9, W = z + hash(z * 1.7 + x) * 9; if (hash(X + W * 2) > 0.42 || Math.hypot(X - Z.x, W - Z.z) > Z.r - 8 || inPark(X, W) || railNear(X, W)) continue; let ok = true; for (let a = -3; a <= 3 && ok; a += 1.5) for (let b = -3; b <= 3; b += 1.5) if (cell(X + a, W + b) !== 2) { ok = false; break; } if (ok && !Z.hitos.some((h) => Math.hypot(h.x - X, h.z - W) < 34)) H.gardens.push([X, 0, W]); }
  H.wires = wires;
}
