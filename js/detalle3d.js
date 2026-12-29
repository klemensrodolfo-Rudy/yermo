// Zonas con detalle fino de los mundos reales (la primera: el Obelisco y unas cinco cuadras a la redonda).
// Usa las formas exactas que guarda tools/osm/detalle.mjs (data/ba_obelisco.json) y las fichas de tools/osm/detalles.json.
// Todo va en pocas mallas grandes: fachadas, suelo, piezas, carteles, pantallas y árboles. Los autos y el tránsito, en detalleTransito.js.
import * as THREE from 'three';
import { makeMaterials } from './detalleGL.js';
import { createTraffic } from './detalleTransito.js';
import { hurlinghamGround, hurlinghamScene } from './detalleHurlingham.js';
import { createTrains } from './detalleTrenes.js';

const hash = (n) => { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lin = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const SIDE = { N: [0, -1], S: [0, 1], E: [1, 0], O: [-1, 0] };
const pause = () => new Promise((r) => setTimeout(r));

// junta geometría con los atributos que se le pidan (posición, normal y uv van siempre)
class Bag {
  constructor(extra = {}) { this.p = []; this.n = []; this.u = []; this.i = []; this.extra = extra; this.x = Object.fromEntries(Object.keys(extra).map((k) => [k, []])); }
  get v() { return this.p.length / 3; }
  quad(a, b, c, d, n, ex, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { // a,b,c,d en sentido antihorario visto desde n
    const o = this.v; this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.n.push(...n); for (const q in this.x) this.x[q].push(...ex[q]); }
    this.u.push(...uv); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  tri(ps, n, ex) { const o = this.v; for (const p of ps) { this.p.push(...p); this.n.push(...n); this.u.push(0, 0); for (const q in this.x) this.x[q].push(...ex[q]); } for (let k = 0; k < ps.length; k += 3) this.i.push(o + k, o + k + 1, o + k + 2); }
  // caja: centro, medidas, giro, y qué caras (por defecto todas menos la de abajo)
  box(cx, cy, cz, w, h, d, yaw, ex, bottom = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c], R = (x, z) => [x * c + z * s, 0, -x * s + z * c];
    const a = w / 2, b = h / 2, e = d / 2;
    this.quad(P(-a, -b, e), P(a, -b, e), P(a, b, e), P(-a, b, e), R(0, 1), ex); this.quad(P(a, -b, -e), P(-a, -b, -e), P(-a, b, -e), P(a, b, -e), R(0, -1), ex);
    this.quad(P(a, -b, e), P(a, -b, -e), P(a, b, -e), P(a, b, e), R(1, 0), ex); this.quad(P(-a, -b, -e), P(-a, -b, e), P(-a, b, e), P(-a, b, -e), R(-1, 0), ex);
    this.quad(P(-a, b, e), P(a, b, e), P(a, b, -e), P(-a, b, -e), [0, 1, 0], ex); if (bottom) this.quad(P(-a, -b, -e), P(a, -b, -e), P(a, -b, e), P(-a, -b, e), [0, -1, 0], ex);
  }
  // tubo entre dos puntos
  tube(a, b, r0, r1, ex, seg = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = d.clone().cross(u).normalize(), t = s.clone().cross(d);
    const at = (P, r, k) => { const q = (k / seg) * Math.PI * 2, n = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(t, Math.sin(q)); return [P.clone().addScaledVector(n, r).toArray(), n.toArray()]; };
    for (let k = 0; k < seg; k++) { const [p0, n0] = at(A, r0, k), [p1] = at(A, r0, k + 1), [q0] = at(B, r1, k), [q1] = at(B, r1, k + 1); this.quad(p1, p0, q0, q1, n0, ex); }
  }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    for (const k in this.x) g.setAttribute(k, new THREE.Float32BufferAttribute(this.x[k], this.extra[k])); g.setIndex(this.i); return g;
  }
}
// contorno de una cúpula, un farol o un copón: puntos [radio, alto] girados alrededor de un eje
function lathe(bag, cx, cy, cz, prof, ex, seg = 14) {
  for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
    for (let j = 1; j < prof.length; j++) { const [r0, y0] = prof[j - 1], [r1, y1] = prof[j], dy = y1 - y0, dr = r1 - r0, l = Math.hypot(dy, dr) || 1;
      bag.quad([cx + Math.cos(a1) * r0, cy + y0, cz + Math.sin(a1) * r0], [cx + Math.cos(a0) * r0, cy + y0, cz + Math.sin(a0) * r0], [cx + Math.cos(a0) * r1, cy + y1, cz + Math.sin(a0) * r1], [cx + Math.cos(a1) * r1, cy + y1, cz + Math.sin(a1) * r1], [Math.cos(am) * dy / l, -dr / l, Math.sin(am) * dy / l], ex); } }
}

