// Construye la geometría de un chunk a partir de un volumen con borde (padding)
// e incluye luz de cielo + luz de bloques con BFS e iluminación suave + AO.
import { SHAPE_BOXES, DECOR, BLOCKS as BK, CHUNK, HEIGHT, OPAQUE, EMIT, LCOL, RENDER, TEX_TOP, TEX_SIDE, TEX_BOTTOM, TEX_FRONT, TORCH_DIR, LIQ, LIQ_LEVEL, BOXES, ATLAS, TILE_FLAGS, GLASS_TINT } from './blocks.js';

export const PAD = 14;
export const W = CHUNK + PAD * 2; // 44
const WW = W * W;
// coordenadas de un tile en el atlas (u izquierda, v arriba) y su tamaño en UV
const TS = ATLAS.res / ATLAS.size;
const tileU = (t) => ((t % ATLAS.cols) * ATLAS.cell + ATLAS.pad) / ATLAS.size;
const tileV = (t) => (Math.floor(t / ATLAS.cols) * ATLAS.cell + ATLAS.pad) / ATLAS.size;
const WHITE = new Uint8Array([128, 128, 128, 0, 128, 128, 128, 0, 128, 128, 128, 0, 128, 128, 128, 0]);
// color de cada tipo de luz (ver LCOL en blocks.js), en 0-255
const LPAL = [[255, 179, 102], [140, 255, 102], [204, 128, 255], [179, 217, 255], [255, 77, 56], [255, 128, 46], [102, 230, 255], [255, 242, 217], [255, 226, 90], [96, 128, 255], [255, 130, 190]];
const WARM = new Uint8Array([255, 179, 102, 255, 179, 102, 255, 179, 102, 255, 179, 102]);
const flatCol = (id) => { const c = LPAL[id] || LPAL[0]; return new Uint8Array([...c, ...c, ...c, ...c]); };

// Cara: normal, 4 vértices (orden CCW visto desde fuera), ejes tangentes u/v para muestreo AO
const FACES = [
  { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.8 },
  { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.8 },
  { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
  { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9 },
  { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.7 },
];
const FACE_UV = [[0, 1], [1, 1], [1, 0], [0, 0]];

// ---------- estilo pintado (prueba): terreno natural suavizado ----------
// La grilla de bloques no cambia; sólo se mueven los vértices al dibujar: las esquinas salientes se meten
// y las entrantes se rellenan, así los escalones de tierra, pasto, piedra y arena se ven como lomas.
// Un vértice que toca un bloque construido no se mueve (no quedan grietas contra casas, calles o troncos).
let SMOOTH = false;
export const setSmooth = (on) => { SMOOTH = !!on; };
const NAT = new Uint8Array(4096);
for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 21, 22, 84, 147, 229, 235, 1104, 1105]) NAT[id] = 1;
const STRENGTH = 1.6;
// árboles: troncos como cilindros de ocho caras y copas redondeadas
const TRUNK = new Uint8Array(4096), LEAF = new Uint8Array(4096);
for (const id of [15, 207, 222, 232]) TRUNK[id] = 1;
for (const id of [202, 206, 208, 233, 1148, 1149]) LEAF[id] = 1;
const shadeOf = (nx, ny, nz) => Math.round(Math.max(0.5, Math.min(1, 0.78 + 0.22 * ny + 0.06 * nx + 0.06 * nz)) * 255);

function computeLight(vol, sky, blk, lc) {
  const N = WW * HEIGHT;
  const q = new Int32Array(N > 600000 ? N : 600000);
  // --- cielo: columnas ---
  const top = new Int16Array(WW);
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    let level = 15, y = HEIGHT - 1;
    for (; y >= 0; y--) {
      const i = x + z * W + y * WW, b = vol[i];
      if (OPAQUE[b]) break;
      if (LIQ[b] || b === 16) level = Math.max(0, level - 2);
      sky[i] = level;
    }
    top[x + z * W] = y + 1;
  }
  // semillas: celdas iluminadas junto a columnas más altas
  let qh = 0, qt = 0;
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const c = x + z * W;
    let m = 0;
    if (x > 0) m = Math.max(m, top[c - 1]);
    if (x < W - 1) m = Math.max(m, top[c + 1]);
    if (z > 0) m = Math.max(m, top[c - W]);
    if (z < W - 1) m = Math.max(m, top[c + W]);
    for (let y = top[c]; y < m; y++) q[qt++] = c + y * WW;
  }
  bfs(vol, sky, q, qh, qt);
  // --- bloques emisores ---
  qt = 0;
  for (let i = 0; i < N; i++) { const e = EMIT[vol[i]]; if (e) { blk[i] = e; lc[i] = LCOL[vol[i]]; q[qt++] = i; } }
  bfs(vol, blk, q, 0, qt, lc);
}

