// Fachadas dibujadas a mano de los edificios más conocidos, sobre su silueta real del mapa.
// Cada edificio viene descripto en una ficha (tools/osm/fachadas.json, pegada en data/<zona>.json por build.mjs):
// `fachada` dice cómo se pinta cada lado (color, piedra, cornisas, pilastras, aberturas por eje, balaustrada, y lo que
// va sólo en el frente) y `piezas` son las partes en 3D que van encima o adelante (cúpulas, torres, pórticos con
// columnas, frontones, mansardas, banderas), medidas desde el centro del frente principal.
// La Fragata Sarmiento (mástiles, vergas y jarcia) sigue dibujada en código, al final.
import * as THREE from 'three';

const PX = 20; // píxeles por metro
// algo de luz propia para que los colores se vean como en las fotos (se apaga de noche)
const GLOW = [];
const lam = (o) => { const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o }); if (o.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = o.map; } else if (o.color != null) m.emissive = new THREE.Color(o.color); m.emissiveIntensity = 0.3; GLOW.push(m); return m; };

// ---------- dibujo de fachadas (todas las medidas en metros, y desde abajo) ----------
function canvasFor(wm, hm) {
  const c = document.createElement('canvas'); c.width = Math.max(8, Math.ceil(wm * PX)); c.height = Math.max(8, Math.ceil(hm * PX));
  const x = c.getContext('2d');
  return { c, x, m: (v) => v * PX, Y: (v) => c.height - v * PX, W: wm, H: hm, center: wm / 2 };
}
function stone(k, color, joints = 0.6, dark = 0.08) {
  const { x, c } = k; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < c.width * c.height / 1500; i++) { x.fillStyle = `rgba(60,50,40,${Math.random() * dark})`; x.fillRect(Math.random() * c.width, Math.random() * c.height, 2 + Math.random() * 14, 2 + Math.random() * 40); }
  if (joints) { x.fillStyle = 'rgba(70,60,50,0.12)'; for (let y = 0; y < c.height; y += joints * PX) x.fillRect(0, y, c.width, 1); }
}
const band = (k, y, h, color) => { k.x.fillStyle = color; k.x.fillRect(0, k.Y(y + h), k.c.width, k.m(h)); k.x.fillStyle = 'rgba(0,0,0,0.18)'; k.x.fillRect(0, k.Y(y), k.c.width, 2); };
// posiciones de una fila de aberturas repartidas en el ancho
const slots = (W, spacing, margin = 1.5) => { const n = Math.max(1, Math.floor((W - margin * 2) / spacing)), off = (W - n * spacing) / 2 + spacing / 2; return Array.from({ length: n }, (_, i) => off + i * spacing); };
function opening(k, cx, y0, y1, w, o = {}) {
  const { x, m, Y } = k, r = w / 2, arch = o.arch, top = arch ? y1 - r : y1;
  const path = (g) => { x.beginPath(); x.moveTo(m(cx - r - g), Y(y0)); x.lineTo(m(cx - r - g), Y(top)); if (arch) x.arc(m(cx), Y(top), m(r + g), Math.PI, 0); else x.lineTo(m(cx + r + g), Y(top)); x.lineTo(m(cx + r + g), Y(y0)); x.closePath(); };
  if (o.frame) { path(o.fw ?? 0.15); x.fillStyle = o.frame; x.fill(); }
  path(0); x.fillStyle = o.fill || '#3d3a3a'; x.fill();
  if (o.glass) { x.save(); path(0); x.clip(); x.strokeStyle = o.glass; x.lineWidth = 2; x.beginPath(); x.moveTo(m(cx), Y(y0)); x.lineTo(m(cx), Y(y1)); for (let yy = y0 + 0.7; yy < y1; yy += 0.7) { x.moveTo(m(cx - r), Y(yy)); x.lineTo(m(cx + r), Y(yy)); } x.stroke(); x.restore(); }
  if (o.cap) { x.fillStyle = o.cap; x.beginPath(); x.moveTo(m(cx - r - 0.35), Y(y1 + 0.15)); x.lineTo(m(cx), Y(y1 + 0.75)); x.lineTo(m(cx + r + 0.35), Y(y1 + 0.15)); x.closePath(); x.fill(); }
  if (o.sill) { x.fillStyle = o.sill; x.fillRect(m(cx - r - 0.25), Y(y0 + 0.02), m(w + 0.5), m(0.14)); }
  if (o.balcony) { x.fillStyle = o.balcony; x.fillRect(m(cx - r - 0.4), Y(y0 + 0.9), m(w + 0.8), m(0.1)); for (let bx = cx - r - 0.3; bx <= cx + r + 0.3; bx += 0.18) x.fillRect(m(bx), Y(y0 + 0.9), 2, m(0.9)); x.fillRect(m(cx - r - 0.5), Y(y0), m(w + 1), m(0.15)); }
}
const oculus = (k, cx, cy, r, frame, fill) => { const { x, m, Y } = k; x.fillStyle = frame; x.beginPath(); x.arc(m(cx), Y(cy), m(r + 0.18), 0, Math.PI * 2); x.fill(); x.fillStyle = fill; x.beginPath(); x.arc(m(cx), Y(cy), m(r), 0, Math.PI * 2); x.fill(); };
const pilasters = (k, xs, y0, y1, w, color) => { k.x.fillStyle = color; for (const cx of xs) k.x.fillRect(k.m(cx - w / 2), k.Y(y1), k.m(w), k.m(y1 - y0)); k.x.fillStyle = 'rgba(0,0,0,0.12)'; for (const cx of xs) k.x.fillRect(k.m(cx + w / 2) - 2, k.Y(y1), 2, k.m(y1 - y0)); };
function balustrade(k, y0, y1, color) { const { x, m, Y, c } = k; x.fillStyle = color; x.fillRect(0, Y(y1), c.width, m(0.25)); x.fillRect(0, Y(y0 + 0.2), c.width, m(0.2)); for (let bx = 0.2; bx < k.W; bx += 0.32) x.fillRect(m(bx), Y(y1 - 0.25), m(0.12), m(y1 - y0 - 0.45)); }
// columna adosada con sombra a los lados
const column = (k, cx, y0, y1, w) => { const g = k.x.createLinearGradient(k.m(cx - w / 2), 0, k.m(cx + w / 2), 0); g.addColorStop(0, '#8f8b83'); g.addColorStop(0.45, '#d2cec5'); g.addColorStop(1, '#8a867e'); k.x.fillStyle = g; k.x.fillRect(k.m(cx - w / 2), k.Y(y1), k.m(w), k.m(y1 - y0)); };
const clock = (k, cx, cy, r, frame, fill) => { oculus(k, cx, cy, r, frame, fill); const { x, m, Y } = k; x.strokeStyle = '#222'; x.lineWidth = 3; x.beginPath(); x.moveTo(m(cx), Y(cy)); x.lineTo(m(cx), Y(cy + r * 0.65)); x.moveTo(m(cx), Y(cy)); x.lineTo(m(cx + r * 0.42), Y(cy)); x.stroke(); };

