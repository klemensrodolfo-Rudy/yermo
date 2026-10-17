// Recorre la cuadra que está enfrente de un lado de una plaza (o un tramo de calle, las dos veredas) y arma una ficha por casa (tools/osm/fachadas.json):
// toma las siluetas (OSM u Overture) de la primera fila de casas, para cada una elige el panorama de Street View
// que la tiene enfrente, baja la foto (tools/osm/fotos/<id>.jpg) y le pide a Ollama una ficha residencial.
// Todas quedan con revisar: true; la hoja tools/osm/fotos/<lado>.html muestra foto y ficha lado a lado.
//
// Uso: node tools/osm/cuadra.mjs <zona> --plaza <way> --lado "Güemes" [--max 7] [--lejos 40] [--sin-ia] [--forzar] [--modelo qwen2.5vl:7b]
//      node tools/osm/cuadra.mjs <zona> --calle "Isabel La Católica" --desde vias --hasta "Pedro de Mendoza" [...]
//      (--desde/--hasta: «vias» = las vías del tren, o el nombre de la calle que corta)
// Guarda después de cada casa: si se corta, al volver a correrlo sigue con las que faltan.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGIONS } from './regions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), FOTOS = join(HERE, 'fotos'), BOOK = join(HERE, 'fachadas.json');
const argv = process.argv.slice(2), ZONA = argv[0];
const opt = (k, def) => { const i = argv.indexOf('--' + k); return i >= 0 ? (argv[i + 1] ?? true) : def; };
const flag = (k) => argv.includes('--' + k);
const R = REGIONS[ZONA];
const TRAMO = !!opt('calle');
if (!R || (TRAMO ? !opt('desde') || !opt('hasta') : !opt('plaza') || !opt('lado'))) { console.log('Uso: node tools/osm/cuadra.mjs <zona> --plaza <way> --lado "calle" | --calle "calle" --desde vias|"calle" --hasta vias|"calle"  [--max N] [--sin-ia] [--forzar] [--modelo ..]'); process.exit(1); }
const MODELO = opt('modelo', 'qwen2.5vl:7b'), MAX = Number(opt('max', 99)), UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36', referer: 'https://www.google.com/maps/' };
const DIR = R.dir ? join(HERE, R.dir) : HERE;

