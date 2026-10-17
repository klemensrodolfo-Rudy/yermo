// Arma la ficha de un edificio (tools/osm/fachadas.json) a partir de una foto de Street View que mira
// un modelo con visión en Ollama (qwen2.5vl:7b). La ficha queda con revisar: true: la IA estima colores,
// pisos, aberturas y techo; alguien tiene que mirarla contra la foto y corregir antes de confiar en ella.
//
// Uso: node tools/osm/ficha.mjs <id> --way 123 | --rel 123 | --buscar "Palacio Barolo" [--nombre "Palacio Barolo"] [--zona ba] [--mira "Plaza del Congreso"]
//      [--alto 20] [--desde lat,lon] [--panoid X] [--yaw 120] [--pitch -10] [--modelo qwen2.5vl:7b] [--sin-ia] [--forzar] [--salida otro.json]
//   --desde: desde dónde buscar la cámara (si no, enfrente del edificio, a unos 20 m de su borde)
//   --sin-ia: sólo baja la foto (tools/osm/fotos/<id>.jpg) y muestra la cámara elegida
//   --forzar: pisa una ficha que ya existe
// Pasos: 1) silueta y centro desde la API de OpenStreetMap; 2) panorama más cercano (búsqueda interna de Google Maps);
// 3) miniatura de Street View mirando al edificio; 4) Ollama devuelve un JSON con lo que ve; 5) se traduce a una ficha.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FOTOS = join(HERE, 'fotos');
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36', referer: 'https://www.google.com/maps/' };

// ---------- argumentos ----------
const argv = process.argv.slice(2), id = argv[0];
const opt = (k, def) => { const i = argv.indexOf('--' + k); return i >= 0 ? (argv[i + 1] ?? true) : def; };
const flag = (k) => argv.includes('--' + k);
if (!id || id.startsWith('--') || (!opt('way') && !opt('rel') && !opt('buscar'))) { console.log('Uso: node tools/osm/ficha.mjs <id> --way 123 | --rel 123 | --buscar "nombre" [--nombre ..] [--zona ba] [--mira ..] [--alto 20] [--desde lat,lon] [--panoid X] [--yaw ..] [--pitch ..] [--modelo ..] [--sin-ia] [--forzar] [--salida ..]'); process.exit(1); }
const OUT = opt('salida', join(HERE, 'fachadas.json')), MODELO = opt('modelo', 'qwen2.5vl:7b'), ZONA = opt('zona', 'ba');
const book = JSON.parse(readFileSync(join(HERE, 'fachadas.json'), 'utf8'));
const target = OUT === join(HERE, 'fachadas.json') ? book : (() => { try { return JSON.parse(readFileSync(OUT, 'utf8')); } catch { return { fichas: [] }; } })();
if (target.fichas.some((f) => f.id === id) && !flag('forzar')) { console.log(`ya hay una ficha «${id}» (usá --forzar para pisarla)`); process.exit(1); }