export async function createDetalle(ctx, D, Zm, GROUND) {
  const { scene, uniforms: U, renderer } = ctx;
  const Z = await (await fetch(new URL(`../data/${Zm.file}.json`, import.meta.url))).json();
  const G = GROUND + 1; // altura de la vereda
  const M = makeMaterials(U), grp = new THREE.Group(); grp.name = 'detalle';
  const disp = [], keep = (o) => { disp.push(o); return o; };
  const cell = (x, z) => { const i = Math.floor(x) - D.x0 + (Math.floor(z) - D.z0) * D.w; return D.cls[i]; };
  const isRoad = (c) => c === 1 || c === 6 || c === 7;
  // las mallas grandes se parten en manzanas de 110 m: se dibuja sólo lo que entra en cuadro y, lo chico, sólo de cerca
  const CELL = 110, blocks = [], bk = (x, z) => Math.floor((x - Z.x) / CELL) + ',' + Math.floor((z - Z.z) / CELL);
  const track = (m, x, z, o) => { blocks.push({ m, x, z, far: o.far || 1e9, near: o.near || 0 }); };
  const split = (bag, mat, o = {}) => {
    const cells = new Map(), P = bag.p, I = bag.i;
    for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, q = bk((P[a] + P[b] + P[c]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3); let l = cells.get(q); if (!l) cells.set(q, (l = [])); l.push(I[k], I[k + 1], I[k + 2]); }
    for (let l of cells.values()) {
      if (o.rev) { const q = []; for (let k = l.length - 3; k >= 0; k -= 3) q.push(l[k], l[k + 1], l[k + 2]); l = q; }
      const map = new Map(), idx = new (l.length > 65000 ? Uint32Array : Uint32Array)(l.length); l.forEach((v, k) => { let n = map.get(v); if (n == null) map.set(v, (n = map.size)); idx[k] = n; });
      const g = new THREE.BufferGeometry(), old = [...map.keys()], take = (src, n) => { const a = new Float32Array(old.length * n); old.forEach((v, k) => { for (let j = 0; j < n; j++) a[k * n + j] = src[v * n + j]; }); return new THREE.BufferAttribute(a, n); };
      g.setAttribute('position', take(bag.p, 3)); g.setAttribute('normal', take(bag.n, 3)); g.setAttribute('uv', take(bag.u, 2)); for (const k in bag.x) g.setAttribute(k, take(bag.x[k], bag.extra[k])); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
      const m = add(g, mat, { ...o, cull: true }), c = g.boundingSphere.center; track(m, c.x, c.z, o);
    }
  };
  const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(keep(geo), mat); m.frustumCulled = o.cull ?? false; m.matrixAutoUpdate = false; if (o.cast) m.layers.enable(2); if (o.order) m.renderOrder = o.order; grp.add(m); return m; };
  const E0 = [0, 0];
  const pc = (c, e = E0) => ({ aCol: typeof c === 'string' ? lin(c) : c, aE: e });

  // ---------- estilos por defecto (los que no tienen ficha): colores y tipos que se repiten en la zona ----------
  const PAL = ['#d8cdb4', '#cfc3aa', '#e2dccd', '#c9bfa9', '#ddd6c4', '#b9ad97', '#d5cfc2', '#c4bbab', '#e6e2d8', '#bfb39a'];
  // los colores del mapa vienen muy puros: se apagan un poco, como la pintura al sol
  const tone = (c) => { const k = new THREE.Color(c), h = {}; k.getHSL(h, THREE.SRGBColorSpace); return '#' + k.setHSL(h.h, Math.min(h.s * 0.42, 0.34), Math.min(0.84, h.l * 0.96), THREE.SRGBColorSpace).getHexString(); };
  const CASA = ['#ece8df', '#e6dcc4', '#f1efe9', '#d9c7a4', '#e3d9c9', '#cfd6d2', '#e9d8c2', '#d8d2c6', '#c9b79a'], TEJA = ['#8f4c36', '#82452f', '#98593f', '#6f4233', '#625f5b'];
  const styleOf = (b) => {
    if (Z.barrio) { // casas y locales de barrio: planta baja o dos plantas, revoque o ladrillo, tejas o terraza
      const f = Z.fichas[b.i] || {}, s = hash(b.i % 9973 + 0.37), s2 = hash(b.i % 7919 + 5.1), h = f.alto || b.h, big = h > 6.4, com = b.w.some((w) => w[4] === 2), lad = !f.color && s2 < 0.3;
      const o = { estilo: 0, paso: 2.9 + s * 0.8, piso: 3, base: 0, com, casa: !com || h > 5, lad, teja: !com && !big && s > 0.28, tejaC: TEJA[Math.floor(s2 * 37 % TEJA.length)], color: lad ? ['#7d5546', '#85594a', '#6f4c40'][Math.floor(s * 3)] : CASA[Math.floor(s * 97 % CASA.length)], alto: h, ...f };
      o.moldura ||= lad ? '#e8e4da' : '#f3f1eb'; return o;
    }
    const f = Z.fichas[b.i]; const s = hash(b.i % 9973 + 0.37), s2 = hash(b.i % 7919 + 5.1), h = f?.alto || b.h;
    const d = h > 60 ? { estilo: s < 0.5 ? 5 : 2 } : { estilo: h < 9 ? 0 : s < 0.34 ? 1 : s < 0.76 ? 0 : s < 0.9 ? 5 : 3 };
    const o = { paso: d.estilo === 5 ? 1.8 + s2 : 2.9 + s2 * 0.7, piso: 3.05 + s * 0.4, base: h < 7 ? Math.min(h - 0.9, 4.4) : 4.5 + Math.floor(s2 * 2) * 0.8, color: b.c && /^#|^[a-z]+$/i.test(b.c) ? tone(b.c) : PAL[Math.floor(s2 * PAL.length)], ...d, ...(f || {}) };
    if (o.estilo === 2 && !f?.color) o.color = '#37424d';
    o.moldura ||= '#' + new THREE.Color(o.color).lerp(new THREE.Color('#ffffff'), 0.3).getHexString(); o.alto = h; return o;
  };

  const walls = new Bag({ aDim: 4, aPar: 4, aCol: 3, aTrim: 3 }), props = new Bag({ aCol: 3, aE: 2 }), fine = new Bag({ aCol: 3, aE: 2 }), leds = new Bag({ aCol: 3 }), texts = [];
  const acs = [], rails = [];
  let done = 0;
  for (const b of Z.buildings) {
    if (++done % 60 === 0) await pause();
    if (Z.fichas[b.i]?.omitir) continue;
    const S = styleOf(b), H = S.alto, n = b.p.length / 2, P = (i) => [b.p[((i + n) % n) * 2], b.p[((i + n) % n) * 2 + 1]], sd = hash(b.i % 104729 + 0.7);
    const col = lin(S.color), trim = lin(S.moldura), info = [];
    // lados completos, con su normal hacia afuera; u crece hacia la derecha mirando la pared
    for (const [i, t0, t1, y0, st] of b.w) {
      const a = P(i), c = P(i + 1), L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = ((c[1] - a[1]) / L) * b.s, nz = (-(c[0] - a[0]) / L) * b.s;
      // T = arriba × normal: el sentido de u en el material
      const T = [nz, -nx], fwd = (c[0] - a[0]) * T[0] + (c[1] - a[1]) * T[1] > 0, O = fwd ? a : c;
      const u0 = (fwd ? t0 : 1 - t1) * L, u1 = (fwd ? t1 : 1 - t0) * L;
      const Q = (u, y, o = 0) => [O[0] + T[0] * u + nx * o, G + y, O[1] + T[1] * u + nz * o];
      const near = Math.hypot(O[0] - Z.x, O[1] - Z.z);
      const street = !!st, shopW = Z.barrio && st === 2, flags = (street ? 1 : 0) + (S.casa && !shopW ? 8 : 0) + (S.lad ? 16 : 0), dim = [L, H, shopW ? Math.min(3.7, H - 0.1) : street ? S.base : 0, S.estilo], par = [S.paso, S.piso, sd, flags];
      const ex = { aDim: dim, aPar: par, aCol: col, aTrim: trim };
      const yb = y0 > 0 ? Math.max(0, y0 - 1.4) : 0; // baja un poco más que el techo vecino, para que no quede una ranura
      walls.quad(Q(u0, yb), Q(u1, yb), Q(u1, H), Q(u0, H), [nx, 0, nz], ex, [u0, yb, u1, yb, u1, H, u0, H]);
      const W = { i, L, u0, u1, y0, nx, nz, Q, street, yaw: Math.atan2(nx, nz), near }; info.push(W);
      if (!street || L < 2.5 || u1 - u0 < 2.5) continue;
      const mold = (y, h, d, c2 = trim) => { const m = Q((u0 + u1) / 2, y + h / 2, d / 2 - 0.02); props.box(m[0], m[1], m[2], u1 - u0 + d * 1.2, h, d, W.yaw, pc(c2), true); };
      const top = S.estilo === 1 ? 1.2 : 0.9;
      if (Z.barrio) { if (S.estilo !== 2 && !S.teja) mold(H - 0.12, 0.14, 0.14); if (shopW && H > 3.5) { const m = Q((u0 + u1) / 2, 3.55, 0.75); props.box(...m, u1 - u0, 0.16, 1.5, W.yaw, pc(hash(sd * 77) < 0.5 ? '#b9b5ab' : S.moldura), true); } }
      else if (y0 < H - 3 && S.estilo !== 4 && S.estilo !== 2) { // cornisa y molduras que asoman de verdad
        mold(H - top - 0.02, 0.34, S.estilo === 1 ? 0.62 : 0.38); mold(H - top - 0.26, 0.24, S.estilo === 1 ? 0.36 : 0.2); mold(H - 0.14, 0.16, 0.16);
        if (y0 < S.base) mold(S.base - 0.3, 0.3, 0.26);
      }
      const nf = Math.max(1, Math.floor((H - top - S.base) / S.piso + 0.35)), f0 = (H - top - S.base) / nf;
      if (S.estilo === 1 && nf > 3) { // línea fuerte sobre el primer piso y bajo el último, con canes
        for (const k of [1, nf - 1]) { const y = S.base + f0 * k; if (y > y0) { mold(y - 0.24, 0.24, k === 1 ? 0.95 : 0.5); if (near < 330) { for (let u = u0 + 0.7; u < u1 - 0.4; u += 1.45) { const q = Q(u, y - 0.45, 0.2); fine.box(...q, 0.22, 0.42, 0.42, W.yaw, pc(trim)); } if (k === 1) { const r = Q((u0 + u1) / 2, y + 0.95, 0.86); props.box(...r, u1 - u0, 0.12, 0.16, W.yaw, pc(trim)); for (let u = u0 + 0.2; u < u1; u += 0.42) { const q = Q(u, y + 0.45, 0.86); fine.box(...q, 0.11, 0.9, 0.11, W.yaw, pc(trim)); } } } } }
      }
      if (S.estilo === 3) for (let k = 0; k < nf; k++) { // balcones corridos: losa y baranda llena
        const y = S.base + f0 * k; if (y < y0) continue; const s1 = Q((u0 + u1) / 2, y - 0.02, 0.6), s2 = Q((u0 + u1) / 2, y + 0.42, 1.18);
        props.box(...s1, u1 - u0, 0.16, 1.2, W.yaw, pc(trim), true); props.box(...s2, u1 - u0, 0.62, 0.09, W.yaw, pc(col), true);
        if (near < 260) for (let u = u0 + S.paso; u < u1 - 1; u += S.paso) { const q = Q(u, y + f0 / 2, 0.58); props.box(...q, 0.12, f0, 1.1, W.yaw, pc(trim)); }
      }
      if (!Z.barrio && (S.estilo === 0 || S.estilo === 1 || S.estilo === 5)) { // equipos de aire y balcones, sobre los mismos ejes de las ventanas
        const nb = Math.max(1, Math.floor((L - 0.6) / S.paso + 0.5)), bw = (L - 0.6) / nb, hasB = S.estilo === 0 && hash(sd * 91.7) < 0.42;
        for (let f = 0; f < nf; f++) for (let k = 0; k < nb; k++) {
          const u = 0.3 + (k + 0.5) * bw, y = S.base + f * f0; if (u < u0 + 0.4 || u > u1 - 0.4 || y < y0 + 0.5) continue; const r = hash(k * 13.7 + f * 71.3 + sd * 999);
          if (hasB && k % 3 === 1 && near < 420) rails.push([Q(u, y, 0), W.yaw, Math.min(bw * 1.15, 3.4), trim]);
          else if (r < (near < 420 ? (S.estilo === 1 ? 0.12 : 0.24) : 0)) acs.push([Q(u + (r < 0.12 ? 0.1 : -0.2), y + 0.52, 0.24), W.yaw]);
        }
      }
    }
    // techo: losa, casilla del ascensor y tanque de agua
    const ring = []; for (let k = 0; k < n; k++) ring.push(new THREE.Vector2(...P(k)));
    const roofY = S.mansarda ? H + S.mansarda.alto : H - (H > 9 ? 0.75 : 0.35), ins = S.mansarda ? 2.2 : 0;
    try { const f = THREE.ShapeUtils.triangulateShape(ring, []), rc = hash(b.i % 3331) < 0.4 ? '#7b5a4c' : hash(b.i % 3331) < 0.8 ? '#8e8b84' : '#a9a69e'; const ex = pc(rc);
      for (const t of f) { const q = t.map((k) => [ring[k].x, G + roofY, ring[k].y]); props.tri((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > 0 ? [q[0], q[2], q[1]] : q, [0, 1, 0], ex); } } catch { /* silueta rara */ }
    const cx = ring.reduce((s, q) => s + q.x / n, 0), cz = ring.reduce((s, q) => s + q.y / n, 0), long = info.reduce((m, w) => (w.L > (m?.L || 0) ? w : m), null), yaw = long?.yaw || 0;
    // techo de tejas a cuatro aguas sobre el rectángulo que envuelve la casa (el tipo de techo real no está en los datos)
    if (S.teja && long) {
      const T = [long.nz, -long.nx], V = [-long.nx, -long.nz]; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, ar = 0; ring.forEach((q, k) => { const r = ring[(k + 1) % n], a = q.x * T[0] + q.y * T[1], c = q.x * V[0] + q.y * V[1]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, c); b1 = Math.max(b1, c); ar += q.x * r.y - r.x * q.y; });
      if (Math.abs(ar / 2) / ((a1 - a0) * (b1 - b0)) > 0.7 && Math.min(a1 - a0, b1 - b0) < 16) {
        a0 -= 0.45; a1 += 0.45; b0 -= 0.45; b1 += 0.45; const w = a1 - a0, d = b1 - b0, r = Math.min(w, d) / 2, rise = r * 0.52, y0 = H - 0.16, tc = lin(S.tejaC), P3 = (a, c, y) => [a * T[0] + c * V[0], G + y, a * T[1] + c * V[1]], sl = Math.hypot(r, rise);
        const i0 = w > d ? [a0 + r, (b0 + b1) / 2] : [(a0 + a1) / 2, b0 + r], i1 = w > d ? [a1 - r, (b0 + b1) / 2] : [(a0 + a1) / 2, b1 - r];
        const face = (A, B, C, E) => { const p = [P3(...A, y0), P3(...B, y0), P3(...C, y0 + rise), P3(...E, y0 + rise)], e1 = new THREE.Vector3(...p[1]).sub(new THREE.Vector3(...p[0])), L = e1.length(), e2 = new THREE.Vector3(...p[3]).sub(new THREE.Vector3(...p[0])), nn = e1.clone().cross(e2).normalize(), ux = e1.clone().normalize(), uv = p.flatMap((q) => { const v = new THREE.Vector3(...q).sub(new THREE.Vector3(...p[0])), u = v.dot(ux); return [u, Math.sqrt(Math.max(0, v.lengthSq() - u * u))]; }); if (nn.y < 0) nn.negate(); walls.quad(...p, nn.toArray(), { aDim: [L, sl, 0, 7], aPar: [3, 3, sd, 0], aCol: tc, aTrim: tc }, uv); };
        const [p00, p10, p11, p01] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]; if (w > d) { face(p00, p10, i1, i0); face(p11, p01, i0, i1); face(p10, p11, i1, i1); face(p01, p00, i0, i0); } else { face(p10, p11, i1, i0); face(p01, p00, i0, i1); face(p00, p10, i0, i0); face(p11, p01, i1, i1); }
        if (hash(sd * 31) < 0.35) { const q = P3(a0 + w * 0.3, b0 + d * 0.35, 0); props.box(q[0], G + y0 + rise + 0.3, q[2], 0.6, 1.6, 0.6, yaw, pc('#8a4a34')); }
      }
    } else if (Z.barrio && H > 3 && hash(sd * 53) < 0.55) lathe(props, cx, G + H - 0.35, cz, [[0.6, 0.5], [0.6, 1.5], [0.3, 1.75], [0, 1.8]], pc(hash(sd * 71) < 0.5 ? '#b9bcbd' : '#3f6fa0'), 10);
    if (H > 14 && !S.mansarda) { props.box(cx, G + roofY + 1.6, cz, 4.2, 3.2, 3.6, yaw, pc(S.color)); if (hash(b.i % 557) < 0.6) lathe(props, cx + Math.cos(yaw) * 4.2, G + roofY, cz - Math.sin(yaw) * 4.2, [[0.95, 0.6], [0.95, 2.4], [0.4, 2.8], [0, 2.85]], pc('#9a9c9c'), 10); }
    if (S.mansarda) for (const w of info) { if (w.y0 > H - 2) continue; const m = S.mansarda, a = w.Q(w.u0, H), c = w.Q(w.u1, H), a2 = w.Q(w.u0, H + m.alto, -ins), c2 = w.Q(w.u1, H + m.alto, -ins), l = Math.hypot(ins, m.alto); props.quad(a, c, c2, a2, [w.nx * m.alto / l, ins / l, w.nz * m.alto / l], pc(m.color));
      if (w.street) for (let u = w.u0 + 2; u < w.u1 - 1; u += 3.6) { const q = w.Q(u, H + 1.35, -0.55); props.box(...q, 1.35, 1.9, 1.3, w.yaw, pc(trim)); const g = w.Q(u, H + 1.3, 0.11); props.box(...g, 0.85, 1.25, 0.02, w.yaw, pc('#1d2226', [0, 0])); } }
    if (S.cupula) { const c = S.cupula, v = ring.reduce((m, q) => { const d = Math.hypot(q.x - c.cerca[0], q.y - c.cerca[1]); return d < m[0] ? [d, q] : m; }, [1e9, ring[0]])[1], vx = v.x + (cx - v.x) * c.r * 0.9 / Math.hypot(cx - v.x, cz - v.y), vz = v.y + (cz - v.y) * c.r * 0.9 / Math.hypot(cx - v.x, cz - v.y), r = c.r, h = c.alto;
      lathe(props, vx, G + H - 1, vz, [[r * 1.05, 0], [r * 1.05, 2.6], [r * 1.22, 2.8], [r * 1.22, 3.1]], pc(trim), 18); lathe(props, vx, G + H + 2.1, vz, [[r * 1.02, 0], [r * 0.98, h * 0.25], [r * 0.80, h * 0.5], [r * 0.48, h * 0.72], [r * 0.24, h * 0.84], [r * 0.26, h * 0.98], [r * 0.12, h * 1.08], [0.05, h * 1.2]], pc(c.color), 18); props.tube([vx, G + H + 2.1 + h * 1.15, vz], [vx, G + H + 2.1 + h * 1.15 + (c.flecha || 3), vz], 0.07, 0.02, pc('#6a6d70')); }
    if (S.antena) { const h = 13, y = G + roofY; for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) props.tube([cx + dx, y, cz + dz], [cx + dx * 0.25, y + h, cz + dz * 0.25], 0.06, 0.04, pc('#b9bcc0'), 4); for (let k = 1; k < 8; k++) props.box(cx, y + k * 1.6, cz, 1.6 - k * 0.16, 0.06, 1.6 - k * 0.16, 0, pc('#b9bcc0')); for (let k = 0; k < 7; k++) props.box(cx + Math.cos(k * 2.1) * 0.8, y + 5 + k * 1.1, cz + Math.sin(k * 2.1) * 0.8, 0.35, 1.5, 0.2, k, pc('#e4e6e8')); }
    // carteles, letreros y fajas de la ficha: en la pared más larga que mira para ese lado
    const face = (lado) => info.filter((w) => w.street && w.nx * SIDE[lado][0] + w.nz * SIDE[lado][1] > 0.6).sort((p, q) => (q.u1 - q.u0) - (p.u1 - p.u0))[0];
    for (const t of S.tableros || []) { const w = face(t.lado); if (!w) continue; const u = w.u0 + (w.u1 - w.u0) * (t.en ?? 0.5), wd = Math.min(t.ancho, (w.u1 - w.u0) + (t.techo ? 2 : 0)), of = t.techo ? -t.techo : 0.35, h = t.y1 - t.y0, m = w.Q(u, (t.y0 + t.y1) / 2, of);
      props.box(m[0] - w.nx * 0.22, m[1], m[2] - w.nz * 0.22, wd + 0.5, h + 0.5, 0.35, w.yaw, pc('#26282b'), true);
      if (t.techo) for (let k = -1; k <= 1; k++) { const p0 = w.Q(u + k * wd * 0.42, H - 0.8, of - 0.4), p1 = w.Q(u + k * wd * 0.42, t.y1, of - 0.4), p2 = w.Q(u + k * wd * 0.42, H - 0.8, of - 3); props.tube(p0, p1, 0.1, 0.1, pc('#3c3f43'), 4); props.tube(p2, p1, 0.07, 0.07, pc('#3c3f43'), 4); }
      const q = (du, y) => w.Q(u + du * wd / 2, y, of + 0.02);
      if (t.led) leds.quad(q(-1, t.y0), q(1, t.y0), q(1, t.y1), q(-1, t.y1), [w.nx, 0, w.nz], { aCol: [hash(b.i % 97 + t.y0), wd / h, 1] }); else props.quad(q(-1, t.y0), q(1, t.y0), q(1, t.y1), q(-1, t.y1), [w.nx, 0, w.nz], pc(t.color || '#c9ccd0', [0.35, 0]));
    }
    for (const t of S.letreros || []) { const w = face(t.lado); if (!w) continue; texts.push({ s: t.texto, c: w.Q(w.u0 + (w.u1 - w.u0) * (t.en ?? 0.5), t.y, 0.42), nx: w.nx, nz: w.nz, h: t.alto, col: t.color, bg: t.fondo, max: w.u1 - w.u0 - 0.6, fill: t.ancho === 'todo' ? w.u1 - w.u0 - 0.4 : 0, glow: 1 }); }
    if (S.banda) for (const w of info) if (w.street && w.y0 < S.banda.y) { const t = S.banda, v = t.vuelo || 0.3, m = w.Q((w.u0 + w.u1) / 2, t.y + t.alto / 2, v / 2); props.box(...m, w.u1 - w.u0 + v, t.alto, v, w.yaw, pc(t.color, [0.5, 0]), true); if (t.led) leds.quad(w.Q(w.u0, t.y + 0.12, v + 0.03), w.Q(w.u1, t.y + 0.12, v + 0.03), w.Q(w.u1, t.y + t.alto - 0.12, v + 0.03), w.Q(w.u0, t.y + t.alto - 0.12, v + 0.03), [w.nx, 0, w.nz], { aCol: [hash(b.i % 97), (w.u1 - w.u0) / t.alto, 0.8] }); }
    if (S.ventanal) { const t = S.ventanal, w = face(t.lado); if (w) { const wd = (w.u1 - w.u0) * t.ancho, uc = (w.u0 + w.u1) / 2, m = w.Q(uc, (t.y0 + t.y1) / 2, 0.06); props.box(...m, wd, t.y1 - t.y0, 0.1, w.yaw, pc('#141618', [0, 0])); const N = Math.round(wd / 1.9); for (let k = 0; k <= N; k++) { const q = w.Q(uc - wd / 2 + (k * wd) / N, (t.y0 + t.y1) / 2, 0.16); props.box(...q, 0.12, t.y1 - t.y0, 0.14, w.yaw, pc(t.color)); } for (const y of [t.y0, (t.y0 * 2 + t.y1) / 3, (t.y0 + t.y1 * 2) / 3, t.y1]) { const q = w.Q(uc, y, 0.16); props.box(...q, wd, 0.13, 0.14, w.yaw, pc(t.color)); } const mq = w.Q(uc, 5.4, 1.5); props.box(...mq, w.u1 - w.u0, 0.7, 3, w.yaw, pc('#b8924e', [0.35, 0]), true); } }
  }
  if (Z.id === 'obelisco') { // el Obelisco: 67,5 m; 7 m de lado abajo y 3,5 m arriba, punta de 5 m, una ventana por cara y la puerta al oeste
    const c = 0.5, h0 = G + 1, H = 61.5, tip = 66.5, r0 = 3.45, r1 = 1.75, col = lin('#efebe1');
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const T = [nz, -nx], q = (s, r, y) => [c + nx * r + T[0] * s * r, h0 + y, c + nz * r + T[1] * s * r], ex = { aDim: [7, H, 0, 4], aPar: [6, 3, 0.31 + nx * 0.2, 5], aCol: col, aTrim: col };
      walls.quad(q(-1, r0, 0), q(1, r0, 0), q(1, r1, H), q(-1, r1, H), [nx, 0.028, nz], ex, [0, 0, 7, 0, 5.2, H, 1.8, H]); walls.quad(q(-1, r1, H), q(1, r1, H), [c, h0 + tip, c], [c, h0 + tip, c], [nx * 0.94, 0.34, nz * 0.94], ex, [1.8, H, 5.2, H, 3.5, tip, 3.5, tip]);
      const wy = H - 2.6, wr = r1 + (r0 - r1) * 2.6 / H + 0.02; props.box(c + nx * wr, h0 + wy, c + nz * wr, 0.95, 1.5, 0.05, Math.atan2(nx, nz), pc('#20242a')); }
    props.box(c - r0 - 0.02, h0 + 1.15, c, 1.3, 2.3, 0.08, -Math.PI / 2, pc('#2b2620')); for (const [w, y, h] of [[11.2, -0.5, 1.04], [8.6, 0.1, 0.22]]) props.box(c, h0 + y, c, w, h, w, 0, pc('#cfcabd'));
  }
  await pause();

  // ---------- equipos de aire y balcones sueltos (repetidos) ----------
  // repetidos, también por manzana (at: de dónde sale su posición)
  const instBy = (geo, mat, list, at2, set, color, o = {}) => { const cells = new Map(); for (const q of list) { const [x, z] = at2(q), k = bk(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); } for (const l of cells.values()) { const m = inst(geo, mat, l, set, color); m.frustumCulled = true; m.computeBoundingSphere(); const c = m.boundingSphere.center; track(m, c.x, c.z, o); if (o.layer) m.layers.set(o.layer); } };
  const inst = (geo, mat, list, set, color) => { const m = new THREE.InstancedMesh(keep(geo), mat, Math.max(1, list.length)); m.count = list.length; const X = new THREE.Object3D(), C = new THREE.Color(); list.forEach((q, k) => { set(X, q); X.updateMatrix(); m.setMatrixAt(k, X.matrix); if (color) m.setColorAt(k, color(C, q)); }); m.frustumCulled = false; m.matrixAutoUpdate = false; grp.add(m); return m; };
  { const g = new Bag({ aCol: 3, aE: 2 }); g.box(0, 0, 0, 0.82, 0.56, 0.36, 0, pc('#c9c8c2'), true); g.box(-0.1, 0, 0.185, 0.46, 0.44, 0.01, 0, pc('#6d6f70')); g.box(0, -0.32, -0.02, 0.7, 0.04, 0.4, 0, pc('#5d5f60')); instBy(g.geo(), M.prop, acs, ([p]) => [p[0], p[2]], (X, [p, y]) => { X.position.set(...p); X.rotation.set(0, y, 0); X.scale.setScalar(1); }, null, { far: 230 }); }
  { const g = new Bag({ aCol: 3, aE: 2 }); g.box(0, 0.02, 0.55, 1, 0.16, 1.1, 0, { aCol: [2, 2, 2], aE: E0 }, true); g.box(0, 1.02, 1.06, 1, 0.05, 0.05, 0, pc('#17181a')); for (const s of [-0.5, 0.5]) g.box(s, 1.02, 0.55, 0.012, 0.05, 1.05, 0, pc('#17181a')); const set = (X, [p, y, w]) => { X.position.set(...p); X.rotation.set(0, y, 0); X.scale.set(w, 1, 1); }; instBy(g.geo(), M.prop, rails, ([p]) => [p[0], p[2]], set, (C, q) => C.setRGB(...q[3]), { far: 330 });
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#000'; for (let k = 0; k <= 22; k++) x.fillRect(k * 23, 0, 5, 128); x.fillRect(0, 0, 512, 7); x.fillRect(0, 112, 512, 7); for (let k = 0; k < 22; k++) { x.lineWidth = 3.5; x.beginPath(); x.arc(k * 23 + 14, 62, 8.5, 0, 7); x.stroke(); } const t = keep(new THREE.CanvasTexture(c)); t.anisotropy = 8;
    const r = new Bag(); r.quad([-0.5, 0.08, 1.06], [0.5, 0.08, 1.06], [0.5, 1.02, 1.06], [-0.5, 1.02, 1.06], [0, 0, 1], {}); for (const s of [-0.5, 0.5]) r.quad([s, 0.08, 0.05], [s, 0.08, 1.06], [s, 1.02, 1.06], [s, 1.02, 0.05], [Math.sign(s), 0, 0], {}, [0, 0, 0.35, 0, 0.35, 1, 0, 1]); const mr = keep(M.rail(t)); instBy(r.geo(), mr, rails, ([p]) => [p[0], p[2]], set, null, { far: 260 }); }

  // ---------- el suelo: base, calles, pintura, cordones, canteros ----------
  const gr = new Bag({ aK: 1 });
  const UP = [0, 1, 0], flatPoly = (pts, y, k, holes = []) => { const V2 = (ps) => { const v = ps.map((q) => new THREE.Vector2(...q)); if (v.length > 2 && v[0].distanceTo(v.at(-1)) < 0.05) v.pop(); return v; }; let v = V2(pts); const hs = holes.map(V2); let f; try { f = THREE.ShapeUtils.triangulateShape(v, hs); } catch { return; } v = v.concat(...hs); for (const t of f) { const q = t.map((i) => [v[i].x, G + y, v[i].y]); const cw = (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > 0; gr.tri(cw ? [q[0], q[2], q[1]] : q, UP, { aK: [k] }); } };
  const pairs = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
  const baseK = Z.barrio ? 11 : 8;
  { const R = Z.r + 140, c = []; for (let k = 0; k < 40; k++) c.push([Z.x + Math.cos(k / 40 * Math.PI * 2) * R, Z.z + Math.sin(k / 40 * Math.PI * 2) * R]); flatPoly(c, -0.09, baseK); flatPoly(c.map(([x, z]) => [Z.x + (x - Z.x) * (Z.r + 4) / R, Z.z + (z - Z.z) * (Z.r + 4) / R]), 0.012, baseK); }
  const strip = (ps, o0, o1, y, k) => { // franja entre dos corrimientos laterales
    const nr = ps.map((_, i) => { const a = ps[Math.max(0, i - 1)], b = ps[Math.min(ps.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    for (let i = 1; i < ps.length; i++) { const A = ps[i - 1], B = ps[i], n0 = nr[i - 1], n1 = nr[i]; gr.quad([A[0] + n0[0] * o1, G + y, A[1] + n0[1] * o1], [B[0] + n1[0] * o1, G + y, B[1] + n1[1] * o1], [B[0] + n1[0] * o0, G + y, B[1] + n1[1] * o0], [A[0] + n0[0] * o0, G + y, A[1] + n0[1] * o0], UP, { aK: [k] }); }
  };
  const disc = (x, z, r, y, k) => { const c = []; for (let q = 0; q < 14; q++) c.push([x + Math.cos(q / 14 * 6.2832) * r, z + Math.sin(q / 14 * 6.2832) * r]); flatPoly(c, y, k); };
  const roads = Z.roads.map((r) => ({ ...r, ps: pairs(r.p) }));
  // en el barrio, la vereda es una franja al costado de cada calle
  if (Z.barrio) for (const r of roads) if (r.k === 0 && r.g) { const w = r.w + 3.5; strip(r.ps, -w, w, 0.022, 8); disc(...r.ps[0], w, 0.022, 8); disc(...r.ps.at(-1), w, 0.022, 8); }
  for (const r of roads) { if (r.k === 3) { strip(r.ps, -r.w, r.w, 0.075, 8); continue; } const w = r.w + 0.7, k = r.k === 1 ? 3 : r.k === 2 ? 6 : 0, y = r.k === 1 ? 0.094 : r.k === 2 ? 0.098 : 0.088; strip(r.ps, -w, w, y, k); if (k === 0) { disc(...r.ps[0], w, y, k); disc(...r.ps.at(-1), w, y, k); } }
  const LAY = { parque: [0.03, Z.barrio ? 11 : 4], piso: [0.045, 8], adoquin: [0.05, 7], pasto: [0.064, 4], cantero: [0.068, 9] };
  for (const a of Z.areas) { const [y, k] = LAY[a.k]; flatPoly(pairs(a.p), y, k, (a.h || []).map(pairs)); }
  // recorre una línea por distancia
  const walk = (ps, step, off, fn) => { let acc = 0, next = off; for (let i = 1; i < ps.length; i++) { const [x1, z1] = ps[i - 1], [x2, z2] = ps[i], L = Math.hypot(x2 - x1, z2 - z1); if (!L) continue; const ux = (x2 - x1) / L, uz = (z2 - z1) / L; while (next <= acc + L) { const s = next - acc; fn(x1 + ux * s, z1 + uz * s, ux, uz, next); next += step; } acc += L; } };
  const lenOf = (ps) => ps.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - ps[i - 1][0], p[1] - ps[i - 1][1]) : 0), 0);
  const mark = (x, z, ux, uz, l, w, k, y = 0.11) => { const px = -uz * w / 2, pz = ux * w / 2, hx = ux * l / 2, hz = uz * l / 2; gr.quad([x - hx + px, G + y, z - hz + pz], [x + hx + px, G + y, z + hz + pz], [x + hx - px, G + y, z + hz - pz], [x - hx - px, G + y, z - hz - pz], UP, { aK: [k] }); };
  const crossAt = new Set(); for (const s of Z.pt.semaforo) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) crossAt.add(Math.round(s[0] / 9 + a) + ',' + Math.round(s[1] / 9 + b));
  for (const r of roads) {
    if (r.k > 1) continue; const len = lenOf(r.ps), lanes = r.l || (r.w > 4 ? 2 : 1);
    if (r.g && lanes > 1) for (let k = 1; k < lanes; k++) { const o = -r.w + (2 * r.w * k) / lanes, mid = !r.o && k * 2 === lanes; walk(r.ps, mid ? 3 : 8, 4, (x, z, ux, uz, s) => { if (s > len - 4) return; const X = x - uz * o, W = z + ux * o; if (!crossAt.has(Math.round(X / 9) + ',' + Math.round(W / 9))) mark(X, W, ux, uz, mid ? 3.05 : 3, 0.13, mid ? 2 : 1); }); }
    // cordón de piedra a los dos lados, donde del otro lado no hay calle; amarillo cerca de las esquinas
    if (r.g || r.k === 1) for (const sd of [-1, 1]) { const o = (r.w + 0.72) * sd; walk(r.ps, 3, 1.5, (x, z, ux, uz, s) => { const X = x - uz * o, W = z + ux * o, ox = X - uz * sd * 1.0, oz = W + ux * sd * 1.0; if (isRoad(cell(ox, oz)) || isRoad(cell(X - uz * sd * 0.6, W + ux * sd * 0.6))) return; const yel = s < 13 || s > len - 13; gr.quad(...boxTop(X, W, ux, uz, 3.02, 0.17, 0.13), UP, { aK: [yel && r.k !== 1 ? 2 : 5] }); const sx = uz * sd, sz = -ux * sd, h = 0.075, F = (a, y) => [X + ux * a + sx * h, G + y, W + uz * a + sz * h]; gr.quad(F(sd > 0 ? -1.51 : 1.51, 0), F(sd > 0 ? 1.51 : -1.51, 0), F(sd > 0 ? 1.51 : -1.51, 0.13), F(sd > 0 ? -1.51 : 1.51, 0.13), [sx, 0, sz], { aK: [yel && r.k !== 1 ? 2 : 5] }); }); }
  }
  function boxTop(x, z, ux, uz, l, w, y) { const px = -uz * w / 2, pz = ux * w / 2, hx = ux * l / 2, hz = uz * l / 2; return [[x - hx + px, G + y, z - hz + pz], [x + hx + px, G + y, z + hz + pz], [x + hx - px, G + y, z + hz - pz], [x - hx - px, G + y, z - hz - pz]]; }
  for (let k = 0; k < Z.bars.length; k += 3) { const a = Z.bars[k + 2]; mark(Z.bars[k], Z.bars[k + 1], -Math.sin(a), Math.cos(a), 3.4, 0.5, 1, 0.115); }
  const H0 = { Z, D, G, gr, props, fine, walls, texts, pc, lin, lathe, pairs, strip, disc, flatPoly, mark, walk, lenOf, roads, cell, isRoad, hash, UP };
  if (Z.id === 'hurlingham') hurlinghamGround(H0);
  split(gr, M.ground, { order: 1, rev: 1 }); // lo de arriba primero: así lo tapado no se calcula
  // lo que alguien cavó en la zona: se marca para que el suelo dibujado se abra ahí
  const HN = Z.r * 2 + 16, hx = Z.x - HN / 2, hz = Z.z - HN / 2, hole = keep(new THREE.DataTexture(new Uint8Array(HN * HN), HN, HN, THREE.RedFormat)); hole.unpackAlignment = 1; hole.needsUpdate = true; M.ground.uniforms.hMap.value = hole; M.ground.uniforms.hBox.value.set(hx, hz, HN, HN);
  const W0 = ctx.game.world, setB = W0.setBlock, scanned = new WeakSet(), dig = (x, z, v) => { const i = x - hx, j = z - hz; if (i < 0 || j < 0 || i >= HN || j >= HN || hole.image.data[i + j * HN] === v) return; hole.image.data[i + j * HN] = v; hole.needsUpdate = true; };
  W0.setBlock = function (x, y, z, id, ...r) { const o = setB.call(this, x, y, z, id, ...r); if (y === GROUND) dig(x, z, id ? 0 : 255); return o; };
  const scan = () => { for (const c of W0.chunks.values()) if (c.modified && c.data && !scanned.has(c)) { scanned.add(c); for (let k = 0; k < 256; k++) if (!c.data[k + (GROUND << 8)]) dig(c.cx * 16 + (k & 15), c.cz * 16 + (k >> 4), 255); } }; let scanT = 0;
  await pause();

  // ---------- árboles ---------- 0 plátano · 1 jacarandá · 2 tipa · 3 palo borracho
  const leafTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); for (let k = 0; k < 430; k++) { const a = hash(k) * 6.283, r = Math.sqrt(hash(k + 500)) * 112, px = 128 + Math.cos(a) * r, py = 128 + Math.sin(a) * r, v = 110 + hash(k + 900) * 145; x.save(); x.translate(px, py); x.rotate(hash(k + 77) * 6.283); x.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; x.beginPath(); x.ellipse(0, 0, 10, 4.2, 0, 0, 6.283); x.fill(); x.restore(); } const t = keep(new THREE.CanvasTexture(c)); t.generateMipmaps = true; return t; })();
  const mLeaf = M.leaf(leafTex);
  const crown = (seed, n, rx, ry, size) => { const g = new Bag({ aA: 1 }); for (let k = 0; k < n; k++) { const a = hash(seed + k * 1.7) * 6.283, v = hash(seed + k * 3.1) * 1.75 - 0.55, rr = 0.55 + 0.45 * hash(seed + k * 5.3), c = Math.sqrt(Math.max(0, 1 - Math.min(1, v * v))); const p = [Math.cos(a) * c * rx * rr, v * ry * rr, Math.sin(a) * c * rx * rr], l = Math.hypot(p[0] / rx, p[1] / ry, p[2] / rx) || 1, N = [p[0] / rx / l * 0.8, p[1] / ry / l * 0.8 + 0.35, p[2] / rx / l * 0.8];
    const A = new THREE.Vector3(hash(seed + k * 7.7) - 0.5, hash(seed + k * 9.1) - 0.5, hash(seed + k * 11.3) - 0.5).normalize(), Bv = A.clone().cross(new THREE.Vector3(...N)).normalize(), s = size * (0.75 + 0.5 * hash(seed + k * 13.9)), q = (i, j) => [p[0] + (A.x * i + Bv.x * j) * s, p[1] + (A.y * i + Bv.y * j) * s, p[2] + (A.z * i + Bv.z * j) * s]; g.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), N, { aA: [Math.min(1, Math.max(0, rr * 0.6 + v * 0.35 + 0.1))] }); } return g.geo(); };
  const trunk = (bulge) => { const g = new Bag({ aCol: 3, aE: 2 }), c = pc(bulge === true ? '#77705a' : bulge === 2 ? '#a39a86' : '#4a3d32'); if (bulge === true) { g.tube([0, 0, 0], [0, 1.2, 0], 0.24, 0.40, c, 8); g.tube([0, 1.2, 0], [0, 3.4, 0], 0.40, 0.16, c, 8); } else g.tube([0, 0, 0], [0.12, 3.2, 0], 0.26, 0.17, c, 7); for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.4; g.tube([0.1, 2.9, 0], [Math.cos(a) * 1.7, 5.2, Math.sin(a) * 1.7], 0.12, 0.05, c, 5); } return g.geo(); };
  const inZ = D.trees.filter((t) => Math.hypot(t[0] - Z.x, t[1] - Z.z) < Z.r && !isRoad(cell(t[0], t[1])));
  const KIND = [{ n: 120, rx: 3.4, ry: 2.9, s: 0.70, y: 6.4, c: ['#4f6b2a', '#5d7a30', '#48622a'] }, { n: 110, rx: 3.3, ry: 2.3, s: 0.66, y: 6.0, c: ['#5f7f38', '#6b8a3d', '#6f8f4a'] }, { n: 150, rx: 4.6, ry: 2.7, s: 0.80, y: 7.2, c: ['#4a6a26', '#557730', '#3f5c22'] }, { n: 90, rx: 2.8, ry: 2.4, s: 0.60, y: 6.0, c: ['#5b7a36', '#668541'] }];
  if (Z.barrio) for (const k of KIND) { k.n = Math.round(k.n * 1.5); k.s *= 0.78; }
  KIND.forEach((K, k) => { const L = inZ.filter((t) => Math.min(3, t[2]) === k); const sc = (t) => (t[3] ? Math.max(0.7, Math.min(1.7, t[3] / 9)) : (0.85 + hash(t[0] * 3.3 + t[1]) * 0.45) * (Z.barrio ? 1.3 : 1)), set = (y) => (X, t) => { const s = sc(t); X.position.set(t[0] + 0.5, G + y * s, t[1] + 0.5); X.rotation.set(0, hash(t[0] + t[1] * 7) * 6.283, 0); X.scale.setScalar(s); };
    const tint = (C, t) => C.set(K.c[Math.floor(hash(t[0] * 1.9 + t[1] * 0.7) * K.c.length)]), pos = (t) => t; instBy(crown(k * 100 + 1, K.n, K.rx, K.ry, K.s), mLeaf, L, pos, set(K.y), tint, { far: Z.barrio ? 80 : 150 }); instBy(crown(k * 100 + 1, Math.round(K.n * 0.3), K.rx, K.ry, K.s * 1.75), mLeaf, L, pos, set(K.y), tint, { near: Z.barrio ? 80 : 150 }); instBy(trunk(k === 3 ? true : k === 0 && Z.barrio ? 2 : false), M.prop, L, pos, set(0), null, { far: 330 });
    instBy(new THREE.SphereGeometry(1, 8, 6).scale(K.rx * 0.86, K.ry * 0.86, K.rx * 0.86), M.prop, L, pos, set(K.y), null, { layer: 2 }); });
  await pause();

  // ---------- equipamiento de la calle ----------
  const grey = '#4a4e52', dark = '#1d2023', steel = '#8d9195';
  const walkable = (x, z) => { const c = cell(x, z); return c === 0 || c === 2 || c === 4 || c === 13; };
  // semáforos reales: el poste en la vereda, con el brazo hasta el punto del mapa
  const heads = [];
  for (const [x, z, a, hw] of Z.pt.semaforo) {
    const nx = -Math.sin(a), nz = Math.cos(a); let best = null; for (const s of [1, -1]) for (let d = hw * 0.6; d < hw + 7; d += 0.5) if (walkable(x + nx * s * d, z + nz * s * d)) { if (!best || d < best[0]) best = [d, x + nx * s * d, z + nz * s * d]; break; }
    if (!best) continue; const [d, px, pz] = best, len = Math.min(5.5, Math.max(2.4, d * 0.7)), ux = (x - px) / d, uz = (z - pz) / d, yaw = -a + Math.PI / 2;
    props.tube([px, G, pz], [px, G + 5.2, pz], 0.09, 0.07, pc(dark), 7); props.tube([px, G + 5.2, pz], [px + ux * len, G + 5.75, pz + uz * len], 0.06, 0.05, pc(dark), 6);
    for (const [hx, hy, hz] of [[px + ux * len, G + 5.35, pz + uz * len], [px, G + 2.9, pz]]) { props.box(hx, hy, hz, 0.34, 0.95, 0.24, yaw, pc('#141618'), true); heads.push([hx, hy, hz, a]); }
  }
  // postes de luz de la 9 de Julio y las avenidas (ubicación aproximada: uno cada 32 m, alternados); luz LED fría como los reales
  const lampsAt = [];
  for (const r of roads) { if (!r.g || r.k || !/9 de Julio|Corrientes|Cerrito|Roca|Vergara|Católica|Mendoza|Güemes|Belgrano|O'Brien|Luzuriaga|Escalada|Newbery|Bosch|Delfor|Pellegrini|Sáenz Peña|Córdoba|Lavalle|Sarmiento|Perón|Tucumán|Viamonte|Mitre|Suipacha|Esmeralda|Libertad|Talcahuano/.test(r.n || '')) continue; const big = /9 de Julio/.test(r.n); walk(r.ps, big ? 30 : 26, 9, (x, z, ux, uz, s) => { const sd = Math.round(s / 26) % 2 ? 1 : -1; for (const q of [sd, -sd]) { let d = r.w + 1.3; const X = x - uz * d * q, W = z + ux * d * q; if (!walkable(X, W) || lampsAt.some((l) => Math.hypot(l[0] - X, l[1] - W) < 15)) continue; lampsAt.push([X, W, uz * q, -ux * q, big ? 10.5 : 8]); break; } }); }
  for (const [x, z, dx, dz, h] of lampsAt) { props.tube([x, G, z], [x, G + h, z], 0.1, 0.06, pc(grey), 7); props.tube([x, G + h, z], [x + dx * 1.9, G + h + 0.25, z + dz * 1.9], 0.045, 0.04, pc(grey), 5); props.box(x + dx * 2.2, G + h + 0.27, z + dz * 2.2, 0.3, 0.09, 0.8, Math.atan2(dx, dz), pc('#5a5e62')); props.box(x + dx * 2.2, G + h + 0.215, z + dz * 2.2, 0.26, 0.02, 0.7, Math.atan2(dx, dz), pc('#fff1dc', [5.5, 0]), true); }
  // charcos de luz en el piso, bajo cada farol
  { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = keep(new THREE.CanvasTexture(c)); const m = keep(new THREE.MeshBasicMaterial({ map: t, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10, fog: false })); const p = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, lampsAt, (X, l) => { X.position.set(l[0] + l[2] * 2.2, G + 0.15, l[1] + l[3] * 2.2); X.rotation.set(0, 0, 0); X.scale.setScalar(l[4] * 2.4); }); p.userData.pool = m; M.pool = m; }
  for (const [x, z] of Z.pt.bolardo) lathe(props, x, G, z, [[0.13, 0], [0.13, 0.55], [0.19, 0.62], [0.17, 0.78], [0, 0.88]], pc(dark), 10);
  // bocas de subte: baranda de hierro y cartel redondo
  for (const [x, z] of Z.pt.subte) { if (isRoad(cell(x, z))) continue; props.tube([x, G, z], [x, G + 3, z], 0.06, 0.06, pc(steel)); lathe(props, x, G + 3, z, [[0, 0], [0.3, 0.08], [0.36, 0.33], [0.3, 0.6], [0, 0.66]], pc('#c8202a', [0.7, 0]), 14); for (const s of [-1.3, 1.3]) { props.box(x + s, G + 1.05, z, 0.05, 0.06, 4, 0, pc(steel)); props.box(x + s, G + 0.25, z, 0.16, 0.5, 4, 0, pc('#8a8781')); for (let k = -1.9; k <= 1.9; k += 0.38) fine.box(x + s, G + 0.75, z + k, 0.03, 0.6, 0.03, 0, pc(steel)); } props.box(x, G + 0.02, z, 2.4, 0.04, 3.9, 0, pc('#0b0b0c')); }
  for (const [x, z] of Z.pt.parada) { if (isRoad(cell(x, z)) || Math.abs(x) < 25) continue; props.tube([x, G, z], [x, G + 2.7, z], 0.045, 0.045, pc(steel)); props.box(x, G + 2.45, z, 0.5, 0.62, 0.05, 0.3, pc('#1c4f9c', [0.15, 0]), true); }
  for (const [x, z] of Z.pt.reloj) { props.tube([x, G, z], [x, G + 4, z], 0.1, 0.08, pc(dark), 8); props.box(x, G + 4.5, z, 0.95, 0.95, 0.28, 0, pc(dark), true); for (const s of [1, -1]) { props.box(x, G + 4.5, z + s * 0.15, 0.78, 0.78, 0.02, 0, pc('#f3f0e4', [0.9, 0])); props.box(x, G + 4.62, z + s * 0.17, 0.04, 0.3, 0.01, 0, pc('#111')); props.box(x + 0.09, G + 4.5, z + s * 0.17, 0.2, 0.04, 0.01, 0, pc('#111')); } }
  // rejas, barandas y muros del mapa
  for (const l of Z.lines) { if (l.k === 'kerb' || (l.k === 'hedge' && l.h > 4)) continue; const ps = pairs(l.p), h = l.h || (l.k === 'wall' ? 0.7 : 1.1); if (Math.hypot(ps[0][0], ps[0][1]) < 12) { for (let i = 1; i < ps.length; i++) fence(ps[i - 1], ps[i], 1.5, '#23262a'); continue; } for (let i = 1; i < ps.length; i++) { if (l.k === 'fence' || l.k === 'handrail') fence(ps[i - 1], ps[i], Math.min(h, 2), '#4b5156'); else { const [a, b] = [ps[i - 1], ps[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 0.2) props.box((a[0] + b[0]) / 2, G + h / 2, (a[1] + b[1]) / 2, L, h, l.k === 'hedge' ? 0.7 : 0.3, -Math.atan2(b[1] - a[1], b[0] - a[0]), pc(l.k === 'hedge' ? '#3f5a28' : '#aaa69c')); } } }
  function fence(a, b, h, c) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return; const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; props.box(mx, G + h, mz, L, 0.05, 0.05, yaw, pc(c)); props.box(mx, G + 0.15, mz, L, 0.04, 0.04, yaw, pc(c)); const n = Math.max(1, Math.round(L / 0.2)); for (let k = 0; k <= n; k++) fine.box(a[0] + (b[0] - a[0]) * k / n, G + h / 2, a[1] + (b[1] - a[1]) * k / n, 0.022, h, 0.022, yaw, pc(c)); }
  // carteles y pantallas que están en el mapa (con su altura real)
  for (const a of Z.ads) { const ps = pairs(a.p); let m = [0, 0, 0]; for (let i = 1; i < ps.length; i++) { const L = Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1]); if (L > m[0]) m = [L, i]; } const [L, i] = m; if (L < 2 || a.y1 - a.y0 < 1.5 || a.y1 < 3) continue; const A = ps[i - 1], B = ps[i]; let nx = (B[1] - A[1]) / L, nz = -(B[0] - A[0]) / L; const cx = (A[0] + B[0]) / 2, cz = (A[1] + B[1]) / 2; if (nx * -cx + nz * -cz < 0) { nx = -nx; nz = -nz; } const T = [nz, -nx], q = (s, y) => [cx + T[0] * s * L / 2 + nx * 0.3, G + y, cz + T[1] * s * L / 2 + nz * 0.3];
    props.box(cx, G + (a.y0 + a.y1) / 2, cz, L + 0.4, a.y1 - a.y0 + 0.4, 0.4, Math.atan2(nx, nz), pc('#353534'), true); leds.quad(q(-1, a.y0), q(1, a.y0), q(1, a.y1), q(-1, a.y1), [nx, 0, nz], { aCol: [hash(L * 7 + cx), L / (a.y1 - a.y0), 1] }); for (const s of [-0.8, 0, 0.8]) props.tube([cx + T[0] * s * L / 2 - nx * 0.5, G + a.y0 - 5, cz + T[1] * s * L / 2 - nz * 0.5], [cx + T[0] * s * L / 2 - nx * 0.3, G + a.y0, cz + T[1] * s * L / 2 - nz * 0.3], 0.09, 0.09, pc('#3c3f43'), 4); }

  // ---------- Metrobús: andén, columnas negras inclinadas, techo de vidrio, faja amarilla y nombre ----------
  for (const pl of Z.plats) {
    if (pl.tren) continue;
    const ps = pairs(pl.p); const xs = ps.map((q) => q[0]), zs = ps.map((q) => q[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (Math.min(...xs) + Math.max(...xs)) / 2, w = Math.max(...xs) - Math.min(...xs), L = z1 - z0; if (L < 20 || w > 14) continue;
    props.box(cx, G + 0.14, (z0 + z1) / 2, w, 0.28, L, 0, pc('#8c8a85')); for (const s of [-1, 1]) props.box(cx + s * (w / 2 - 0.25), G + 0.285, (z0 + z1) / 2, 0.4, 0.02, L, 0, pc('#c99a1a'));
    const B = '#2c2826'; for (let z = z0 + 6; z < z1 - 4; z += 4) for (const s of [-1, 1]) { const hx = Math.min(0.55, w / 4) * s; props.tube([cx + hx, G + 0.28, z], [cx + hx * 1.15, G + 2.7, z], 0.13, 0.1, pc(B), 5); props.tube([cx + hx * 1.15, G + 2.7, z], [cx + s * w * 0.62, G + 3.55, z], 0.1, 0.05, pc(B), 5); }
    const zc = (z0 + z1) / 2, l = L - 9; for (const s of [-1, 1]) { const a = cx + s * 0.35, b = cx + s * w * 0.66; props.quad(...(s > 0 ? [[a, G + 2.95, zc + l / 2], [b, G + 3.62, zc + l / 2], [b, G + 3.62, zc - l / 2], [a, G + 2.95, zc - l / 2]] : [[b, G + 3.62, zc + l / 2], [a, G + 2.95, zc + l / 2], [a, G + 2.95, zc - l / 2], [b, G + 3.62, zc - l / 2]]), [-s * 0.35, 0.93, 0], pc('#5a7a74', [0.12, 0.42])); for (let z = z0 + 5; z < z1 - 4; z += 2) fine.tube([a, G + 2.99, z], [b, G + 3.66, z], 0.035, 0.03, pc(z % 4 < 2 ? '#2c2826' : '#8fa3a6'), 4); props.box(b, G + 3.62, zc, 0.12, 0.14, l, 0, pc(B), true); props.box(cx + s * 0.62, G + 2.55, zc, 0.06, 0.42, l, 0, pc('#e0a100', [0.55, 0]), true); }
    props.box(cx, G + 1.25, zc, 0.05, 1.3, l * 0.8, 0, pc('#6f9484', [0.08, 0.12])); props.box(cx, G + 2.86, zc, 0.12, 0.05, l, 0, pc('#fff6e4', [4, 0]), true); for (let z = z0 + 8; z < z1 - 6; z += 8) for (const s of [-1, 1]) props.box(cx + s * 0.4, G + 0.72, z, 0.36, 0.07, 2.4, 0, pc('#26282a'), true);
    for (const s of [-1, 1]) for (const z of [z0 + 9, zc, z1 - 9]) texts.push({ s: pl.n, c: [cx + s * 0.66, G + 2.55, z], nx: s, nz: 0, h: 0.34, col: '#b3261e', bg: '', glow: 0.4, max: 6 });
  }

  // ---------- la Plaza de la República ----------
  if (Z.id === 'hurlingham') {
    const H = { ...H0, instBy, M, crown, mLeaf }; hurlinghamScene(H);
    if (H.extraTrees) { const K = KIND[0], set = (y) => (X, t) => { X.position.set(t[0], G + y * 1.05, t[2]); X.rotation.set(0, t[0], 0); X.scale.setScalar(1.05); }, at2 = (t) => [t[0], t[2]]; instBy(crown(9, K.n, K.rx, K.ry, K.s), mLeaf, H.extraTrees, at2, set(K.y), (C) => C.set('#557a30')); instBy(trunk(false), M.prop, H.extraTrees, at2, set(0)); }
    { const K = KIND[3], at2 = (t) => [t[0], t[2]], sc = (t) => 0.5 + hash(t[0] * 3 + t[2]) * 0.45, set = (y) => (X, t) => { const s = sc(t); X.position.set(t[0], G + y * s, t[2]); X.rotation.set(0, t[0], 0); X.scale.setScalar(s); }; instBy(crown(23, 90, K.rx, K.ry, K.s), mLeaf, H.gardens, at2, set(K.y - 0.6), (C, t) => C.set(['#4f7030', '#5f7f38', '#3f5f2a', '#6b8246'][Math.floor(hash(t[2]) * 4)]), { far: 230 }); instBy(trunk(false), M.prop, H.gardens, at2, set(0), undefined, { far: 170 }); }
    for (const l of H.plazaLamps) lampsAt.push([l[0], l[1], 0, 0, 5]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(H.wires, 3)); const w = new THREE.LineSegments(keep(g), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying float d; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); d = length(v.xyz); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float d; void main(){ gl_FragColor = vec4(.012, .013, .015, .62 * smoothstep(150., 18., d)); }' }))); w.frustumCulled = false; grp.add(w);
  }
  if (Z.id === 'obelisco') {
    const flagTex = (kind) => { const c = document.createElement('canvas'); c.width = 192; c.height = 120; const x = c.getContext('2d'); if (kind === 0) { x.fillStyle = '#74acdf'; x.fillRect(0, 0, 192, 120); x.fillStyle = '#fff'; x.fillRect(0, 40, 192, 40); x.fillStyle = '#e8a90c'; x.beginPath(); x.arc(96, 60, 11, 0, 7); x.fill(); for (let k = 0; k < 16; k++) { x.save(); x.translate(96, 60); x.rotate(k * Math.PI / 8); x.fillRect(10, -1.4, 9, 2.8); x.restore(); } } else { x.fillStyle = '#fff'; x.fillRect(0, 0, 192, 120); x.fillStyle = '#d6a419'; x.beginPath(); x.ellipse(96, 62, 20, 27, 0, 0, 7); x.fill(); x.fillStyle = '#5b8fc0'; x.beginPath(); x.ellipse(96, 62, 15, 21, 0, 0, 7); x.fill(); x.fillStyle = '#3b2b20'; x.fillRect(88, 60, 16, 7); x.fillStyle = '#fff'; x.fillRect(91, 48, 10, 11); } const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; return t; };
    M.flags = [];
    for (const [x, z, city] of Z.pt.mastil) { if (Math.hypot(x, z) > 80) continue; const h = city ? 16 : 18; props.tube([x, G, z], [x, G + h, z], 0.13, 0.06, pc('#d9dadb'), 8); lathe(props, x, G + h, z, [[0.05, 0], [0.16, 0.12], [0, 0.28]], pc('#c9a548'), 8); lathe(props, x, G, z, [[0.9, 0], [0.9, 0.25], [0.6, 0.3], [0.6, 0.55], [0, 0.6]], pc('#c9c5bb'), 12); if (Math.abs(x - 19) < 1 && z > 40) continue; const g = new THREE.PlaneGeometry(5.4, 3.4, 18, 8); g.translate(2.8, 0, 0); g.setAttribute('aG', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(0.12), 1)); const m = new THREE.Mesh(keep(g), M.text(flagTex(city))); keep(m.material); m.position.set(x, G + h - 2, z); m.userData.o = g.attributes.position.array.slice(); m.frustumCulled = false; grp.add(m); M.flags.push(m); }
    // las letras BA de plantas: el contorno de cada letra, relleno de matas
    const tuft = []; const seg = (x0, y0, x1, y1, r) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / 0.22); for (let k = 0; k <= n; k++) for (let j = 0; j < 5; j++) { const s = hash(tuft.length * 1.3), a = hash(tuft.length * 2.7) * 6.283, d = r * (0.75 + 0.3 * s); tuft.push([x0 + (x1 - x0) * k / n + Math.cos(a) * d, y0 + (y1 - y0) * k / n + Math.sin(a) * d * 0.95, (hash(tuft.length * 3.9) - 0.5) * 1.75]); } };
    // su lugar y su alto (6,5 m) salen del mapa: miran al norte, así que la B queda del lado de +x
    const LB = 0.62, zB = -61.1, SY = 1.27, fB = (a, b) => [9.75 - a * 1.72, b * SY + 0.62], fA = (a, b) => [-0.5 - a * 1.45, b * SY + 0.62];
    const Bl = [[0, 0, 0, 4.15], [0, 4.15, 1.7, 4.15], [1.7, 4.15, 2.35, 3.7], [2.35, 3.7, 2.35, 2.9], [2.35, 2.9, 1.7, 2.3], [0, 2.3, 1.8, 2.3], [1.8, 2.3, 2.75, 1.75], [2.75, 1.75, 2.75, 0.7], [2.75, 0.7, 1.9, 0], [0, 0, 1.9, 0]], Al = [[-1.8, 0, -0.35, 4.15], [-0.35, 4.15, 0.35, 4.15], [0.35, 4.15, 1.8, 0], [-1.15, 1.45, 1.15, 1.45]];
    const place = [], core = new Bag({ aCol: 3, aE: 2 });
    for (const [S0, f] of [[Bl, fB], [Al, fA]]) for (const [x0, y0, x1, y1] of S0) { const [ax, ay] = f(x0, y0), [cx2, cy2] = f(x1, y1); seg(ax, ay, cx2, cy2, LB); for (const t of tuft.splice(0)) place.push([t[0], t[1], zB + t[2]]); const L = Math.hypot(cx2 - ax, cy2 - ay), A = Math.atan2(cy2 - ay, cx2 - ax), nx = -Math.sin(A) * LB * 0.8, ny = Math.cos(A) * LB * 0.8, ux = Math.cos(A) * LB * 0.5, uy = Math.sin(A) * LB * 0.5; const q = [[ax - ux - nx, ay - uy - ny], [cx2 + ux - nx, cy2 + uy - ny], [cx2 + ux + nx, cy2 + uy + ny], [ax - ux + nx, ay - uy + ny]]; for (const s of [-0.72, 0.72]) core.quad(...q.map(([a, b]) => [a, G + b, zB + s]), [0, 0, Math.sign(s)], pc('#22391a')); for (const [i, j, N] of [[0, 1, [Math.sin(A), -Math.cos(A), 0]], [3, 2, [-Math.sin(A), Math.cos(A), 0]]]) core.quad([q[i][0], G + q[i][1], zB - 0.72], [q[j][0], G + q[j][1], zB - 0.72], [q[j][0], G + q[j][1], zB + 0.72], [q[i][0], G + q[i][1], zB + 0.72], N, pc('#22391a')); }
    add(core.geo(), M.prop, { cast: 1 }); props.box(3.3, G + 0.12, zB, 15.6, 0.24, 3.2, 0, pc('#8d7a68'));
    inst(crown(777, 8, 0.27, 0.25, 0.24), mLeaf, place, (X, p) => { X.position.set(p[0], G + p[1], p[2]); X.rotation.set(0, hash(p[0] * 9) * 6, 0); X.scale.setScalar(0.9 + hash(p[1] * 7) * 0.5); }, (C, p) => C.set(['#3f6a22', '#557d2c', '#2f5419', '#6d8a3a'][Math.floor(hash(Math.floor(p[0] * 0.8) + Math.floor(p[1] * 0.7) * 5) * 4)]));
    // graderías del anfiteatro al sur, siguiendo el arco del mapa
    for (let k = 0; k < 4; k++) for (let a = -0.95; a <= 0.95; a += 0.095) { const R = 19 + k * 1.5, x = 4 + Math.sin(a) * R, z = 23 + Math.cos(a) * R * 0.62; props.box(x, G + 0.22 + k * 0.2, z, R * 0.1, 0.44 + k * 0.4, 1.4, a * 0.75, pc('#c9c5ba')); }
  }
  split(walls, M.facade, { cast: 1 }); split(props, M.prop, { cast: 1 }); split(fine, M.prop, { far: Z.barrio ? 120 : 190 }); add(leds.geo(), M.led);
  await pause();

  // ---------- carteles de los locales (nombres reales del mapa) ----------
  const BR = [[/mcdonald/i, '#ffc72c', '#1b1b1b'], [/burger king/i, '#f5ebdc', '#502314'], [/starbucks/i, '#ffffff', '#00583d'], [/havanna/i, '#ffd200', '#7a1420'], [/farmacity/i, '#ffffff', '#0072ce'], [/bbva/i, '#ffffff', '#072146'], [/santander/i, '#ffffff', '#c80a0a'], [/galicia/i, '#ffffff', '#d2691e'], [/macro/i, '#ffffff', '#003f87'], [/nación/i, '#ffffff', '#00558c'], [/itaú/i, '#ffd400', '#003a8c'], [/carrefour/i, '#ffffff', '#1356a2'], [/freddo/i, '#ffffff', '#5a2d1a'], [/kentucky|kfc/i, '#ffffff', '#c4122e'], [/mostaza/i, '#ffd400', '#c8102e'], [/kiosc|maxikiosco|open ?25/i, '#111111', '#ffd21f']], PALS = [['#ffffff', '#8e1f1f'], ['#ffffff', '#1f3d6b'], ['#f4e7c3', '#2b2b2b'], ['#ffffff', '#2f5a35'], ['#222222', '#e9e4d6'], ['#ffffff', '#5b2f63'], ['#ffd86b', '#1a1a1a'], ['#ffffff', '#b5651d']];
  for (const [s, x, z, a, k] of Z.shops) { if (Math.abs(x) < 80 && Math.abs(z) < 60 && /mcdonald|bbva|tostado/i.test(s)) continue; const nx = Math.sin(a), nz = Math.cos(a), b = BR.find((q) => q[0].test(s)) || [0, ...PALS[Math.floor(hash(s.length * 3 + s.charCodeAt(0) + x) * PALS.length)]]; texts.push({ s, c: [x + nx * 0.2, G + 3.78, z + nz * 0.2], nx, nz, h: 0.82, col: b[1], bg: b[2], max: 5.2, min: 2.6, glow: 0.8, blade: k === 'h' }); }
  { const W = 2048, rowH = 40, cols = 4, cw = W / cols, rows = Math.ceil(texts.length / cols), Hc = Math.max(64, 2 ** Math.ceil(Math.log2(rows * rowH))); const c = document.createElement('canvas'); c.width = W; c.height = Hc; const x = c.getContext('2d'), g = new Bag({ aG: 1 }); x.textAlign = 'center'; x.textBaseline = 'middle';
    texts.forEach((t, k) => { const X0 = (k % cols) * cw, Y0 = Math.floor(k / cols) * rowH; x.font = 'bold 27px Arial, Helvetica, sans-serif'; const tw = x.measureText(t.s).width; let pad = t.bg ? 16 : 2, wpx = Math.min(cw - 4, tw + pad * 2); const ar = wpx / (rowH - 2); let w = t.fill || Math.min(t.max || 99, Math.max(t.min || 0, t.h * ar)), h = t.h; if (!t.fill && !t.bg) h = w / ar; if (t.fill || t.min) wpx = Math.min(cw - 4, Math.max(wpx, (rowH - 2) * (w / h)));
      if (t.bg) { x.fillStyle = t.bg; x.fillRect(X0 + 1, Y0 + 1, wpx, rowH - 2); } x.fillStyle = t.col; const lim = wpx - pad * 2 + 2; x.save(); x.translate(X0 + 1 + wpx / 2, Y0 + rowH / 2 + 1); if (tw > lim) x.scale(lim / tw, 1); x.fillText(t.s, 0, 0); x.restore();
      const T = [t.nz, -t.nx], P = (s, v) => [t.c[0] + T[0] * s * w / 2 + t.nx * 0.03, (t.c[1] < G ? t.c[1] + G : t.c[1]) + v * h / 2, t.c[2] + T[1] * s * w / 2 + t.nz * 0.03]; const u0 = (X0 + 1) / W, u1 = (X0 + 1 + wpx) / W, v0 = 1 - (Y0 + rowH - 1) / Hc, v1 = 1 - (Y0 + 1) / Hc; g.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), [t.nx, 0, t.nz], { aG: [t.glow] }, [u0, v0, u1, v0, u1, v1, u0, v1]); });
    const tex = keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const m = M.text(tex); keep(m); add(g.geo(), m); }

  // ---------- matas de pasto y formios de los canteros (los que se ven al pie del Obelisco) ----------
  { const blades = (n, h, w, lean) => { const g = new Bag({ aCol: 3, aE: 2 }); for (let k = 0; k < n; k++) { const a = hash(k * 3.3) * 6.283, r = hash(k * 1.1) * 0.16, l = h * (0.7 + 0.5 * hash(k * 5.1)), dx = Math.cos(a) * lean * l, dz = Math.sin(a) * lean * l, px = Math.cos(a) * r, pz = Math.sin(a) * r, sx = -Math.sin(a) * w, sz = Math.cos(a) * w; g.tri([[px - sx, 0, pz - sz], [px + sx, 0, pz + sz], [px + dx, l, pz + dz]], [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], { aCol: [2, 2, 2], aE: E0 }); } return g.geo(); };
    const grass = [], phor = []; for (const a of Z.areas) { if (a.k === 'piso' || a.k === 'adoquin') continue; const p = pairs(a.p), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); const inP = (x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }; for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.55) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.55) { const X = x + hash(x * 7 + z) * 0.5, W = z + hash(z * 5 + x) * 0.5; if (!inP(X, W) || cell(X, W) !== 2 || Math.hypot(X, W) > 260 || Math.hypot(X, W) < 7) continue; const v = Math.sin(X * 0.21) + Math.cos(W * 0.17 + X * 0.1); if (v > 1.05 && Math.hypot(X, W) < 90) { if (hash(X * 3 + W) < (Z.barrio ? 0.035 : 0.30)) phor.push([X, W, 0.8 + hash(X) * 0.5]); } else if (grass.length < 11000 && (Math.hypot(X, W) < 120 || hash(X * 1.7 + W * 2.3) < 0.35)) grass.push([X, W, v < -0.9 ? 1.9 : 0.75]); } }
    const set = (X, [x, z, s]) => { X.position.set(x, G + 0.04, z); X.rotation.set(0, hash(x * 3 + z) * 6, 0); X.scale.setScalar(s); };
    instBy(blades(9, 0.42, 0.02, 0.35), M.prop, grass, (q) => q, set, (C, q) => C.set(q[2] > 1 ? '#6f8f45' : ['#5b8a2c', '#6a9636', '#4c7a26'][Math.floor(hash(q[0] * 7) * 3)]), { far: 110 }); if (Z.barrio) instBy(crown(77, 46, 0.75, 0.55, 0.30), mLeaf, phor, (q) => q, (X, [x, z, s]) => { X.position.set(x, G + 0.45 * s, z); X.rotation.set(0, x, 0); X.scale.setScalar(s); }, (C, q) => C.set(['#4a6a30', '#5a7a3a', '#3f5a2c'][Math.floor(hash(q[1] * 7) * 3)]), { far: 170 }); // arbustos
    else instBy(blades(26, 1.25, 0.035, 0.42), M.prop, phor, (q) => q, set, (C, q) => C.set(['#5a3036', '#6b3a3c', '#4a2a30'][Math.floor(hash(q[1] * 7) * 3)])); }

  const trains = Z.rails?.length ? createTrains({ Z, M, grp, G, keep, Bag, pc, props: null }) : null;
  const traffic = createTraffic({ Z, M, roads, grp, G, keep, Bag, pc, lathe, heads, cell, instBy, trains });

  // ---------- sombra de toda la zona: se rehace cuando el sol se movió ----------
  const sun = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1800); sun.layers.set(2);
  const srt = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: true }); srt.depthTexture = new THREE.DepthTexture(2048, 2048); srt.depthTexture.type = THREE.UnsignedIntType; U.zShadow.value = srt.depthTexture;
  const dm = keep(new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })), last = new THREE.Vector3(9, 9, 9), lastP = new THREE.Vector3(1e9, 0, 0);
  function shadow(p) {
    const sd = U.sunDir.value; if (sd.y < 0.04) { U.zOn.value = 0; return; }
    // de cerca, una sombra más fina: el mapa acompaña al jugador (unos 210 m a cada lado)
    const R = 210, cx = Math.round(p.x / 24) * 24, cz = Math.round(p.z / 24) * 24;
    if (U.zOn.value && last.distanceTo(sd) < 0.012 && lastP.x === cx && lastP.z === cz) return;
    last.copy(sd); lastP.set(cx, 0, cz);
    sun.left = sun.bottom = -R; sun.right = sun.top = R; sun.position.set(cx + sd.x * 700, G + 20 + sd.y * 700, cz + sd.z * 700); sun.lookAt(cx, G + 20, cz); sun.updateProjectionMatrix(); sun.updateMatrixWorld();
    const ov = scene.overrideMaterial; U.zMatrix.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse); scene.overrideMaterial = dm; const bg = scene.background; scene.background = null;
    renderer.setRenderTarget(srt); renderer.clear(); renderer.render(scene, sun); renderer.setRenderTarget(null); scene.overrideMaterial = ov; scene.background = bg; U.zOn.value = 1;
  }

  scene.add(grp);
  const api = { Z, grp, M, inside: false, trains };
  api.update = (dt, p, cam) => {
    const d = Math.hypot(p.x - Z.x, p.z - Z.z); api.inside = d < Z.r + 60; grp.visible = d < Z.r + 260;
    const day = Math.min(1, Math.max(0, (U.daylight.value - 0.12) / 0.45)), night = 1 - day; M.base.night.value = night; api.night = night; if (M.pool) { M.pool.opacity = night * 0.55; M.pool.visible = night > 0.02; }
    if (!grp.visible) { U.zOn.value = 0; return; }
    if (api.inside) { const f = Math.max(U.fogFar.value, Z.r + 120 - d * 0.9); if (U.fogFar.value > 60 && U.rain.value < 0.3) { U.fogNear.value = f * 0.5; U.fogFar.value = f; U.fogHeight.value = 0; } } else U.fogHeight.value = 1;
    scanT -= dt; if (scanT < 0) { scanT = 2; scan(); }
    for (const b of blocks) { const q = Math.hypot(b.x - p.x, b.z - p.z); b.m.visible = q < b.far && q >= b.near; }
    // los bloques de la zona quedan debajo de lo dibujado: de lejos no hace falta mostrarlos (salvo donde alguien construyó)
    for (const c of W0.chunks.values()) if (c.meshSolid) { const x = c.cx * 16 + 8, z = c.cz * 16 + 8; c.meshSolid.visible = c.modified || Math.hypot(x - p.x, z - p.z) < 40 || Math.hypot(x - Z.x, z - Z.z) > Z.r - 14; }
    const t = U.time.value;
    for (const m of M.flags || []) { const a = m.geometry.attributes.position, o = m.userData.o; for (let i = 0; i < a.count; i++) { const x = o[i * 3], k = x / 5.5; a.array[i * 3 + 2] = Math.sin(x * 1.5 - t * 4.2) * 0.32 * k + Math.sin(x * 0.7 - t * 2.3) * 0.25 * k; a.array[i * 3 + 1] = o[i * 3 + 1] - k * k * 0.35 + Math.sin(x * 1.1 - t * 3) * 0.06 * k; } a.needsUpdate = true; m.rotation.y = -Math.atan2(U.wind.value.y, U.wind.value.x || 0.01); }
    trains?.update(dt, p, night); traffic.update(dt, p, night);
  };
  // la iglesia y las fachadas con ficha ya tenían su dibujo: pasan a la misma luz y a las mismas sombras de la zona
  api.relight = (groups) => { for (const g of groups) { const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()); if (Math.hypot(c.x - Z.x, c.z - Z.z) > Z.r) continue; g.traverse((o) => { if (!o.isMesh || !o.material) return; const one = (m) => (m.isMeshLambertMaterial ? (m.userData.zona ||= keep(M.mapped({ map: m.map, color: m.color, alphaTest: m.alphaTest }))) : m); o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); o.layers.enable(2); }); } };
  api.preRender = (p) => { if (grp.visible) shadow(p); };
  api.dispose = () => { W0.setBlock = setB; for (const c of W0.chunks.values()) if (c.meshSolid) c.meshSolid.visible = true; scene.remove(grp); grp.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); for (const o of disp) o.dispose?.(); for (const m of [M.facade, M.ground, M.prop, M.led, mLeaf]) m.dispose(); srt.dispose(); U.zOn.value = 0; U.fogHeight.value = 1; };
  return api;
}