function bfs(vol, L, q, qh, qt, C) {
  const cap = q.length;
  while (qh !== qt) {
    const i = q[qh]; qh = (qh + 1) % cap;
    const l = L[i];
    if (l <= 1) continue;
    const x = i % W, z = ((i / W) | 0) % W, y = (i / WW) | 0;
    const nl = l - 1;
    // 6 vecinos
    if (x > 0) { const j = i - 1; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
    if (x < W - 1) { const j = i + 1; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
    if (z > 0) { const j = i - W; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
    if (z < W - 1) { const j = i + W; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
    if (y > 0) { const j = i - WW; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
    if (y < HEIGHT - 1) { const j = i + WW; if (!OPAQUE[vol[j]] && L[j] < nl) { L[j] = nl; if (C) C[j] = GLASS_TINT[vol[j]] ? GLASS_TINT[vol[j]] - 1 : C[i]; q[qt] = j; qt = (qt + 1) % cap; } }
  }
}

class Buf {
  constructor() { this.pos = []; this.uv = []; this.lit = []; this.inf = []; this.tint = []; this.lcol = []; this.idx = []; this.n = 0; }
  // inf: [tile, banderas, cara (0-5; 6 planta; 7 antorcha), 0] · tint: color del bioma por vértice (128 = neutro)
  quad(p, uv, lit, flip, tile = 0, face = 6, tint = WHITE, noVar = false, lcol = WARM) {
    const b = this.n;
    const flags = noVar ? TILE_FLAGS[tile] & ~3 : TILE_FLAGS[tile];
    for (let k = 0; k < 4; k++) {
      this.pos.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
      this.uv.push(uv[k * 2], uv[k * 2 + 1]);
      this.lit.push(lit[k * 4], lit[k * 4 + 1], lit[k * 4 + 2], lit[k * 4 + 3]);
      this.inf.push(tile, flags, face, 0);
      this.tint.push(tint[k * 4], tint[k * 4 + 1], tint[k * 4 + 2], tint[k * 4 + 3]);
      this.lcol.push(lcol[k * 3], lcol[k * 3 + 1], lcol[k * 3 + 2]);
    }
    if (flip) this.idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b);
    else this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.n += 4;
  }
  out() {
    return {
      pos: new Float32Array(this.pos), uv: new Float32Array(this.uv),
      lit: new Uint8Array(this.lit), inf: new Uint16Array(this.inf), tint: new Uint8Array(this.tint), lcol: new Uint8Array(this.lcol), idx: this.n > 65000 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    };
  }
}

// tintAt(x, z) → [r, g, b] (0-255, 128 = sin cambio) en coordenadas locales del chunk
export function buildMesh(vol, tintAt, shapes) {
  const SH = new Map(); if (shapes) for (let i = 0; i < shapes.length; i += 3) SH.set(shapes[i], [shapes[i + 1], shapes[i + 2]]);
  const N = WW * HEIGHT;
  const sky = new Uint8Array(N), blk = new Uint8Array(N), lc = new Uint8Array(N);
  computeLight(vol, sky, blk, lc);

  const solid = new Buf(), water = new Buf();
  const P = new Float32Array(12), UV = new Float32Array(8), LIT = new Uint8Array(16), TINT = new Uint8Array(16), LC = new Uint8Array(12);

  const get = (x, y, z) => (y < 0 ? 1 : y >= HEIGHT ? 0 : vol[x + z * W + y * WW]);
  const li = (x, y, z) => x + z * W + y * WW;
  // desplazamiento de la esquina (X, Y, Z) de la grilla: hacia el lado lleno en las salientes, hacia el vacío en las entrantes
  // Se mira un cubo de 4×4×4 celdas alrededor de la esquina (las 8 del medio pesan más): así las lomas se curvan
  // a lo largo de varios bloques en vez de quedar biseladas, y la normal sale del mismo cálculo (luz por vértice).
  const DISP = new Map(), D0 = { d: null, n: null };
  const disp = (X, Y, Z) => {
    const key = X + Z * (W + 1) + Y * (W + 1) * (W + 1);
    let r = DISP.get(key); if (r) return r;
    let sw = 0, tw = 0, gx = 0, gy = 0, gz = 0, inner = 0;
    for (let dy = -1; dy < 3; dy++) for (let dz = -1; dz < 3; dz++) for (let dx = -1; dx < 3; dx++) {
      const yy = Y - 1 + dy; if (yy >= HEIGHT) { tw += 0.35; continue; }
      const core = dx >= 0 && dx < 2 && dy >= 0 && dy < 2 && dz >= 0 && dz < 2, w = core ? 1 : 0.35;
      const b = get(X - 1 + dx, yy, Z - 1 + dz), op = OPAQUE[b];
      if (core && op && !NAT[b] && yy >= 0) { DISP.set(key, D0); return D0; } // toca algo construido: no se mueve
      tw += w;
      if (!op) continue;
      if (core) inner++;
      sw += w; gx += w * (dx - 0.5); gy += w * (dy - 0.5); gz += w * (dz - 0.5);
    }
    const gl = Math.hypot(gx, gy, gz);
    if (inner === 0 || inner === 8 || !gl) { DISP.set(key, D0); return D0; }
    const n = [-gx / gl, -gy / gl, -gz / gl]; // la normal apunta al lado vacío
    const k = Math.max(-0.85, Math.min(0.85, (0.5 - sw / tw) * STRENGTH));
    r = { d: [-n[0] * k, -n[1] * k, -n[2] * k], n };
    DISP.set(key, r); return r;
  };
  const LDISP = new Map();
  const dispLeaf = (X, Y, Z) => {
    const key = X + Z * (W + 1) + Y * (W + 1) * (W + 1);
    let r = LDISP.get(key); if (r) return r;
    let sw = 0, tw = 0, gx = 0, gy = 0, gz = 0, inner = 0;
    for (let dy = -1; dy < 3; dy++) for (let dz = -1; dz < 3; dz++) for (let dx = -1; dx < 3; dx++) {
      const core = dx >= 0 && dx < 2 && dy >= 0 && dy < 2 && dz >= 0 && dz < 2, w = core ? 1 : 0.35;
      const b = get(X - 1 + dx, Y - 1 + dy, Z - 1 + dz); tw += w;
      if (!LEAF[b] && !TRUNK[b]) continue;
      if (core) inner++;
      sw += w; gx += w * (dx - 0.5); gy += w * (dy - 0.5); gz += w * (dz - 0.5);
    }
    const gl = Math.hypot(gx, gy, gz);
    if (inner === 0 || inner === 8 || !gl) { LDISP.set(key, D0); return D0; }
    const n = [-gx / gl, -gy / gl, -gz / gl], k = Math.max(-1, Math.min(1, (0.5 - sw / tw) * 2.2));
    r = { d: [-n[0] * k, -n[1] * k, -n[2] * k], n };
    LDISP.set(key, r); return r;
  };
  // luz de un bloque macizo: la de sus vecinos libres
  const lightAround = (x, y, z) => {
    let s2 = 0, b2 = 0;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) { const yy = y + dy; if (yy < 0 || yy >= HEIGHT) { if (yy >= HEIGHT) s2 = 15; continue; } const j = li(x + dx, yy, z + dz); if (OPAQUE[vol[j]]) continue; s2 = Math.max(s2, sky[j]); b2 = Math.max(b2, blk[j]); }
    return [s2, b2];
  };
  // tronco: prisma de ocho caras a lo largo de su eje (vertical, o acostado si es una rama), más ancho en la base
  const TL = new Uint8Array(16), TP = new Float32Array(12), TU = new Float32Array(8), WT = new Uint8Array(16).fill(128);
  const trunk = (x, y, z, b) => {
    const isT = (dx, dy, dz) => TRUNK[get(x + dx, y + dy, z + dz)];
    let A, U, V; // base con U × V = -A (mismo sentido que las caras del cubo)
    if (isT(0, 1, 0) || isT(0, -1, 0) || OPAQUE[get(x, y - 1, z)]) { A = [0, 1, 0]; U = [1, 0, 0]; V = [0, 0, 1]; }
    else if (isT(1, 0, 0) || isT(-1, 0, 0)) { A = [1, 0, 0]; U = [0, 0, 1]; V = [0, 1, 0]; }
    else { A = [0, 0, 1]; U = [0, 1, 0]; V = [1, 0, 0]; }
    const lx = x - PAD + 0.5, ly = y + 0.5, lz = z - PAD + 0.5;
    const vertical = A[1] === 1, grounded = vertical && !isT(0, -1, 0) && NAT[get(x, y - 1, z)];
    const r0 = grounded ? 0.62 : 0.4, r1 = vertical && !isT(0, 1, 0) ? 0.34 : 0.4;
    const [sl, bl] = lightAround(x, y, z);
    const pt = (ang, t, r, o) => { const c = Math.cos(ang) * r, sn = Math.sin(ang) * r; TP[o] = lx + U[0] * c + V[0] * sn + A[0] * t; TP[o + 1] = ly + U[1] * c + V[1] * sn + A[1] * t; TP[o + 2] = lz + U[2] * c + V[2] * sn + A[2] * t; };
    const side = TEX_SIDE[b], tu = tileU(side), tv = tileV(side);
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
      pt(a1, -0.5, r0, 0); pt(a0, -0.5, r0, 3); pt(a0, 0.5, r1, 6); pt(a1, 0.5, r1, 9);
      const am = (a0 + a1) / 2, nx = U[0] * Math.cos(am) + V[0] * Math.sin(am), ny = U[1] * Math.cos(am) + V[1] * Math.sin(am), nz = U[2] * Math.cos(am) + V[2] * Math.sin(am), sh = shadeOf(nx, ny, nz);
      const u0 = ((i % 4) / 4) * TS, u1 = (((i % 4) + 1) / 4) * TS;
      TU[0] = tu + u1; TU[1] = 1 - (tv + TS); TU[2] = tu + u0; TU[3] = 1 - (tv + TS); TU[4] = tu + u0; TU[5] = 1 - tv; TU[6] = tu + u1; TU[7] = 1 - tv;
      for (let k = 0; k < 4; k++) { TL[k * 4] = sl * 17; TL[k * 4 + 1] = bl * 17; TL[k * 4 + 2] = 230; TL[k * 4 + 3] = sh; }
      solid.quad(TP, TU, TL, false, side, 0, WT, false, WARM);
    }
    // tapas en las puntas que quedan al aire (las dos caras, para no depender del sentido)
    const top = TEX_TOP[b], ttu = tileU(top), ttv = tileV(top);
    for (const end of [-0.5, 0.5]) {
      if (TRUNK[get(x + A[0] * Math.sign(end), y + A[1] * Math.sign(end), z + A[2] * Math.sign(end))] || OPAQUE[get(x + A[0] * Math.sign(end), y + A[1] * Math.sign(end), z + A[2] * Math.sign(end))]) continue;
      const r = end < 0 ? r0 : r1;
      for (let i = 0; i < 8; i += 2) {
        const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, a2 = ((i + 2) / 8) * Math.PI * 2;
        TP[0] = lx + A[0] * end; TP[1] = ly + A[1] * end; TP[2] = lz + A[2] * end; pt(a0, end, r, 3); pt(a1, end, r, 6); pt(a2, end, r, 9);
        for (let k = 0; k < 4; k++) { const px = k ? Math.cos([0, a0, a1, a2][k]) * 0.5 : 0, py = k ? Math.sin([0, a0, a1, a2][k]) * 0.5 : 0; TU[k * 2] = ttu + (0.5 + px) * TS; TU[k * 2 + 1] = 1 - (ttv + (0.5 + py) * TS); TL[k * 4] = sl * 17; TL[k * 4 + 1] = bl * 17; TL[k * 4 + 2] = 230; TL[k * 4 + 3] = shadeOf(A[0] * Math.sign(end), A[1] * Math.sign(end), A[2] * Math.sign(end)); }
        solid.quad(TP, TU, TL, false, top, 2, WT, false, WARM);
        // segunda pasada con el orden inverso de los vértices (la cara de atrás)
        const t1 = [TP[3], TP[4], TP[5]], t3 = [TP[9], TP[10], TP[11]]; TP.set(t3, 3); TP.set(t1, 9); const u1 = [TU[2], TU[3]], u3 = [TU[6], TU[7]]; TU.set(u3, 2); TU.set(u1, 6);
        solid.quad(TP, TU, TL, false, top, 2, WT, false, WARM);
      }
    }
  };

  for (let y = 0; y < HEIGHT; y++) for (let z = PAD; z < PAD + CHUNK; z++) for (let x = PAD; x < PAD + CHUNK; x++) {
    const i = x + z * W + y * WW;
    const b = vol[i];
    const r = RENDER[b];
    if (!r) continue;
    const lx = x - PAD, lz = z - PAD;

    if (r === 2) { torch(solid, lx, y, lz, sky[i], blk[i], b); continue; }
    if (SMOOTH && TRUNK[b]) { trunk(x, y, z, b); continue; }
    if (r === 4 && BK[b]?.shaped) {
      // formas con material propio y decoración: las cajas salen de su información guardada
      const info = SH.get(i), op = (dx, dy, dz) => OPAQUE[get(x + dx, y + dy, z + dz)];
      if (BK[b].shaped === 'decor') { const D = DECOR[info ? info[0] : 0] || DECOR[0]; boxes(solid, lx, y, lz, b, sky[i], blk[i], op, tintAt, lc[i], rotBoxes(D.boxes, info ? info[1] : 0), null); }
      else { const mat = info ? info[0] : 2, rot = info ? info[1] : 0, list = SHAPE_BOXES[BK[b].shaped]; boxes(solid, lx, y, lz, b, sky[i], blk[i], op, tintAt, lc[i], list[rot % list.length] || list[0], mat); }
      continue;
    }
    if (r === 4) { boxes(solid, lx, y, lz, b, sky[i], blk[i], (dx, dy, dz) => OPAQUE[get(x + dx, y + dy, z + dz)], tintAt, lc[i]); continue; }
    if (r === 5) { cross(solid, lx, y, lz, b, sky[i], blk[i], tintAt, lc[i]); continue; }
    const liq = LIQ[b];
    // altura de la superficie del líquido
    let lh = 1;
    if (liq && LIQ[get(x, y + 1, z)] !== liq) lh = 0.875 * (8 - LIQ_LEVEL[b]) / 8 + (LIQ_LEVEL[b] ? 0.02 : 0);
    // agua que corre: esquinas a distinta altura (pendiente) y dirección de la corriente
    let corner = null, flowT = null;
    if (liq && liq !== 3) {
      const cellH = (cx, cz) => {
        const nb = get(cx, y, cz);
        if (LIQ[nb] !== liq) return null;
        if (LIQ[get(cx, y + 1, cz)] === liq) return 1;
        return 0.875 * (8 - LIQ_LEVEL[nb]) / 8 + (LIQ_LEVEL[nb] ? 0.02 : 0);
      };
      const myH = lh;
      let fx = 0, fz = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nh = cellH(x + dx, z + dz);
        if (nh != null) { fx += dx * (myH - nh); fz += dz * (myH - nh); }
        else if (LIQ_LEVEL[b] > 0 && !OPAQUE[get(x + dx, y, z + dz)]) { fx += dx * 0.4; fz += dz * 0.4; }
      }
      const fl = Math.hypot(fx, fz) * 3;
      if (fl > 1) { fx /= fl / 3; fz /= fl / 3; } else { fx *= 3; fz *= 3; }
      const falling = LIQ[get(x, y + 1, z)] === liq || LIQ[get(x, y - 1, z)] === liq && LIQ_LEVEL[b] > 0 && !OPAQUE[get(x, y - 1, z)];
      flowT = [128 + Math.round(Math.max(-1, Math.min(1, fx)) * 120), 128 + Math.round(Math.max(-1, Math.min(1, fz)) * 120), falling ? 255 : 0];
      if (lh < 1) {
        corner = (vx, vz) => {
          let s = 0, n = 0;
          for (const [cx, cz] of [[x + vx - 1, z + vz - 1], [x + vx, z + vz - 1], [x + vx - 1, z + vz], [x + vx, z + vz]]) {
            const h = cellH(cx, cz);
            if (h == null) continue;
            if (h === 1) return 1;
            s += h; n++;
          }
          return n ? s / n : lh;
        };
      }
    }

    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
      const nb = get(nx, ny, nz);
      if (r === 3) { // líquido
        if (LIQ[nb] === liq || OPAQUE[nb]) continue;
      } else {
        if (OPAQUE[nb]) continue;
        if (nb === b && !OPAQUE[b] && b !== 16) continue; // vidrio contra vidrio
      }
      let tile = f === 2 ? TEX_TOP[b] : f === 3 ? TEX_BOTTOM[b] : f === 4 ? TEX_FRONT[b] : TEX_SIDE[b];
      const tu = tileU(tile), tv = tileV(tile);
      const e = 0.00002;
      let aoSum = [0, 0, 0, 0];
      const lcv = Math.min(255, (ny >= 0 && ny < HEIGHT ? lc[li(nx, ny, nz)] : 0) * 32);
      for (let k = 0; k < 4; k++) {
        const v = F.v[k];
        let vy = v[1];
        if (liq && vy === 1) vy = corner ? corner(v[0], v[2]) : lh;
        P[k * 3] = lx + v[0]; P[k * 3 + 1] = y + vy; P[k * 3 + 2] = lz + v[2];
        UV[k * 2] = tu + (FACE_UV[k][0] ? TS - e : e);
        UV[k * 2 + 1] = 1 - (tv + (FACE_UV[k][1] ? TS - e : e));
        // luz suave: 4 celdas alrededor del vértice en el plano de la cara
        const ax = [0, 0, 0], ay = [0, 0, 0];
        // elegir dos ejes tangentes y sus signos para este vértice
        let t1, t2;
        if (F.n[0] !== 0) { t1 = [0, v[1] ? 1 : -1, 0]; t2 = [0, 0, v[2] ? 1 : -1]; }
        else if (F.n[1] !== 0) { t1 = [v[0] ? 1 : -1, 0, 0]; t2 = [0, 0, v[2] ? 1 : -1]; }
        else { t1 = [v[0] ? 1 : -1, 0, 0]; t2 = [0, v[1] ? 1 : -1, 0]; }
        const s1x = nx + t1[0], s1y = ny + t1[1], s1z = nz + t1[2];
        const s2x = nx + t2[0], s2y = ny + t2[1], s2z = nz + t2[2];
        const cx_ = nx + t1[0] + t2[0], cy_ = ny + t1[1] + t2[1], cz_ = nz + t1[2] + t2[2];
        const o1 = OPAQUE[get(s1x, s1y, s1z)], o2 = OPAQUE[get(s2x, s2y, s2z)];
        const oc = o1 && o2 ? 1 : OPAQUE[get(cx_, cy_, cz_)];
        const ao = r === 3 ? 3 : 3 - (o1 + o2 + oc);
        let ss = 0, sb = 0, cnt = 0;
        const add = (X, Y, Z) => {
          if (Y < 0 || Y >= HEIGHT) { if (Y >= HEIGHT) { ss += 15; cnt++; } return; }
          const j = li(X, Y, Z);
          if (OPAQUE[vol[j]]) return;
          ss += sky[j]; sb += blk[j]; cnt++;
          if (blk[j]) { const c = LPAL[lc[j]]; const wgt = blk[j] * blk[j]; cr += c[0] * wgt; cg += c[1] * wgt; cb += c[2] * wgt; cw += wgt; }
        };
        let cr = 0, cg = 0, cb = 0, cw = 0;
        if (ny >= HEIGHT) { ss = 15; sb = 0; cnt = 1; }
        else {
          const j = ny >= 0 ? li(nx, ny, nz) : -1;
          if (j >= 0) { ss += sky[j]; sb += Math.max(blk[j], OPAQUE[vol[j]] ? 0 : 0); cnt++; if (blk[j]) { const c = LPAL[lc[j]]; const wgt = blk[j] * blk[j]; cr += c[0] * wgt; cg += c[1] * wgt; cb += c[2] * wgt; cw += wgt; } }
          if (!o1) add(s1x, s1y, s1z);
          if (!o2) add(s2x, s2y, s2z);
          if (!oc) add(cx_, cy_, cz_);
        }
        if (cnt === 0) cnt = 1;
        if (cw) { LC[k * 3] = cr / cw; LC[k * 3 + 1] = cg / cw; LC[k * 3 + 2] = cb / cw; } else LC.set(LPAL[0], k * 3);
        LIT[k * 4] = Math.round(ss / cnt * 17);
        LIT[k * 4 + 1] = liq === 3 ? 255 : Math.round(sb / cnt * 17);
        LIT[k * 4 + 2] = Math.round((0.45 + ao * 0.55 / 3) * 255);
        LIT[k * 4 + 3] = Math.round(F.shade * 255);
        if (flowT) { TINT[k * 4] = flowT[0]; TINT[k * 4 + 1] = flowT[1]; TINT[k * 4 + 2] = flowT[2]; }
        else if (tintAt) { const c = tintAt(lx + v[0], lz + v[2]); TINT[k * 4] = c[0]; TINT[k * 4 + 1] = c[1]; TINT[k * 4 + 2] = c[2]; } else TINT.set(WHITE.subarray(k * 4, k * 4 + 3), k * 4);
        TINT[k * 4 + 3] = lcv;
        aoSum[k] = ao + (ss + sb) / cnt * 0.01;
      }
      const flip = aoSum[0] + aoSum[2] < aoSum[1] + aoSum[3];
      let face = f;
      if (SMOOTH && r === 1 && (NAT[b] || LEAF[b])) {
        let moved = false, nyAvg = 0;
        for (let k = 0; k < 4; k++) {
          const v = F.v[k], q = (LEAF[b] ? dispLeaf : disp)(x + v[0], y + v[1], z + v[2]);
          if (q === D0) { nyAvg += F.n[1]; continue; }
          P[k * 3] += q.d[0]; P[k * 3 + 1] += q.d[1]; P[k * 3 + 2] += q.d[2]; moved = true; nyAvg += q.n[1];
          // luz por vértice según la curva del terreno, y la sombra de las esquinas más suave (sin marcar cada bloque)
          LIT[k * 4 + 3] = Math.round(Math.max(0.5, Math.min(1, 0.78 + 0.22 * q.n[1] + 0.06 * q.n[0] + 0.06 * q.n[2])) * 255);
          LIT[k * 4 + 2] = Math.round(255 - (255 - LIT[k * 4 + 2]) * 0.4);
        }
        // un costado que quedó como ladera lleva la textura de arriba (pasto en vez de tierra)
        if (moved && f !== 2 && nyAvg / 4 > 0.45 && TEX_TOP[b] !== tile) {
          tile = TEX_TOP[b]; face = 2; const tu2 = tileU(tile), tv2 = tileV(tile);
          for (let k = 0; k < 4; k++) { UV[k * 2] = tu2 + (FACE_UV[k][0] ? TS - e : e); UV[k * 2 + 1] = 1 - (tv2 + (FACE_UV[k][1] ? TS - e : e)); }
        }
      }
      (r === 3 && liq !== 3 ? water : solid).quad(P, UV, LIT, flip, tile, face, TINT, false, LC);
    }
  }
  return { solid: solid.out(), water: water.out() };
}

