// Materiales de las zonas con detalle fino (ver detalle3d.js). Todo se dibuja en la placa de video, sin texturas grandes:
// la fachada calcula en cada píxel sus ventanas (hundidas, con persianas, vidrio que refleja el cielo y luces adentro),
// el suelo su asfalto, su césped y su adoquín. Comparten la misma luz: sol con sombras, cielo y faroles de noche.
import * as THREE from 'three';

const COMMON = /* glsl */`
  uniform vec3 sunDir, skyTopC, skyHorC, fogColor; uniform float daylight, fogNear, fogFar, time, rain, cloudCov; uniform vec2 cloudOff;
  uniform sampler2D zShadow; uniform mat4 zMatrix; uniform float zOn, night;
  float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  uniform sampler2D nzT; float vn(vec2 p){ return texture2D(nzT, (p + .5) / 256.).r; } // ruido precalculado (mucho más barato que hacerlo por píxel)
  float sunShadow(vec3 wp, vec3 N){
    if (zOn < .5 || dot(N, sunDir) <= 0.) return 1.;
    vec4 sc = zMatrix * vec4(wp + N * .45, 1.); vec3 c = sc.xyz * .5 + .5;
    if (c.x < .002 || c.x > .998 || c.y < .002 || c.y > .998 || c.z > 1.) return 1.;
    float s = 0.; vec2 px = vec2(1. / 2048.);
    // cuatro muestras con mezcla: borde suave
    vec2 f = fract(c.xy * 2048. - .5), b = (floor(c.xy * 2048. - .5) + .5) * px;
    float z = c.z - .0011;
    float s00 = step(z, textureLod(zShadow, b, 0.).r), s10 = step(z, textureLod(zShadow, b + vec2(px.x, 0.), 0.).r);
    float s01 = step(z, textureLod(zShadow, b + vec2(0., px.y), 0.).r), s11 = step(z, textureLod(zShadow, b + px, 0.).r);
    return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
  }
  vec3 shade(vec3 alb, vec3 N, float ao, vec3 wp, float sh){
    float dl = clamp((daylight - .1) / .9, 0., 1.);
    float ndl = max(dot(N, sunDir), 0.);
    vec3 sunC = mix(vec3(1.25, .52, .20), vec3(1.10, 1.00, .84), smoothstep(.03, .42, sunDir.y)) * smoothstep(-.03, .08, sunDir.y) * (1. - rain * .8);
    float cl = 1.;
    if (cloudCov > .05) { vec2 cp = wp.xz * .011 + cloudOff * 4.; float cn = vn(cp) * .8 + .1; cl = 1. - smoothstep(1. - cloudCov * .85, 1.05 - cloudCov * .5, cn) * .6; }
    vec3 sky = mix(skyHorC, skyTopC, .45);
    vec3 amb = mix(sky * .42 + .04, sky * .58 + .07, N.y * .5 + .5) * ao;
    // rebote cálido del piso soleado
    amb += vec3(.13, .115, .09) * (1. - N.y * .5) * smoothstep(0., .4, sunDir.y) * ao;
    vec3 day = (sunC * ndl * sh * cl + amb * .95) * max(dl, .34 * (1. - night));
    // de noche: cielo apagado y el resplandor de los faroles, más fuerte cerca del piso
    float hy = max(wp.y - 49., 0.);
    vec3 nt = (vec3(.030, .036, .060) + vec3(1., .70, .42) * (.20 * exp(-hy / 7.) + .055 * exp(-hy / 38.))) * ao * night;
    return alb * (day + nt);
  }
  vec3 foggy(vec3 col, vec3 wp){
    float d = length(wp - cameraPosition), f = smoothstep(fogNear, fogFar, d);
    // bruma del aire: aparece de a poco con la distancia
    f = max(f, (1. - exp(-d * .00042)) * .75);
    vec3 v = (wp - cameraPosition) / max(d, .001);
    vec3 fc = fogColor + vec3(1., .75, .45) * pow(max(dot(v, sunDir), 0.), 8.) * .35 * daylight;
    return mix(col, fc, f);
  }`;
const VTX = /* glsl */`
  vec4 wpos(vec3 p){ vec4 q = vec4(p, 1.);
  #ifdef USE_INSTANCING
    q = instanceMatrix * q;
  #endif
    return modelMatrix * q; }
  vec3 wnor(vec3 n){
  #ifdef USE_INSTANCING
    n = mat3(instanceMatrix) * n;
  #endif
    return normalize(mat3(modelMatrix) * n); }`;