// ---------- 1. silueta ----------
let osmType = opt('way') ? 'way' : 'relation', osmId = Number(opt('way') || opt('rel'));
if (opt('buscar')) { // buscar el edificio por nombre (Nominatim), dentro de Buenos Aires
  const q = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(opt('buscar') + ', Buenos Aires')}`, { headers: { 'user-agent': 'yermo-fichas/1 (juego; fachadas)' } })).json();
  const hit = q.find((r) => r.osm_type === 'way' || r.osm_type === 'relation');
  if (!hit) { console.log('Nominatim no encontró', opt('buscar')); process.exit(1); }
  osmType = hit.osm_type; osmId = hit.osm_id; console.log(`encontrado: ${hit.display_name} (${osmType} ${osmId})`);
}
const osm = await (await fetch(`https://api.openstreetmap.org/api/0.6/${osmType}/${osmId}/full.json`, { headers: { 'user-agent': 'yermo-fichas/1 (juego; fachadas)' } })).json();
const nodes = osm.elements.filter((e) => e.type === 'node');
if (!nodes.length) { console.log('la API de OSM no devolvió nodos para', osmType, osmId); process.exit(1); }
const lat = nodes.reduce((s, q) => s + q.lat, 0) / nodes.length, lon = nodes.reduce((s, q) => s + q.lon, 0) / nodes.length;
const KX = 111320 * Math.cos((lat * Math.PI) / 180), KZ = 110574;
const dist = (a, b) => Math.hypot((a[1] - b[1]) * KX, (a[0] - b[0]) * KZ);
const radio = Math.max(...nodes.map((q) => dist([q.lat, q.lon], [lat, lon])));
const tags = osm.elements.find((e) => e.type === osmType && e.id === osmId)?.tags || {};
// los bordes del edificio en metros (x al este, y al norte) para medir desde dónde se ve bien la pared
const byId = new Map(nodes.map((q) => [q.id, [(q.lon - lon) * KX, (q.lat - lat) * KZ]]));
const edges = [];
for (const w of osm.elements.filter((e) => e.type === 'way')) { const seq = (w.nodes || []).map((i) => byId.get(i)).filter(Boolean); for (let i = 0; i + 1 < seq.length; i++) edges.push([seq[i], seq[i + 1]]); }
// los edificios de alrededor (para no elegir una cámara que mire una pared tapada por otro edificio)
const bbox = [lon - 180 / KX, lat - 180 / KZ, lon + 180 / KX, lat + 180 / KZ].map((v) => v.toFixed(6)).join(',');
const around = await (await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${bbox}`, { headers: { 'user-agent': 'yermo-fichas/1 (juego; fachadas)' } })).json().catch(() => ({ elements: [] }));
const aNodes = new Map(around.elements.filter((e) => e.type === 'node').map((q) => [q.id, [(q.lon - lon) * KX, (q.lat - lat) * KZ]]));
const roads = []; // ejes de las calles: el auto de Street View anda por ahí (las fotos desde la vereda ven las fachadas de costado)
for (const w of around.elements) if (w.type === 'way' && w.tags?.highway && !/^(footway|path|steps|pedestrian|service|cycleway|corridor)$/.test(w.tags.highway)) { const seq = (w.nodes || []).map((i) => aNodes.get(i)).filter(Boolean); for (let i = 0; i + 1 < seq.length; i++) roads.push([seq[i], seq[i + 1]]); }
const walls = []; // paredes de los otros edificios
for (const w of around.elements) if (w.type === 'way' && w.tags?.building && !(osmType === 'way' && w.id === osmId)) { const seq = (w.nodes || []).map((i) => aNodes.get(i)).filter(Boolean); for (let i = 0; i + 1 < seq.length; i++) walls.push([seq[i], seq[i + 1]]); }
const segDist = (px, py, [[x1, y1], [x2, y2]]) => { const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - x1 - t * dx, py - y1 - t * dy); };
const cross = ([a, b], [c, d]) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
// desde la cámara (px, py): la pared del edificio que se ve entera (sin otro edificio ni el propio en el medio),
// a qué distancia está, qué tan de frente se la ve y su punto medio (para apuntar la foto)
const facing = (px, py) => {
  let best = null;
  for (const e of edges) {
    const [[x1, y1], [x2, y2]] = e, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy); if (L < 4) continue;
    const qx = (x1 + x2) / 2, qy = (y1 + y2) / 2, ray = [[px, py], [qx, qy]], d = Math.hypot(qx - px, qy - py) || 1;
    if (edges.some((o) => o !== e && cross(ray, o)) || walls.some((o) => cross(ray, o))) continue; // tapada
    const perp = Math.abs(((qx - px) / d) * (dy / L) - ((qy - py) / d) * (dx / L));
    const score = Math.abs(d - 22) + (1 - perp) * 20 - Math.min(L, 40) * 0.25 + (d < 8 ? 30 : 0);
    if (!best || score < best.score) best = { d, perp, qx, qy, L, score };
  }
  return best;
};
const nombre = opt('nombre', tags.name || id);
console.log(`${nombre}: centro ${lat.toFixed(5)}, ${lon.toFixed(5)}, radio ${radio.toFixed(0)} m` + (tags.height ? `, altura OSM ${tags.height}` : '') + (tags['building:levels'] ? `, ${tags['building:levels']} pisos (OSM)` : ''));

// ---------- 2. la cámara: un panorama enfrente ----------
async function panosNear(la, lo, r) {
  const body = JSON.stringify([['apiv3', null, null, null, 'US', null, null, null, null, null, [[0]]], [[null, null, la, lo], r], [null, ['en', 'US'], null, null, null, null, null, null, [2], null, [[[2, true, 2]]]], [[1, 2, 3, 4, 8, 6]]]);
  const res = await fetch('https://maps.googleapis.com/$rpc/google.internal.maps.mapsjs.v1.MapsJsInternalService/SingleImageSearch', { method: 'POST', headers: { 'content-type': 'application/json+protobuf', 'x-user-agent': 'grpc-web-javascript/0.1' }, body });
  const j = await res.json();
  const list = j?.[1]?.[5]?.[0]?.[3]?.[0] || []; // los panoramas vecinos vienen anidados un nivel más
  const out = list.map((p) => ({ panoid: p?.[0]?.[1], lat: p?.[2]?.[0]?.[2], lon: p?.[2]?.[0]?.[3], road: p?.[2]?.[2]?.[0] ?? 0 })).filter((p) => p.panoid && p.lat != null);
  if (!out.length && j?.[1]?.[1]?.[1]) out.push({ panoid: j[1][1][1], lat: j[1][5][0][1][0][2], lon: j[1][5][0][1][0][3], road: j[1][5][0][1][2]?.[0] ?? 0 });
  return out;
}
const nomin = async (q) => { try { const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q + ', Buenos Aires')}`, { headers: { 'user-agent': 'yermo-fichas/1 (juego; fachadas)' } })).json(); return r[0] ? [Number(r[0].lat), Number(r[0].lon)] : null; } catch { return null; } };
// un punto a `m` metros del centro en el rumbo `deg`
const pointAt = (deg, m) => [lat + (Math.cos((deg * Math.PI) / 180) * m) / KZ, lon + (Math.sin((deg * Math.PI) / 180) * m) / KX];
let cam, poiDeg = null;
if (opt('panoid')) cam = { panoid: opt('panoid'), lat: null, lon: null };
else {
  // dónde conviene pararse: enfrente del edificio, del lado del lugar al que mira (--mira), a unos 20 m del borde
  const want = radio + 20, puntos = [];
  const poi = opt('mira') ? await nomin(opt('mira')) : null;
  if (poi) { poiDeg = (Math.atan2((poi[1] - lon) * KX, (poi[0] - lat) * KZ) * 180) / Math.PI; console.log(`el frente mira a «${opt('mira')}» (${poi[0].toFixed(5)}, ${poi[1].toFixed(5)}): se prefiere una cámara de ese lado`); }
  if (opt('desde')) puntos.push(opt('desde').split(',').map(Number));
  else { if (poiDeg != null) puntos.push(pointAt(poiDeg, want)); for (let deg = 0; deg < 360; deg += 45) puntos.push(pointAt(deg, want)); } // alrededor del edificio
  const seen = new Set(), cands = [];
  for (const [pla, plo] of puntos) for (const c of await panosNear(pla, plo, 45)) {
    if (seen.has(c.panoid) || c.panoid.length !== 22) continue; // los panoramas de usuarios (ids largos) no sirven
    seen.add(c.panoid);
    const px = (c.lon - lon) * KX, py = (c.lat - lat) * KZ, fc = facing(px, py);
    // puntaje (menor = mejor): una pared a la vista a unos 22 m (cruzando la calle), de frente, larga, del lado del lugar al que mira
    let score = fc ? fc.score : 100;
    c.vecino = Math.min(Infinity, ...walls.map((w) => segDist(px, py, w)), ...edges.map((w) => segDist(px, py, w)));
    if (c.vecino < 4) score += 40; // una cámara pegada a una pared (en la vereda) ve las fachadas de costado
    c.calle = Math.min(Infinity, ...roads.map((w) => segDist(px, py, w)));
    if (c.calle > 9) score += 40; // lejos del eje de la calle: foto a pie o adentro, no del auto
    if (poiDeg != null) { const deg = (Math.atan2(px, py) * 180) / Math.PI; score += 10 * (1 - Math.cos(((deg - poiDeg) * Math.PI) / 180)); }
    c.mira = fc ? [lat + fc.qy / KZ, lon + fc.qx / KX] : [lat, lon]; // la foto apunta a esa pared
    cands.push({ ...c, d: dist([c.lat, c.lon], [lat, lon]), pared: fc?.d, score });
  }
  if (!cands.length) { console.log('no hay Street View cerca; probá con --desde lat,lon o --panoid'); process.exit(1); }
  cands.sort((a, b) => a.score - b.score);
  if (flag('debug')) for (const c of cands.slice(0, 8)) console.log(`  ${c.panoid} puntaje ${c.score.toFixed(0)} pared ${c.pared?.toFixed(0) ?? '-'} m, centro ${c.d.toFixed(0)} m, edificio más cercano a ${c.vecino.toFixed(0)} m, eje de calle a ${c.calle.toFixed(0)} m`);
  cam = cands[0];
}
// rumbo desde la cámara a la pared elegida (o al centro del edificio)
let yaw = Number(opt('yaw', NaN));
const aim = cam.mira || [lat, lon];
if (!Number.isFinite(yaw)) yaw = cam.lat == null ? 0 : ((Math.atan2((aim[1] - cam.lon) * KX, (aim[0] - cam.lat) * KZ) * 180) / Math.PI + 360) % 360;
// inclinación: negativo = mira hacia arriba; si OSM sabe la altura, apunta a un tercio de ella
const hOSM = parseFloat(tags.height) || (tags['building:levels'] ? tags['building:levels'] * 3.5 : 0);
const pitch = Number(opt('pitch', hOSM && cam.pared ? -Math.min(35, Math.round((Math.atan2(hOSM / 3, cam.pared) * 180) / Math.PI)) : -10));
console.log(`cámara ${cam.panoid}` + (cam.lat != null ? ` en ${cam.lat.toFixed(6)}, ${cam.lon.toFixed(6)}` : '') + (cam.pared != null ? ` a ${cam.pared.toFixed(0)} m de la pared` : '') + `, mirando a ${yaw.toFixed(0)}°, inclinación ${pitch}°`);