// Cajas arbitrarias (losas, puertas, escaleras, cables...). Coordenadas en 16avos.
const BOX_FACES = [
  // [normal, vértices como índices de (x0|x1, y0|y1, z0|z1), shade]
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 0.8],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 0.8],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1.0],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.5],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0.9],
  [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.7],
];
// decoración: girar las cajas en cuartos de vuelta alrededor del centro
function rotBoxes(list, rot) {
  if (!rot) return list;
  return list.map((bx) => {
    let [x0, y0, z0, x1, y1, z1, t] = bx;
    for (let k = 0; k < rot; k++) { const nx0 = 16 - z1, nx1 = 16 - z0; z0 = x0; z1 = x1; x0 = nx0; x1 = nx1; }
    return [x0, y0, z0, x1, y1, z1, t];
  });
}
function boxes(buf, x, y, z, b, s, bl, opaqueAt, tintAt, lcol = 0, list = null, mat = null) {
  const P = new Float32Array(12), UV = new Float32Array(8), LIT = new Uint8Array(16), TINT = new Uint8Array(16);
  const tb = mat != null ? mat : b;
  for (const bx of list || BOXES[b]) {
    const c = [[bx[0] / 16, bx[3] / 16], [bx[1] / 16, bx[4] / 16], [bx[2] / 16, bx[5] / 16]];
    BOX_FACES.forEach(([n, vs, shade], f) => {
      // cara pegada al borde del bloque y vecino opaco: no se ve
      const onEdge = (n[0] === 1 && c[0][1] === 1) || (n[0] === -1 && c[0][0] === 0) || (n[1] === 1 && c[1][1] === 1) || (n[1] === -1 && c[1][0] === 0) || (n[2] === 1 && c[2][1] === 1) || (n[2] === -1 && c[2][0] === 0);
      if (onEdge && opaqueAt(n[0], n[1], n[2])) return;
      const tile = bx[6] ?? (f === 2 ? TEX_TOP[tb] : f === 3 ? TEX_BOTTOM[tb] : f === 4 ? TEX_SIDE[tb] : TEX_SIDE[tb]);
      const tu = tileU(tile), tv = tileV(tile);
      for (let k = 0; k < 4; k++) {
        const v = vs[k];
        const px = c[0][v[0]], py = c[1][v[1]], pz = c[2][v[2]];
        P[k * 3] = x + px; P[k * 3 + 1] = y + py; P[k * 3 + 2] = z + pz;
        // UV: proyección de la cara sobre el tile
        let u, w;
        if (n[0] !== 0) { u = n[0] > 0 ? 1 - pz : pz; w = 1 - py; }
        else if (n[1] !== 0) { u = px; w = pz; }
        else { u = n[2] > 0 ? px : 1 - px; w = 1 - py; }
        UV[k * 2] = tu + Math.min(0.999, Math.max(0.001, u)) * TS;
        UV[k * 2 + 1] = 1 - (tv + Math.min(0.999, Math.max(0.001, w)) * TS);
        LIT[k * 4] = s * 17; LIT[k * 4 + 1] = bl * 17; LIT[k * 4 + 2] = 255; LIT[k * 4 + 3] = Math.round(shade * 255);
        if (tintAt) TINT.set(tintAt(x + px, z + pz), k * 4); else TINT.set([128, 128, 128], k * 4);
        TINT[k * 4 + 3] = lcol * 32;
      }
      buf.quad(P, UV, LIT, false, tile, f, TINT, true, flatCol(lcol));
    });
  }
}