// ---------- geometría local en metros (x al este, y al norte) ----------
const raw = JSON.parse(readFileSync(join(DIR, 'a_api.json'), 'utf8')), els = raw.elements || raw;
const rx = new RegExp(opt(TRAMO ? 'calle' : 'lado'), 'i');
const plaza = TRAMO ? null : els.find((e) => e.type === 'way' && e.id === Number(opt('plaza')));
if (!TRAMO && !plaza) { console.log('no encuentro la plaza', opt('plaza')); process.exit(1); }
const ancla = plaza || els.find((e) => e.type === 'way' && e.tags?.highway && rx.test(e.tags.name || '') && e.geometry);
if (!ancla) { console.log('no hay ninguna calle que coincida con', opt('calle')); process.exit(1); }
const O = [ancla.geometry[0].lat, ancla.geometry[0].lon], KX = 111320 * Math.cos((O[0] * Math.PI) / 180), KZ = 110574;
const xy = (lat, lon) => [(lon - O[1]) * KX, (lat - O[0]) * KZ], ll = ([x, y]) => [+(O[0] + y / KZ).toFixed(7), +(O[1] + x / KX).toFixed(7)];
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return [Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy), [a[0] + t * dx, a[1] + t * dy]]; };
const area = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; s += x1 * y2 - x2 * y1; } return s / 2; };
const cen = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
// la calle: todas las vías con ese nombre
const segsOf = (test) => els.filter((e) => e.type === 'way' && e.geometry && test(e)).flatMap((e) => { const s = e.geometry.map((g) => xy(g.lat, g.lon)); return s.slice(1).map((b, i) => [s[i], b]); });
const street = segsOf((e) => e.tags?.highway && rx.test(e.tags.name || ''));
if (!street.length) { console.log('no hay ninguna calle que coincida con', opt(TRAMO ? 'calle' : 'lado')); process.exit(1); }
const toStreet = (p) => street.reduce((best, [a, b]) => { const [d, q] = segD(p, a, b); return d < best[0] ? [d, q] : best; }, [Infinity, null]);
const calle = els.find((e) => e.type === 'way' && e.tags?.highway && rx.test(e.tags.name || ''))?.tags.name;
// pick(c): para el centro de una casa, dónde cae a lo largo del recorrido (al), de qué vereda (lado) y hacia dónde está la calle (dir); null si no va
let pick, LARGO;
if (!TRAMO) {
  const P = plaza.geometry.map((g) => xy(g.lat, g.lon)), PC = cen(P);
  let side = null; // el lado de la plaza: el borde más cercano a esa calle
  for (let i = 0; i + 1 < P.length; i++) { const M = [(P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2], L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); if (L < 15) continue; const d = toStreet(M)[0]; if (!side || d < side.d) side = { d, A: P[i], B: P[i + 1], M, L }; }
  const u = [(side.B[0] - side.A[0]) / side.L, (side.B[1] - side.A[1]) / side.L], out = (() => { const v = [side.M[0] - PC[0], side.M[1] - PC[1]], l = Math.hypot(...v); return [v[0] / l, v[1] / l]; })();
  LARGO = side.L; console.log(`lado de la plaza sobre ${calle}: ${side.L.toFixed(0)} m`);
  pick = (c) => { const v = [c[0] - side.M[0], c[1] - side.M[1]], o = v[0] * out[0] + v[1] * out[1], al = v[0] * u[0] + v[1] * u[1]; return o < 8 || o > 45 || Math.abs(al) > side.L / 2 + 5 ? null : { al, lado: '', dir: [-out[0], -out[1]] }; };
} else {
  // los dos extremos: el punto de la calle más cercano a las vías o a la calle que corta
  const limite = (nombre) => {
    const segs = /^v[ií]as?$/i.test(nombre) ? segsOf((e) => /^(rail|light_rail)$/.test(e.tags?.railway || '')) : segsOf((e) => e.tags?.highway && new RegExp(nombre, 'i').test(e.tags.name || ''));
    if (!segs.length) { console.log('no encuentro', nombre); process.exit(1); }
    let best = [Infinity, null];
    for (const [a, b] of street) for (let t = 0; t <= 1; t += 0.05) { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (const [c, d] of segs) { const [dd] = segD(p, c, d); if (dd < best[0]) best = [dd, p]; } }
    return best[1];
  };
  const A = limite(opt('desde')), B = limite(opt('hasta'));
  LARGO = Math.hypot(B[0] - A[0], B[1] - A[1]); const u = [(B[0] - A[0]) / LARGO, (B[1] - A[1]) / LARGO];
  console.log(`${calle}, de ${opt('desde')} a ${opt('hasta')}: ${LARGO.toFixed(0)} m, las dos veredas`);
  // los hitos hechos a mano (la iglesia) no se tocan
  const hitos = (R.landmarks || []).map((l) => xy(...l.at));
  pick = (c) => {
    const v = [c[0] - A[0], c[1] - A[1]], al = v[0] * u[0] + v[1] * u[1], cr = u[0] * v[1] - u[1] * v[0];
    if (al < -2 || al > LARGO + 2 || Math.abs(cr) < 5 || Math.abs(cr) > 45) return null;
    if (hitos.some((h) => Math.hypot(h[0] - c[0], h[1] - c[1]) < 25)) return null;
    return { al, lado: cr > 0 ? 'izq' : 'der', dir: cr > 0 ? [u[1], -u[0]] : [-u[1], u[0]] }; // izq/der yendo de «desde» a «hasta»
  };
}

