// Trenes de las zonas con detalle fino: recorren las vías reales, paran en la estación y bajan las barreras.
// Las formaciones son genéricas: colores aproximados de cada línea.
import * as THREE from 'three';

export function createTrains({ Z, M, grp, G, keep, Bag, pc }) {
  // ---------- vías seguidas: se encadenan los tramos del mapa ----------
  const ways = Z.rails.filter((r) => !r.s && r.n).map((r) => { const p = []; for (let i = 0; i < r.p.length; i += 2) p.push([r.p[i], r.p[i + 1]]); return { n: r.n, p, used: 0 }; });
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const grow = (line, n) => { for (let g = 0; g < 12; g++) { const e = line.at(-1), d = dir(line.at(-2), e); let best = null; for (const w of ways) { if (w.used || w.n !== n) continue; for (const q of [w.p, w.p.slice().reverse()]) if (Math.hypot(q[0][0] - e[0], q[0][1] - e[1]) < 2) { const f = dir(q[0], q[1]), c = f[0] * d[0] + f[1] * d[1]; if (c > 0.9 && (!best || c > best[0])) best = [c, w, q]; } } if (!best) break; best[1].used = 1; line.push(...best[2].slice(1)); } return line; };
  const lines = []; for (const w of ways.slice().sort((a, b) => Math.hypot(...[b.p[0][0] - b.p.at(-1)[0], b.p[0][1] - b.p.at(-1)[1]]) - Math.hypot(...[a.p[0][0] - a.p.at(-1)[0], a.p[0][1] - a.p.at(-1)[1]]))) { if (w.used) continue; w.used = 1; let l = grow(w.p.slice(), w.n); l = grow(l.reverse(), w.n); lines.push({ n: w.n, ps: l }); }
  const plat = Z.plats.filter((p) => p.tren).map((p) => { let x = 0, z = 0; const n = p.p.length / 2; for (let i = 0; i < n; i++) { x += p.p[i * 2] / n; z += p.p[i * 2 + 1] / n; } return [x, z]; });
  const tracks = lines.map((l) => { const len = [0]; for (let i = 1; i < l.ps.length; i++) len.push(len[i - 1] + Math.hypot(l.ps[i][0] - l.ps[i - 1][0], l.ps[i][1] - l.ps[i - 1][1])); let near = [1e9, 0]; for (let s = 0; s < len.at(-1); s += 5) { const [x, z] = at({ ps: l.ps, len }, s); for (const p of plat) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < near[0]) near = [d, s]; } } return { ...l, len, L: len.at(-1), stop: near[1], d: near[0] }; }).filter((t) => t.L > 300 && t.d < 30).slice(0, 4);
  function at(t, s) { let i = 1; while (i < t.len.length - 1 && t.len[i] < s) i++; const a = t.ps[i - 1], b = t.ps[i], l = t.len[i] - t.len[i - 1] || 1, k = (s - t.len[i - 1]) / l; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }

  // ---------- coches ----------
  const coach = (L, body, band, roof, loco, cab) => { const g = new Bag({ aCol: 3, aE: 2 }), h = L / 2, w = 2.9; g.box(0, 2.2, 0, w, 2.5, L - 0.5, 0, pc(body), true); g.box(0, 1.25, 0, w + 0.02, 0.5, L - 0.52, 0, pc(band)); g.box(0, 3.62, 0, w - 0.5, 0.42, L - 0.6, 0, pc(roof)); g.box(0, 3.42, 0, w - 0.1, 0.2, L - 0.55, 0, pc(roof));
    if (loco) { for (const s of [-1, 1]) { for (let z = -h + 5; z < h - 4; z += 1.5) g.box(s * 1.455, 2.4, z, 0.03, 1.1, 1.1, 0, pc('#3a4a5a')); g.box(s * 1.46, 2.75, -h + 2, 0.03, 0.8, 1.1, 0, pc('#141b20')); } g.box(0, 3.9, 1, 1.4, 0.35, 3, 0, pc('#6d7278')); } else { const n = Math.round((L - 3) / 1.75); for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const z = -h + 1.5 + (k + 0.5) * (L - 3) / n, d = k % 4 === 1; g.box(s * 1.455, d ? 2.15 : 2.6, z, 0.03, d ? 2.2 : 0.95, 1.25, 0, pc(d ? band : '#182026', d ? [0, 0] : [0.02, 0])); g.box(s * 1.47, 2.75, z, 0.02, 0.8, d ? 0.7 : 1.1, 0, pc('#4a4c4a', [2.4, 0])); } }
    if (cab) { g.box(0, 2.75, -h + 0.24, 2.3, 0.95, 0.04, 0, pc('#12181c')); for (const s of [-1, 1]) g.box(s * 1, 1.55, -h + 0.23, 0.3, 0.22, 0.05, 0, pc('#fff4d8', [7, 0.8])); g.box(0, 3.35, -h + 0.23, 1.3, 0.24, 0.05, 0, pc('#ffb52a', [2, 0.6])); }
    for (const b of [-h + 3.4, h - 3.4]) { g.box(0, 0.55, b, 2.3, 0.5, 3.3, 0, pc('#26282a')); for (const s of [-0.84, 0.84]) for (const q of [-1.1, 1.1]) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, c = (k + 1) / 8 * 6.283, r = 0.45; g.tri([[s + Math.sign(s) * 0.12, 0.6, b + q], [s + Math.sign(s) * 0.12, 0.6 + Math.sin(a) * r, b + q + Math.cos(a) * r], [s + Math.sign(s) * 0.12, 0.6 + Math.sin(c) * r, b + q + Math.cos(c) * r]], [Math.sign(s), 0, 0], pc('#4a4d50')); } } g.box(0, 0.9, h, 0.9, 1.9, 0.6, 0, pc('#1f2224')); return g.geo(); };
  const inst = (geo, n) => { const m = new THREE.InstancedMesh(keep(geo), M.prop, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; grp.add(m); return m; };
  const SM = { L: 24, n: 6, cars: [inst(coach(21, '#e9ebec', '#1f5fa8', '#8d9297', true, true), 4), inst(coach(24, '#eceeee', '#2f86c5', '#b4b8ba', false, false), 24)] };
  const UR = { L: 18.4, n: 5, cars: [inst(coach(18, '#e6dfcc', '#a3262c', '#8f8d88', false, true), 12), inst(coach(18, '#e6dfcc', '#a3262c', '#8f8d88', false, false), 24)] };
  const trains = tracks.map((t, k) => { const T = /Urquiza/.test(t.n) ? UR : SM, rev = k % 2, len = T.L * T.n; const lo = Math.max(len + 2, t.stop - 430), hi = Math.min(t.L - 2, t.stop + 430 + len); return { t, T, rev, len, s: lo + (hi - lo) * 0.1, lo, hi, v: 0, wait: k * 9, st: 0, halt: 0, on: false }; });
  // al revés: se invierte la vía para que siempre avance
  for (const q of trains) if (q.rev) { const ps = q.t.ps.slice().reverse(), L = q.t.L, len = [0]; for (let i = 1; i < ps.length; i++) len.push(len[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); const stop = L - q.t.stop; q.t = { ...q.t, ps, len, stop }; q.lo = Math.max(q.len + 2, stop - 430); q.hi = Math.min(L - 2, stop + 430 + q.len); q.s = q.lo; }

  // ---------- barreras: una a cada lado de cada grupo de pasos a nivel ----------
  const groups = []; for (const [x, z, a, hw] of Z.gates) { let g = groups.find((q) => q.p.some((p) => Math.hypot(p[0] - x, p[1] - z) < 24)); if (!g) groups.push((g = { p: [], a, hw })); g.p.push([x, z]); }
  const fix = new Bag({ aCol: 3, aE: 2 }), arms = [];
  for (const g of groups) { g.c = [g.p.reduce((s, p) => s + p[0], 0) / g.p.length, g.p.reduce((s, p) => s + p[1], 0) / g.p.length]; const u = [Math.cos(g.a), Math.sin(g.a)], ex = Math.max(...g.p.map((p) => Math.abs((p[0] - g.c[0]) * u[0] + (p[1] - g.c[1]) * u[1]))) + 5; g.ex = ex; g.u = u;
    for (const s of [-1, 1]) { const o = 4.6 * -s, x = g.c[0] + u[0] * ex * s - u[1] * o, z = g.c[1] + u[1] * ex * s + u[0] * o; fix.box(x, G + 0.6, z, 0.4, 1.2, 0.4, 0, pc('#b9bcbe')); fix.tube([x, G, z], [x, G + 3.4, z], 0.06, 0.06, pc('#d8dadb'), 6); fix.box(x, G + 3.1, z, 1.2, 0.16, 0.04, 0.78 - g.a, pc('#f2f2f0'), true); fix.box(x, G + 3.1, z, 1.2, 0.16, 0.04, -0.78 - g.a, pc('#c8202a'), true); arms.push({ g, x, z, yaw: Math.atan2(-u[1] * -Math.sign(o), 1) * 0 + Math.atan2(-(u[0] * -Math.sign(o)), -u[1] * -Math.sign(o)), k: 0 }); } }
  const fm = new THREE.Mesh(keep(fix.geo()), M.prop); fm.frustumCulled = false; grp.add(fm);
  const ab = new Bag({ aCol: 3, aE: 2 }); for (let k = 0; k < 9; k++) ab.box(0.5 + k * 0.9, 0, 0, 0.9, 0.13, 0.06, 0, pc(k % 2 ? '#f0efea' : '#d0242c'), true); const am = inst(ab.geo(), Math.max(1, arms.length)); am.count = arms.length;
  const lt = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.13, 8, 6)), keep(new THREE.MeshBasicMaterial({ fog: false })), Math.max(1, arms.length * 2)); lt.frustumCulled = false; grp.add(lt);
  const X = new THREE.Object3D(), Cc = new THREE.Color(); let T0 = 0;
  arms.forEach((a, k) => { for (let j = 0; j < 2; j++) { X.position.set(a.x + a.g.u[1] * (j ? 0.32 : -0.32), G + 2.55, a.z - a.g.u[0] * (j ? 0.32 : -0.32)); X.rotation.set(0, 0, 0); X.updateMatrix(); lt.setMatrixAt(k * 2 + j, X.matrix); } });
  return {
    // para los autos: ¿hay que frenar en este paso a nivel?
    groups, closed: (g) => g.shut,
    update(dt, p, night) {
      dt = Math.min(dt, 0.1); T0 += dt; const n = { a: 0, b: 0, c: 0, d: 0 }; for (const g of groups) g.shut = false;
      for (const q of trains) {
        if (q.wait > 0) { q.wait -= dt; q.on = false; if (q.wait <= 0) { q.s = q.lo; q.v = 15; q.st = 0; } continue; }
        q.on = true; const goal = q.t.stop + q.len / 2, d = goal - q.s;
        if (q.st === 0) { const want = Math.min(16, Math.sqrt(Math.max(0, 2 * 0.75 * d)) + 0.15); q.v += Math.max(-2 * dt, Math.min(0.7 * dt, want - q.v)); if (d < 0.4) { q.st = 1; q.halt = 14; q.v = 0; } } else if (q.st === 1) { q.halt -= dt; if (q.halt <= 0) q.st = 2; } else q.v = Math.min(18, q.v + 0.7 * dt);
        q.s += q.v * dt; if (q.s > q.hi) { q.on = false; q.wait = 22 + (q.s % 17); }
        for (let k = 0; k < q.T.n; k++) { const s = q.s - k * q.T.L, A = at(q.t, Math.max(0, s - 3)), B = at(q.t, Math.max(0, s - q.T.L + 3)), last = k === q.T.n - 1; X.position.set((A[0] + B[0]) / 2, G + 0.1, (A[1] + B[1]) / 2); X.rotation.set(0, Math.atan2(-(A[0] - B[0]), -(A[1] - B[1])) + (q.T === UR && last ? Math.PI : 0), 0); X.scale.set(1, 1, 1); X.updateMatrix(); const head = k === 0 || (q.T === UR && last); if (q.T === SM) SM.cars[head ? 0 : 1].setMatrixAt(head ? n.a++ : n.b++, X.matrix); else UR.cars[head ? 0 : 1].setMatrixAt(head ? n.c++ : n.d++, X.matrix); }
        for (const g of groups) { const H = at(q.t, q.s), E = at(q.t, Math.max(0, q.s - q.len)), F = at(q.t, Math.min(q.t.L, q.s + (q.v > 1 || q.halt < 4 ? 95 : 0))); const inS = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.max(0, Math.min(1, ((g.c[0] - a[0]) * (b[0] - a[0]) + (g.c[1] - a[1]) * (b[1] - a[1])) / (l * l))); return Math.hypot(a[0] + (b[0] - a[0]) * k - g.c[0], a[1] + (b[1] - a[1]) * k - g.c[1]) < 16; }; if (inS(E, F)) g.shut = true; }
      }
      SM.cars[0].count = n.a; SM.cars[1].count = n.b; UR.cars[0].count = n.c; UR.cars[1].count = n.d; for (const m of [...SM.cars, ...UR.cars]) m.instanceMatrix.needsUpdate = true;
      arms.forEach((a, k) => { a.k += Math.max(-dt * 0.5, Math.min(dt * 0.5, (a.g.shut ? 1 : 0) - a.k)); X.position.set(a.x, G + 1.15, a.z); X.rotation.order = 'YXZ'; X.rotation.set(0, a.yaw, (1 - a.k) * 1.42); X.updateMatrix(); X.rotation.order = 'XYZ'; am.setMatrixAt(k, X.matrix); const bl = a.g.shut ? Math.floor(T0 * 2.4) % 2 : -1; for (let j = 0; j < 2; j++) lt.setColorAt(k * 2 + j, Cc.setRGB(1, 0.05, 0.03).multiplyScalar(bl === j ? 3 : 0.08)); }); am.instanceMatrix.needsUpdate = true; if (lt.instanceColor) lt.instanceColor.needsUpdate = true;
    },
    trains,
  };
}