export function makeMaterials(u) {
  // uniformes compartidos con el resto del juego + los de la sombra de la zona
  const pick = ['sunDir', 'skyTopC', 'skyHorC', 'fogColor', 'daylight', 'fogNear', 'fogFar', 'time', 'rain', 'cloudCov', 'cloudOff', 'zShadow', 'zMatrix', 'zOn'];
  const base = Object.fromEntries(pick.map((k) => [k, u[k]])); base.night = { value: 0 };
  const nd = new Uint8Array(65536); let sd = 12345; for (let k = 0; k < 65536; k++) { sd = (sd * 1103515245 + 12345) & 0x7fffffff; nd[k] = (sd >> 12) & 255; }
  const nz = new THREE.DataTexture(nd, 256, 256, THREE.RedFormat); nz.wrapS = nz.wrapT = THREE.RepeatWrapping; nz.magFilter = THREE.LinearFilter; nz.minFilter = THREE.LinearMipmapLinearFilter; nz.generateMipmaps = true; nz.needsUpdate = true; base.nzT = { value: nz };
  const mk = (o, extra = {}) => new THREE.ShaderMaterial({ ...o, uniforms: { ...base, ...extra } });

  // ---------- fachadas ----------
  // aDim: largo de la pared, alto, base (alto de la planta baja), estilo · aPar: paso entre ventanas, alto de piso, semilla, banderas
  const facade = mk({
    side: THREE.DoubleSide,
    vertexShader: `${VTX}
      attribute vec4 aDim, aPar; attribute vec3 aCol, aTrim; varying vec2 vUv; varying vec3 vW, vN; flat varying vec4 vDim, vPar; flat varying vec3 vCol, vTrim;
      void main(){ vUv = uv; vDim = aDim; vPar = aPar; vCol = aCol; vTrim = aTrim; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON}
      varying vec2 vUv; varying vec3 vW, vN; flat varying vec4 vDim, vPar; flat varying vec3 vCol, vTrim;
      float PX;
      float bx(vec2 p, vec2 h){ vec2 d = (h - abs(p)) / PX + .5; return clamp(min(d.x, d.y), 0., 1.); }
      float ln(float d, float w){ return clamp((w - abs(d)) / PX + .5, 0., 1.) * min(1., w * 2. / PX); }
      // lo que se ve en un vidrio: cielo, y abajo el perfil borroso de los edificios de enfrente
      vec3 mirror(vec3 R, float s){
        vec3 c = mix(skyHorC, skyTopC, pow(clamp(R.y, 0., 1.), .55));
        float a = atan(R.z, R.x) * 9., sk = .10 + .22 * vn(vec2(floor(a * 2.) * 1.7, s));
        c = mix(c, skyHorC * vec3(.42, .40, .38), smoothstep(sk + .05, sk - .05, R.y) * .85);
        c += vec3(1.5, 1.2, .8) * pow(max(dot(R, sunDir), 0.), 90.) * daylight * 1.5;
        return c;
      }
      // una habitación prendida: degradé, cortina y algún mueble, según la ventana
      vec3 room(vec2 q, float id, float on){
        vec3 warm = mix(vec3(1., .66, .34), vec3(.95, .93, .82), step(.62, h11(id * 7.3)));
        float cur = h11(id * 3.1); float drape = .65 + .35 * sin(q.x * 38. + id);
        float open = step(cur * 1.1, abs(q.x) + .15);
        float g = mix(.55, 1., smoothstep(-.5, .5, q.y));
        return warm * on * g * mix(1., drape * .7, open);
      }
      void main(){
        vec3 N = normalize(vN); float L = vDim.x, H = vDim.y, B = vDim.z; int S = int(vDim.w + .5);
        float bay = vPar.x, fh = vPar.y, sd = vPar.z; int fl = int(vPar.w + .5); bool street = (fl & 1) != 0, nac = (fl & 2) != 0;
        if (!gl_FrontFacing) { vec3 c = foggy(shade(vCol * .75, -N, .8, vW, 1.), vW); gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
          return; }
        float x = vUv.x, y = vUv.y; PX = max(max(fwidth(x), fwidth(y)), .0004);
        float dist = length(cameraPosition - vW);
        vec3 T = normalize(cross(vec3(0., 1., 0.), N)), V = (cameraPosition - vW) / dist;
        vec3 vt = vec3(dot(V, T), V.y, max(dot(V, N), .08));
        float sh = sunShadow(vW, N);
        // muro: manchas, chorreaduras debajo de las molduras y ladrillos apenas marcados
        float stain = vn(vec2(x * .9 + sd * 9., y * .11)) * .5 + vn(vec2(x * 3.7, y * .35 + sd)) * .3 + vn(vW.xz * .13 + y * .1) * .4;
        vec3 wall = vCol * (.80 + stain * .30);
        wall *= 1. - .16 * smoothstep(5., 0., H - y) * vn(vec2(x * 2.6, 3. + sd));      // hollín arriba
        wall = mix(wall, wall * vec3(.78, .76, .74), smoothstep(1.4, 0., y) * .55);        // zócalo sucio
        vec3 alb = wall, emi = vec3(0.); float refl = 0., ao = 1., gl = 0.; vec3 gcol = vec3(0.);
        float fine = 1. - smoothstep(.05, .30, PX); // detalle fino sólo de cerca
        bool ground = street && y < B;
        float top = S == 1 ? 1.2 : (fl & 8) != 0 ? .30 : .9; bool casa = (fl & 8) != 0;
        if ((fl & 16) != 0) { // ladrillo a la vista
          vec2 bq = vec2(x / .24, y / .075); bq.x += .5 * step(1., mod(bq.y, 2.)); vec2 bc = floor(bq), bf = fract(bq); float jn = max(step(bf.x, .05), step(bf.y, .15)), bl = smoothstep(.030, .008, PX);
          wall = mix(vec3(dot(wall, vec3(.3, .6, .1))), wall, .70) * 1.22; vec3 lejos = mix(wall, vec3(.26, .235, .21), .16) * (.90 + .16 * vn(vec2(x, y) * 1.3));
          wall = mix(lejos, mix(wall * (.72 + .55 * h21(bc)), vec3(.26, .235, .21) * (.8 + .3 * stain), jn), bl); alb = wall; }

        if (S == 7) { // tejas: hileras de medias cañas, con musgo y alguna más quemada
          vec2 tq = vec2(x / .23, y / .36); vec2 tc = floor(tq), tf = fract(tq); float bl = smoothstep(.16, .04, PX);
          float cv = sin(tf.x * 3.1416), rw = smoothstep(.0, .12, tf.y); alb = mix(vec3(dot(vCol, vec3(.3, .6, .1))), vCol, .66) * (.74 + .34 * vn(vec2(x, y) * .7) + .10 * stain); alb = mix(alb, alb * (.45 + .75 * cv) * (.55 + .45 * rw) * (.82 + .36 * h21(tc)), bl);
          alb = mix(alb, vec3(.10, .11, .07), smoothstep(.62, .9, vn(vec2(x * .8 + sd * 7., y * 1.3))) * .35);
          N = normalize(N + T * (tf.x - .5) * .9 * bl); ao = 1.;
        } else if (S == 8) { // mosaico chico (Rubén Darío), con pilares grises cada tanto
          vec2 mq = vec2(x, y) / .13; vec2 mf = fract(mq); float bl = smoothstep(.07, .02, PX), j = max(step(mf.x, .09), step(mf.y, .09));
          alb = vCol * (.86 + .14 * stain); alb = mix(alb, mix(alb * (.90 + .20 * h21(floor(mq))), vec3(.62, .60, .52), j), bl);
          float pl = bx(vec2(fract(x / bay) * bay - bay * .5, 0.), vec2(.16, 99.)); alb = mix(alb, vTrim * (.85 + .15 * stain), max(pl, step(y, .22))); alb *= 1. - .3 * smoothstep(.5, .0, H - y);
        } else if (S == 9) { // chapa acanalada
          float cv = .5 + .5 * sin(x * 6.2832 / .18), bl = smoothstep(.09, .03, PX); alb = vCol * (.80 + .25 * vn(vec2(x * .4, y * .5) + sd)); alb *= mix(1., .62 + .50 * cv, bl); N = normalize(N + T * cos(x * 6.2832 / .18) * .5 * bl); alb = mix(alb, vec3(.24, .12, .06), smoothstep(.74, .92, vn(vec2(x * .7, y * .9) + sd * 5.)) * .5);
        } else if (S == 4 || (!street && S != 2 && h11(sd * 5.7 + 1.) < .55)) {
          // medianera: revoque liso, humedad y alguna ventanita
          float n = max(1., floor(L / 6.)), bw = L / n, bi = floor(x / bw), fi = floor(y / fh); vec2 p = vec2(fract(x / bw) - .5, fract(y / fh) - .5) * vec2(bw, fh);
          alb *= .92 + .10 * vn(vec2(x * .35, y * .35)); alb = mix(alb, alb * vec3(.70, .68, .64), smoothstep(.55, .85, vn(vec2(x * .5 + sd, y * .09))) * .6);
          float w = bx(p, vec2(.38, .5)) * step(h21(vec2(bi, fi) + sd), S == 4 ? .10 : .32) * step(y, H - 2.);
          if (S == 4 && street) w = 0.;
          float on = step(h21(vec2(fi, bi) + sd * 3.), .3) * night;
          alb = mix(alb, vec3(.05, .055, .06), w); emi += w * vec3(1., .72, .42) * on * .9;
          if ((fl & 4) != 0) { alb = vCol * (.90 + .10 * stain); alb *= 1. - .10 * ln(fract(y / 2.6) * 2.6 - 1.3, .015) * fine; emi += alb * vec3(1., .96, .86) * night * (.62 - .30 * y / H) * (.75 + .25 * abs(N.x)); } // el Obelisco, con los reflectores de noche
        } else if (ground) {
          // ---------- planta baja: locales con vidriera, marquesina, cortinas metálicas y zócalo de piedra ----------
          float n = max(1., floor(L / 4.6 + .5)), bw = L / n, bi = floor(x / bw), id = bi + sd * 31.; float lx = (fract(x / bw) - .5) * bw;
          float hs = h11(id * 1.7), hc = h11(id * 9.1);
          vec3 st = mix(vCol * .82, vec3(.16, .155, .15), step(.55, h11(sd * 3.3)));       // piedra clara o granito negro
          st *= .85 + .25 * vn(vec2(x, y) * 14.) * fine; alb = st;
          float y1 = min(B - 1.35, 3.1); vec2 p = vec2(lx, y - .15 - y1 * .5); vec2 hw = vec2(bw * .5 - .28, y1 * .5);
          // hundido
          vec2 sp = p - vt.xy / vt.z * .28 * fine;
          float hole = bx(p, hw), glassM = bx(sp, hw);
          vec3 inn; 
          if (hs < .11) { inn = vec3(.38, .39, .40) * (.72 + .28 * sin(sp.y * 62.) * fine); gl = 0.; }                              // persiana metálica baja
          else {
            // interior del local: fondo iluminado, estantes y gente en sombra
            vec2 dp = p - vt.xy / vt.z * 2.6; float bk = smoothstep(-hw.y, hw.y, dp.y);
            vec3 lc = mix(vec3(1., .84, .62), vec3(.86, .95, 1.), step(.5, hc));
            // góndolas: productos de distinto tono en estantes, y arriba la luz del local
            vec2 gc = floor(vec2(dp.x * 3.6 + id * 7., dp.y * 2.3)); float gh = h21(gc), es = step(.13, fract(dp.y * 2.3)) * step(.10, fract(dp.x * 3.6 + id * 7.)), lej = smoothstep(.5, .06, PX);
            float shelf = mix(.62, .30 + .75 * gh * es, lej * step(dp.y, .75)); lc = mix(lc, lc * (.55 + .75 * vec3(h11(gh * 31.), h11(gh * 47.), h11(gh * 59.))), es * lej * step(dp.y, .75) * (hc > .55 ? .45 : .12));
            inn = vec3(.04) + lc * (.10 + .16 * bk) * shelf * (1. - night * .3);
            emi += hole * glassM * lc * shelf * (.14 + .55 * bk) * (.34 + night * .85) * step(.11, hs);
            gl = hole * glassM * .8; gcol = inn;
          }
          float fr = 1. - bx(sp, hw - .07); fr = max(fr, ln(abs(sp.x) - hw.x * .34, .035)); fr = max(fr, ln(sp.y - hw.y * .55, .03));
          inn = mix(inn, vec3(.09, .09, .10), fr); gl *= 1. - fr;
          alb = mix(alb, mix(vec3(.10), inn, glassM), hole); emi *= 1. - fr * hole;
          ao = mix(1., .72, hole * (1. - glassM));
          // marquesina de color sobre el local (los nombres reales van aparte, como carteles)
          float by = y1 + .15 + .12; vec2 q = vec2(lx, y - by - .42);
          float sg = bx(q, vec2(bw * .5 - .16, .42)) * step(.2, hs);
          vec3 sc = hc < .16 ? vec3(.55, .05, .05) : hc < .30 ? vec3(.04, .10, .30) : hc < .44 ? vec3(.55, .40, .05) : hc < .56 ? vec3(.05, .24, .12) : hc < .74 ? vec3(.62, .61, .58) : vec3(.05);
          alb = mix(alb, sc, sg); emi += sg * sc * night * 1.1;
          alb *= 1. - .35 * smoothstep(.30, 0., by - y) * step(y, by);                                                              // sombra bajo el cartel
          // moldura que separa la planta baja
          float m = smoothstep(B - .34, B - .30, y); alb = mix(alb, vTrim * (.86 + .1 * stain), m); alb *= 1. - .4 * smoothstep(.22, 0., B - .32 - y) * (1. - m);
        } else if (S == 2) {
          // ---------- muro cortina: paños de vidrio con marcos finos ----------
          float n = max(1., floor(L / 1.45)), bw = L / n; vec2 g = vec2(x / bw, (y - B) / fh), i = floor(g), f = fract(g);
          float fy = f.y * fh; vec2 p = vec2((f.x - .5) * bw, fy);
          float sp = clamp((1.0 - fy) / PX + .5, 0., 1.);                                                                             // antepecho opaco
          float fr = max(ln(abs(p.x) - bw * .5, .035), max(ln(fy, .05), ln(fy - 1.0, .03)));
          vec3 R = reflect(-V, normalize(N + (vec3(h21(i + sd), h21(i.yx + sd), h21(i + sd + 4.)) - .5) * .025));
          float fz = .28 + .72 * pow(1. - vt.z, 3.);
          vec3 m = mirror(R, sd) * mix(vec3(.55, .62, .68), vCol * 3., .5);
          alb = mix(vCol * .55, vec3(.10), 0.); gl = 1. - fr; refl = 0.; gcol = mix(vCol * .30, vCol * .55, sp);
          alb = mix(gcol, vec3(.12, .125, .13), fr);
          float on = step(h21(i * vec2(.5, 1.) + sd * 5.), .42) * night * (1. - sp);
          emi = m * fz * (1. - fr) * mix(1., .6, sp) * clamp(daylight + .15, 0., 1.) + vec3(.95, .92, .80) * on * (1. - fr) * .42;
          gl = 0.;
          if (y > H - top) { alb = vTrim * .5; emi = vec3(0.); }
        } else {
          // ---------- pisos con ventanas ----------
          float ub = H - top, nf = max(1., floor((ub - B) / fh + .35)), f0 = (ub - B) / nf;
          float n = max(1., floor((L - .6) / bay + .5)), bw = (L - .6) / n, xx = x - .3;
          float bi = floor(xx / bw), fi = floor((y - B) / f0), id = h21(vec2(bi + sd * 13., fi + sd * 7.)) * 97. + bi;
          float lx = (fract(xx / bw) - .5) * bw, ly = fract((y - B) / f0) * f0;
          bool valid = y >= B && y < ub && xx > 0. && xx < L - .6;
          vec2 hw; float sill; bool arch = false;
          if (S == 1) { hw = vec2(min(.62, bw * .3), 1.18); sill = .22; if (fi == nf - 2. && nf > 4.) arch = true; if (fi >= nf - 1.) { hw.y = .8; sill = .7; } }
          else if (S == 3) { hw = vec2(bw * .5 - .06, 1.18); sill = .1; }
          else if (S == 5) { hw = vec2(bw * .5 - .14, .72); sill = 1.05; }
          else { hw = vec2(min(.80, bw * .32), .76); sill = .92; }
          hw.y = min(hw.y, (f0 - sill - .32) * .5);
          int pt = 0; // 1: puerta · 2: portón del garaje
          if (casa) { hw.x = min(bw * .30, .85); if (street && fi < .5) { float db = floor(h11(sd * 3.7) * n), gb = floor(h11(sd * 9.9 + 2.) * n); if (bi == db) { pt = 1; hw = vec2(.46, 1.04); sill = .04; } else if (bi == gb && n > 2.5 && h11(sd * 5.5) < .6) { pt = 2; hw = vec2(min(1.35, bw * .46), 1.10); sill = .02; } } }
          if (pt == 0) hw.y = min(hw.y, max(.42, (f0 - sill - .25) * .5));
          vec2 p = vec2(lx, ly - sill - hw.y);
          // revoque y relieves del muro
          if (S == 1) { float j = ln(fract(y / .62) * .62 - .31, .012) * step(y, B + f0 * 2.) * fine; alb *= 1. - .30 * j;
            float pil = bx(vec2(abs(lx) - bw * .5, 0.), vec2(.24, 9.)) * step(B + f0, y); alb = mix(alb, vTrim * (.84 + .16 * stain), pil); alb *= 1. - .22 * ln(abs(abs(lx) - bw * .5) - .25, .03) * step(B + f0, y); }
          if (S == 0) { float lz = ln(abs(lx) - bw * .5, .03) * step(.6, h11(sd * 2.9)); alb *= 1. - .14 * lz; }
          if (S == 5) { alb = mix(alb, vCol * .52, bx(vec2(lx, ly - .52), vec2(bw * .5 - .14, .42))); float fin = bx(vec2(abs(lx) - bw * .5, 0.), vec2(.12, 9.)); alb = mix(alb, vTrim * .95, fin); }
          alb *= 1. - .10 * smoothstep(.16, .0, ly) * step(.5, h11(sd * 4.4)); // junta entre pisos
          // moldura alrededor de la ventana
          float mold = bx(p + vec2(0., -.02), hw + vec2(.17, .19)); if (S == 1) { alb = mix(alb, vTrim * (.86 + .14 * stain), mold); if (fi < nf - 2. && mod(fi, 2.) < .5) { float t = p.y - hw.y - .20; float ped = clamp((.42 - t - abs(p.x) * .42) / PX + .5, 0., 1.) * step(0., t) * step(abs(p.x), hw.x + .32); alb = mix(alb, vTrim, ped); alb *= 1. - .25 * ped * step(t, .07); } }
          else if (S == 0) alb = mix(alb, vTrim * (.9 + .1 * stain), bx(vec2(p.x, p.y + hw.y + .07), vec2(hw.x + .10, .06)));
          // sombra que chorrea debajo del antepecho
          alb *= 1. - .22 * bx(vec2(p.x, p.y + hw.y + .55), vec2(hw.x * .9, .42)) * vn(vec2(x * 7., y * .6)) * fine;
          float hole = valid ? bx(p, hw) : 0.;
          if (arch) hole *= clamp((hw.x - length(vec2(p.x, max(p.y - hw.y + hw.x, 0.)))) / PX + .5, 0., 1.);
          if (hole > 0.) {
            float dep = S == 3 ? 1.15 : S == 1 ? .30 : .20; vec2 q = p - vt.xy / vt.z * dep * fine;
            float in0 = S == 3 ? bx(vec2(0., q.y), hw) : bx(q, hw);
            // costado del hueco: claro del lado del sol, oscuro arriba
            vec3 jamb = vCol * (q.y > hw.y ? .30 : abs(q.x) > hw.x ? .52 : .78);
            // persiana de enrollar, a distinta altura en cada ventana
            float hp = h11(id * 1.31), shut = hp < .30 ? 0. : hp < .42 ? 1. : (hp - .42) * 1.25; if (S == 3) shut = hp < .7 ? 0. : hp - .5; if (S == 1) shut = hp < .55 ? 0. : hp < .68 ? 1. : .35;
            float ty = (hw.y - q.y) / (2. * hw.y);
            float ps = clamp((shut - ty) * 2. * hw.y / PX + .5, 0., 1.) * step(.01, shut);
            float pc = h11(sd * 6.1); vec3 slat = pc < .35 ? vec3(.52, .49, .42) : pc < .6 ? vec3(.34, .26, .17) : pc < .8 ? vec3(.60, .60, .58) : vec3(.20, .24, .20);
            slat *= .82 + .18 * sin(q.y * 125.) * fine + (h11(id) - .5) * .15;
            // vidrio: dos hojas con marco
            if (pt > 0) { ps = 1.; float wd = h11(sd * 12.1); vec3 w0 = wd < .45 ? vec3(.19, .115, .065) : wd < .7 ? vec3(.26, .17, .10) : wd < .85 ? vec3(.30, .31, .30) : vec3(.06, .13, .09); slat = w0 * (.80 + .30 * vn(vec2(q.x * 22., q.y * 1.5))); float pn = pt == 1 ? max(ln(abs(q.x) - .26, .02), ln(abs(q.y + .1) - .5, .02)) : ln(fract((q.y + 2.) / .37) * .37 - .185, .015); slat *= 1. - .45 * pn; }
            float fr = max(1. - bx(q, hw - .055), ln(q.x, .03)); if (S == 1) fr = max(fr, ln(q.y - hw.y * .42, .022)); if (S == 3) fr = max(1. - bx(vec2(0., q.y), hw - .05), ln(fract(q.x / 1.1) * 1.1 - .55, .025));
            vec3 fc = h11(sd * 8.3) < .55 ? vec3(.62, .60, .56) : vec3(.10, .09, .085);
            vec3 cur = mix(vec3(.05, .055, .06), vec3(.40, .38, .34) * (.7 + .3 * sin(q.x * 40. + id)), step(.45, h11(id * 4.7)) * .75);
            vec3 g = mix(cur, fc, fr); float gm = (1. - fr) * (1. - ps) * in0;
            float on = step(h11(id * 2.9 + 3.), .40) * night;
            alb = mix(alb, mix(jamb, mix(g, slat, ps), in0), hole);
            vec3 R = reflect(-V, normalize(N + (vec3(h11(id), h11(id + 1.), h11(id + 2.)) - .5) * .03));
            float fz = .10 + .90 * pow(1. - vt.z, 4.);
            emi += hole * gm * (mirror(R, sd) * fz * clamp(daylight + .1, 0., 1.) * (.4 + .6 * sh) + room(q / hw * .5, id, on) * .85);
            ao = mix(ao, .62 + .38 * smoothstep(hw.y, hw.y - .55, q.y), hole);
            sh = mix(sh, sh * step(dep * max(sunDir.y, 0.) / max(dot(sunDir, N), .05), hw.y - p.y + (S == 3 ? -.0 : .0)), hole * fine);
            // baranda de hierro francesa
            if (S == 1 && ly < sill + 1.0) { float rl = max(ln(ly - sill - .95, .03), ln(ly - sill - .12, .02)); float br = ln(fract(x / .14) * .14 - .07, .011) * step(ly, sill + .95); float ir = max(rl, br) * fine; alb = mix(alb, vec3(.03), ir); emi *= 1. - ir; }
          }
          if (y >= ub) { alb = vTrim * (.80 + .18 * stain); alb *= 1. - .25 * ln(y - ub - .06, .05); }
        }
        // ambiente más oscuro abajo de todo y en los rincones de la pared
        ao *= .72 + .28 * smoothstep(0., 9., y);
        ao *= 1. - .12 * smoothstep(1.1, 0., min(x, L - x));
        vec3 col = shade(alb, N, ao, vW, sh) + emi;
        if (gl > 0.) { vec3 R = reflect(-V, N); col += gl * mirror(R, sd) * (.06 + .94 * pow(1. - vt.z, 4.)) * clamp(daylight, 0., 1.); }
        gl_FragColor = vec4(foggy(col, vW), 1.);
        #include <colorspace_fragment>
      }`,
  });

  // ---------- suelo ---------- aK: 0 asfalto · 1 pintura blanca · 2 pintura amarilla · 3 hormigón (Metrobús) · 4 césped · 5 cordón · 6 ciclovía · 7 adoquín · 8 baldosas · 9 cantero
  const ground = mk({
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6,
    vertexShader: `${VTX} attribute float aK; varying vec3 vW, vN; flat varying float vK;
      void main(){ vK = aK; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= max(0., w.y - 49.) * 4e-5 * gl_Position.w; }`,
    fragmentShader: `${COMMON} varying vec3 vW, vN; flat varying float vK; uniform sampler2D hMap; uniform vec4 hBox;
      void main(){
        // donde alguien cavó, el suelo dibujado se abre y se ve el pozo
        vec2 hq = (floor(vW.xz) + .5 - hBox.xy) / hBox.zw; if (hq.x > 0. && hq.y > 0. && hq.x < 1. && hq.y < 1. && textureLod(hMap, hq, 0.).r > .5) discard;
        vec2 p = vW.xz; float d = length(cameraPosition - vW), fine = 1. - smoothstep(12., 45., d); int K = int(vK + .5); vec3 N = normalize(vN), a; float sp = 0.;
        float big = vn(p * .07) * .6 + vn(p * .31) * .4, gr = h21(floor(p * 34.)) * fine + .5 * (1. - fine);
        if (K == 0) { a = vec3(.085, .086, .090) * (.78 + big * .42 + (gr - .5) * .30);
          float pat = step(.80, vn(floor(p / 5.5) * 3.7 + 9.)) ; a = mix(a, a * .72, pat * .8);                                  // parches
          vec2 cq = p + vec2(vn(p * 2.3), vn(p * 2.3 + 9.)) * 1.1; float cr = abs(vn(cq * .23 + 40.) + (vn(p * 4.) - .5) * .05 - .5); a *= 1. - .28 * (1. - smoothstep(.0, .005, cr)) * fine;   // grietas
          a = mix(a, a * 1.18, smoothstep(.45, .75, vn(p * vec2(.9, .05)))*.35); sp = .025; }
        else if (K == 1) { a = vec3(.62, .62, .60) * (.78 + .30 * vn(p * 6.)); a = mix(vec3(.10), a, .30 + .70 * smoothstep(.18, .40, vn(p * 11.) * .7 + .3 * big)); }
        else if (K == 2) { a = vec3(.62, .40, .04) * (.75 + .35 * vn(p * 6.)); a = mix(vec3(.10), a, .35 + .65 * smoothstep(.18, .42, vn(p * 9. + 4.))); }
        else if (K == 3) { a = vec3(.27, .265, .25) * (.80 + big * .30 + (gr - .5) * .16); vec2 j = abs(fract(p / vec2(3.5, 5.)) - .5) * vec2(3.5, 5.); a *= 1. - .35 * step(min(j.x, j.y), .03) * fine; }
        else if (K == 4) { float g = vn(p * 9.) * .5 + vn(p * 27.) * .5; a = mix(vec3(.042, .066, .022), vec3(.115, .145, .055), g * (.6 + .6 * big)); a = mix(a, vec3(.17, .15, .08), smoothstep(.62, .85, big) * .5); }
        else if (K == 5) { a = vec3(.36, .355, .34) * (.8 + .3 * vn(p * 4.)); }
        else if (K == 6) { a = mix(vec3(.10), vec3(.13, .22, .19), .45 + .5 * vn(p * 5.)); }
        else if (K == 7) { vec2 q = p * 7.; q.x += step(.5, fract(q.y * .5)) * .5; vec2 c = floor(q), f = abs(fract(q) - .5); float j = smoothstep(.40, .47, max(f.x, f.y)); a = vec3(.25, .24, .235) * (.72 + .45 * h21(c)); a = mix(a, a * mix(1., .35, j), fine); }
        else if (K == 10) { vec2 q = p / .3, c = floor(q), f = abs(fract(q) - .5); a = vec3(.27, .10, .065) * (.80 + .35 * h21(c)); a *= mix(1., .62, step(.47, max(f.x, f.y)) * fine); }
        else if (K == 11) { float g = vn(p * 9.) * .5 + vn(p * 27.) * .5, t = smoothstep(.46, .70, vn(p * .11 + 3.) * .7 + vn(p * .43) * .3); a = mix(vec3(.050, .078, .024), vec3(.135, .155, .060), g * (.6 + .6 * big)); a = mix(a, vec3(.20, .135, .080) * (.75 + .4 * g), t); { vec2 lc = floor(p * 9.), lf = fract(p * 9.) - .5; float an = h21(lc) * 6.28; lf = mat2(cos(an), -sin(an), sin(an), cos(an)) * lf; a = mix(a, vec3(.20, .12, .055), step(.86, h21(lc + 3.)) * step(length(lf * vec2(1., 2.2)), .42) * step(.5, vn(p * .2 + 8.)) * .6 * fine); } }
        else if (K == 12) { float g = h21(floor(p * 13.)); a = mix(vec3(.17, .155, .14), vec3(.09, .075, .065), g * fine + .5 * (1. - fine)) * (.8 + .4 * big); }
        else if (K == 13) { a = vec3(.085, .062, .045) * (.7 + .6 * vn(p * 7.)); }
        else if (K == 9) { a = mix(vec3(.10, .065, .035), vec3(.17, .11, .06), vn(p * 13.)); }
        else { vec2 q = p / .4, c = floor(q), f = abs(fract(q) - .5); float j = step(.475, max(f.x, f.y)); a = vec3(.36, .355, .345) * (.80 + .16 * h21(c) + big * .16); a *= mix(1., .62, j * fine); }
        float sh = sunShadow(vW, N);
        // mojado con lluvia: oscuro y espejado
        a *= 1. - rain * .45; vec3 V = (cameraPosition - vW) / d;
        float ao = 1.; vec3 col = shade(a, N, ao, vW, sh);
        vec3 H = normalize(sunDir + V); col += vec3(1.3, 1.1, .8) * pow(max(dot(N, H), 0.), 60.) * sp * sh * daylight;
        float fz = pow(1. - max(V.y, 0.), 5.); col += mix(skyHorC, skyTopC, .2) * fz * (.12 + rain * .75) * daylight * (K == 4 ? .2 : 1.);
        gl_FragColor = vec4(foggy(col, vW), 1.);
        #include <colorspace_fragment>
      }`,
  }, { hMap: { value: null }, hBox: { value: new THREE.Vector4(0, 0, 1, 1) } });

  // ---------- piezas (molduras, balcones, postes, autos): color por vértice y luz propia ---------- aE: brillo de noche (x) y siempre (y)
  const PROP_V = `${VTX} attribute vec3 aCol; attribute vec2 aE; varying vec3 vW, vN, vC; varying vec2 vE;
      #ifdef USE_INSTANCING_COLOR
        #define ICOL 1
      #endif
      void main(){ vC = aCol;
      #ifdef ICOL
        vC = aCol.r > 1.5 ? instanceColor : aCol;
      #endif
        vE = aE; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
  const prop = mk({
    side: THREE.DoubleSide, vertexShader: PROP_V,
    fragmentShader: `${COMMON} varying vec3 vW, vN, vC; varying vec2 vE;
      void main(){ vec3 N = normalize(vN); if (dot(N, cameraPosition - vW) < 0.) N = -N; float hy = vW.y - 49.;
        vec3 a = vC * (N.y > .6 ? .82 + .28 * vn(vW.xz * .35) + .10 * vn(vW.xz * 1.9) : .90 + .16 * vn(vec2(vW.x + vW.z, vW.y) * 2.3));
        vec3 V = normalize(cameraPosition - vW); float sh = sunShadow(vW, N);
        vec3 c = shade(a, N, .8 + .2 * smoothstep(0., 3., hy), vW, sh);
        c += vec3(1.2, 1.05, .8) * pow(max(dot(N, normalize(sunDir + V)), 0.), 40.) * .22 * sh * daylight;
        c += vC * (vE.x * night + vE.y);
        gl_FragColor = vec4(foggy(c, vW), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mapped = (o) => mk({
    side: THREE.DoubleSide, vertexShader: `${VTX} varying vec2 vUv; varying vec3 vW, vN; void main(){ vUv = uv; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} uniform sampler2D tmap; uniform float hasMap, cut; uniform vec3 tint; varying vec2 vUv; varying vec3 vW, vN;
      void main(){ vec4 t = hasMap > .5 ? texture2D(tmap, vUv) : vec4(1.); if (t.a < cut) discard; vec3 N = normalize(vN); if (dot(N, cameraPosition - vW) < 0.) N = -N;
        vec3 a = mix(vec3(dot(t.rgb, vec3(.3, .6, .1))), t.rgb, .74) * tint * (.92 + .14 * vn(vec2(vW.x + vW.z, vW.y) * 1.7)); float hy = vW.y - 49.;
        gl_FragColor = vec4(foggy(shade(a, N, .78 + .22 * smoothstep(0., 5., hy), vW, sunShadow(vW, N)), vW), 1.);
        #include <colorspace_fragment>
      }`,
  }, { tmap: { value: o.map || null }, hasMap: { value: o.map ? 1 : 0 }, cut: { value: o.alphaTest || 0 }, tint: { value: o.map ? new THREE.Color(1, 1, 1) : o.color } });
  // carteles con texto (un atlas) y placas
  const text = (map) => mk({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    vertexShader: `${VTX} attribute float aG; varying vec2 vUv; varying vec3 vW, vN; varying float vG; void main(){ vUv = uv; vG = aG; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} uniform sampler2D tmap; varying vec2 vUv; varying vec3 vW, vN; varying float vG;
      void main(){ vec4 t = texture2D(tmap, vUv); if (t.a < .35) discard; vec3 N = normalize(vN); if (dot(N, cameraPosition - vW) < 0.) N = -N;
        vec3 c = shade(t.rgb, N, 1., vW, sunShadow(vW, N)) + t.rgb * vG * (.10 + night * 1.15);
        gl_FragColor = vec4(foggy(c, vW), 1.);
        #include <colorspace_fragment>
      }`,
  }, { tmap: { value: map } });
  // rejas de hierro: con transparencia suave, para que de lejos no titilen
  const rail = (map) => mk({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `${VTX} varying vec2 vUv; varying vec3 vW, vN; void main(){ vUv = uv; vec4 w = wpos(position); vW = w.xyz; vN = wnor(normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} uniform sampler2D tmap; varying vec2 vUv; varying vec3 vW, vN;
      void main(){ float t = texture2D(tmap, vUv).a; if (t < .02) discard; vec3 c = shade(vec3(.022), normalize(vN), 1., vW, 1.); gl_FragColor = vec4(foggy(c, vW), t);
        #include <colorspace_fragment>
      }`,
  }, { tmap: { value: map } });
  // pantallas LED: motivos abstractos que se mueven (los avisos reales cambian todas las semanas y son de cada marca)
  const led = mk({
    side: THREE.DoubleSide,
    vertexShader: `${VTX} attribute vec3 aCol; varying vec2 vUv; varying vec3 vW, vS; void main(){ vUv = uv; vS = aCol; vec4 w = wpos(position); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} varying vec2 vUv; varying vec3 vW, vS;
      vec3 pal(float t){ return .5 + .5 * cos(6.283 * (vec3(1., .9, .8) * t + vec3(.0, .12, .28))); }
      void main(){ vec2 p = vUv; float s = vS.x, asp = vS.y, T = time * .12 + s * 7.; float k = floor(T), f = fract(T);
        vec2 q = (p - .5) * vec2(asp, 1.); float r = h11(k + s * 13.);
        vec3 c0 = pal(r) * .55, c1 = pal(r + .22), c2 = pal(r + .5); vec3 c;
        float a = r * 6.28 + time * .1;
        float m = floor(h11(k * 1.7 + s * 5.) * 4.); c = mix(c0, c1, smoothstep(-.5, .5, q.x * cos(a) + q.y * sin(a)));
        if (m < 1.) { float st = fract((q.x + q.y) * 2.2 + time * .15); c = mix(c, c2, smoothstep(.48, .52, st)); }
        else if (m < 2.) { c = mix(c, c2, smoothstep(.25, .75, vn(q * 3.2 + vec2(time * .25, s * 9.)))); c = mix(c, vec3(.95), smoothstep(.62, .9, vn(q * 4. - time * .2 + 7.)) * .7); }
        else if (m < 3.) { c = mix(c0 * .35, c1, smoothstep(.9, .0, length((q - vec2(asp * .12, -.05)) * vec2(.8, 1.)))); c = mix(c, c2 * 1.2, smoothstep(.02, .0, abs(length(q - vec2(asp * .16, .02)) - .26) - .05)); }
        else { c = mix(c, c1 * 1.4, smoothstep(.5, .0, length(q - vec2(asp * .22, .05)))); c = mix(c, c2, smoothstep(.01, .0, abs(q.x + asp * .2) - asp * .12) * step(abs(q.y - .05), .22)); }
        for (int j = 0; j < 2; j++) c = mix(c, vec3(.95), smoothstep(.012, .0, abs(q.y + .24 + float(j) * .10) - (.032 - float(j) * .012)) * step(abs(q.x + asp * .08), asp * (.34 - float(j) * .10) * min(1., f * 4.)));
        c *= .35 + .65 * smoothstep(0., .05, f) * smoothstep(1., .95, f);
        vec2 g = abs(fract(p * vec2(asp, 1.) * 90.) - .5); float d = length(cameraPosition - vW); c *= 1. - .45 * step(.36, max(g.x, g.y)) * (1. - smoothstep(12., 30., d));
        c *= mix(1.05, 1.55, night) * vS.z;
        gl_FragColor = vec4(foggy(c, vW), 1.);
        #include <colorspace_fragment>
      }`,
  });
  // hojas: tarjetas con recorte, normales hacia afuera de la copa y algo de luz que atraviesa
  const leaf = (map) => mk({
    side: THREE.DoubleSide,
    vertexShader: `${VTX} uniform float time; varying vec2 vUv; varying vec3 vW, vN, vC; varying float vA; attribute float aA;
      void main(){ vUv = uv; vA = aA; vec4 w = wpos(position); vN = wnor(normal);
        float ph = w.x * .35 + w.z * .27; w.xz += vec2(sin(time * 1.3 + ph), cos(time * 1.1 + ph * 1.3)) * .07 * aA;
        vC = vec3(1.);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} uniform sampler2D tmap; varying vec2 vUv; varying vec3 vW, vN, vC; varying float vA;
      void main(){ vec4 t = texture2D(tmap, vUv); if (t.a < .42) discard; vec3 N = normalize(vN);
        vec3 a = vC * (.45 + t.r * .8); a = mix(vec3(dot(a, vec3(.3, .55, .15))), a, .72); float sh = mix(.35, 1., sunShadow(vW, N));
        vec3 c = shade(a, N, .45 + .55 * vA, vW, sh); vec3 V = normalize(cameraPosition - vW);
        c += a * vec3(1., 1.05, .5) * pow(max(dot(-V, sunDir), 0.), 3.) * .55 * daylight * sh;
        gl_FragColor = vec4(foggy(c, vW), 1.);
        #include <colorspace_fragment>
      }`,
  }, { tmap: { value: map } });
  return { base, facade, ground, prop, mapped, text, rail, led, leaf };
}

// ---------- posproceso: resplandor, curva de película y suavizado de bordes ----------
export function createPost(renderer) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const opt = { type: THREE.HalfFloatType, depthBuffer: false };
  let main = null, a = null, b = null, W = 0, H = 0, scale = 1, avg = 0, last = 0, hold = 0;
  // si la placa no llega, dibuja con menos puntos (hasta el 60 %) y vuelve a subir cuando sobra
  const adapt = () => { const n = performance.now(), dt = n - last; last = n; if (dt > 250 || dt < 1) return; avg = avg ? avg * 0.94 + dt * 0.06 : dt; if (n < hold) return; const s = avg > 34 ? Math.max(0.6, scale - 0.1) : avg < 19 ? Math.min(1, scale + 0.1) : scale; if (s !== scale) { scale = s; hold = n + 2500; } };
  const V = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const mk = (f, un) => new THREE.ShaderMaterial({ uniforms: un, vertexShader: V, fragmentShader: f, depthTest: false, depthWrite: false });
  const bright = mk(`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i / 2) - .5, float(i - (i / 2) * 2) - .5) * 2.; vec3 s = min(texture2D(t, u + o * px).rgb, vec3(6.)); float l = max(s.r, max(s.g, s.b)); c += s * smoothstep(th, th + .7, l); } gl_FragColor = vec4(c * .25, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 1 } });
  const blur = mk(`varying vec2 u; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t, u).rgb * .204; c += (texture2D(t, u + d * 1.41).rgb + texture2D(t, u - d * 1.41).rgb) * .304; c += (texture2D(t, u + d * 3.29).rgb + texture2D(t, u - d * 3.29).rgb) * .094; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
  const comp = mk(`varying vec2 u; uniform sampler2D t, g; uniform vec2 px; uniform float k, ex;
    float lu(vec3 c){ return dot(min(c, vec3(1.)), vec3(.299, .587, .114)); }
    // curva de película: comprime las luces fuertes sin lavar los tonos medios
    vec3 film(vec3 x){ x *= ex; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main(){
      vec3 m = texture2D(t, u).rgb; vec3 nw = texture2D(t, u + vec2(-1., -1.) * px).rgb, ne = texture2D(t, u + vec2(1., -1.) * px).rgb, sw = texture2D(t, u + vec2(-1., 1.) * px).rgb, se = texture2D(t, u + px).rgb;
      float lm = lu(m), a = lu(nw), b = lu(ne), c = lu(sw), d = lu(se), mn = min(lm, min(min(a, b), min(c, d))), mx = max(lm, max(max(a, b), max(c, d)));
      if (mx - mn > max(.04, mx * .14)) { // suavizado de bordes (FXAA corto)
        vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float r = max((a + b + c + d) * .03, .008), i = 1. / (min(abs(dir.x), abs(dir.y)) + r);
        dir = clamp(dir * i, -6., 6.) * px; vec3 A = .5 * (texture2D(t, u + dir * -.1667).rgb + texture2D(t, u + dir * .1667).rgb), B = A * .5 + .25 * (texture2D(t, u - dir * .5).rgb + texture2D(t, u + dir * .5).rgb);
        float lb = lu(B); m = lb < mn || lb > mx ? A : B; }
      vec3 col = m + texture2D(g, u).rgb * k; col = film(col);
      float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, 1.10);
      vec2 q = u - .5; col *= 1. - dot(q, q) * .22;
      gl_FragColor = vec4(col, 1.);
      #include <colorspace_fragment>
    }`, { t: { value: null }, g: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .5 }, ex: { value: 1 } });
  const size = new THREE.Vector2();
  function ensure() {
    adapt(); renderer.getDrawingBufferSize(size).multiplyScalar(scale).floor(); if (size.x === W && size.y === H && main) return;
    W = size.x; H = size.y; [main, a, b].forEach((r) => r?.dispose());
    main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
    a = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), opt); b = a.clone();
  }
  const pass = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(sc, cam); };
  return {
    render(scene, camera, night) {
      ensure(); const ac = renderer.autoClear; renderer.autoClear = true;
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      bright.uniforms.t.value = main.texture; bright.uniforms.px.value.set(1 / W, 1 / H); bright.uniforms.th.value = 1.0 - night * .35; pass(bright, a);
      for (let i = 0; i < 2; i++) { const s = 1 + i * 1.6; blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(s / a.width, 0); pass(blur, b); blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, s / a.height); pass(blur, a); }
      comp.uniforms.t.value = main.texture; comp.uniforms.g.value = a.texture; comp.uniforms.px.value.set(1 / W, 1 / H); comp.uniforms.k.value = .28 + night * .45; comp.uniforms.ex.value = .80 + night * .30;
      pass(comp, null); renderer.autoClear = ac;
    },
    dispose() { [main, a, b].forEach((r) => r?.dispose()); [bright, blur, comp].forEach((m) => m.dispose()); quad.geometry.dispose(); main = null; W = 0; },
  };
}