// ---------- las casas de enfrente (primera fila) ----------
const rings = [];
for (const e of els) if (e.type === 'way' && e.tags?.building && e.geometry) rings.push({ src: 'OSM', r: e.geometry.map((g) => xy(g.lat, g.lon)).slice(0, -1), h: parseFloat(e.tags.height) || null });
if (existsSync(join(DIR, 'overture.json'))) for (const b of JSON.parse(readFileSync(join(DIR, 'overture.json'), 'utf8'))) if (!/openstreetmap/i.test(b.src || '')) rings.push({ src: b.src, r: b.r.map(([lon, lat]) => xy(lat, lon)).slice(0, -1), h: b.h || (b.f ? b.f * 3.1 + 1 : null) });
const casas = [];
for (const b of rings) {
  if (b.r.length < 3 || Math.abs(area(b.r)) < 25) continue; // galpones y casillas, afuera
  const c = cen(b.r), pk = pick(c); if (!pk) continue;
  // la pared que da a la calle: la más larga de las que miran hacia ella
  const ccw = area(b.r) > 0; let wall = null;
  for (let i = 0; i < b.r.length; i++) {
    const a = b.r[i], z = b.r[(i + 1) % b.r.length], L = Math.hypot(z[0] - a[0], z[1] - a[1]); if (L < 3) continue;
    const n = ccw ? [(z[1] - a[1]) / L, -(z[0] - a[0]) / L] : [-(z[1] - a[1]) / L, (z[0] - a[0]) / L], f = n[0] * pk.dir[0] + n[1] * pk.dir[1];
    if (f > 0.7 && (!wall || L * f > wall.L * wall.f)) wall = { L, f, m: [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2] };
  }
  if (!wall) continue;
  const [ds, q] = toStreet(wall.m);
  if (ds > 22) continue; // casas del fondo del lote
  casas.push({ ...b, c, al: pk.al, lado: pk.lado, wall, ds, q });
}
// si dos siluetas se pisan (OSM y Overture de la misma casa), queda la primera
const finales = casas.filter((c, i) => !casas.slice(0, i).some((d) => Math.hypot(d.c[0] - c.c[0], d.c[1] - c.c[1]) < 3)).sort((a, b) => a.al - b.al).slice(0, MAX);
const slug = calle.normalize('NFD').replace(/[̀-ͯ]/g, '').split(' ').pop().toLowerCase().replace(/[^a-z]/g, '');
const cuenta = {}; finales.forEach((c) => { const k = c.lado ? `${slug}-${c.lado}` : slug; cuenta[k] = (cuenta[k] || 0) + 1; c.id = `${k}-${cuenta[k]}`; });
console.log(`${finales.length} casas: ` + finales.map((c) => `${c.id} (${c.src}, frente ${c.wall.L.toFixed(0)} m, a ${c.ds.toFixed(0)} m de la calle)`).join(', '));

// ---------- Street View ----------
async function panosNear([la, lo], r) {
  const body = JSON.stringify([['apiv3', null, null, null, 'US', null, null, null, null, null, [[0]]], [[null, null, la, lo], r], [null, ['en', 'US'], null, null, null, null, null, null, [2], null, [[[2, true, 2]]]], [[1, 2, 3, 4, 8, 6]]]);
  const j = await (await fetch('https://maps.googleapis.com/$rpc/google.internal.maps.mapsjs.v1.MapsJsInternalService/SingleImageSearch', { method: 'POST', headers: { 'content-type': 'application/json+protobuf', 'x-user-agent': 'grpc-web-javascript/0.1' }, body })).json().catch(() => null);
  const raw = j?.[1]?.[5]?.[0]?.[3]?.[0] || []; // los panoramas vecinos vienen anidados un nivel más
  return raw.map((p) => ({ panoid: p?.[0]?.[1], lat: p?.[2]?.[0]?.[2], lon: p?.[2]?.[0]?.[3] })).filter((p) => p.panoid?.length === 22 && p.lat != null);
}
async function thumb(panoid, yaw, pitch, fov) {
  for (let k = 0; k < 3; k++) {
    const res = await fetch(`https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=${panoid}&cb_client=search.gws-prod.gps&w=640&h=480&yaw=${yaw.toFixed(1)}&pitch=${pitch}&thumbfov=${fov}`, { headers: UA });
    if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) return Buffer.from(await res.arrayBuffer());
    await new Promise((r) => setTimeout(r, 2000));
  }
  return null;
}

