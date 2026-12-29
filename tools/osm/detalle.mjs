// Zona con detalle fino (js/detalle3d.js): alrededor de un punto se guardan las formas exactas del mapa, sin pasar
// por la grilla de 1 m: cada edificio con sus paredes a la vista, las calles con sus carriles, las sendas, los canteros,
// los andenes, semáforos, rejas, mástiles, carteles y bocas de subte. En la grilla, los bloques de esos edificios quedan
// macizos y metidos hacia adentro, porque la fachada se dibuja en su lugar exacto.
// Lo llama build.mjs para cada entrada de `detail` en regions.mjs. Salida: data/<out>.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const FACHADA = 13; // celda libre delante de la fachada dibujada (con choque invisible)
export const MACIZO = 255; // material: bloque liso, sin ventanas (la fachada va dibujada encima)

export function buildDetail(Z, C) {
  const { all, proj, at, cls, hgt, mat, rings, fill, inPoly, segDist, joinRing, roads, skip, HERE, OUT, dirAt, park, facades, landmarks, stroke } = C;
  // lo que ya está hecho a mano (fachadas con ficha y hitos) no se vuelve a armar
  const andenes = all.filter((e) => e.type === 'way' && e.geometry && e.tags?.railway === 'platform' && e.nodes?.[0] === e.nodes?.at(-1)).map((e) => e.geometry.map((g) => proj(g.lat, g.lon)));
  const done = (x, z) => (Z.barrio && andenes.some((p) => inPoly(p, x, z))) || facades.some((f) => inPoly(f.pts, x, z)) || landmarks.some((L) => { const a = (x - L.x) * L.u[0] + (z - L.z) * L.u[1], b = (x - L.x) * L.v[0] + (z - L.z) * L.v[1]; return a > 5 && a < 29 && b > 5 && b < 31; });
  const barrio = !!Z.barrio;
  const VEREDA = 0, ASF = 1, PASTO = 2, EDIF = 3, PLAZA = 4, BLANCO = 6, AMARILLO = 7;
  const near = (x, z, m = 0) => Math.hypot(x - Z.x, z - Z.z) < Z.r + m;
  const r1 = (v) => Math.round(v * 10) / 10, flat = (ps) => ps.flatMap(([x, z]) => [r1(x), r1(z)]);
  const mid = (ps) => ps.reduce((a, p) => [a[0] + p[0] / ps.length, a[1] + p[1] / ps.length], [0, 0]);
  const road = (c) => c === ASF || c === BLANCO || c === AMARILLO;

  // ---------- edificios ----------
  const N = cls.length, hh = new Float32Array(N); // altura real por celda (sin el tope del mundo)
  const list = [];
  const clean = (ps) => {
    const o = []; for (const p of ps) if (!o.length || Math.hypot(p[0] - o.at(-1)[0], p[1] - o.at(-1)[1]) > 0.25) o.push(p);
    if (o.length > 1 && Math.hypot(o[0][0] - o.at(-1)[0], o[0][1] - o.at(-1)[1]) < 0.3) o.pop(); return o;
  };
  const hOf = (t) => parseFloat(t.height) || (t['building:levels'] ? (+t['building:levels'] + (+t['roof:levels'] || 0)) * 3.1 + 1 : 0);
  const clip = (ps) => { // lo que pisa el terreno de un hito se recorta; queda sólo lo que sigue hacia el fondo
    for (const L of landmarks) { const A = ([x, z]) => (x - L.x) * L.u[0] + (z - L.z) * L.u[1], B = ([x, z]) => (x - L.x) * L.v[0] + (z - L.z) * L.v[1]; if (!ps.some((p) => A(p) > 5 && A(p) < 28 && B(p) > 1 && B(p) < 28)) continue;
      const o = []; ps.forEach((p, i) => { const q = ps[(i + 1) % ps.length], a = A(p) - 29, b = A(q) - 29; if (a >= 0) o.push(p); if ((a < 0) !== (b < 0)) { const t = a / (a - b); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); ps = o; }
    return ps; };
  const add = (id, t, ps, h, src) => { ps = clean(clip(ps)); if (ps.length > 2 && !done(...mid(ps))) list.push({ id, t, ps, h, src }); };
  for (const e of all) {
    const t = e.tags || {}, part = t['building:part'];
    if ((!t.building && !part) || t.building === 'roof' || t.building === 'obelisk' || t.location === 'underground' || skip.has(e.id) || (+t.layer || 0) < 0) continue;
    let ps = e.type === 'way' && e.geometry ? e.geometry.map((g) => proj(g.lat, g.lon)) : null;
    if (e.type === 'relation' && !part) { const o = (e.members || []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry.map((g) => proj(g.lat, g.lon))); if (o.length) ps = joinRing(o); }
    if (!ps || ps.length < 4 || !near(...mid(ps))) continue;
    if (Math.hypot(...mid(ps)) < 6 && Z.id === 'obelisco') continue; // el Obelisco va aparte
    const h = hOf(t); if (part && !h) continue;
    add(e.id, t, ps, h, part ? 'parte' : 'osm');
  }
  // lo que falta en OpenStreetMap: siluetas de Overture
  const inside = new Uint8Array(N);
  for (const b of list) fill([b.ps], (x, z) => { const i = at(x, z); if (i >= 0) inside[i] = 1; });
  const ovf = join(HERE, Z.overture || '-', 'overture.json');
  if (existsSync(ovf)) for (const [k, b] of JSON.parse(readFileSync(ovf, 'utf8')).entries()) {
    const ps = b.r.map(([lon, lat]) => proj(lat, lon)); if (!near(...mid(ps)) || Math.hypot(mid(ps)[0] - Z.x, mid(ps)[1] - Z.z) < (Z.limpio || 0)) continue;
    let n = 0, hit = 0; fill([ps], (x, z) => { const i = at(x, z); if (i >= 0) { n++; if (inside[i] || road(cls[i]) || (barrio ? park[i] || cls[i] === 8 || cls[i] === 10 : cls[i] === PASTO) || cls[i] === PLAZA) hit++; } });
    if (n < (barrio ? 14 : 25) || hit / n > 0.25) continue;
    fill([ps], (x, z) => { const i = at(x, z); if (i >= 0) inside[i] = 1; });
    add(-1 - k, {}, ps, b.h || (b.f ? b.f * 3.1 + 1 : 0), 'overture');
  }
  // sin altura en los datos: la mediana de los vecinos que sí la tienen (aproximado)
  const known = list.filter((b) => b.h && b.src === 'osm').map((b) => [...mid(b.ps), b.h]);
  let aprox = 0;
  const areaOf = (ps) => { let a = 0; ps.forEach(([x1, z1], i) => { const [x2, z2] = ps[(i + 1) % ps.length]; a += x1 * z2 - x2 * z1; }); return Math.abs(a / 2); };
  // en un barrio de casas: una planta, algunas de dos, y galpones más altos (aproximado)
  if (barrio) for (const b of list) if (!b.h) { const a = areaOf(b.ps), [x, z] = mid(b.ps), r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1; b.h = a < 30 ? 2.8 : a > 500 ? 6.5 : a > 70 && r < 0.3 ? 6.3 : 3.4; b.aprox = 1; aprox++; }
  for (const b of list) if (!b.h) {
    const [x, z] = mid(b.ps), ns = known.map(([a, c, h]) => [Math.hypot(a - x, c - z), h]).sort((p, q) => p[0] - q[0]).slice(0, 5).map((q) => q[1]).sort((p, q) => p - q);
    b.h = ns.length ? Math.min(45, ns[2] ?? ns[0]) : 19; b.aprox = 1; aprox++;
  }
  for (const [id, v] of Object.entries(Z.heights || {})) { const b = list.find((q) => q.id === +id); if (b) b.h = v; }
  for (const b of list) fill([b.ps], (x, z) => { const i = at(x, z); if (i >= 0) hh[i] = Math.max(hh[i], b.h); });
  // edificios de fichas (y todo lo demás de alrededor): su altura en la grilla
  for (let i = 0; i < N; i++) if (!hh[i] && cls[i] === EDIF) hh[i] = hgt[i];

  const out = [];
  for (const b of list) {
    const ps = b.ps, n = ps.length; let A = 0;
    for (let i = 0; i < n; i++) { const [x1, z1] = ps[i], [x2, z2] = ps[(i + 1) % n]; A += x1 * z2 - x2 * z1; }
    const sg = A > 0 ? 1 : -1, segs = [];
    b.exp = [];
    for (let i = 0; i < n; i++) {
      const [x1, z1] = ps[i], [x2, z2] = ps[(i + 1) % n], L = Math.hypot(x2 - x1, z2 - z1); if (L < 0.3) continue;
      const nx = ((z2 - z1) / L) * sg, nz = (-(x2 - x1) / L) * sg;
      // vecino pegado: hasta qué altura tapa la pared, metro a metro
      const parts = Math.max(1, Math.round(L / 2)), ys = [];
      for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts, px = x1 + (x2 - x1) * t, pz = z1 + (z2 - z1) * t; let y = 0;
        for (const d of [0.6, 1.3]) { const j = at(px + nx * d, pz + nz * d); y = Math.max(y, j >= 0 ? hh[j] : 0); }
        const j2 = at(px + nx * 1.6, pz + nz * 1.6); if (j2 >= 0 && !hh[j2]) y = 0;
        ys.push(y >= b.h - 0.4 ? -1 : Math.floor(y));
      }
      // ¿da a la calle? (asfalto o peatonal enfrente, sin otro edificio en el medio)
      let street = 0;
      for (let d = 1.5; d < 17; d++) { const j = at((x1 + x2) / 2 + nx * d, (z1 + z2) / 2 + nz * d); if (j < 0 || hh[j]) break; if (road(cls[j]) || (cls[j] === PLAZA && d < 9)) { street = 1; break; } }
      if (street && barrio) { // 2: sobre una avenida y contra la vereda (local); 1: casa
        const mx = (x1 + x2) / 2 + nx * 0.5, mz = (z1 + z2) / 2 + nz * 0.5;
        if (roads.some((r) => r.car && /^(primary|secondary|tertiary|trunk)/.test(r.t.highway) && r.pts.some((q, w) => w && segDist(mx, mz, r.pts[w - 1], q) < r.hw + 6))) street = 2;
      }
      for (let k = 0; k < parts;) { let q = k; while (q < parts && ys[q] === ys[k]) q++; if (ys[k] >= 0) segs.push([i, Math.round((k / parts) * 1000) / 1000, Math.round((q / parts) * 1000) / 1000, ys[k], street]); k = q; }
      if (ys.some((y) => y >= 0)) b.exp.push([ps[i], ps[(i + 1) % n]]);
    }
    const t = b.t;
    out.push({ i: b.id, h: r1(b.h), s: sg, p: flat(ps), w: segs, ...(t.name ? { n: t.name } : {}), ...(t['building:colour'] ? { c: t['building:colour'] } : {}), ...(b.aprox ? { a: 1 } : {}) });
  }
  // la grilla: bloques macizos adentro, y la franja de la fachada libre
  for (const b of list) fill([b.ps], (x, z) => {
    const i = at(x, z); if (i < 0 || road(cls[i])) return;
    let d = 9; for (const [p, q] of b.exp) d = Math.min(d, segDist(x + 0.5, z + 0.5, p, q));
    if (d < 0.74) { if (cls[i] !== EDIF || mat[i] !== MACIZO) { cls[i] = FACHADA; hgt[i] = 0; } }
    else { cls[i] = EDIF; mat[i] = MACIZO; hgt[i] = Math.max(2, Math.min(78, Math.floor(hh[i]) - 1)); }
  });

  // en el barrio, las celdas de edificios que no quedaron en la lista vuelven a ser jardín
  if (barrio) for (let z = Math.floor(Z.z - Z.r); z < Z.z + Z.r; z++) for (let x = Math.floor(Z.x - Z.r); x < Z.x + Z.r; x++) { const i = at(x, z); if (i >= 0 && cls[i] === EDIF && mat[i] !== MACIZO && near(x, z) && !done(x + 0.5, z + 0.5)) { cls[i] = PASTO; hgt[i] = 0; } }

  if (barrio) for (const p of andenes) fill([p], (x, z) => { const i = at(x, z); if (i >= 0) { cls[i] = 10; hgt[i] = 0; mat[i] = 0; } });

  // ---------- vías, andenes, pasos a nivel ----------
  const rails = [], gates = [], bridges = [];
  for (const e of all) { const t = e.tags || {};
    if (e.type === 'way' && e.geometry && /^(rail|disused)$/.test(t.railway || '') && t.tunnel !== 'yes') { const ps = e.geometry.map((g) => proj(g.lat, g.lon)); if (ps.some((p, i) => near(...p, 40) || (i && segDist(Z.x, Z.z, ps[i - 1], p) < Z.r))) rails.push({ e: t.electrified === 'rail' ? 1 : 0, s: t.service || t.railway === 'disused' ? 1 : 0, n: t.name || '', p: flat(ps) }); }
    if (e.type === 'node' && t.railway === 'level_crossing') { const p = proj(e.lat, e.lon); if (near(...p)) { const d = C.roadsByNode.get(e.id)?.[0]; gates.push([r1(p[0]), r1(p[1]), d ? dirAt(...d) : 0, d ? r1(d[0].hw) : 3.5]); } }
    if (e.type === 'way' && e.geometry && t.bridge === 'yes' && t.highway === 'footway') { const ps = e.geometry.map((g) => proj(g.lat, g.lon)); if (near(...ps[0])) bridges.push(flat(ps)); }
  }
  const railD = (x, z) => { let d = [1e9]; for (const r of rails) for (let i = 2; i < r.p.length; i += 2) { const a = [r.p[i - 2], r.p[i - 1]], b = [r.p[i], r.p[i + 1]], q = segDist(x, z, a, b); if (q < d[0]) d = [q, a, b]; } return d; };

  // ---------- calles, sendas y demarcación ----------
  const rd = [];
  for (const r of roads) {
    const ps = r.pts; if (!ps.some((p) => near(...p, 30))) continue;
    const t = r.t, base = t.highway.replace(/_link$/, '');
    if (!r.car && base !== 'cycleway') { if (/^(footway|path|pedestrian)$/.test(base) && t.footway !== 'crossing') rd.push({ k: 3, w: r1(r.hw), p: flat(ps) }); continue; }
    const bus = /metrob/i.test(t.name || '') || t.bus === 'designated' || base === 'busway' ? 1 : 0;
    rd.push({ k: base === 'cycleway' ? 2 : bus, w: r1(r.hw), l: r.lanes || 0, o: t.oneway === 'yes' ? 1 : t.oneway === '-1' ? -1 : 0, g: base === 'service' ? 0 : 1, m: /^(primary|secondary|tertiary|trunk)/.test(base) ? 1 : 0, ...(t.name ? { n: t.name } : {}), p: flat(ps) });
  }
  // sendas: una barra por metro a lo largo del cruce, paralela al tránsito
  const bars = new Map();
  const bar = (x, z, a) => { const j = at(x, z); if (j < 0 || !road(cls[j]) || !near(x, z, 20)) return; const k = Math.round(x / 0.9) + ',' + Math.round(z / 0.9); if (!bars.has(k)) bars.set(k, [r1(x), r1(z), Math.round(a * 100) / 100]); };
  for (const r of roads) if (r.t.highway === 'footway' && r.t.footway === 'crossing' && r.pts.some((p) => near(...p, 20))) {
    let acc = 0; for (let i = 1; i < r.pts.length; i++) { const [x1, z1] = r.pts[i - 1], [x2, z2] = r.pts[i], L = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1); for (let s = (1 - (acc % 1)) % 1; s < L; s++) bar(x1 + ((x2 - x1) * s) / L, z1 + ((z2 - z1) * s) / L, a); acc += L; }
  }

  // ---------- verde, plazas, andenes, rejas, carteles ----------
  const areas = [], lines = [], ads = [], plats = [];
  for (const e of all) {
    const t = e.tags || {}; if (e.type === 'node') continue;
    if ((+t.layer || 0) < 0 || t.tunnel === 'yes' || t.location === 'underground' || t.building) continue;
    const rs = rings(e).filter((r) => r.length > 1); if (!rs.length || !rs.some((r) => r.some((p) => near(...p, 20)))) continue;
    const closed = e.type === 'relation' || (rs[0].length > 3 && Math.hypot(rs[0][0][0] - rs[0].at(-1)[0], rs[0][0][1] - rs[0].at(-1)[1]) < 0.3);
    if (t.man_made === 'advertising' || t.man_made === 'video_wall' || t.advertising) { ads.push({ v: t.man_made === 'video_wall' ? 1 : 0, y0: parseFloat(t.min_height) || 0, y1: parseFloat(t.height) || 0, p: flat(rs[0]) }); continue; }
    if (t.highway === 'platform' || t.railway === 'platform' || t.public_transport === 'platform') {
      if (closed && !(t.level && parseFloat(t.level) < 0)) plats.push({ n: t.name || '', p: flat(rs[0]) });
      else if (!closed && t.train === 'yes') { // andén cargado como línea: se corre hasta dejar pasar el tren y se marca de 4 m de ancho
        const ps = rs[0], m = ps[Math.floor(ps.length / 2)], q = ps.length > 2 ? m : mid(ps), [d, a, b] = railD(...q), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], sg = (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1] > 0 ? 1 : -1, sh = Math.max(0, 3.7 - d) * sg;
        const mv = ps.map(([x, z]) => [x + n[0] * sh, z + n[1] * sh]);
        stroke(ps, 3.4, (x, z) => { const i = at(x, z); if (i >= 0 && cls[i] === 10) cls[i] = 9; }); stroke(mv, 1.6, (x, z) => { const i = at(x, z); if (i >= 0 && cls[i] !== 8 && cls[i] !== EDIF) cls[i] = 10; });
        plats.push({ n: t.name || '', w: 4, tren: 1, p: flat(mv) });
      }
      if (closed && t.train === 'yes') plats.at(-1).tren = 1;
      continue;
    }
    if (t.barrier && /^(fence|handrail|hedge|wall|kerb)$/.test(t.barrier)) { lines.push({ k: t.barrier, h: parseFloat(t.height) || 0, p: flat(rs[0]) }); continue; }
    // verde y pisos: el parque abajo, encima los pisos peatonales y encima los canteros
    const kind = /^(grass|flowerbed|village_green)$/.test(t.landuse || '') ? 'pasto' : t.leisure === 'garden' ? 'cantero' : t.leisure === 'park' ? 'parque' : (t.highway === 'pedestrian' || t.place === 'square') ? (/sett|cobble/.test(t.surface || '') ? 'adoquin' : 'piso') : null;
    if (closed && kind) {
      const M = (role) => (e.members || []).filter((m) => (role === 'inner') === (m.role === 'inner') && m.geometry).map((m) => m.geometry.map((g) => proj(g.lat, g.lon)));
      const outer = e.type === 'relation' ? joinRing(M('outer')) : rs[0], inner = e.type === 'relation' ? M('inner').filter((r) => r.length > 3 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 0.5) : [];
      areas.push({ k: kind, p: flat(outer), ...(inner.length ? { h: inner.map(flat) } : {}) });
    }
  }
  // ---------- puntos: semáforos, mástiles, bolardos, bocas de subte, paradas, relojes, fuentes ----------
  const pt = { semaforo: [], mastil: [], bolardo: [], subte: [], parada: [], reloj: [], fuente: [], tacho: [], buzon: [], banco: [], juegos: [], memoria: [] };
  const ndir = (e) => { const on = C.roadsByNode.get(e.id)?.[0]; return on ? [dirAt(...on), r1(on[0].hw)] : null; };
  for (const e of all) {
    if (e.type !== 'node' || !e.tags) continue; const t = e.tags, [x, z] = proj(e.lat, e.lon); if (!near(x, z) || (+t.layer || 0) < 0 || t.location === 'underground') continue;
    const P = [r1(x), r1(z)];
    if (t.highway === 'traffic_signals') { const d = ndir(e); if (d) pt.semaforo.push([...P, ...d]); }
    else if (t.man_made === 'flagpole') pt.mastil.push([...P, /ciudad/i.test(t.name || '') ? 1 : 0]);
    else if (t.barrier === 'bollard') pt.bolardo.push(P);
    else if (t.railway === 'subway_entrance') pt.subte.push(P);
    else if (t.highway === 'bus_stop') pt.parada.push(P);
    else if (t.amenity === 'clock') pt.reloj.push(P);
    else if (t.amenity === 'fountain') pt.fuente.push(P);
    else if (t.amenity === 'bench') pt.banco.push(P);
    else if (t.leisure === 'playground') pt.juegos.push(P);
    else if (t.historic === 'memorial' || t.historic === 'monument') pt.memoria.push([...P, t.name || '']);
    else if (t.amenity === 'waste_basket') pt.tacho.push(P);
    else if (t.amenity === 'post_box') pt.buzon.push(P);
  }
  // ---------- locales con nombre: cada uno en la pared a la calle que tiene más cerca ----------
  const SHOP = /^(restaurant|cafe|bank|pharmacy|fast_food|bar|pub|theatre|cinema|ice_cream|nightclub|bureau_de_change|post_office|casino)$/;
  const shops = [], taken = [];
  for (const e of all) {
    const t = e.tags || {}; if (!t.name || !(t.shop || SHOP.test(t.amenity || '') || t.tourism === 'hotel') || (t.level && parseFloat(t.level) !== 0) || (+t.layer || 0) < 0 || t.location === 'underground') continue;
    let q = e.type === 'node' ? proj(e.lat, e.lon) : e.type === 'way' && e.geometry ? mid(e.geometry.map((g) => proj(g.lat, g.lon))) : null; if (!q || !near(...q)) continue;
    let best = null;
    for (const b of out) { if (Math.hypot(b.p[0] - q[0], b.p[1] - q[1]) > 120) continue; const n = b.p.length / 2;
      for (const [i, t0, t1, y0, st] of b.w) { if (!st || y0 > 0) continue; const x1 = b.p[i * 2], z1 = b.p[i * 2 + 1], j = (i + 1) % n, x2 = b.p[j * 2], z2 = b.p[j * 2 + 1], L = Math.hypot(x2 - x1, z2 - z1); if (L < 3) continue;
        const u = Math.max(t0, Math.min(t1, ((q[0] - x1) * (x2 - x1) + (q[1] - z1) * (z2 - z1)) / (L * L))), d = Math.hypot(x1 + (x2 - x1) * u - q[0], z1 + (z2 - z1) * u - q[1]);
        if (d < (best?.d ?? 14)) best = { d, x: x1 + (x2 - x1) * u, z: z1 + (z2 - z1) * u, a: Math.atan2(((z2 - z1) / L) * b.s, (-(x2 - x1) / L) * b.s), L }; } }
    if (!best || taken.some(([x, z]) => Math.hypot(x - best.x, z - best.z) < 3.4)) continue;
    taken.push([best.x, best.z]);
    shops.push([t.name.slice(0, 28), r1(best.x), r1(best.z), Math.round(best.a * 100) / 100, t.shop ? 's' : t.tourism ? 'h' : (t.amenity || 'x')[0]]);
  }
  const fichas = JSON.parse(readFileSync(join(HERE, 'detalles.json'), 'utf8'))[Z.id] || {};
  for (const k of Object.keys(fichas)) if (!out.some((b) => b.i === +k)) console.log('  ficha sin edificio:', k);
  const data = { id: Z.id, x: Z.x, z: Z.z, r: Z.r, barrio: barrio ? 1 : 0, rails, gates, bridges, hitos: landmarks, buildings: out, roads: rd, bars: [...bars.values()].flat(), areas, lines, ads, plats, pt, shops, fichas };
  writeFileSync(join(OUT, Z.out + '.json'), JSON.stringify(data));
  console.log(`detalle ${Z.id}: ${out.length} edificios (${list.filter((b) => b.src === 'overture').length} de Overture, ${aprox} con altura aproximada), ${out.reduce((s, b) => s + b.w.length, 0)} paredes, ${rd.length} calles, ${bars.size} barras de senda, ${areas.length} canteros, ${plats.length} andenes, ${rails.length} vías, ${gates.length} pasos a nivel, ${ads.length} carteles, ${shops.length} locales con nombre, ` + Object.entries(pt).map(([k, v]) => k + ':' + v.length).join(' '));
  return data;
}