// Plantas: dos planos en diagonal, visibles de ambos lados
function cross(buf, x, y, z, b, s, bl, tintAt, lcol = 0) {
  const tile = TEX_SIDE[b];
  const tu = tileU(tile), tv = tileV(tile);
  const P = new Float32Array(12), UV = new Float32Array(8), LIT = new Uint8Array(16), TINT = new Uint8Array(16);
  const c0 = tintAt ? tintAt(x + 0.5, z + 0.5) : [128, 128, 128];
  for (let k = 0; k < 4; k++) TINT.set([c0[0], c0[1], c0[2], lcol * 32], k * 4);
  const e = 0.00002;
  UV.set([tu + e, 1 - (tv + TS - e), tu + TS - e, 1 - (tv + TS - e), tu + TS - e, 1 - (tv + e), tu + e, 1 - (tv + e)]);
  for (let k = 0; k < 4; k++) { LIT[k * 4] = s * 17; LIT[k * 4 + 1] = bl * 17; LIT[k * 4 + 2] = 255; LIT[k * 4 + 3] = 230; }
  const planes = [[[0.1, 0.1], [0.9, 0.9]], [[0.1, 0.9], [0.9, 0.1]]];
  for (const [[ax, az], [bx, bz]] of planes) {
    const pts = [[ax, 0, az], [bx, 0, bz], [bx, 1, bz], [ax, 1, az]];
    for (let k = 0; k < 4; k++) { P[k * 3] = x + pts[k][0]; P[k * 3 + 1] = y + pts[k][1]; P[k * 3 + 2] = z + pts[k][2]; }
    buf.quad(P, UV, LIT, false, tile, 6, TINT, false, flatCol(lcol));
    // cara trasera
    const P2 = new Float32Array(12), UV2 = new Float32Array(8);
    const order = [1, 0, 3, 2];
    for (let k = 0; k < 4; k++) { const o = order[k]; P2.set([P[o * 3], P[o * 3 + 1], P[o * 3 + 2]], k * 3); UV2.set([UV[k * 2], UV[k * 2 + 1]], k * 2); }
    buf.quad(P2, UV2, LIT, false, tile, 6, TINT, false, flatCol(lcol));
  }
}