// ---------- la pregunta a Ollama (ficha residencial) ----------
const SCHEMA = {
  type: 'object',
  properties: {
    descripcion: { type: 'string', description: 'una oración: qué casa se ve en el centro de la foto' },
    tapado: { type: 'boolean', description: 'true si árboles, autos o camiones tapan más de la mitad de la casa del centro' },
    colorMuro: { type: 'string', description: 'color del frente, hexadecimal #rrggbb' },
    colorMarcos: { type: 'string', description: 'color de marcos de ventanas y puertas, hexadecimal' },
    material: { type: 'string', enum: ['revoque', 'ladrillo', 'piedra', 'madera'] },
    pisos: { type: 'integer', description: 'pisos contando la planta baja' },
    techo: { type: 'string', enum: ['plano', 'dosAguas', 'cuatroAguas'] },
    colorTecho: { type: 'string', description: 'hexadecimal; tejas suelen ser #a65a3c' },
    garaje: { type: 'string', enum: ['ninguno', 'izquierda', 'derecha'], description: 'portón de garaje en el frente y de qué lado' },
    colorPorton: { type: 'string' },
    ventanasFrente: { type: 'integer', description: 'ventanas en la planta baja del frente' },
    rejaFrente: { type: 'boolean', description: 'reja o cerco sobre la vereda, delante de la casa' },
    colorReja: { type: 'string' },
  },
  required: ['descripcion', 'tapado', 'colorMuro', 'colorMarcos', 'material', 'pisos', 'techo', 'colorTecho', 'garaje', 'colorPorton', 'ventanasFrente', 'rejaFrente', 'colorReja'],
};
const PROMPT = `La foto es de una calle de Hurlingham (Buenos Aires). Describí sólo la casa que está en el centro de la foto,
sin inventar: colores reales en hexadecimal, cuántos pisos, qué techo, si tiene portón de garaje y de qué lado,
cuántas ventanas tiene la planta baja del frente, si hay reja o cerco sobre la vereda. Si la tapan árboles o autos, decilo en "tapado".`;
async function ask(jpg) {
  const res = await fetch('http://localhost:11434/api/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: MODELO, prompt: PROMPT, images: [jpg.toString('base64')], stream: false, keep_alive: '30m', format: SCHEMA, options: { temperature: 0.1, num_predict: 600 } }) });
  if (!res.ok) throw new Error('Ollama ' + res.status + ' ' + (await res.text()));
  return JSON.parse((await res.json()).response);
}

// ---------- de lo que vio a una ficha ----------
const hex = (c, def) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : def);
const r1 = (v) => Math.round(v * 10) / 10;
function fichaDe(c, vis, cam) {
  const pisos = Math.max(1, Math.min(4, vis.pisos | 0 || 1)), alto = c.h ? r1(c.h) : r1(pisos * 3 + 0.6), W = c.wall.L;
  const muro = hex(vis.colorMuro, '#d8cfc0'), marco = hex(vis.colorMarcos, '#5a4a3a'), vidrio = '#8f9aa0', fondo = '#3d3a3c';
  // el frente: garaje, puerta y ventanas repartidos a lo ancho (las medidas son típicas, no medidas)
  const items = [];
  if (vis.garaje === 'izquierda') items.push('garaje');
  const nv = Math.max(0, Math.min(4, vis.ventanasFrente | 0)), half = Math.ceil(nv / 2);
  for (let i = 0; i < half; i++) items.push('ventana');
  items.push('puerta');
  for (let i = half; i < nv; i++) items.push('ventana');
  if (vis.garaje === 'derecha') items.push('garaje');
  const xs = items.map((_, i) => r1(-W / 2 + (W * (i + 0.5)) / items.length));
  const ab = [];
  items.forEach((t, i) => {
    if (t === 'garaje') ab.push({ x: xs[i], y0: 0, y1: 2.3, ancho: Math.min(2.6, W / items.length - 0.3), fondo: hex(vis.colorPorton, '#6b6b6b'), marco: 'moldura', grosorMarco: 0.08 });
    else if (t === 'puerta') ab.push({ x: xs[i], y0: 0, y1: 2.1, ancho: 0.95, fondo: marco, marco: 'moldura', grosorMarco: 0.08 });
    else ab.push({ x: xs[i], y0: 0.9, y1: 2.2, ancho: 1.3, fondo, vidrio, marco: 'moldura', grosorMarco: 0.1, antepecho: 'moldura' });
  });
  for (let p = 1; p < pisos; p++) ab.push({ x: xs, y0: r1(p * 3 + 0.9), y1: r1(p * 3 + 2.2), ancho: 1.2, fondo, vidrio, marco: 'moldura', grosorMarco: 0.1 });
  const fachada = { color: muro, moldura: marco, piedra: vis.material === 'ladrillo' ? { juntas: 0.25, manchas: 0.1 } : { juntas: 0, manchas: 0.04 }, paso: 4, margen: 1,
    aberturas: [{ y0: 0.9, y1: 2.2, ancho: 1.2, fondo, vidrio, marco: 'moldura', grosorMarco: 0.1 }], frente: { aberturas: ab } };
  const techoC = hex(vis.colorTecho, vis.techo === 'plano' ? '#8a8580' : '#a65a3c');
  const piezas = [{ tipo: 'techo', ys: 0.05, color: vis.techo === 'plano' ? '#8a8580' : techoC }];
  if (vis.techo === 'dosAguas') piezas.push({ tipo: 'dosAguas', alto: 2.2, color: techoC });
  if (vis.techo === 'cuatroAguas') piezas.push({ tipo: 'mansarda', alto: 2, entrada: 3, color: techoC });
  const retiro = c.ds - 6.5; // eje de la calle a la línea municipal: media calle y la vereda (aproximado)
  if (vis.rejaFrente && retiro > 1.2) piezas.push({ tipo: 'plano', ancho: r1(W + 1), alto: 1.5, f: -r1(retiro - 0.3), y: 0.75, dibujo: { forma: 'reja', color: hex(vis.colorReja, '#2b2b2b') }, nota: 'reja sobre la línea municipal' });
  return { id: c.id, nombre: `${calle}, casa ${c.id.split('-').pop()}`, zona: ZONA, huella: { en: ll(c.c) }, alto, mira: { en: ll(c.q) },
    fuente: { foto: `tools/osm/fotos/${c.id}.jpg`, panoid: cam.panoid, camara: [cam.lat, cam.lon], silueta: c.src, modelo: MODELO, fecha: new Date().toISOString().slice(0, 10), descripcion: vis.descripcion, tapado: vis.tapado, vio: vis },
    revisar: true, fachada, piezas };
}

