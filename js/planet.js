/* planet.js - the planet, drawn. One renderer for the world page (restore.js) and the mini-map (worldmap.js).
 *
 * The surface is split into plates, one per battlefield (FE.MAPS). The plates form a chain: map 1 is one plate, map 2 the
 * plate next to it, and so on, so the land you take back spreads out from one place. A new FE.MAPS entry gets its own plate.
 *   a plate not yet restored  scorched basalt, split by cracks and chasms that glow like embers (also on the night side)
 *   a restored plate           the living surface, which comes to life with the elements (FE.restore.levels()):
 *                              earth gives soil and relief, water seas, fire melts the ice, air an atmosphere and clouds
 * When a plate is restored it heals over a few seconds, with a warm flash. The next battle has a gold seam.
 *
 * The surface lives in textures (TW x TH, latitude and longitude), made once in small chunks so the page does not stall.
 * A disc (disc(n)) knows, for each of its pixels, where on the texture it looks and how much light it gets; draw() then
 * only samples (bilinear, so edges stay smooth) and shades.
 * FE.planet: ready(), disc(n), draw(c, disc, x, y, r, o), plateAt(nx, ny), face(i), step(dt), restored(i), NP.
 * Load after config.js and before worldmap.js. */
FE.module(function (FE) {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

  const TW = 512, TH = 256, N = TW * TH, NP = FE.MAPS.length;
  const TILT = .38, LIGHT = (() => { const v = [-.55, -.45, .7], l = Math.hypot(...v); return v.map(x => x / l); })();
  const HALF = (() => { const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1], l = Math.hypot(...v); return v.map(x => x / l); })();   // half way between the light and the eye

  // ---------------------------------------------------------------- 3D value noise (no seam, no stretch on the sphere)
  const NOISE = (() => {
    const smooth = t => t * t * (3 - 2 * t);
    const h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
    const v = (x, y, z) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
      const l = (a, b, t) => a + (b - a) * t, c = (i, j, k) => h(xi + i, yi + j, zi + k);
      return l(l(l(c(0, 0, 0), c(1, 0, 0), xf), l(c(0, 1, 0), c(1, 1, 0), xf), yf), l(l(c(0, 0, 1), c(1, 0, 1), xf), l(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
    };
    return (x, y, z, oct) => { let s = 0, amp = 1, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += v(x * f + o * 17, y * f, z * f) * amp; n += amp; amp *= .5; f *= 2; } return s / n; };
  })();
  const ridge = (x, y, z, oct) => 1 - Math.abs(NOISE(x, y, z, oct) * 2 - 1);      // 1 along thin winding lines: cracks

  // ---------------------------------------------------------------- the plates: points spread over the sphere, then put in a chain
  const SEEDS = (() => {
    const pts = [], g = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < NP; i++) {
      const y = 1 - (i + .5) / NP * 2, rr = Math.sqrt(1 - y * y), th = i * g + (hs(i, 1) - .5) * .5;
      const p = [Math.cos(th) * rr, clamp(y + (hs(i, 2) - .5) * .12, -.98, .98), Math.sin(th) * rr], l = Math.hypot(...p);
      pts.push(p.map(v => v / l));
    }
    const out = [], left = pts.slice(), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let at = [Math.cos(.25), Math.sin(.25), 0];                         // the first plate: near the equator
    while (left.length) {
      let bi = 0; left.forEach((p, i) => { if (dot(p, at) > dot(left[bi], at)) bi = i; });
      at = left.splice(bi, 1)[0]; out.push(at);
    }
    return out;
  })();
  const SEEDX = SEEDS.map(p => ((Math.atan2(p[2], p[0]) / TAU * TW) % TW + TW) % TW);   // the texture column of each plate's middle
  const SEEDLAT = SEEDS.map(p => Math.asin(clamp(p[1], -1, 1)));                        // and its latitude

  // ---------------------------------------------------------------- the textures, made in chunks
  const HGT = new Float32Array(N), WET = new Float32Array(N), CLD = new Float32Array(N), BRD = new Float32Array(N);
  const REG = new Uint8Array(N), DEAD = new Uint8ClampedArray(N * 3), DEMI = new Float32Array(N);
  const GDEAD = new Uint8Array(N * 4), GFIELD = new Uint8Array(N * 4);           // for the GPU: the scorched ground without baked cracks; edge, cloud, height, wet
  const GWARP = new Float32Array(N * 4);                                         // for the GPU: how far each point is pushed before the nearest plate is found
  let made = 0;
  function makeRows(to) {
    for (; made < to; made++) {
      const y = made, lat = (y / (TH - 1) - .5) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat), pole = Math.abs(y / (TH - 1) * 2 - 1);
      for (let x = 0; x < TW; x++) {
        const lon = x / TW * TAU, px = cl * Math.cos(lon), py = sl, pz = cl * Math.sin(lon), i = y * TW + x;
        const h = NOISE(px * 2.2 + 10, py * 2.2 + 10, pz * 2.2 + 10, 5), m = NOISE(px * 2.8 + 40, py * 2.8 + 40, pz * 2.8 + 40, 3);
        HGT[i] = h; WET[i] = m;
        CLD[i] = NOISE(px * 3.5 + 70, py * 7 + 70, pz * 3.5 + 70, 4);                 // clouds are stretched along the winds
        // which plate: the nearest seed to a warped point, so the edges wander like real fault lines
        const wx = px + (NOISE(px * 2.6 + 100, py * 2.6, pz * 2.6, 3) - .5) * .42, wy = py + (NOISE(px * 2.6, py * 2.6 + 200, pz * 2.6, 3) - .5) * .42, wz = pz + (NOISE(px * 2.6, py * 2.6, pz * 2.6 + 300, 3) - .5) * .42;
        let d1 = -9, d2 = -9, k = 0;
        for (let s = 0; s < NP; s++) { const q = SEEDS[s], d = wx * q[0] + wy * q[1] + wz * q[2]; if (d > d1) { d2 = d1; d1 = d; k = s; } else if (d > d2) d2 = d; }
        REG[i] = k; BRD[i] = (d1 - d2) / Math.hypot(wx, wy, wz);                       // 0 on the edge between two plates
        GWARP[i * 4] = wx - px; GWARP[i * 4 + 1] = wy - py; GWARP[i * 4 + 2] = wz - pz;
        // the scorched surface: basalt, rusted ash in the lowlands, and cracks that glow
        const hi = clamp((h - .3) / .45, 0, 1), cr = ridge(px * 4.2 + 5, py * 4.2 + 5, pz * 4.2 + 5, 3), cf = ridge(px * 16 + 9, py * 16 + 9, pz * 16 + 9, 2);
        let c = mix([30, 26, 27], [96, 86, 80], Math.pow(hi, .8));
        c = mix(c, [86, 50, 36], clamp((m - .45) * 2.4, 0, 1) * (1 - hi) * .55);
        c = mix(c, [c[0] * 1.18, c[1] * 1.12, c[2] * 1.1], clamp(NOISE(px * 30, py * 30, pz * 30, 2) - .35, 0, .6));   // grit
        c = mix(c, [150, 148, 150], .5 * clamp((pole - .82 - (h - .5) * .2) / .025, 0, 1));                                  // dirty frost
        GDEAD[i * 4] = c[0]; GDEAD[i * 4 + 1] = c[1]; GDEAD[i * 4 + 2] = c[2]; GDEAD[i * 4 + 3] = 255;
        GFIELD[i * 4] = Math.min(255, BRD[i] * 8 * 255); GFIELD[i * 4 + 1] = CLD[i] * 255; GFIELD[i * 4 + 2] = h * 255; GFIELD[i * 4 + 3] = m * 255;
        const deep = Math.pow(clamp((cr - .955) / .045, 0, 1), 1.5), fine = clamp((cf - .955) / .045, 0, 1) * .5;
        c = mix(c, [14, 10, 10], Math.max(deep * .9, fine));
        DEAD[i * 3] = c[0]; DEAD[i * 3 + 1] = c[1]; DEAD[i * 3 + 2] = c[2];
        DEMI[i] = deep * (.15 + .4 * (1 - hi));                                          // the deep cracks glow, hottest in the lowlands
      }
    }
  }
  function grow() {                                                                      // ~24 rows a turn: a little each frame
    if (made >= TH) return;
    const t0 = performance.now();
    while (made < TH && performance.now() - t0 < 12) makeRows(Math.min(TH, made + 8));
    if (made < TH) setTimeout(grow, 0); else { liveSig = ''; dirty = true; }
  }
  setTimeout(grow, 60);
  const ready = () => made >= TH;

  // ---------------------------------------------------------------- the living surface (painted again when the elements change)
  const LIVE = new Uint8ClampedArray(N * 3), SEA = new Float32Array(N), GLIVE = new Uint8ClampedArray(N * 4);
  let liveSig = '';
  function paintLive(L) {
    const sig = ['fire', 'water', 'earth', 'air'].map(k => L[k].toFixed(3)).join(); if (sig === liveSig) return false; liveSig = sig;
    const { fire: f, water: w, earth: e } = L, sea = .28 + .26 * w, ice = .5 + .42 * f, green = Math.sqrt(e * w);
    const dryLand = [92, 88, 84], richLow = [118, 84, 52], richHigh = [150, 128, 104], forest = [38, 92, 50], deepSea = [14, 44, 104], murky = [60, 58, 54], shallow = [40, 150, 170];
    for (let y = 0; y < TH; y++) {
      const lat = Math.abs(y / (TH - 1) * 2 - 1);
      for (let x = 0; x < TW; x++) {
        const i = y * TW + x, h = HGT[i], m = WET[i];
        // land, then the sea over it with a soft coast (a hard edge would show the texture's steps)
        const hi = clamp((h - sea) / .35, 0, 1);
        let c = mix(dryLand, mix(richLow, richHigh, hi), clamp(e * 1.2, 0, 1));    // earth: rich soil and stone
        c = mix(c, [c[0] * (.7 + .6 * hi), c[1] * (.7 + .6 * hi), c[2] * (.7 + .6 * hi)], .3 + .5 * e);   // relief
        const fr = clamp((m - (.5 - .25 * green)) * 4, 0, 1) * clamp(green * 1.4, 0, 1) * clamp((.7 - hi) * 8, 0, 1);
        if (fr > 0) c = mix(c, forest, fr);                                                 // forests
        if (hi > .55 && f > .2 && e > .2) c = mix(c, [176, 96, 60], .25 * Math.min(f, e) * clamp((hi - .55) * 10, 0, 1));   // warm highlands
        if (w < .05 && hi < .2) { const crack = Math.abs(Math.sin(x * .68 + y * .98) * Math.sin(y * .53 - x * .3)); if (crack < .08) c = mix(c, [40, 36, 34], .6 * (1 - crack / .08)); }   // dry cracked basins
        let s = 0;
        const wet = w > .02 ? clamp((sea - h) / .012 + .5, 0, 1) : 0;
        if (wet > 0) {                                                                      // the sea: murky puddles at first, then deep blue; bright by the coast with fire
          const d = clamp((sea - h) / .2, 0, 1);
          let sc = mix(mix(murky, deepSea, clamp(w * 1.3, 0, 1)), [8, 26, 72], d * w);
          if (d < .25) sc = mix(sc, shallow, (1 - d / .25) * .5 * w * (.4 + .6 * f));
          c = mix(c, sc, wet);
          s = clamp(w * 1.4, 0, 1) * clamp(d * 8, 0, 1) * wet;
        }
        const ic = clamp((lat - ice - (h - .5) * .2) / .02, 0, 1);                       // ice caps (fire melts them back)
        if (ic > 0) { c = mix(c, [232, 238, 246], .9 * ic); s *= 1 - ic; }
        LIVE[i * 3] = c[0]; LIVE[i * 3 + 1] = c[1]; LIVE[i * 3 + 2] = c[2]; SEA[i] = s;
        GLIVE[i * 4] = c[0]; GLIVE[i * 4 + 1] = c[1]; GLIVE[i * 4 + 2] = c[2]; GLIVE[i * 4 + 3] = s * 255;
      }
    }
    liveNew = true;
    return true;
  }
  let liveNew = true;                                                            // the GPU copy of the living surface must be sent again

  // ---------------------------------------------------------------- the plates as they are now: broken, healing, restored
  const ANIM = new Float32Array(NP).fill(-1), FLASH = new Float32Array(NP);
  const TEX = new Uint8ClampedArray(N * 3), AUX = new Float32Array(N * 2);       // AUX: ember glow, sea shine
  let dirty = true;
  const restored = i => !!(FE.state.cleared && FE.state.cleared[FE.MAPS[i].id]);
  function step(dt) {                                                            // plates heal over about three seconds
    for (let i = 0; i < NP; i++) {
      const t = restored(i) ? 1 : 0;
      if (ANIM[i] < 0) { ANIM[i] = t; dirty = true; continue; }
      if (ANIM[i] !== t) {
        ANIM[i] += (t - ANIM[i]) * Math.min(1, dt * 1.3) + Math.sign(t - ANIM[i]) * dt * .05;
        if (Math.abs(t - ANIM[i]) < .004 || (t - ANIM[i]) * Math.sign(t - .5) < 0) ANIM[i] = t;
        dirty = true;
      }
      FLASH[i] = ANIM[i] > 0 && ANIM[i] < 1 ? Math.sin(ANIM[i] * Math.PI) : 0;
    }
  }
  function compose() {
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, ANIM[REG[i]]), b = BRD[i], o = i * 3;
      const ls = .82 + .18 * clamp(b / .01, 0, 1);                               // a restored plate keeps a faint healed seam
      const ds = .3 + .7 * clamp(b / .035, 0, 1);                                // a broken one is cut off by a dark chasm
      TEX[o] = lerp(DEAD[o] * ds, LIVE[o] * ls, a); TEX[o + 1] = lerp(DEAD[o + 1] * ds, LIVE[o + 1] * ls, a); TEX[o + 2] = lerp(DEAD[o + 2] * ds, LIVE[o + 2] * ls, a);
      AUX[i * 2] = (1 - a) * DEMI[i];                                             // (the glowing seams are drawn per pixel, in draw())
      AUX[i * 2 + 1] = SEA[i] * a;
    }
    dirty = false;
  }

  // ---------------------------------------------------------------- the disc: worked out once per size
  // per pixel: [index, row, column, light, edge alpha, rim, shine]
  const disc = n => ({ n });                                                     // (the CPU renderer adds its tables the first time it needs them)
  function cpuDisc(n) {
    const cv = document.createElement('canvas'); cv.width = cv.height = n;
    const cx = cv.getContext('2d'), img = cx.createImageData(n, n), pix = [];
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const nx = (px + .5) / n * 2 - 1, ny = (py + .5) / n * 2 - 1, r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;
      const nz = Math.sqrt(1 - r2), y2 = ny * ct - nz * st, z2 = ny * st + nz * ct;
      const lat = Math.asin(clamp(-y2, -1, 1)), lon = Math.atan2(nx, z2);
      const ndl = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      const light = clamp(ndl, 0, 1), soft = clamp((ndl + .12) / 1.12, 0, 1);  // a soft edge where day turns to night
      const shine = Math.pow(clamp(nx * HALF[0] + ny * HALF[1] + nz * HALF[2], 0, 1), 60);
      pix.push(py * n + px, (lat / Math.PI + .5) * (TH - 1), (lon / TAU + .5) * TW, .03 + .97 * Math.pow(light, .85) * .9 + .1 * soft * soft,
        clamp((1 - Math.sqrt(r2)) * n * .5, 0, 1), Math.pow(1 - nz, 2.2), shine);
    }
    return { cv, cx, img, pix: Float32Array.from(pix) };
  }

  // ---------------------------------------------------------------- where the pointer is
  // nx, ny: the point on the disc, -1 .. 1. The plate under it, or -1 off the planet.
  let rot = 0, tilt = TILT;                                                      // tilt: the latitude at the middle of the disc
  function plateAt(nx, ny) {
    if (!ready()) return -1;
    const r2 = nx * nx + ny * ny; if (r2 > 1) return -1;
    const tl = glFail ? TILT : tilt, ct = Math.cos(tl), st = Math.sin(tl), nz = Math.sqrt(1 - r2), y2 = ny * ct - nz * st, z2 = ny * st + nz * ct;
    const row = Math.round((Math.asin(clamp(-y2, -1, 1)) / Math.PI + .5) * (TH - 1)), u = ((Math.floor((Math.atan2(nx, z2) / TAU + .5) * TW + rot) % TW) + TW) % TW;
    return REG[row * TW + u];
  }
  // the planet turns slowly; face(i) turns plate i to the front (face(-1): turn freely again)
  let focus = -1;
  const face = i => { focus = i; };
  function turn(dt) {
    const tt = focus >= 0 && !glFail ? clamp(SEEDLAT[focus], -1.1, 1.1) : TILT;       // the GPU can also tip the planet (the CPU tables are made for one tilt)
    tilt += (tt - tilt) * Math.min(1, dt * 7);
    if (focus < 0) { rot = (rot + dt * 4.2) % TW; return; }
    let d = (SEEDX[focus] - TW / 2) - rot; d = ((d % TW) + TW * 1.5) % TW - TW / 2;  // the short way round
    rot = ((rot + d * Math.min(1, dt * 7)) % TW + TW) % TW;
  }

  // ---------------------------------------------------------------- one picture of the planet, on the CPU (when there is no WebGL 2)
  function drawCPU(c, Dn, x, y, r, o) {
    const D = Dn.cpu || (Dn.cpu = cpuDisc(Math.min(Dn.n, 520)));                // (at most 520 pixels across: the CPU is slower)
    if (dirty) compose();
    const d = D.img.data, P = D.pix, L = o.L, T = o.T || 0, sun = o.lit ? 1.12 : 1;
    const cl = clamp(L.air * .8 + L.water * .5 - .25, 0, .9), cr = rot * 1.25, cth = .62 - cl * .3, rimA = .22 + .78 * L.air;
    const hl = o.hl == null ? -1 : o.hl, nx = o.next == null ? -1 : o.next, gold = .55 + .45 * Math.sin(T * 3), breathe = .84 + .16 * Math.sin(T * 1.6);   // the embers breathe
    for (let j = 0; j < P.length; j += 7) {
      const p = P[j], fr = P[j + 1], fu = P[j + 2] + rot, sh = P[j + 3] * sun;
      // bilinear sample of the composed surface
      const r0 = fr | 0, r1 = r0 + 1 < TH ? r0 + 1 : r0, ty = fr - r0;
      const uf = Math.floor(fu), tx = fu - uf, u0 = ((uf % TW) + TW) % TW, u1 = u0 + 1 === TW ? 0 : u0 + 1;
      const a = r0 * TW + u0, b = r0 * TW + u1, e = r1 * TW + u0, f = r1 * TW + u1;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      let R = TEX[a * 3] * w00 + TEX[b * 3] * w10 + TEX[e * 3] * w01 + TEX[f * 3] * w11;
      let G = TEX[a * 3 + 1] * w00 + TEX[b * 3 + 1] * w10 + TEX[e * 3 + 1] * w01 + TEX[f * 3 + 1] * w11;
      let B = TEX[a * 3 + 2] * w00 + TEX[b * 3 + 2] * w10 + TEX[e * 3 + 2] * w01 + TEX[f * 3 + 2] * w11;
      const emi = AUX[a * 2] * w00 + AUX[b * 2] * w10 + AUX[e * 2] * w01 + AUX[f * 2] * w11;
      const spc = AUX[a * 2 + 1] * w00 + AUX[b * 2 + 1] * w10 + AUX[e * 2 + 1] * w01 + AUX[f * 2 + 1] * w11;
      if (cl > 0) {                                                                  // clouds drift a little faster than the ground
        const cu = ((Math.floor(P[j + 2] + cr) % TW) + TW) % TW, cv = CLD[r0 * TW + cu], ca = clamp((cv - cth) * 4, 0, 1) * cl;
        R = lerp(R, 240, ca); G = lerp(G, 244, ca); B = lerp(B, 250, ca);
      }
      R *= sh; G *= sh; B *= sh;
      const ra = REG[a], rb = REG[b], re = REG[e], rf = REG[f];
      const fl = FLASH[ra] * w00 + FLASH[rb] * w10 + FLASH[re] * w01 + FLASH[rf] * w11;
      const bd = BRD[a] * w00 + BRD[b] * w10 + BRD[e] * w01 + BRD[f] * w11;            // smooth distance to the nearest plate edge
      const broken = (1 - ANIM[ra]) * w00 + (1 - ANIM[rb]) * w10 + (1 - ANIM[re]) * w01 + (1 - ANIM[rf]) * w11;
      const seam = broken > 0 ? broken * (.62 * Math.pow(1 - clamp(bd / .013, 0, 1), 2) + .22 * Math.pow(1 - clamp(bd / .04, 0, 1), 3)) : 0;
      const glow = (emi + seam) * breathe;
      R += glow * 255; G += glow * 92; B += glow * 30;
      if (spc > 0) { const s = spc * P[j + 6] * 230 * sun; R += s; G += s; B += s * .95; }
      if (fl > 0) { R += fl * 120; G += fl * 100; B += fl * 60; }
      if (hl >= 0 || nx >= 0) {                                                       // the plate you point at, the next battle: a smooth line along its edge
        if (ra === hl || rb === hl || re === hl || rf === hl || ra === nx || rb === nx || re === nx || rf === nx) {
          const line = Math.pow(1 - clamp(bd / .016, 0, 1), 1.8);
          const mh = (ra === hl) * w00 + (rb === hl) * w10 + (re === hl) * w01 + (rf === hl) * w11;
          const mn = (ra === nx) * w00 + (rb === nx) * w10 + (re === nx) * w01 + (rf === nx) * w11;
          if (mh > 0) { R = R * (1 + .18 * mh) + mh * line * 170; G = G * (1 + .2 * mh) + mh * line * 190; B = B * (1 + .26 * mh) + mh * line * 225; }
          if (mn > 0) { const k = mn * line * gold; R += k * 255; G += k * 196; B += k * 86; }
        }
      }
      const rim = P[j + 5] * rimA;                                                   // the air glows at the edge
      const o4 = p * 4;
      d[o4] = R + rim * 70; d[o4 + 1] = G + rim * 120; d[o4 + 2] = B + rim * 210; d[o4 + 3] = 255 * P[j + 4];
    }
    D.cx.putImageData(D.img, 0, 0);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(D.cv, x - r, y - r, r * 2, r * 2);
    return true;
  }

  // ---------------------------------------------------------------- the GPU renderer (WebGL 2)
  // The same planet as drawCPU, but every screen pixel is worked out on the graphics card: the cracks, the fine grit and the
  // edges of the plates are made per pixel, so they stay sharp at any size. The big smooth fields (height, cloud, the plates)
  // still come from the textures made above. If WebGL 2 is missing, draw() uses drawCPU.
  const MAXP = 64;
  const VS = `#version 300 es
in vec2 aPos; out vec2 vP;
void main() { vP = vec2(aPos.x, -aPos.y); gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; out vec4 oc;
uniform sampler2D uLive, uDead, uField, uWarp;
uniform vec3 uSeeds[${MAXP}]; uniform int uNP;
uniform float uRot, uT, uCl, uCth, uRimA, uSun, uGold, uBreathe, uPx, uDetail;
uniform int uHl, uNext;
uniform float uAnim[${MAXP}], uFlash[${MAXP}];
uniform vec3 uLight, uHalf;
const float TW = ${TW}.0, TH = ${TH}.0, PI = 3.14159265, TAU = 6.2831853;
uniform float uTilt;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int oct) { float s = 0.0, a = 1.0, n = 0.0; for (int o = 0; o < 5; o++) { if (o >= oct) break; s += vnoise(p) * a; n += a; a *= 0.5; p = p * 2.03 + 17.0; } return s / n; }
float ridge(vec3 p, int oct) { return 1.0 - abs(fbm(p, oct) * 2.0 - 1.0); }
float line(float v, float lo) { float w = fwidth(v) * 1.2; return smoothstep(lo - w, 1.0, v); }     // a thin bright line, smooth at any size
void main() {
  float r2 = dot(vP, vP);
  if (r2 > 1.0) { oc = vec4(0.0); return; }
  float nz = sqrt(1.0 - r2), ct = cos(uTilt), st = sin(uTilt);
  float y2 = vP.y * ct - nz * st, z2 = vP.y * st + nz * ct;
  float lat = asin(clamp(-y2, -1.0, 1.0)), lon = atan(vP.x, z2);
  float fr = (lat / PI + 0.5) * (TH - 1.0), fu = (lon / TAU + 0.5) * TW + uRot;
  vec2 uv = vec2((fu + 0.5) / TW, (fr + 0.5) / TH);
  // the point on the planet itself (it turns with the ground), for the fine detail
  float lonT = fu / TW * TAU;
  vec3 P = vec3(cos(lat) * cos(lonT), sin(lat), cos(lat) * sin(lonT));
  // which plate: the nearest plate middle to this point, pushed by the smooth warp field (worked out per pixel, so the
  // edges are exact at any size). k1 is this pixel's plate, k2 the plate across the nearest edge.
  vec3 q = normalize(P + texture(uWarp, uv).xyz);
  float d1 = -9.0, d2 = -9.0; int k1 = 0, k2 = 0;
  for (int s = 0; s < ${MAXP}; s++) {
    if (s >= uNP) break;
    float d = dot(q, uSeeds[s]);
    if (d > d1) { d2 = d1; k2 = k1; d1 = d; k1 = s; } else if (d > d2) { d2 = d; k2 = s; }
  }
  float bd = d1 - d2, kin = clamp(bd / max(fwidth(bd) * 1.5, 1e-5) * 0.5 + 0.5, 0.0, 1.0);   // 1 inside, 0.5 on the edge: smooth edges
  float heal = mix(uAnim[k2], uAnim[k1], kin), flash = mix(uFlash[k2], uFlash[k1], kin);
  vec4 fld = texture(uField, uv);
  float h = fld.b, hi = clamp((h - 0.3) / 0.45, 0.0, 1.0);
  // the scorched ground: grit, cracks that glow in the lowlands, chasms along the plate edges
  vec3 dead = texture(uDead, uv).rgb;
  float grit = fbm(P * 70.0, 2), cr = ridge(P * 4.2 + 5.0, 4), cf = ridge(P * 16.0 + 9.0, 3), cx = ridge(P * 44.0 + 3.0, 2);
  dead *= 0.82 + 0.36 * grit;
  float crazed = smoothstep(0.5, 0.75, fbm(P * 3.0 + 40.0, 2));                  // only some ground is crazed with hair cracks
  float deep = pow(line(cr, 0.955), 1.4), fine = line(cf, 0.95) * 0.5 * uDetail, hair = line(cx, 0.95) * 0.22 * crazed * uDetail;   // (a small planet shows only the big cracks)
  dead = mix(dead, vec3(0.05, 0.04, 0.04), max(deep * 0.9, max(fine, hair)));
  dead *= 0.3 + 0.7 * clamp(bd / 0.035, 0.0, 1.0);
  // the living ground, with fine relief so it does not look painted
  vec4 lv = texture(uLive, uv);
  vec3 live = lv.rgb * (0.86 + 0.28 * fbm(P * 48.0, 3)) * (0.82 + 0.18 * clamp(bd / 0.01, 0.0, 1.0));
  vec3 c = mix(dead, live, heal);
  // clouds, a little faster than the ground, with wisps
  if (uCl > 0.0) {
    float fuC = fu + uRot * 0.25, lonC = fuC / TW * TAU;
    vec3 PC = vec3(cos(lat) * cos(lonC), sin(lat) * 2.0, cos(lat) * sin(lonC));
    float cv = texture(uField, vec2((fuC + 0.5) / TW, uv.y)).g + (fbm(PC * 9.0, 3) - 0.5) * 0.18;
    float ca = clamp((cv - uCth) * 4.0, 0.0, 1.0) * uCl;
    c = mix(c, vec3(0.94, 0.955, 0.98), ca);
  }
  // light: the sun up and to the left, a soft edge where day turns to night
  vec3 n = vec3(vP.x, vP.y, nz);
  float ndl = dot(n, uLight), light = clamp(ndl, 0.0, 1.0), soft = clamp((ndl + 0.12) / 1.12, 0.0, 1.0);
  float sh = (0.03 + 0.97 * pow(light, 0.85) * 0.9 + 0.1 * soft * soft) * uSun;
  c *= sh;
  // the glow of the broken ground: cracks and the seams between plates (it shows on the night side too)
  float broken = 1.0 - heal;
  float seam = 0.62 * pow(1.0 - clamp(bd / 0.013, 0.0, 1.0), 2.0) + 0.22 * pow(1.0 - clamp(bd / 0.04, 0.0, 1.0), 3.0);
  float emi = broken * (deep * (0.18 + 0.45 * (1.0 - hi)) + fine * 0.12 + seam) * uBreathe;
  c += emi * vec3(1.0, 0.36, 0.12);
  c += lv.a * heal * pow(clamp(dot(n, uHalf), 0.0, 1.0), 60.0) * 0.9 * uSun;      // the sun on the sea
  c += flash * vec3(0.47, 0.39, 0.24);
  // the plate under the pointer, and the next battle: a line along the edge
  float edge = pow(1.0 - clamp(bd / 0.016, 0.0, 1.0), 1.8);
  float mh = (k1 == uHl ? kin : 0.0) + (k2 == uHl ? 1.0 - kin : 0.0);
  float mn = (k1 == uNext ? kin : 0.0) + (k2 == uNext ? 1.0 - kin : 0.0);
  c = c * (1.0 + vec3(0.08, 0.1, 0.14) * mh) + mh * edge * vec3(0.67, 0.75, 0.88);
  c += mn * edge * uGold * vec3(1.0, 0.77, 0.34);
  c += pow(1.0 - nz, 2.2) * uRimA * vec3(0.27, 0.47, 0.82);                          // the air glows at the edge
  float a = clamp((1.0 - sqrt(r2)) * uPx, 0.0, 1.0);
  oc = vec4(c * a, a);
}`;
  let gl = null, glc = null, glFail = /[?&]cpu\b/.test(location.search),   // game.html?cpu: test the CPU renderer
     prog = null, U = {}, TX = {}, glLiveSent = false;
  const animBuf = new Float32Array(MAXP), flashBuf = new Float32Array(MAXP);
  function glInit() {
    try {
      glc = document.createElement('canvas');
      gl = glc.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, preserveDrawingBuffer: false });
      if (!gl || NP > MAXP) throw new Error('no webgl2');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const ap = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
      ['uLive', 'uDead', 'uField', 'uWarp', 'uSeeds', 'uNP', 'uTilt', 'uRot', 'uT', 'uCl', 'uCth', 'uRimA', 'uSun', 'uHl', 'uNext', 'uGold', 'uBreathe', 'uPx', 'uDetail', 'uLight', 'uHalf', 'uAnim', 'uFlash']
        .forEach(k => { U[k] = gl.getUniformLocation(prog, k); });
      const mk = (unit, name, data, fmt, nearest) => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        if (fmt === 'f') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TW, TH, 0, gl.RGBA, gl.FLOAT, data);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
        gl.uniform1i(U[name], unit); TX[name] = t;
      };
      mk(0, 'uLive', GLIVE); mk(1, 'uDead', GDEAD); mk(2, 'uField', GFIELD); mk(3, 'uWarp', GWARP, 'f');
      gl.uniform3fv(U.uSeeds, new Float32Array(SEEDS.flat())); gl.uniform1i(U.uNP, NP);
      gl.uniform3fv(U.uLight, LIGHT); gl.uniform3fv(U.uHalf, HALF);
      glLiveSent = true; liveNew = false;
      return true;
    } catch (e) { glFail = true; gl = null; console.warn('planet.js: no WebGL 2, the planet is drawn on the CPU.', e); return false; }
  }
  function drawGL(c, n, x, y, r, o) {
    if (!gl && !glInit()) return false;
    if (gl.isContextLost()) return false;
    if (glc.width !== n) { glc.width = glc.height = n; }
    gl.viewport(0, 0, n, n);
    if (liveNew) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, TX.uLive); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, TH, gl.RGBA, gl.UNSIGNED_BYTE, GLIVE); liveNew = false; }
    const L = o.L, T = o.T || 0, cl = clamp(L.air * .8 + L.water * .5 - .25, 0, .9);
    for (let i = 0; i < NP; i++) { animBuf[i] = Math.max(0, ANIM[i]); flashBuf[i] = FLASH[i]; }
    gl.uniform1fv(U.uAnim, animBuf); gl.uniform1fv(U.uFlash, flashBuf);
    gl.uniform1f(U.uTilt, tilt); gl.uniform1f(U.uRot, rot); gl.uniform1f(U.uT, T); gl.uniform1f(U.uCl, cl); gl.uniform1f(U.uCth, .62 - cl * .3);
    gl.uniform1f(U.uRimA, .22 + .78 * L.air); gl.uniform1f(U.uSun, o.lit ? 1.12 : 1);
    gl.uniform1i(U.uHl, o.hl == null ? -1 : o.hl); gl.uniform1i(U.uNext, o.next == null ? -1 : o.next);
    gl.uniform1f(U.uGold, .55 + .45 * Math.sin(T * 3)); gl.uniform1f(U.uBreathe, .84 + .16 * Math.sin(T * 1.6)); gl.uniform1f(U.uPx, n / 2); gl.uniform1f(U.uDetail, clamp((n - 160) / 500, 0, 1));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    c.drawImage(glc, x - r, y - r, r * 2, r * 2);
    return true;
  }

  // ---------------------------------------------------------------- one picture of the planet
  // D: a disc (disc(n): n pixels across). o: { L (levels), T (seconds), hl (plate to light up, or -1), next (the next battle's
  // plate, or -1), lit (a warm sun) }. Returns false while the textures are still being made.
  function draw(c, D, x, y, r, o) {
    if (!ready()) return false;
    if (paintLive(o.L)) dirty = true;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (!glFail && drawGL(c, D.n, x, y, r, o)) return true;
    return drawCPU(c, D, x, y, r, o);
  }

  FE.planet = { ready, disc, draw, plateAt, face, step(dt) { step(dt); turn(dt); }, restored, NP, get rot() { return rot; } };
});