// ---------- la ficha `fachada`: pinta un lado según la descripción ----------
// front: es el frente principal (k.center = centro del frente en metros desde la izquierda del lado)
function drawSpec(k, S, front) {
  const col = (v, i = 0) => { // un color de la ficha: hex, "moldura"/"color", o {color, cada, desde} para alternar por eje
    if (v == null) return null;
    if (typeof v === 'object') return (i - (v.desde || 0)) % (v.cada || 1) === 0 && i >= (v.desde || 0) ? col(v.color) : null;
    return v === 'moldura' ? S.moldura : v === 'color' ? S.color : v;
  };
  const trim = S.moldura || '#ffffff';
  if (S.piedra) stone(k, S.color, S.piedra.juntas ?? 0.6, S.piedra.manchas ?? 0.08); else { k.x.fillStyle = S.color || '#cccccc'; k.x.fillRect(0, 0, k.c.width, k.c.height); }
  if (S.almohadillado) { k.x.fillStyle = 'rgba(40,40,40,0.18)'; for (let y = S.almohadillado.paso || 0.5; y < S.almohadillado.hasta; y += S.almohadillado.paso || 0.5) k.x.fillRect(0, k.Y(y), k.c.width, 2); }
  for (const c of S.cornisas || []) band(k, c.y, c.alto, col(c.color) || trim);
  const xs = slots(k.W, S.paso || 4.5, S.margen ?? 1.5), between = xs.map((v) => v + (S.paso || 4.5) / 2).slice(0, -1);
  if (S.pilastras) pilasters(k, between, S.pilastras.y0, S.pilastras.y1, S.pilastras.ancho || 0.5, col(S.pilastras.color) || trim);
  if (S.columnas) for (const cx of between) column(k, cx, S.columnas.y0, S.columnas.y1, S.columnas.ancho || 0.9);
  const opts = (a, i) => ({ arch: !!a.arco, frame: col(a.marco, i), fw: a.grosorMarco, fill: col(a.fondo, i) || '#3d3a3a', glass: col(a.vidrio, i), cap: col(a.fronton, i), sill: col(a.antepecho, i), balcony: col(a.balcon, i) });
  const F = front ? S.frente : null;
  if (!F) {
    xs.forEach((cx, i) => { for (const a of S.aberturas || []) opening(k, cx, a.y0, a.y1, a.ancho, opts(a, i)); });
    for (const o of S.oculos || []) for (const cx of o.x != null ? [].concat(o.x).map((v) => k.center + v) : xs) oculus(k, cx, o.y, o.r, col(o.marco) || trim, col(o.fondo) || '#333');
  } else {
    for (const a of F.aberturas || []) for (const dx of [].concat(a.x ?? 0)) opening(k, k.center + dx, a.y0, a.y1, a.ancho, opts(a, 0));
    for (const o of F.oculos || []) for (const dx of [].concat(o.x ?? 0)) oculus(k, k.center + dx, o.y, o.r, col(o.marco) || trim, col(o.fondo) || '#333');
  }
  if (S.rejas) { k.x.fillStyle = col(S.rejas.color) || '#2b2b2b'; for (let bx = 0; bx < k.W; bx += 0.25) k.x.fillRect(k.m(bx), k.Y(S.rejas.y), 2, k.m(S.rejas.alto)); k.x.fillRect(0, k.Y(S.rejas.y), k.c.width, 2); }
  if (S.balaustrada) balustrade(k, S.balaustrada.y0, S.balaustrada.y1, col(S.balaustrada.color) || trim);
  if (S.remate) { const R = S.remate, { x, m, Y } = k; x.fillStyle = S.color; x.beginPath(); x.moveTo(m(k.center + R.x0), Y(R.y)); x.quadraticCurveTo(m(k.center + (R.x0 + R.x1) / 2), Y(R.y + R.alto), m(k.center + R.x1), Y(R.y)); x.fill(); if (R.borde) { x.strokeStyle = col(R.borde); x.lineWidth = m(R.grosorBorde || 0.3); x.stroke(); } }
  for (const r of [].concat(S.reloj || [])) clock(k, k.center + (r.x || 0), r.y, r.r, col(r.marco) || trim, col(r.fondo) || '#f4f0e6');
}
// un cartel plano: triángulo (frontón), curva (frontis) o pañuelo
function drawShape(k, D) {
  const { x, m, Y } = k, W = k.W, h = D.alto ?? k.H;
  x.fillStyle = D.color || '#ffffff'; x.beginPath();
  if (D.forma === 'reja') { // barrotes verticales con un caño arriba y otro abajo (el resto, transparente)
    const g = D.paso || 0.14; for (let bx = 0.05; bx < W; bx += g) x.fillRect(m(bx), Y(h), Math.max(2, m(0.03)), m(h));
    x.fillRect(0, Y(h), k.c.width, m(0.06)); x.fillRect(0, Y(0.15), k.c.width, m(0.05)); return;
  }
  if (D.forma === 'panuelo') { const s = k.c.width / 64; x.moveTo(32 * s, 6 * s); x.quadraticCurveTo(58 * s, 20 * s, 52 * s, 50 * s); x.quadraticCurveTo(32 * s, 58 * s, 12 * s, 50 * s); x.quadraticCurveTo(6 * s, 20 * s, 32 * s, 6 * s); x.fill(); return; }
  x.moveTo(0, Y(0)); if (D.forma === 'curva') x.quadraticCurveTo(m(W / 2), Y(h), m(W), Y(0)); else { x.lineTo(m(W / 2), Y(h)); x.lineTo(m(W), Y(0)); }
  x.closePath(); x.fill();
  if (D.borde) { x.strokeStyle = D.borde; x.lineWidth = m(D.grosorBorde || 0.3); x.stroke(); }
  if (D.relieve) { // figuras en el tímpano
    x.fillStyle = D.colorRelieve || '#a99c84';
    for (let i = 0; i < 26; i++) { const fx = W * (0.12 + i * 0.03), top = h * (1 - Math.abs(fx - W / 2) / (W / 2)) - 0.9; if (top < 1) continue; const t = Math.min(top, 0.6 + Math.random() * 3); x.fillRect(m(fx), Y(t), m(0.45), m(t - 0.5)); x.beginPath(); x.arc(m(fx + 0.22), Y(Math.min(top, 3.6) + 0.2), m(0.25), 0, Math.PI * 2); x.fill(); }
  }
}