// ---------- guardar (mismo formato a mano que fachadas.json) ----------
function guardar(ficha) {
  const book = JSON.parse(readFileSync(BOOK, 'utf8')), i = book.fichas.findIndex((f) => f.id === ficha.id);
  if (i >= 0) book.fichas[i] = ficha; else book.fichas.push(ficha);
  const fmt = (f) => { const { fachada, piezas, fuente, ...cab } = f; const lines = [JSON.stringify(cab).slice(1, -1)]; if (fuente) lines.push(`"fuente": ${JSON.stringify(fuente)}`); if (fachada) lines.push(`"fachada": {\n        ${Object.entries(fachada).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n        ')}\n      }`); if (piezas) lines.push(`"piezas": [\n        ${piezas.map((p) => JSON.stringify(p)).join(',\n        ')}\n      ]`); return `    {\n      ${lines.join(',\n      ')}\n    }`; };
  const keys = Object.keys(book).filter((k) => k !== 'fichas');
  writeFileSync(BOOK, `{\n${keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(book[k], null, 2).replace(/\n/g, '\n  ')},\n`).join('')}  "fichas": [\n${book.fichas.map(fmt).join(',\n')}\n  ]\n}\n`);
}
// hoja de revisión: foto y ficha de cada casa
function hoja() {
  const book = JSON.parse(readFileSync(BOOK, 'utf8')), esc = (s) => String(s).replace(/[<>&]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[m]);
  const rows = finales.map((c) => { const f = book.fichas.find((x) => x.id === c.id); const v = f?.fuente?.vio;
    return `<tr><td><img src="${c.id}.jpg" width="420"></td><td><b>${c.id}</b> · ${c.src}${f?.fuente?.tapado ? ' · <span style="color:#c00">⚠ tapada</span>' : ''}<p>${esc(v?.descripcion || 'sin ficha')}</p>${v ? `<p>${['colorMuro', 'colorMarcos', 'colorTecho'].map((k) => `<span style="display:inline-block;width:18px;height:18px;background:${esc(v[k])};border:1px solid #888;vertical-align:middle"></span> ${k}`).join(' ')}</p><p>${v.pisos} piso(s) · techo ${v.techo} · garaje ${v.garaje} · ${v.ventanasFrente} ventanas · reja ${v.rejaFrente ? 'sí' : 'no'} · ${v.material}</p>` : ''}</td></tr>`; }).join('\n');
  writeFileSync(join(FOTOS, `${slug}.html`), `<!doctype html><meta charset="utf-8"><title>Cuadra ${esc(calle)}</title><style>body{font:14px system-ui;margin:16px}td{vertical-align:top;padding:6px;border-bottom:1px solid #ddd}</style><h1>${esc(calle)}: fichas para revisar</h1><table>${rows}</table>`);
}