function torch(buf, x, y, z, s, bl, b) {
  const tile = TEX_SIDE[b];
  const tu = tileU(tile), tv = tileV(tile);
  const a = 7 / 16, c = 9 / 16, h = 10 / 16;
  const P = new Float32Array(12), UV = new Float32Array(8), LIT = new Uint8Array(16);
  const u0 = tu + 7 / 16 * TS, u1 = tu + 9 / 16 * TS;
  const v0 = 1 - (tv + 6 / 16 * TS), v1 = 1 - (tv + TS);
  const quads = [
    [[c, 0, c], [c, 0, a], [c, h, a], [c, h, c]],
    [[a, 0, a], [a, 0, c], [a, h, c], [a, h, a]],
    [[a, 0, c], [c, 0, c], [c, h, c], [a, h, c]],
    [[c, 0, a], [a, 0, a], [a, h, a], [c, h, a]],
    [[a, h, c], [c, h, c], [c, h, a], [a, h, a]],
  ];
  // pared: base pegada al muro, subida y el palo inclinado hacia afuera
  const dx = TORCH_DIR[b * 2], dz = TORCH_DIR[b * 2 + 1];
  const wall = dx !== 0 || dz !== 0;
  quads.forEach((qv, qi) => {
    for (let k = 0; k < 4; k++) {
      let vx = qv[k][0], vy = qv[k][1], vz = qv[k][2];
      if (wall) {
        const lean = -0.36 + vy * 0.5;
        vx += dx * lean; vz += dz * lean; vy += 0.22;
      }
      P[k * 3] = x + vx; P[k * 3 + 1] = y + vy; P[k * 3 + 2] = z + vz;
      LIT[k * 4] = s * 17; LIT[k * 4 + 1] = 255; LIT[k * 4 + 2] = 255; LIT[k * 4 + 3] = 255;
    }
    if (qi === 4) { UV.set([u0, 1 - (tv + 6 / 16 * TS), u1, 1 - (tv + 6 / 16 * TS), u1, 1 - (tv + 8 / 16 * TS), u0, 1 - (tv + 8 / 16 * TS)]); }
    else UV.set([u0, v1, u1, v1, u1, v0, u0, v0]);
    buf.quad(P, UV, LIT, false, tile, 7);
  });
}