// ---------- 3. la foto ----------
mkdirSync(FOTOS, { recursive: true });
const foto = join(FOTOS, `${id}.jpg`);
let jpg;
for (const [w, h] of [[1024, 768], [1024, 768], [640, 480], [640, 480]]) {
  if (jpg === null) await new Promise((r) => setTimeout(r, 2000)); // reintento tras un error pasajero
  const res = await fetch(`https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=${cam.panoid}&cb_client=search.gws-prod.gps&w=${w}&h=${h}&yaw=${yaw.toFixed(1)}&pitch=${pitch}&thumbfov=100`, { headers: UA });
  if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) { jpg = Buffer.from(await res.arrayBuffer()); break; }
  console.log(`miniatura ${w}×${h}: ${res.status}`); jpg = null;
}
if (!jpg) { console.log('no se pudo bajar la foto'); process.exit(1); }
writeFileSync(foto, jpg);
console.log(`foto guardada en tools/osm/fotos/${id}.jpg (${(jpg.length / 1024).toFixed(0)} KB)`);
if (flag('sin-ia')) process.exit(0);

// ---------- 4. Ollama ----------
const SCHEMA = {
  type: 'object',
  properties: {
    descripcion: { type: 'string', description: 'una o dos oraciones: qué se ve del edificio' },
    colorMuro: { type: 'string', description: 'color principal del muro, en hexadecimal #rrggbb' },
    colorMolduras: { type: 'string', description: 'color de cornisas, marcos y molduras, hexadecimal' },
    material: { type: 'string', enum: ['piedra', 'revoque', 'ladrillo', 'vidrio', 'hormigon'] },
    pisos: { type: 'integer', description: 'cantidad de pisos contando la planta baja' },
    altoPlantaBaja: { type: 'number', description: 'alto de la planta baja en metros' },
    altoPiso: { type: 'number', description: 'alto de cada piso alto en metros' },
    separacionVentanas: { type: 'number', description: 'metros entre los ejes de dos ventanas vecinas' },
    plantaBaja: { type: 'object', properties: { tipo: { type: 'string', enum: ['arcos', 'puertas', 'ventanas', 'vidriera', 'columnas'] }, alto: { type: 'number' }, ancho: { type: 'number' } }, required: ['tipo', 'alto', 'ancho'] },
    ventanas: { type: 'object', properties: { forma: { type: 'string', enum: ['arco', 'recta'] }, ancho: { type: 'number' }, balcones: { type: 'boolean' }, frontones: { type: 'boolean', description: 'triangulitos sobre las ventanas' }, antepechos: { type: 'boolean' } }, required: ['forma', 'ancho', 'balcones', 'frontones', 'antepechos'] },
    pilastras: { type: 'boolean', description: 'pilastras o columnas planas entre las ventanas' },
    columnasAdosadas: { type: 'boolean', description: 'columnas redondas pegadas al muro entre las ventanas' },
    basamentoAlmohadillado: { type: 'boolean', description: 'planta baja con sillares marcados' },
    cornisas: { type: 'array', items: { type: 'number' }, description: 'alturas en metros de las cornisas o fajas horizontales' },
    balaustradaArriba: { type: 'boolean' },
    techo: { type: 'string', enum: ['plano', 'mansarda', 'tejas', 'otro'] },
    colorTecho: { type: 'string' },
    cupulas: { type: 'array', items: { type: 'object', properties: { posicion: { type: 'string', enum: ['centro', 'izquierda', 'derecha', 'atras'] }, diametro: { type: 'number' }, alto: { type: 'number' }, color: { type: 'string' } }, required: ['posicion', 'diametro', 'alto', 'color'] } },
    portico: { type: 'object', properties: { hay: { type: 'boolean' }, columnas: { type: 'integer' }, alto: { type: 'number' }, ancho: { type: 'number' }, fronton: { type: 'boolean' } }, required: ['hay', 'columnas', 'alto', 'ancho', 'fronton'] },
    torre: { type: 'object', properties: { hay: { type: 'boolean' }, alto: { type: 'number' }, ancho: { type: 'number' }, posicion: { type: 'string', enum: ['centro', 'izquierda', 'derecha'] } }, required: ['hay', 'alto', 'ancho', 'posicion'] },
    bandera: { type: 'boolean' },
  },
  required: ['descripcion', 'colorMuro', 'colorMolduras', 'material', 'pisos', 'altoPlantaBaja', 'altoPiso', 'separacionVentanas', 'plantaBaja', 'ventanas', 'pilastras', 'columnasAdosadas', 'basamentoAlmohadillado', 'cornisas', 'balaustradaArriba', 'techo', 'colorTecho', 'cupulas', 'portico', 'torre', 'bandera'],
};
const PROMPT = `Sos un dibujante de arquitectura. La foto es de la calle y muestra la fachada de «${nombre}» en Buenos Aires.
Describí sólo lo que se ve en la foto, sin inventar: colores reales en hexadecimal (el muro, las molduras, el techo),
cuántos pisos tiene, cuánto mide cada cosa en metros (una planta baja suele medir 4 a 6 m y un piso alto 3,5 a 4,5 m;
las ventanas suelen ir cada 3 a 5 m), qué forma tienen las aberturas, si hay pilastras, columnas, cornisas (a qué altura),
balaustrada arriba, qué techo tiene, cúpulas (dónde, tamaño y color), pórtico con columnas, torre, bandera.
Si algo no se ve, poné false, 0 o una lista vacía. Respondé con el JSON pedido.`;
console.log(`preguntando a ${MODELO} (en CPU puede tardar varios minutos)…`);
const t0 = Date.now();
const res = await fetch('http://localhost:11434/api/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: MODELO, prompt: PROMPT, images: [jpg.toString('base64')], stream: false, format: SCHEMA, options: { temperature: 0.1, num_predict: 1500 } }) });
if (!res.ok) { console.log('Ollama', res.status, await res.text()); process.exit(1); }
const ans = await res.json();
let vis;
try { vis = JSON.parse(ans.response); } catch { console.log('Ollama no devolvió JSON:', ans.response); process.exit(1); }
console.log(`respondió en ${((Date.now() - t0) / 1000).toFixed(0)} s:`, vis.descripcion);

// ---------- 5. de lo que vio a una ficha ----------
const hex = (c, def) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : def);
const n = (v, def, lo = 0, hi = 1e9) => (Number.isFinite(v) && v >= lo && v <= hi ? v : def);
const r1 = (v) => Math.round(v * 10) / 10;
const pisos = n(vis.pisos, 3, 1, 40), hPB = r1(n(vis.altoPlantaBaja, 5, 2.5, 12)), hP = r1(n(vis.altoPiso, 4, 2.5, 8));
const alto = Number(opt('alto')) || Number(tags.height) || r1(hPB + (pisos - 1) * hP + 1.2);
const paso = r1(n(vis.separacionVentanas, 4.4, 2, 12));
const mold = hex(vis.colorMolduras, '#e8e2d6'), muro = hex(vis.colorMuro, '#c9bda6');
const F = { color: muro, moldura: mold, piedra: vis.material === 'piedra' ? { juntas: 0.6, manchas: 0.07 } : vis.material === 'ladrillo' ? { juntas: 0.3, manchas: 0.1 } : { juntas: 0, manchas: 0.05 }, paso, margen: 1.5 };
if (vis.basamentoAlmohadillado) F.almohadillado = { hasta: hPB, paso: 0.5 };
F.cornisas = (vis.cornisas || []).filter((y) => Number.isFinite(y) && y > 1 && y < alto).map((y) => ({ y: r1(y), alto: 0.4 }));
if (!F.cornisas.some((c) => Math.abs(c.y - hPB) < 1)) F.cornisas.push({ y: hPB, alto: 0.4 });
if (vis.pilastras) F.pilastras = { y0: hPB + 0.4, y1: Math.max(hPB + 2, alto - 2.2), ancho: 0.5 };
if (vis.columnasAdosadas) F.columnas = { y0: hPB + 0.4, y1: Math.max(hPB + 2, alto - 2.2), ancho: 0.9 };
const pb = vis.plantaBaja || {}, vt = vis.ventanas || {};
const dark = '#3d3a3c';
F.aberturas = [{ y0: 0.3, y1: r1(Math.min(hPB - 0.6, n(pb.alto, hPB - 1, 1.5, hPB))), ancho: r1(n(pb.ancho, 2, 0.6, paso - 0.6)), arco: pb.tipo === 'arcos', marco: 'moldura', fondo: pb.tipo === 'vidriera' ? '#5a6a74' : '#4a3c3a', vidrio: pb.tipo === 'vidriera' || pb.tipo === 'ventanas' ? '#9aa6ae' : undefined }];
for (let p = 1; p < pisos; p++) {
  const y0 = r1(hPB + (p - 1) * hP + 1.0), y1 = r1(y0 + hP - 1.8);
  F.aberturas.push({ y0, y1, ancho: r1(n(vt.ancho, 1.4, 0.5, paso - 0.6)), arco: vt.forma === 'arco', marco: 'moldura', fondo: dark, vidrio: '#8f8a86', balcon: vt.balcones ? '#4a4440' : undefined, fronton: vt.frontones ? 'moldura' : undefined, antepecho: vt.antepechos ? 'moldura' : undefined });
}
if (vis.balaustradaArriba) F.balaustrada = { y0: r1(alto - 1.4), y1: alto };
const piezas = [];
const techoC = hex(vis.colorTecho, vis.techo === 'tejas' ? '#a65a3c' : '#55585a');
piezas.push({ tipo: 'techo', ys: 0.05, color: vis.techo === 'plano' ? '#7d7a73' : techoC });
if (vis.techo === 'mansarda') piezas.unshift({ tipo: 'mansarda', alto: 3, entrada: 2.5, color: techoC });
if (vis.techo === 'tejas') piezas.unshift({ tipo: 'mansarda', alto: 2, entrada: 4, color: techoC });
for (const c of vis.cupulas || []) {
  const r = r1(n(c.diametro, 8, 1, 40) / 2), h = r1(n(c.alto, r * 1.5, 1, 60)), col = hex(c.color, '#6d8579');
  const d = c.posicion === 'izquierda' ? { frente: 0.2 } : c.posicion === 'derecha' ? { frente: 0.8 } : 0, f = c.posicion === 'atras' ? r1(radio * 0.8) : r + 2;
  piezas.push({ tipo: 'cilindro', d, f, ys: r1(Math.max(0.5, h - r) / 2), r0: r, r1: r, alto: r1(Math.max(1, h - r)), lados: 24, color: muro, nota: `cúpula ${c.posicion}` }, { tipo: 'cupula', d, f, ys: r1(Math.max(1, h - r)), r, escalaY: 1.1, color: col });
}
if (vis.portico?.hay) {
  const nc = n(vis.portico.columnas, 6, 2, 20), w = r1(n(vis.portico.ancho, nc * 4, 4, 80)), h = r1(n(vis.portico.alto, hPB + hP, 4, alto));
  piezas.push({ tipo: 'columnata', n: nc, ancho: w, margen: 1.5, f: -4, y: 0.3, alto: r1(h - 0.6), r0: 0.6, r1: 0.7, color: mold, capitel: { ancho: 1.5, alto: 0.5 }, nota: 'pórtico' }, { tipo: 'caja', ancho: w, alto: 1.8, fondo: 5, f: -2, y: r1(h + 0.9), color: muro });
  if (vis.portico.fronton) piezas.push({ tipo: 'fronton', ancho: w, alto: r1(w * 0.18), fondo: 5, f: 1, y: r1(h + 1.8), color: muro });
}
if (vis.torre?.hay) {
  const w = r1(n(vis.torre.ancho, 5, 2, 20)), h = r1(n(vis.torre.alto, 12, 3, 80)), d = vis.torre.posicion === 'izquierda' ? { frente: 0.15 } : vis.torre.posicion === 'derecha' ? { frente: 0.85 } : 0;
  piezas.push({ tipo: 'caja', ancho: w, alto: h, fondo: w, d, f: w / 2 + 1, ys: r1(h / 2 - 1), color: muro, fachada: { color: muro, moldura: mold, piedra: F.piedra, paso: Math.min(paso, w), margen: 0.5, aberturas: [{ y0: r1(h * 0.5), y1: r1(h * 0.75), ancho: Math.min(1.6, w / 3), arco: true, marco: 'moldura', fondo: dark }], cornisas: [{ y: r1(h - 1.5), alto: 0.5 }] }, nota: 'torre' });
}
if (vis.bandera) piezas.push({ tipo: 'bandera', f: 2, ys: 0, alto: 8 });

const ficha = { id, nombre, zona: ZONA, osm: { [osmType === 'way' ? 'way' : 'rel']: osmId }, alto, mira: opt('mira', ''), fuente: { foto: `tools/osm/fotos/${id}.jpg`, panoid: cam.panoid, camara: cam.lat != null ? [cam.lat, cam.lon] : undefined, yaw: Math.round(yaw), pitch, modelo: MODELO, fecha: new Date().toISOString().slice(0, 10), descripcion: vis.descripcion, vio: vis }, revisar: true, fachada: F, piezas };
const i = target.fichas.findIndex((f) => f.id === id);
if (i >= 0) target.fichas[i] = ficha; else target.fichas.push(ficha);
writeFileSync(OUT, JSON.stringify(target, null, 2) + '\n');
console.log(`ficha «${id}» guardada en ${OUT} (${pisos} pisos, ${alto} m, ${piezas.length} piezas, revisar: true)` + (ficha.mira ? '' : '\n   falta --mira: sin un lugar al que mire, build.mjs no sabe cuál es el frente'));