// ---------- recorrido ----------
if (!flag('sin-ia') && !(await fetch('http://localhost:11434/api/version').then((r) => r.ok).catch(() => false))) { console.log('Ollama no está abierto: abrilo (o corré «ollama list») y volvé a probar'); process.exit(1); }
mkdirSync(FOTOS, { recursive: true });
const hechas = new Set(JSON.parse(readFileSync(BOOK, 'utf8')).fichas.map((f) => f.id));
const T0 = Date.now(); let nIA = 0, sIA = 0;
for (const c of finales) {
  if (hechas.has(c.id) && !flag('forzar')) { console.log(`${c.id}: ya tiene ficha`); continue; }
  let cams = await panosNear(ll(c.q), 25);
  if (!cams.length) cams = await panosNear(ll(c.q), 50); // tramos sin recorrido del auto: la esquina más cercana
  if (flag("debug")) { const lejos = await panosNear(ll(c.q), 120); console.log(c.id, "calle en", ll(c.q), "panoramas a 120 m:", lejos.length, lejos.slice(0, 3).map((p) => Math.hypot(...xy(p.lat, p.lon).map((v, k) => v - c.q[k])).toFixed(0) + " m").join(" ")); }
  if (!cams.length) { console.log(`${c.id}: sin Street View enfrente`); continue; }
  const cam = cams.map((p) => ({ ...p, d: Math.hypot(...xy(p.lat, p.lon).map((v, k) => v - c.q[k])) })).sort((a, b) => a.d - b.d)[0];
  const [cx, cy] = xy(cam.lat, cam.lon), dx = c.wall.m[0] - cx, dy = c.wall.m[1] - cy, dist = Math.hypot(dx, dy);
  const yaw = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360, fov = Math.round(Math.max(50, Math.min(100, (2 * Math.atan((c.wall.L / 2 + 2) / dist) * 180) / Math.PI)));
  if (dist > Number(opt('lejos', 40))) { console.log(`${c.id}: sin cámara útil (la más cercana a ${dist.toFixed(0)} m, de costado); queda con la silueta sola`); continue; }
  const jpg = await thumb(cam.panoid, yaw, -5, fov);
  if (!jpg) { console.log(`${c.id}: no se pudo bajar la foto`); continue; }
  writeFileSync(join(FOTOS, `${c.id}.jpg`), jpg);
  if (flag('sin-ia')) { console.log(`${c.id}: foto desde ${dist.toFixed(0)} m, rumbo ${yaw.toFixed(0)}°, ángulo ${fov}°`); continue; }
  const t = Date.now();
  try {
    const vis = await ask(jpg); const s = (Date.now() - t) / 1000; nIA++; sIA += s;
    guardar(fichaDe(c, vis, cam));
    console.log(`${c.id}: ${s.toFixed(0)} s · ${vis.pisos} piso(s), techo ${vis.techo}, garaje ${vis.garaje}${vis.tapado ? ' · ⚠ tapada' : ''} · ${vis.descripcion}`);
  } catch (err) { console.log(`${c.id}: falló la IA (${err.message})`); }
  hoja();
}
hoja();
console.log(`listo en ${((Date.now() - T0) / 60000).toFixed(1)} min` + (nIA ? ` (IA: ${nIA} casas, ${(sIA / nIA).toFixed(0)} s promedio)` : '') + `. Hoja: tools/osm/fotos/${slug}.html`);