// ---------- geometría ----------
function wallQuad(a, b, y0, y1, mat, u = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}
const texOf = (k, rep = false) => { const t = new THREE.CanvasTexture(k.c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = THREE.RepeatWrapping; return t; };

function buildOne(F, G) {
  const ficha = F.ficha || {}, S = ficha.fachada, grp = new THREE.Group(), disp = [];
  const keep = (o) => { disp.push(o); return o; };
  const pts = F.pts, n = pts.length, e = 0.06, H = F.h;
  // normal hacia afuera de cada lado
  const normal = (i) => { const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % n], L = Math.hypot(x2 - x1, z2 - z1) || 1; const s = F.ccw ? 1 : -1; return [((z2 - z1) / L) * s, (-(x2 - x1) / L) * s]; };
  // el frente: todos los lados que miran como el principal y están cerca de su línea
  const M = F.main, mn = M >= 0 ? normal(M) : [0, 1], ma = M >= 0 ? pts[M] : pts[0], tan = [-mn[1], mn[0]];
  const isFront = (i) => { if (M < 0) return false; const nn = normal(i), [x1, z1] = pts[i]; return nn[0] * mn[0] + nn[1] * mn[1] > 0.9 && Math.abs((x1 - ma[0]) * mn[0] + (z1 - ma[1]) * mn[1]) < 9; };
  let t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < n; i++) if (isFront(i)) for (const p of [pts[i], pts[(i + 1) % n]]) { const t = (p[0] - ma[0]) * tan[0] + (p[1] - ma[1]) * tan[1]; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  if (!(t1 > t0)) { t0 = -5; t1 = 5; }
  const tc = (t0 + t1) / 2, span = t1 - t0;
  // centro desde el que se miden las piezas: el centro del frente, o el del polígono (monumentos)
  const center = ficha.origen === 'centro' ? [pts.reduce((s, p) => s + p[0] / n, 0), pts.reduce((s, p) => s + p[1] / n, 0)] : [ma[0] + tan[0] * tc, ma[1] + tan[1] * tc];
  const along = (d, inward = 0, y = 0) => new THREE.Vector3(center[0] + tan[0] * d - mn[0] * inward, G + y, center[1] + tan[1] * d - mn[1] * inward);
  const yaw = Math.atan2(mn[0], mn[1]); // gira objetos para que miren hacia afuera del frente

  if (S && H > 0) {
    // textura repetida para los lados comunes (10 m de ancho) y única para el frente
    const kt = canvasFor(10, H); drawSpec(kt, S, false); const tileMat = keep(lam({ map: keep(texOf(kt, true)) }));
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) continue;
      const nn = normal(i), A = [a[0] + nn[0] * e, a[1] + nn[1] * e], B = [b[0] + nn[0] * e, b[1] + nn[1] * e];
      let mat = tileMat, u = L / 10;
      if (isFront(i) && L > 3) {
        const k = canvasFor(L, H);
        // centro del frente medido desde el comienzo de este lado
        k.center = (center[0] - a[0]) * (b[0] - a[0]) / L + (center[1] - a[1]) * (b[1] - a[1]) / L;
        drawSpec(k, S, true); mat = keep(lam({ map: keep(texOf(k)) })); u = 1;
      }
      const inset = F.porch && isFront(i) ? F.porch : 0; // detrás del pórtico
      grp.add(wallQuad([A[0] - nn[0] * inset, A[1] - nn[1] * inset], [B[0] - nn[0] * inset, B[1] - nn[1] * inset], G, G + H, mat, u));
    }
  }
  const matOf = (c) => keep(lam({ color: new THREE.Color(c || '#cccccc') }));
  const box = (w, h, d, mat, pos, ry = yaw) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.copy(pos); o.rotation.y = ry; grp.add(o); return o; };
  const cyl = (r0, r1, h, mat, pos, seg = 16, open = false) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), mat); o.position.copy(pos); grp.add(o); return o; };
  const dome = (r, sy, mat, pos) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat); o.scale.y = sy; o.position.copy(pos); grp.add(o); return o; };
  // techo de mansarda (pizarra) alrededor de todo el borde
  const mansard = (y, h, inset, mat) => {
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], nn = normal(i); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], G + y, a[1], b[0], G + y, b[1], b[0] - nn[0] * inset, G + y + h, b[1] - nn[1] * inset, a[0] - nn[0] * inset, G + y + h, a[1] - nn[1] * inset], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
      grp.add(new THREE.Mesh(g, mat));
    }
  };
  // frontón macizo: prisma triangular de ancho w y alto h, desde `inward` hacia afuera con profundidad d
  const pediment = (w, h, d, inward, y, mat) => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const o = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }), mat);
    o.position.copy(along(0, inward, y)); o.rotation.y = yaw; grp.add(o); return o;
  };
  // tapa del techo (por si se ve desde arriba)
  const roofCap = (y, mat) => { const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z))); const g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2); const o = new THREE.Mesh(g, mat); o.position.y = G + y; grp.add(o); };
  const flagAt = (pos, h, ry) => {
    cyl(0.07, 0.09, h, keep(lam({ color: 0xdedede })), pos.clone().add(new THREE.Vector3(0, h / 2, 0)), 8);
    const c = document.createElement('canvas'); c.width = 96; c.height = 60; const x = c.getContext('2d');
    x.fillStyle = '#74acdf'; x.fillRect(0, 0, 96, 60); x.fillStyle = '#ffffff'; x.fillRect(0, 20, 96, 20); x.fillStyle = '#f6b40e'; x.beginPath(); x.arc(48, 30, 6, 0, Math.PI * 2); x.fill();
    const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), keep(lam({ map: t }))); f.position.copy(pos).add(new THREE.Vector3(Math.sin(ry) * 1.2, h - 0.8, Math.cos(ry) * 1.2)); f.rotation.y = ry + Math.PI / 2; grp.add(f);
  };
  const flag = (pos, h) => {
    cyl(0.08, 0.1, h, keep(lam({ color: 0xdedede })), pos.clone().add(new THREE.Vector3(0, h / 2, 0)), 8);
    const c = document.createElement('canvas'); c.width = 96; c.height = 60; const x = c.getContext('2d');
    x.fillStyle = '#74acdf'; x.fillRect(0, 0, 96, 60); x.fillStyle = '#ffffff'; x.fillRect(0, 20, 96, 20); x.fillStyle = '#f6b40e'; x.beginPath(); x.arc(48, 30, 6, 0, Math.PI * 2); x.fill();
    const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9), keep(lam({ map: t }))); f.position.copy(pos).add(new THREE.Vector3(Math.cos(yaw) * 1.5, h - 1, -Math.sin(yaw) * 1.5)); f.rotation.y = yaw + Math.PI / 2; grp.add(f);
  };

  // ---------- las piezas de la ficha ----------
  const num = (v, def = 0) => (v == null ? def : typeof v === 'object' && v.frente != null ? t0 + span * v.frente - tc : v); // d puede ser una fracción del frente
  const wid = (v, def = 1) => (v === 'frente' ? span : v ?? def);
  const posOf = (P) => along(num(P.d), num(P.f), P.ys != null ? H + P.ys : (P.y || 0));
  const rotOf = (P) => ((P.fijo ? 0 : yaw) + ((P.giro || 0) * Math.PI) / 180);
  // textura de una pieza con su propia ficha `fachada` (se dibuja como frente, con el centro en el medio)
  const specTex = (w, h, spec, rep = false) => { const k = canvasFor(w, h); drawSpec(k, spec, true); return keep(texOf(k, rep)); };
  for (const P of ficha.piezas || []) {
    try {
      const T = P.tipo;
      if (T === 'techo') roofCap(P.ys != null ? H + P.ys : (P.y ?? H), matOf(P.color));
      else if (T === 'mansarda') { const m = matOf(P.color); mansard(P.ys != null ? H + P.ys : (P.y ?? H), P.alto || 2, P.entrada || 2, m); }
      else if (T === 'muro') {
        const y0 = H + (P.ys0 || 0), y1 = H + (P.ys1 ?? (P.ys0 || 0) + 3), mm = keep(lam({ map: specTex(10, y1 - y0, P.fachada || { color: P.color }, true) }));
        for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], nn = normal(i), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) continue; const r = P.entrada || 0; grp.add(wallQuad([a[0] - nn[0] * r, a[1] - nn[1] * r], [b[0] - nn[0] * r, b[1] - nn[1] * r], G + y0, G + y1, mm, L / 10)); }
      } else if (T === 'caja') {
        const w = wid(P.ancho), h = P.alto || 1, d = wid(P.fondo), plain = matOf(P.color);
        if (P.fachada) { const tm = keep(lam({ map: specTex(w, h, P.fachada) })), ts = w === d ? tm : keep(lam({ map: specTex(d, h, P.fachada) })); box(w, h, d, [ts, ts, plain, plain, tm, tm], posOf(P), rotOf(P)); } else box(w, h, d, plain, posOf(P), rotOf(P));
      } else if (T === 'cilindro') {
        const r = P.r0 ?? P.r ?? 1, mat = P.fachada ? keep(lam({ map: specTex(Math.round(2 * Math.PI * r), P.alto, P.fachada, true) })) : matOf(P.color);
        const o = cyl(r, P.r1 ?? r, P.alto || 1, mat, posOf(P), P.lados || 16, !!P.abierto); o.rotation.y = rotOf(P) - (P.fijo ? 0 : yaw);
      } else if (T === 'cupula') dome(P.r || 1, P.escalaY || 1, matOf(P.color), posOf(P));
      else if (T === 'esfera') { const o = new THREE.Mesh(new THREE.SphereGeometry(P.r || 1, 10, 8), matOf(P.color)); o.position.copy(posOf(P)); grp.add(o); }
      else if (T === 'cono') { const o = new THREE.Mesh(new THREE.ConeGeometry(P.r || 1, P.alto || 1, P.lados || 16), matOf(P.color)); o.position.copy(posOf(P)); o.rotation.y = rotOf(P) - (P.fijo ? 0 : yaw); grp.add(o); }
      else if (T === 'fronton') pediment(wid(P.ancho), P.alto || 4, wid(P.fondo), num(P.f), P.ys != null ? H + P.ys : (P.y || 0), matOf(P.color));
      else if (T === 'plano') {
        const w = wid(P.ancho), h = P.alto || 1, k = canvasFor(w, h);
        if (P.fachada) drawSpec(k, P.fachada, true); else drawShape(k, P.dibujo || {});
        const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), keep(lam({ map: keep(texOf(k)), transparent: true, alphaTest: 0.5 })));
        o.position.copy(posOf(P)); if (P.horizontal) o.rotation.set(-Math.PI / 2, 0, rotOf(P)); else o.rotation.y = rotOf(P); grp.add(o);
      } else if (T === 'columnata') {
        const nc = P.n || 6, w = wid(P.ancho), mg = P.margen ?? 1, mat = matOf(P.color), y = P.ys != null ? H + P.ys : (P.y || 0), h = P.alto || 10, f = num(P.f), cap = P.capitel;
        for (let i = 0; i < nc; i++) {
          const t = -w / 2 + mg + (nc > 1 ? (i * (w - 2 * mg)) / (nc - 1) : (w - 2 * mg) / 2);
          cyl(P.r0 ?? 0.8, P.r1 ?? 0.9, h, mat, along(t, f, y + h / 2), 16);
          if (cap) { box(cap.ancho, cap.alto, cap.ancho, mat, along(t, f, y + h + cap.alto / 2)); box(cap.ancho, cap.alto, cap.ancho, mat, along(t, f, y - cap.alto / 2)); }
        }
      } else if (T === 'escalinata') {
        const mat = matOf(P.color), h = P.alto || 0.5;
        for (let s = 0; s < (P.n || 6); s++) box(wid(P.ancho) - s * (P.estrecha || 0), h, P.fondo || 1.2, mat, along(num(P.d), num(P.f) + s * (P.paso || 0.6), h / 2 + s * h));
      } else if (T === 'boveda') {
        const o = new THREE.Mesh(new THREE.CylinderGeometry(P.r, P.r, P.largo, 24, 1, false, 0, Math.PI), matOf(P.color));
        o.rotation.set(0, yaw + Math.PI / 2, Math.PI / 2); o.scale.set(P.escala || 1, 1, 1); o.position.copy(posOf(P)); grp.add(o);
      } else if (T === 'anillo') {
        const w = P.ancho || 1, k = canvasFor(w, w); drawShape(k, P.dibujo || { forma: 'panuelo' });
        const pm = keep(new THREE.MeshLambertMaterial({ map: keep(texOf(k)), transparent: true, alphaTest: 0.4 })), N = P.n || 12, y = P.y || 0.04;
        for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, q = new THREE.Mesh(new THREE.PlaneGeometry(w, w), pm); q.rotation.set(-Math.PI / 2, 0, a); q.position.set(center[0] + Math.cos(a) * P.r, G + y, center[1] + Math.sin(a) * P.r); grp.add(q); }
      } else if (T === 'dosAguas') {
        // techo a dos aguas sobre todo el edificio, con la cumbrera paralela al frente (o perpendicular)
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const [px, pz] of pts) { const a = (px - center[0]) * tan[0] + (pz - center[1]) * tan[1], b = -((px - center[0]) * mn[0] + (pz - center[1]) * mn[1]); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
        const par = P.cumbrera !== 'perpendicular', w = par ? b1 - b0 : a1 - a0, len = par ? a1 - a0 : b1 - b0, v = P.vuelo ?? 0.4;
        const sh = new THREE.Shape([new THREE.Vector2(-w / 2 - v, 0), new THREE.Vector2(w / 2 + v, 0), new THREE.Vector2(0, P.alto || 2.5)]);
        const g = new THREE.ExtrudeGeometry(sh, { depth: len + 2 * v, bevelEnabled: false }); g.translate(0, 0, -(len + 2 * v) / 2);
        const o = new THREE.Mesh(g, matOf(P.color || '#a65a3c')); o.position.copy(along((a0 + a1) / 2, (b0 + b1) / 2, H + (P.ys || 0)));
        o.rotation.y = yaw + (par ? Math.PI / 2 : 0); grp.add(o);
      } else if (T === 'bandera') flag(posOf(P), P.alto || 6);
      else console.warn('pieza desconocida', T, ficha.id);
    } catch (err) { console.warn('pieza', P.tipo, ficha.id, err); }
  }

  // ---------- el barco (sigue en código) ----------
  if (F.style === 'fragata') {
    // Fragata ARA «Presidente Sarmiento» (1897), buque museo en el Dique 3: casco blanco con la franja negra
    // de flotación y la línea de ojos de buey, tres mástiles ocre con vergas, dos chimeneas, bauprés y toldos blancos.
    // Ejes del barco: de popa a proa (la proa mira al destino «target»)
    let bi = 0, bj = 0, bd = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (d > bd) { bd = d; bi = i; bj = j; } }
    let A = pts[bi], Bp = pts[bj];
    // la proa es la punta que queda más cerca del frente principal calculado con el destino
    if (M >= 0) { const c0 = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2], sa = (A[0] - c0[0]) * mn[0] + (A[1] - c0[1]) * mn[1], sb = (Bp[0] - c0[0]) * mn[0] + (Bp[1] - c0[1]) * mn[1]; if (sa > sb) [A, Bp] = [Bp, A]; }
    const Lh = bd, ax = [(Bp[0] - A[0]) / Lh, (Bp[1] - A[1]) / Lh], side = [-ax[1], ax[0]];
    const P = (f, s = 0, y = 0) => new THREE.Vector3(A[0] + ax[0] * f * Lh + side[0] * s, G + y, A[1] + ax[1] * f * Lh + side[1] * s);
    const shipYaw = Math.atan2(-ax[0], -ax[1]) + Math.PI; // el eje local -z mira a la proa
    const DECK = 2, TOP = 2.9;
    // casco: blanco, franja negra bajo el agua, línea dorada y ojos de buey
    const kh = canvasFor(10, TOP + 1.6), Y0 = 1.6;
    kh.x.fillStyle = '#f2f1ec'; kh.x.fillRect(0, 0, kh.c.width, kh.c.height);
    kh.x.fillStyle = '#1d1d1f'; kh.x.fillRect(0, kh.Y(Y0 + 0.25), kh.c.width, kh.m(Y0 + 0.25));
    kh.x.fillStyle = '#c9a148'; kh.x.fillRect(0, kh.Y(Y0 + 2.15), kh.c.width, kh.m(0.12));
    for (let px = 0.8; px < 10; px += 1.6) { kh.x.fillStyle = '#c9a148'; kh.x.beginPath(); kh.x.arc(kh.m(px), kh.Y(Y0 + 1.35), kh.m(0.2), 0, Math.PI * 2); kh.x.fill(); kh.x.fillStyle = '#2b3036'; kh.x.beginPath(); kh.x.arc(kh.m(px), kh.Y(Y0 + 1.35), kh.m(0.14), 0, Math.PI * 2); kh.x.fill(); }
    kh.x.fillStyle = '#6b4a2e'; kh.x.fillRect(0, 0, kh.c.width, kh.m(0.18));
    const hullM = keep(lam({ map: keep(texOf(kh, true)) }));
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) continue; grp.add(wallQuad(a, b, G - Y0, G + TOP, hullM, L / 10)); }
    const ochre = keep(lam({ color: 0xc69d4c })), darkW = keep(lam({ color: 0x4a3626 })), white = keep(lam({ color: 0xf4f3ee })), blackM = keep(lam({ color: 0x1d1d1f }));
    const spar = (r0, r1, len, mat, pos, rot) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 8), mat); o.position.copy(pos); o.rotation.copy(rot); grp.add(o); return o; };
    const lines = [];
    // mástiles: trinquete, mayor y mesana, con cuatro vergas cada uno
    const MASTS = [[0.24, 36, 19], [0.48, 39, 21], [0.71, 33, 16]];
    for (const [f, h, yard] of MASTS) {
      spar(0.42, 0.16, h, ochre, P(f, 0, DECK + h / 2), new THREE.Euler(0, 0, 0));
      [0.36, 0.55, 0.71, 0.85].forEach((t, k) => {
        const len = yard * Math.pow(0.78, k), y = DECK + h * t;
        const o = spar(0.17, 0.17, len, k ? ochre : darkW, P(f, 0, y), new THREE.Euler(0, 0, Math.PI / 2)); o.rotation.set(0, shipYaw + Math.PI / 2, Math.PI / 2);
        o.rotation.order = 'YXZ'; o.rotation.set(0, shipYaw, Math.PI / 2);
        // obenques de cada lado y brazas
        for (const sd of [-1, 1]) { lines.push(P(f, sd * len / 2, y), P(f + 0.012 * (k + 1), sd * 6.6, DECK + 0.8)); }
      });
      for (const sd of [-1, 1]) for (const df of [-0.02, 0, 0.02]) lines.push(P(f, 0, DECK + h * 0.9), P(f + df, sd * 6.8, TOP));
    }
    // estays entre los mástiles y hacia el bauprés
    lines.push(P(0.24, 0, DECK + 36), P(0.48, 0, DECK + 30), P(0.48, 0, DECK + 39), P(0.71, 0, DECK + 26), P(0.71, 0, DECK + 33), P(0.98, 0, TOP + 1));
    // bauprés: sale de la proa hacia adelante y arriba
    const bow = P(0, 0, TOP), tip = P(-0.17, 0, TOP + 4.5);
    const bs = spar(0.32, 0.14, bow.distanceTo(tip), ochre, bow.clone().lerp(tip, 0.5), new THREE.Euler()); bs.lookAt(tip); bs.rotateX(Math.PI / 2);
    lines.push(tip, P(0.24, 0, DECK + 30), tip, P(0.24, 0, DECK + 20), tip, P(0.02, 2.5, TOP), tip, P(0.02, -2.5, TOP));
    const lg = new THREE.BufferGeometry().setFromPoints(lines); grp.add(new THREE.LineSegments(lg, keep(new THREE.LineBasicMaterial({ color: 0x3a3430 }))));
    // dos chimeneas ocre entre el trinquete y el palo mayor
    for (const f of [0.33, 0.39]) { spar(0.85, 0.9, 6.5, ochre, P(f, 0, DECK + 3.25), new THREE.Euler()); spar(0.88, 0.88, 0.7, blackM, P(f, 0, DECK + 6.85), new THREE.Euler()); }
    // toldos blancos sobre la cubierta y la caseta de popa
    for (const [f, len] of [[0.15, 9], [0.56, 10], [0.84, 8]]) { const t = box(9.6, 0.25, len, white, P(f, 0, DECK + 2.6), shipYaw); t.rotation.order = 'YXZ'; }
    box(6, 2.3, 7, white, P(0.8, 0, DECK + 1.15), shipYaw);
    for (const [f, sd] of [[0.15, 4.6], [0.15, -4.6], [0.56, 4.6], [0.56, -4.6], [0.84, 4.6], [0.84, -4.6]]) spar(0.06, 0.06, 2.5, white, P(f, sd, DECK + 1.3), new THREE.Euler());
    // la bandera argentina en la popa
    flagAt(P(1.0, 0, TOP), 6, shipYaw);
  }
  const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
  return { grp, disp, bb: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
}

export function buildFacades(D, G, scene) {
  const items = [];
  for (const F of D.facades || []) {
    try { const it = buildOne(F, G + 1); scene.add(it.grp); items.push(it); } catch (err) { console.warn('fachada', F.style, err); }
  }
  return {
    groups: items.map((i) => i.grp),
    update(p, far = 700, day = 1) {
      // distancia al borde más cercano del edificio
      for (const it of items) { const [x0, x1, z0, z1] = it.bb; it.grp.visible = Math.hypot(Math.max(x0 - p.pos.x, 0, p.pos.x - x1), Math.max(z0 - p.pos.z, 0, p.pos.z - z1)) < far; }
      for (const m of GLOW) m.emissiveIntensity = 0.3 * day;
    },
    dispose() { for (const it of items) { scene.remove(it.grp); it.grp.traverse((o) => o.geometry?.dispose()); for (const d of it.disp) d.dispose?.(); } },
  };
}
