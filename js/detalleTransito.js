// Tránsito de las zonas con detalle fino: autos, taxis y colectivos que siguen las calles reales del mapa y sus manos,
// frenan detrás del que va adelante y en los semáforos. No chocan con el jugador: frenan si se les cruza.
import * as THREE from 'three';

const hash = (n) => { const x = Math.sin(n * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); };

export function createTraffic({ Z, M, roads, grp, G, keep, Bag, pc, lathe, heads }) {
  const W2 = { aCol: [2, 2, 2], aE: [0, 0] }; // el color lo pone cada auto
  const wheel = (g, x, z, r) => { for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, b = (k + 1) / 10 * 6.283; g.quad([x - 0.1, r + Math.sin(a) * r, z + Math.cos(a) * r], [x + 0.1, r + Math.sin(a) * r, z + Math.cos(a) * r], [x + 0.1, r + Math.sin(b) * r, z + Math.cos(b) * r], [x - 0.1, r + Math.sin(b) * r, z + Math.cos(b) * r], [0, Math.sin(a), Math.cos(a)], pc('#121214')); for (const s of [-1, 1]) g.tri([[x + s * 0.101, r, z], [x + s * 0.101, r + Math.sin(a) * r, z + Math.cos(a) * r], [x + s * 0.101, r + Math.sin(b) * r, z + Math.cos(b) * r]], [s, 0, 0], pc(k % 2 ? '#8d9094' : '#5b5e62')); } };
  // carrocería por perfil: puntos (z, y) de la trompa (-z) a la cola, extruidos a lo ancho
  const loft = (g, prof, w, ex, top) => { for (let i = 1; i < prof.length; i++) { const [z0, y0, k0 = 1] = prof[i - 1], [z1, y1, k1 = 1] = prof[i], l = Math.hypot(z1 - z0, y1 - y0) || 1, n = [0, (z1 - z0) / l, -(y1 - y0) / l]; g.quad([w * k0 / 2, y0, z0], [-w * k0 / 2, y0, z0], [-w * k1 / 2, y1, z1], [w * k1 / 2, y1, z1], n, top?.[i] || ex); } for (const s of [-1, 1]) { const P = ([z, y, k = 1]) => [s * w * k / 2, y, z], base = prof[0][1]; for (let i = 1; i < prof.length; i++) { const A = P(prof[i - 1]), B = P(prof[i]); g.quad(A, B, [B[0], Math.min(base, B[1]), B[2]], [A[0], Math.min(base, A[1]), A[2]], [s, 0.12, 0], ex); } } };
  const car = (taxi) => { const g = new Bag({ aCol: 3, aE: 2 }), glass = pc('#12181d'), body = taxi ? pc('#16171a') : W2, roof = taxi ? pc('#f0c114') : W2;
    g.box(0, 0.52, 0, 1.74, 0.5, 4.2, 0, body, true); loft(g, [[-2.1, 0.76], [-2.0, 0.84], [-0.95, 0.95], [1.75, 0.98], [2.1, 0.9], [2.1, 0.76]], 1.72, body);
    loft(g, [[-1.05, 0.93], [-0.35, 1.40, 0.84], [1.05, 1.42, 0.84], [1.75, 0.97]], 1.66, glass, { 2: roof }); g.box(0, 1.425, 0.35, 1.36, 0.03, 1.4, 0, roof); for (const s of [-1, 1]) for (const z of [-0.32, 0.42, 1.12]) g.box(s * 0.735, 1.2, z, 0.05, 0.46, 0.08, 0, body);
    if (taxi) g.box(0, 1.52, 0.3, 0.5, 0.16, 0.2, 0, pc('#f6f2e2', [1.5, 0]));
    for (const s of [-1, 1]) { g.box(s * 0.62, 0.72, -2.11, 0.34, 0.15, 0.04, 0, pc('#fff3d6', [6, 0.25])); g.box(s * 0.66, 0.78, 2.11, 0.3, 0.14, 0.04, 0, pc('#c01010', [2.6, 0.1])); g.box(s * 0.95, 0.98, -0.72, 0.18, 0.12, 0.1, 0, body); wheel(g, s * 0.8, -1.32, 0.32); wheel(g, s * 0.8, 1.32, 0.32); } g.box(0, 0.42, -2.12, 1.5, 0.12, 0.05, 0, pc('#26282b')); g.box(0, 0.5, 2.12, 0.5, 0.12, 0.03, 0, pc('#e8e8e4')); return g.geo(); };
  const bus = () => { const g = new Bag({ aCol: 3, aE: 2 }), glass = pc('#141b20', [0.05, 0]); g.box(0, 0.85, 0, 2.5, 1.1, 11.4, 0, W2, true); g.box(0, 1.9, 0, 2.46, 1.05, 11.3, 0, glass); g.box(0, 2.62, 0, 2.5, 0.42, 11.4, 0, pc('#e9e7e0'), true); g.box(0, 2.95, 1.5, 1.7, 0.26, 3.2, 0, pc('#d9d8d2')); for (let z = -4.6; z < 5.4; z += 1.45) for (const s of [-1, 1]) g.box(s * 1.245, 1.9, z, 0.03, 1.05, 0.09, 0, W2); g.box(0, 1.9, 0, 2.2, 0.7, 10.8, 0, pc('#ffe2b0', [0.5, 0])); g.box(0, 2.62, -5.72, 1.7, 0.3, 0.03, 0, pc('#ffb52a', [2.2, 0.35])); for (const s of [-1, 1]) { g.box(s * 0.95, 0.75, -5.72, 0.36, 0.2, 0.04, 0, pc('#fff3d6', [6, 0.25])); g.box(s * 1.05, 0.95, 5.72, 0.22, 0.34, 0.04, 0, pc('#c01010', [2.6, 0.1])); wheel(g, s * 1.14, -3.6, 0.48); wheel(g, s * 1.14, 3.1, 0.48); } return g.geo(); };

  // ---------- la red: cada carril con mano, y a qué calles sigue ----------
  const P = roads.filter((r) => r.g && !r.k && r.o).map((r) => { const ps = r.o < 0 ? r.ps.slice().reverse() : r.ps, len = [0]; for (let i = 1; i < ps.length; i++) len.push(len[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); return { ps, len, L: len.at(-1), w: r.w, n: Math.max(1, r.l || Math.round(r.w * 2 / 3.3)), name: r.n, next: [], cars: [] }; }).filter((r) => r.L > 3);
  const B = roads.filter((r) => r.k === 1 && r.o && r.ps.length > 1).map((r) => { const ps = r.o < 0 ? r.ps.slice().reverse() : r.ps, len = [0]; for (let i = 1; i < ps.length; i++) len.push(len[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); return { ps, len, L: len.at(-1), w: r.w, n: 1, bus: 1, next: [], cars: [] }; }).filter((r) => r.L > 3);
  const link = (N) => { for (const a of N) for (const b of N) { if (a === b) continue; const e = a.ps.at(-1), s = b.ps[0]; if (Math.hypot(e[0] - s[0], e[1] - s[1]) < 1.2) { const p = a.ps.at(-2), q = b.ps[1], d = ((e[0] - p[0]) * (q[0] - s[0]) + (e[1] - p[1]) * (q[1] - s[1])) / (Math.hypot(e[0] - p[0], e[1] - p[1]) * Math.hypot(q[0] - s[0], q[1] - s[1]) || 1); if (d > -0.35) b && a.next.push([b, d]); } } };
  link(P); link(B);
  const lights = Z.pt.semaforo, stopAt = new Map();
  for (const r of [...P, ...B]) { r.stops = []; for (const [x, z, a] of lights) for (let i = 1; i < r.ps.length; i++) { const [x1, z1] = r.ps[i - 1], [x2, z2] = r.ps[i], l = r.len[i] - r.len[i - 1]; if (!l) continue; const t = ((x - x1) * (x2 - x1) + (z - z1) * (z2 - z1)) / (l * l); if (t < -0.01 || t > 1.01) continue; if (Math.hypot(x1 + (x2 - x1) * t - x, z1 + (z2 - z1) * t - z) < 2.5) { r.stops.push([r.len[i - 1] + t * l, Math.abs(Math.sin(Math.atan2(z2 - z1, x2 - x1))) > 0.7 ? 1 : 0]); break; } } }
  // ciclo: 26 s para la 9 de Julio y paralelas, 20 s para las que cruzan
  const green = (ns, t) => { const c = t % 52; return ns ? c < 26 : c > 29 && c < 49; };
  const at = (r, s) => { let i = 1; while (i < r.len.length - 1 && r.len[i] < s) i++; const a = r.ps[i - 1], b = r.ps[i], l = r.len[i] - r.len[i - 1] || 1, t = (s - r.len[i - 1]) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

  const COL = ['#e4e5e6', '#d3d5d7', '#9a9da1', '#3a3d42', '#1b1c1f', '#7d1c20', '#1f3a66', '#c9c5bb', '#5c6066', '#eeeeec'], BUS = ['#1f8f7e', '#b3222a', '#1d4fa0', '#1f6b38', '#1f8f7e'];
  const NC = 130, NT = 46, NB = 12, list = [];
  const spawn = (net, kind, k) => { let r; for (let q = 0; q < 40; q++) { r = net[Math.floor(hash(k * 7.1 + q * 3.7) * net.length)]; if (hash(k * 1.3 + q) * 60 < r.L * r.n / 3) break; } const lane = Math.floor(hash(k * 5.9) * r.n), c = { r, s: hash(k * 2.3) * r.L, lane, off: 0, v: 5, top: kind === 2 ? 9 : 10 + hash(k) * 4, kind, x: 0, z: 0, yaw: 0, len: kind === 2 ? 11.6 : 4.4, id: k }; c.off = -r.w + (2 * r.w * (lane + 0.5)) / r.n; r.cars.push(c); list.push(c); };
  if (P.length) { for (let k = 0; k < NC; k++) spawn(P, 0, k + 1); for (let k = 0; k < NT; k++) spawn(P, 1, k + 501); } if (B.length) for (let k = 0; k < NB; k++) spawn(B, 2, k + 901);
  const mk = (geo, n, cols) => { const m = new THREE.InstancedMesh(keep(geo), M.prop, Math.max(1, n)); m.frustumCulled = false; m.count = n; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const C = new THREE.Color(); for (let k = 0; k < n; k++) m.setColorAt(k, C.set(cols[Math.floor(hash(k * 3.1 + 2) * cols.length)])); grp.add(m); return m; };
  const IM = [mk(car(false), P.length ? NC : 0, COL), mk(car(true), P.length ? NT : 0, ['#ffffff']), mk(bus(), B.length ? NB : 0, BUS)];
  // las luces de los semáforos: tres lentes por cabezal, de los dos lados
  const lamp = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.105, 8, 6)), keep(new THREE.MeshBasicMaterial({ fog: false })), Math.max(1, heads.length * 3)); lamp.frustumCulled = false; grp.add(lamp);
  { const X = new THREE.Object3D(); heads.forEach(([x, y, z, a], k) => { for (let j = 0; j < 3; j++) { X.position.set(x - Math.cos(a) * 0.1, y + 0.29 - j * 0.29, z - Math.sin(a) * 0.1); X.scale.set(1, 1, 1); X.updateMatrix(); lamp.setMatrixAt(k * 3 + j, X.matrix); } }); }
  const X = new THREE.Object3D(), C = new THREE.Color(); let T = 0, sigT = -1;
  return {
    update(dt, p, night) {
      dt = Math.min(dt, 0.1); T += dt;
      const sig = Math.floor(T * 2); if (sig !== sigT) { sigT = sig; heads.forEach(([, , , a], k) => { const ns = Math.abs(Math.sin(a)) > 0.7 ? 1 : 0, g = green(ns, T), y = !g && green(ns, T - 3); const on = g ? 2 : y ? 1 : 0; [[1, 0.06, 0.03], [1, 0.55, 0.03], [0.1, 1, 0.4]].forEach((c, j) => lamp.setColorAt(k * 3 + j, C.setRGB(...c).multiplyScalar(j === on ? 2.4 : 0.06))); }); if (lamp.instanceColor) lamp.instanceColor.needsUpdate = true; }
      for (const c of list) {
        const r = c.r; let gap = 99;
        for (const o of r.cars) if (o !== c && o.lane === c.lane && o.s > c.s) gap = Math.min(gap, o.s - c.s - (o.len + c.len) / 2);
        if (gap > 40 && r.L - c.s < 24 && c.nx) for (const o of c.nx.cars) if (Math.abs(o.off - c.noff) < 1.6) gap = Math.min(gap, r.L - c.s + o.s - (o.len + c.len) / 2);
        for (const [s, ns] of r.stops) { const d = s - 5 - c.len / 2 - c.s; if (d > -1.5 && d < 32 && !green(ns, T)) gap = Math.min(gap, Math.max(0, d) + 1.2); }
        const dx = p.x - c.x, dz = p.z - c.z, fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), f = dx * fx + dz * fz; if (f > 0 && f < 16 && Math.abs(dx * fz - dz * fx) < 1.5 && Math.abs(p.y - G) < 3) gap = Math.min(gap, f - c.len / 2 - 1);
        const want = Math.min(c.top, Math.max(0, (gap - 1.6) * 0.75)); c.v += Math.max(-9 * dt, Math.min(2.6 * dt, want - c.v)); if (c.v < 0.02) c.v = 0; c.s += c.v * dt;
        if (!c.nx && r.next.length) { let tot = 0; for (const [, d] of r.next) tot += d > 0.8 ? 5 : 1; let q = hash(c.id * 3.3 + r.L + Math.floor(T)) * tot; for (const [b, d] of r.next) { q -= d > 0.8 ? 5 : 1; if (q <= 0) { c.nx = b; break; } } c.nx ||= r.next[0][0]; c.nl = Math.min(c.nx.n - 1, Math.floor((c.lane + 0.5) / r.n * c.nx.n)); c.noff = -c.nx.w + (2 * c.nx.w * (c.nl + 0.5)) / c.nx.n; }
        if (c.s >= r.L) { r.cars.splice(r.cars.indexOf(c), 1); if (c.nx) { c.s -= r.L; c.r = c.nx; c.lane = c.nl; c.toff = c.noff; } else { const net = c.kind === 2 ? B : P; let q = null; for (let k = 0; k < 12; k++) { const b = net[Math.floor(hash(c.id + T + k * 9.1) * net.length)]; const [x, z] = b.ps[0]; if (Math.hypot(x - p.x, z - p.z) > 90 && !b.cars.some((o) => o.s < 14)) { q = b; break; } } c.r = q || net[0]; c.s = 0; c.lane = Math.floor(hash(c.id + T) * c.r.n); c.off = -c.r.w + (2 * c.r.w * (c.lane + 0.5)) / c.r.n; c.fresh = 1; } c.nx = null; c.r.cars.push(c); if (c.toff == null) c.toff = c.off; }
        if (c.toff != null) c.off += (c.toff - c.off) * Math.min(1, dt * 0.9 * Math.max(0.2, c.v / 6));
        const [x, z, ux, uz] = at(c.r, c.s), X1 = x - uz * c.off, Z1 = z + ux * c.off; const y = Math.atan2(-ux, -uz); let dy = Math.atan2(Math.sin(y - c.yaw), Math.cos(y - c.yaw)); const jump = c.fresh || !c.on; c.yaw += jump ? dy : dy * Math.min(1, dt * 3.2); const e = jump ? 1 : Math.min(1, dt * 7); c.x += (X1 - c.x) * e; c.z += (Z1 - c.z) * e; c.fresh = 0; c.on = 1;
      }
      const n = [0, 0, 0]; for (const c of list) { X.position.set(c.x, G + 0.04, c.z); X.rotation.set(0, c.yaw, 0); X.updateMatrix(); IM[c.kind].setMatrixAt(n[c.kind]++, X.matrix); } for (const m of IM) m.instanceMatrix.needsUpdate = true;
    },
  };
}
