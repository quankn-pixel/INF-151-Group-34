/* planet.js - the planet, drawn. One renderer for the world page (restore.js) and the mini-map (worldmap.js).
 *
 * The planet starts scorched: basalt split by cracks that glow like embers (also on the night side). As the world is restored
 * (FE.restore.total(): restoration tiers 1 and 2) life spreads over it in patches, with a soft green front, and the
 * cracks cool; a new tier sends a pulse of light round it (pulse()). It heals toward the living surface, which comes to life with the elements (FE.restore.levels()): earth gives
 * soil and relief, water seas, fire melts the ice, air an atmosphere and clouds.
 *
 * Every battle has a place on the planet, with a dotted route from each to the next, as far as the next battle (markers,
 * drawn over the planet by drawMarkers). The places come from the planet's own heights: Desolate Seas lies in the deepest
 * basin (a sea, once water comes back), The Shoreline on its edge, Extinct Caldera in a crater on the highest peak, the
 * mountains and the canyon of The Mountain Pass up to the Temple on another high range. The Core is the heart of the planet.
 * The player can drag the planet round; pointing at a battle in the list turns it to the front.
 *
 * The surface lives in textures (TW x TH, latitude and longitude), made once in small chunks so the page does not stall.
 * FE.planet: ready(), disc(n), draw(c, disc, x, y, r, o), drawMarkers(c, x, y, r, o), markerAt(px, py, x, y, r), face(i),
 * drag(dx, dy, r), step(dt, still, speed), pulse(), pulseV, heal, NP. Load after config.js and before worldmap.js. */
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

  // ---------------------------------------------------------------- the textures, made in chunks
  const HGT = new Float32Array(N), WET = new Float32Array(N), CLD = new Float32Array(N), HN = new Float32Array(N);   // HN: when each place heals (0 first .. 1 last)
  const DEAD = new Uint8ClampedArray(N * 3), DEMI = new Float32Array(N);
  const GDEAD = new Uint8Array(N * 4), GFIELD = new Uint8Array(N * 4);           // for the GPU: the scorched ground without baked cracks; edge, cloud, height, wet
  let made = 0;
  function makeRows(to) {
    for (; made < to; made++) {
      const y = made, lat = (y / (TH - 1) - .5) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat), pole = Math.abs(y / (TH - 1) * 2 - 1);
      for (let x = 0; x < TW; x++) {
        const lon = x / TW * TAU, px = cl * Math.cos(lon), py = sl, pz = cl * Math.sin(lon), i = y * TW + x;
        const h = NOISE(px * 2.2 + 10, py * 2.2 + 10, pz * 2.2 + 10, 5), m = NOISE(px * 2.8 + 40, py * 2.8 + 40, pz * 2.8 + 40, 3);
        HGT[i] = h; WET[i] = m;
        CLD[i] = NOISE(px * 3.5 + 70, py * 7 + 70, pz * 3.5 + 70, 4);                 // clouds are stretched along the winds
        HN[i] = clamp((NOISE(px * 1.7 + 90, py * 1.7 + 90, pz * 1.7 + 90, 4) - .3) / .4 * .8 + (h - .3) * .4, 0, 1);   // big patches; the lowlands a little first
        // the scorched surface: basalt, rusted ash in the lowlands, and cracks that glow
        const hi = clamp((h - .3) / .45, 0, 1), cr = ridge(px * 4.2 + 5, py * 4.2 + 5, pz * 4.2 + 5, 3), cf = ridge(px * 16 + 9, py * 16 + 9, pz * 16 + 9, 2);
        let c = mix([30, 26, 27], [96, 86, 80], Math.pow(hi, .8));
        c = mix(c, [86, 50, 36], clamp((m - .45) * 2.4, 0, 1) * (1 - hi) * .55);
        c = mix(c, [c[0] * 1.18, c[1] * 1.12, c[2] * 1.1], clamp(NOISE(px * 30, py * 30, pz * 30, 2) - .35, 0, .6));   // grit
        c = mix(c, [150, 148, 150], .5 * clamp((pole - .82 - (h - .5) * .2) / .025, 0, 1));                                  // dirty frost
        GDEAD[i * 4] = c[0]; GDEAD[i * 4 + 1] = c[1]; GDEAD[i * 4 + 2] = c[2]; GDEAD[i * 4 + 3] = 255;
        GFIELD[i * 4] = HN[i] * 255; GFIELD[i * 4 + 1] = CLD[i] * 255; GFIELD[i * 4 + 2] = h * 255; GFIELD[i * 4 + 3] = m * 255;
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

  // ---------------------------------------------------------------- how healed the planet is: the restoration, tier by tier
  // (0 .. 1: FE.restore.total(); before restore.js has loaded, the share of battlefields won)
  const TEX = new Uint8ClampedArray(N * 3), AUX = new Float32Array(N * 2);       // AUX: ember glow, sea shine (the CPU renderer)
  let dirty = true, HEAL = -1, PULSE = 0;
  const healed = () => FE.state.core && FE.state.core.ended ? 1 : FE.restore ?             // (once the game has ended, the world is whole)
    Math.pow(clamp(FE.restore.total(), 0, 1), .8) :     // (^.8: the first tiers show a little more)
    FE.MAPS.filter(m => FE.state.cleared && FE.state.cleared[m.id]).length / NP;
  function step(dt, still) {                                                     // it heals over a few seconds, while you watch
    const t = healed();
    PULSE = Math.max(0, PULSE - dt * .45);
    if (still && HEAL >= 0) return;                                              // (still: the ending holds the heal back for a moment)
    if (HEAL < 0) { HEAL = t; dirty = true; }
    else if (t !== HEAL) {                                                        // eases in, at most 12% a second (a tier in about 2 s)
      const d = t - HEAL; HEAL += Math.sign(d) * Math.min(Math.abs(d), Math.max(dt * .02, Math.min(dt * .12, Math.abs(d) * dt * .9))); dirty = true;
    }
  }
  // how healed one place is: life reaches the places with a low HN first. 0 everywhere at heal 0, 1 everywhere at heal 1.
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const localHeal = (hn, heal) => smooth(hn - .07, hn + .07, heal * 1.14 - .07);
  function compose() {
    const a = Math.max(0, HEAL), cool = 1 - .55 * a, edge = a > .001 && a < .999 ? 1 : 0;
    for (let i = 0; i < N; i++) {
      const o = i * 3, l = localHeal(HN[i], a), fr = edge * l * (1 - l) * 4;
      TEX[o] = lerp(DEAD[o], LIVE[o], l) + fr * 22; TEX[o + 1] = lerp(DEAD[o + 1], LIVE[o + 1], l) + fr * 46; TEX[o + 2] = lerp(DEAD[o + 2], LIVE[o + 2], l) + fr * 18;
      AUX[i * 2] = (1 - l) * cool * DEMI[i]; AUX[i * 2 + 1] = SEA[i] * l;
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

  // ---------------------------------------------------------------- the battles on the planet: places, and the route between them
  // A point of the planet is a unit vector [x, y, z]; its latitude is asin(y) and its longitude atan2(z, x), in the textures' terms.
  const v3 = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
  const ll = v => [Math.asin(clamp(v[1], -1, 1)), Math.atan2(v[2], v[0])];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const ang = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
  function slerp(a, b, t) {
    const w = ang(a, b); if (w < 1e-4) return a.slice();
    const s = Math.sin(w), k1 = Math.sin((1 - t) * w) / s, k2 = Math.sin(t * w) / s;
    return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
  }
  const off = (v, dlat, dlon) => { const [la, lo] = ll(v); return v3(clamp(la + dlat, -1.35, 1.35), lo + dlon); };
  const texel = (x, y) => v3((y / (TH - 1) - .5) * Math.PI, x / TW * TAU);
  // the land's own features: the deepest basin (it becomes a sea), the highest peak far from it (a dead volcano), another high
  // range (the mountains), and the shore of the basin (just above the sea's highest level)
  let SITES = null;
  function sites() {
    if (SITES || !ready()) return SITES;
    const band = (fn) => { for (let y = Math.round(TH * .22); y < TH * .78; y += 2) for (let x = 0; x < TW; x += 2) fn(x, y, HGT[y * TW + x]); };
    let sea = null, sh = 9; band((x, y, h) => { if (h < sh) { sh = h; sea = texel(x, y); } });
    let vol = null, vh = -9; band((x, y, h) => { if (h > vh) { const v = texel(x, y); if (ang(v, sea) > 1.6) { vh = h; vol = v; } } });
    let mnt = null, mh = -9; band((x, y, h) => { if (h > mh) { const v = texel(x, y); if (ang(v, sea) > 1.1 && ang(v, vol) > .75) { mh = h; mnt = v; } } });
    let shore = null, sd = 9; band((x, y, h) => { if (h > .56 && h < .6) { const v = texel(x, y), a = ang(v, sea); if (a < sd) { sd = a; shore = v; } } });
    return (SITES = { sea, volcano: vol, mountains: mnt, shore: shore || off(sea, .2, .2) });
  }
  // where each battle is. kind: dot, fort (a stronghold), boss, canyon (the pass: a line from a to b); the restored crossings
  // share their old places; The Core is the planet's heart (core: no place on the surface).
  let PLACES = null;
  function places() {
    if (PLACES) return PLACES;
    const S = sites(); if (!S) return null;
    const P = {}, put = (id, v, kind) => { P[id] = { v, kind: kind || 'dot' }; };
    const start = off(S.sea, .3, 2.3);                                         // far from the sea: where the army first breaks through
    put('breach', start); put('reclaim1', off(start, .06, .07)); put('reclaim2', off(start, -.04, .13)); put('reclaim3', off(start, .05, .19)); put('outpost', off(start, -.02, .27), 'fort');
    put('deadwinds', off(slerp(P.outpost.v, S.sea, .5), .2, 0));
    put('desolateseas', S.sea); put('shatteredmountains', S.mountains); put('extinctcaldera', S.volcano);
    put('golem', off(S.volcano, -.1, .14), 'boss');
    put('settlement', slerp(P.golem.v, S.shore, .5), 'fort');
    put('shoreline', S.shore, 'fort');
    put('army', slerp(S.shore, S.mountains, .3));
    put('city', slerp(S.shore, S.mountains, .55), 'fort');
    const temple = off(S.mountains, .1, .12), mouth = slerp(P.city.v, S.mountains, .55);
    P.mountainpass = { v: slerp(mouth, temple, .5), kind: 'canyon', a: mouth, b: temple };
    put('temple', temple, 'fort');
    P.wrath = { v: slerp(mouth, temple, .5), kind: 'canyon', a: temple, b: mouth };
    put('primordial', off(temple, -.09, .07), 'boss');
    put('bastion', slerp(temple, start, .45), 'fort');
    put('xeros', slerp(P.bastion.v, start, .55), 'boss');
    P.thecore = { core: true };
    FE.MAPS.forEach((m, i) => {
      if (P[m.id]) return;
      if (m.cross && P[m.cross]) { P[m.id] = { v: P[m.cross].v, kind: 'dot', restored: true }; return; }
      const prev = i ? P[FE.MAPS[i - 1].id] : null;                             // a map added later: a little on from the one before it
      P[m.id] = { v: prev && prev.v ? off(prev.v, .05, .12) : start, kind: 'dot' };
    });
    return (PLACES = P);
  }
  // where a point of the planet shows on the disc (x, y: -1 .. 1; z > 0: on the side we see), as the planet is turned now
  let rot = 0, tilt = TILT;
  function project(v) {
    const [lat, lonT] = ll(v), lonS = lonT - Math.PI - rot * TAU / TW;
    const nx = Math.cos(lat) * Math.sin(lonS), z2 = Math.cos(lat) * Math.cos(lonS), y2 = -Math.sin(lat);
    const tl = glFail ? TILT : tilt, ct = Math.cos(tl), st = Math.sin(tl);
    return { x: nx, y: y2 * ct + z2 * st, z: -y2 * st + z2 * ct };
  }
  // a small circle on the planet (a crater's rim), as points
  function circle(c, rad, n) {
    const up = Math.abs(c[1]) > .9 ? [1, 0, 0] : [0, 1, 0], e1 = [c[1] * up[2] - c[2] * up[1], c[2] * up[0] - c[0] * up[2], c[0] * up[1] - c[1] * up[0]], l = Math.hypot(...e1);
    e1.forEach((x, i) => { e1[i] = x / l; });
    const e2 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]], out = [];
    for (let k = 0; k < n; k++) { const t = k / n * TAU, a = Math.cos(t) * Math.sin(rad), b = Math.sin(t) * Math.sin(rad), cr = Math.cos(rad); out.push([c[0] * cr + e1[0] * a + e2[0] * b, c[1] * cr + e1[1] * a + e2[1] * b, c[2] * cr + e1[2] * a + e2[2] * b]); }
    return out;
  }
  // the canyon of the pass: a jagged line between its two ends (the same every time)
  function canyonPts(m) {
    if (m.pts) return m.pts;
    const n = 26, out = [];
    for (let k = 0; k <= n; k++) { const t = k / n, j = k && k < n ? (hs(k, 7) - .5) * .05 : 0; out.push(off(slerp(m.a, m.b, t), j, (hs(k, 9) - .5) * .05)); }
    return (m.pts = out);
  }
  // the markers, the route and the land's features, over the planet drawn at (x, y) with radius R.
  // o: { T, hl (the map pointed at, or -1), next (the next battle), mini }
  function drawMarkers(c, x, y, R, o) {
    const P = places(); if (!P) return;
    const ms = FE.MAPS, T = o.T || 0, mini = !!o.mini, next = o.next, hl = o.hl == null ? -1 : o.hl;
    const cl = i => !!(FE.state.cleared && FE.state.cleared[ms[i].id]);
    const scr = v => { const p = project(v); return { x: x + p.x * R, y: y + p.y * R, z: p.z }; };
    const poly = (pts, close) => { c.beginPath(); let pen = false; pts.forEach(v => { const p = scr(v); if (p.z > .02) { pen ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); pen = true; } else pen = false; }); if (close) c.closePath(); };
    c.save(); c.lineCap = c.lineJoin = 'round';
    // the dead volcano: a crater on the highest peak (it glows again once the caldera lives)
    const S = sites(), vp = scr(S.volcano);
    if (vp.z > 0) {
      const rim = circle(S.volcano, .075, 28), warm = cl(ms.findIndex(m => m.id === 'caldera')) ? 1 : 0;
      poly(rim, true); c.fillStyle = warm ? 'rgba(120,40,10,.55)' : 'rgba(10,8,10,.55)'; c.fill();
      c.strokeStyle = 'rgba(230,205,185,.6)'; c.lineWidth = mini ? .7 : 1.3; c.stroke();
      poly(circle(S.volcano, .04, 20), true); c.strokeStyle = 'rgba(230,205,185,.3)'; c.lineWidth = mini ? .5 : 1; c.stroke();
      if (warm) { const g = c.createRadialGradient(vp.x, vp.y, 0, vp.x, vp.y, R * .07); g.addColorStop(0, 'rgba(255,170,80,.6)'); g.addColorStop(1, 'rgba(255,120,50,0)'); c.fillStyle = g; c.beginPath(); c.arc(vp.x, vp.y, R * .07, 0, TAU); c.fill(); }
    }
    // the route: dotted arcs from each battle to the next, as far as the next battle
    const last = next >= 0 ? next : ms.length - 1;
    const end = m => m.kind === 'canyon' ? m.b : m.v, beg = m => m.kind === 'canyon' ? m.a : m.v;
    for (let i = 1; i <= last; i++) {
      let A = P[ms[i - 1].id]; const B = P[ms[i].id];
      if (A && A.core && i > 1) A = P[ms[i - 2].id];                  // The Core has no place on the surface: the road goes past it
      if (!A || !B || A.core || B.core) continue;
      const a = end(A), b = beg(B), n = Math.max(3, Math.ceil(ang(a, b) * 40)), pts = [];
      for (let k = 0; k <= n; k++) pts.push(slerp(a, b, k / n));
      c.setLineDash(mini ? [1, 2.2] : [2, 5]); c.lineWidth = mini ? .8 : 1.4;
      c.strokeStyle = i === next ? `rgba(255,211,107,${.6 + .3 * Math.sin(T * 3)})` : 'rgba(225,232,255,.55)';
      poly(pts); c.stroke();
    }
    c.setLineDash([]);
    // the battles: a dot, a square (a stronghold), a diamond (a boss), or the canyon of the pass
    for (let i = 0; i < ms.length; i++) {
      const m = P[ms[i].id]; if (!m || m.core) continue;
      const on = cl(i), isNext = i === next, lit = i === hl;
      if (!on && !isNext && !lit && !(FE.restore && FE.restore.known(ms[i]))) continue;   // beyond the next battle, only keystones are marked
      const col = isNext ? '#ffd36b' : on ? '#e9eefc' : '#aab4d8';
      if (m.kind === 'canyon') {                                                  // the pass: a dark cut with a bright rim; strong when pointed at
        const pts = canyonPts(m), strong = lit || isNext;
        poly(pts); c.strokeStyle = 'rgba(6,6,12,.85)'; c.lineWidth = mini ? 1.6 : (strong ? 5 : 3.5); c.stroke();
        c.strokeStyle = strong ? (isNext && !lit ? 'rgba(255,211,107,.9)' : 'rgba(240,244,255,.95)') : 'rgba(225,232,255,.5)'; c.lineWidth = mini ? .6 : (strong ? 1.6 : 1); c.stroke();
        continue;
      }
      const p = scr(m.v); if (p.z <= 0) continue;
      const sz = (mini ? 1.8 : 4.6) * (.55 + .45 * p.z);                       // (smaller toward the edge of the planet)
      c.beginPath();
      if (m.kind === 'fort') c.rect(p.x - sz, p.y - sz, sz * 2, sz * 2);
      else if (m.kind === 'boss') { c.moveTo(p.x, p.y - sz * 1.3); c.lineTo(p.x + sz * 1.1, p.y); c.lineTo(p.x, p.y + sz * 1.3); c.lineTo(p.x - sz * 1.1, p.y); c.closePath(); }
      else c.arc(p.x, p.y, sz * .8, 0, TAU);
      c.fillStyle = on ? col : 'rgba(6,9,26,.85)'; c.fill();
      c.strokeStyle = col; c.lineWidth = mini ? .8 : 1.4; c.stroke();
      if (m.restored) { c.beginPath(); c.arc(p.x, p.y, sz * 1.7, 0, TAU); c.strokeStyle = 'rgba(160,230,170,.7)'; c.lineWidth = mini ? .6 : 1; c.stroke(); }
      if (isNext && !mini) { const q = (T * .8) % 1; c.beginPath(); c.arc(p.x, p.y, sz * (1.6 + 2 * q), 0, TAU); c.strokeStyle = `rgba(255,211,107,${.8 * (1 - q)})`; c.lineWidth = 1.2; c.stroke(); }
      if (lit) { c.beginPath(); c.arc(p.x, p.y, sz * 2.2, 0, TAU); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1.6; c.stroke(); }
    }
    // The Core, pointed at: the outline of a sphere deep inside the planet
    if (hl >= 0 && P[ms[hl].id] && P[ms[hl].id].core) {
      const r = R * .34, q = .5 + .5 * Math.sin(T * 2);
      const g = c.createRadialGradient(x, y, 0, x, y, r * 1.4); g.addColorStop(0, `rgba(255,236,190,${.25 + .15 * q})`); g.addColorStop(1, 'rgba(255,211,107,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.4, 0, TAU); c.fill();
      c.setLineDash([4, 4]); c.strokeStyle = 'rgba(255,240,200,.9)'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      c.setLineDash([]); c.beginPath(); c.ellipse(x, y, r, r * .3, 0, 0, TAU); c.strokeStyle = 'rgba(255,240,200,.35)'; c.lineWidth = 1; c.stroke();
    }
    c.restore();
  }
  // the battle at a point of the screen (px, py; the planet drawn at x, y with radius R), or -1. Only battles that are shown.
  function markerAt(px, py, x, y, R) {
    const P = places(); if (!P) return -1;
    const ms = FE.MAPS, next = ms.findIndex(m => !FE.state.cleared[m.id]);
    let best = -1, bd = 14;
    ms.forEach((mp, i) => {
      const m = P[mp.id]; if (!m || m.core || !(FE.state.cleared[mp.id] || i === next || (FE.restore && FE.restore.known(mp)))) return;
      const pts = m.kind === 'canyon' ? canyonPts(m) : [m.v];
      for (const v of pts) { const p = project(v); if (p.z <= 0) continue; const d = Math.hypot(x + p.x * R - px, y + p.y * R - py); if (d <= bd) { bd = d; best = i; } }
    });
    return best;
  }
  // turning: slowly by itself; face(i) turns battle i to the front (face(-1): free again); drag() turns it by hand
  let focus = null, held = 0;
  function face(i) {
    const P = places(), m = i >= 0 && P ? P[FE.MAPS[i].id] : null;
    focus = m && m.v ? m.v : null;
  }
  function drag(dx, dy, R) {
    focus = null; held = 4;                                                       // it stays where it was left for a few seconds
    rot = ((rot - dx / R * TW / TAU) % TW + TW) % TW;
    if (!glFail) tilt = clamp(tilt + dy / R, -1.2, 1.2);
  }
  function turn(dt) {
    held = Math.max(0, held - dt);
    const tt = focus && !glFail ? clamp(ll(focus)[0], -1.1, 1.1) : held > 0 ? tilt : TILT;   // (the CPU renderer's tables are made for one tilt)
    tilt += (tt - tilt) * Math.min(1, dt * (focus ? 7 : 1.2));
    if (focus) {
      let d = (ll(focus)[1] - Math.PI) / TAU * TW - rot; d = ((d % TW) + TW * 1.5) % TW - TW / 2;   // the short way round
      rot = ((rot + d * Math.min(1, dt * 7)) % TW + TW) % TW;
    } else if (held <= 0) rot = (rot + dt * 4.2) % TW;
  }

  // ---------------------------------------------------------------- one picture of the planet, on the CPU (when there is no WebGL 2)
  function drawCPU(c, Dn, x, y, r, o) {
    const D = Dn.cpu || (Dn.cpu = cpuDisc(Math.min(Dn.n, 520)));                // (at most 520 pixels across: the CPU is slower)
    if (dirty) compose();
    const d = D.img.data, P = D.pix, L = o.L, T = o.T || 0, sun = o.lit ? 1.12 : 1;
    const cl = clamp(L.air * .8 + L.water * .5 - .25, 0, .9), cr = rot * 1.25, cth = .62 - cl * .3, rimA = .22 + .78 * L.air;
    const breathe = .84 + .16 * Math.sin(T * 1.6);                               // the embers breathe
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
      const glow = emi * breathe;
      R += glow * 255; G += glow * 92; B += glow * 30;
      if (spc > 0) { const s = spc * P[j + 6] * 230 * sun; R += s; G += s; B += s * .95; }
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
uniform sampler2D uLive, uDead, uField;
uniform float uRot, uT, uCl, uCth, uRimA, uSun, uGold, uBreathe, uPx, uDetail;
uniform float uHeal, uPulse;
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
  vec4 fld = texture(uField, uv);
  // how healed this place is: life spreads in patches (fld.r: the order), with a soft green front where it is arriving
  float heal = smoothstep(fld.r - 0.07, fld.r + 0.07, uHeal * 1.14 - 0.07);
  float front = heal * (1.0 - heal) * 4.0 * step(0.001, uHeal) * step(uHeal, 0.999);
  float h = fld.b, hi = clamp((h - 0.3) / 0.45, 0.0, 1.0);
  // the scorched ground: grit, and cracks that glow in the lowlands
  vec3 dead = texture(uDead, uv).rgb;
  float grit = fbm(P * 70.0, 2), cr = ridge(P * 4.2 + 5.0, 4), cf = ridge(P * 16.0 + 9.0, 3), cx = ridge(P * 44.0 + 3.0, 2);
  dead *= 0.82 + 0.36 * grit;
  float crazed = smoothstep(0.5, 0.75, fbm(P * 3.0 + 40.0, 2));                  // only some ground is crazed with hair cracks
  float deep = pow(line(cr, 0.955), 1.4), fine = line(cf, 0.95) * 0.5 * uDetail, hair = line(cx, 0.95) * 0.22 * crazed * uDetail;   // (a small planet shows only the big cracks)
  dead = mix(dead, vec3(0.05, 0.04, 0.04), max(deep * 0.9, max(fine, hair)));
  // the living ground, with fine relief so it does not look painted
  vec4 lv = texture(uLive, uv);
  vec3 live = lv.rgb * (0.86 + 0.28 * fbm(P * 48.0, 3));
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
  // the glow of the broken ground: its cracks (it shows on the night side too)
  float emi = (1.0 - heal) * (1.0 - 0.55 * uHeal) * (deep * (0.18 + 0.45 * (1.0 - hi)) + fine * 0.12) * uBreathe;
  c += emi * vec3(1.0, 0.36, 0.12);
  c += front * (0.05 + 0.1 * soft) * vec3(0.45, 1.0, 0.5) * uBreathe;                 // the front of the new life
  c += uPulse * uPulse * (0.06 * heal + 0.22 * front) * vec3(1.0, 0.92, 0.6);                    // a new tier: a wash of light over the living land
  c += lv.a * heal * pow(clamp(dot(n, uHalf), 0.0, 1.0), 60.0) * 0.9 * uSun;      // the sun on the sea
  c += pow(1.0 - nz, 2.2) * uRimA * vec3(0.27, 0.47, 0.82);                          // the air glows at the edge
  float a = clamp((1.0 - sqrt(r2)) * uPx, 0.0, 1.0);
  oc = vec4(c * a, a);
}`;
  let gl = null, glc = null, glFail = /[?&]cpu\b/.test(location.search),   // game.html?cpu: test the CPU renderer
     prog = null, U = {}, TX = {}, glLiveSent = false;
  function glInit() {
    try {
      glc = document.createElement('canvas');
      gl = glc.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, preserveDrawingBuffer: false });
      if (!gl) throw new Error('no webgl2');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const ap = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
      ['uLive', 'uDead', 'uField', 'uTilt', 'uRot', 'uT', 'uCl', 'uCth', 'uRimA', 'uSun', 'uGold', 'uBreathe', 'uPx', 'uDetail', 'uLight', 'uHalf', 'uHeal', 'uPulse']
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
      mk(0, 'uLive', GLIVE); mk(1, 'uDead', GDEAD); mk(2, 'uField', GFIELD);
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
    gl.uniform1f(U.uHeal, Math.max(0, HEAL)); gl.uniform1f(U.uPulse, PULSE);
    gl.uniform1f(U.uTilt, tilt); gl.uniform1f(U.uRot, rot); gl.uniform1f(U.uT, T); gl.uniform1f(U.uCl, cl); gl.uniform1f(U.uCth, .62 - cl * .3);
    gl.uniform1f(U.uRimA, .22 + .78 * L.air); gl.uniform1f(U.uSun, o.lit ? 1.12 : 1);
    gl.uniform1f(U.uGold, .55 + .45 * Math.sin(T * 3)); gl.uniform1f(U.uBreathe, .84 + .16 * Math.sin(T * 1.6)); gl.uniform1f(U.uPx, n / 2); gl.uniform1f(U.uDetail, clamp((n - 160) / 500, 0, 1));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    c.drawImage(glc, x - r, y - r, r * 2, r * 2);
    return true;
  }

  // ---------------------------------------------------------------- one picture of the planet
  // D: a disc (disc(n): n pixels across). o: { L (levels), T (seconds), lit (a warm sun) }. Returns false while the textures are still being made.
  function draw(c, D, x, y, r, o) {
    if (!ready()) return false;
    if (paintLive(o.L)) dirty = true;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (!glFail && drawGL(c, D.n, x, y, r, o)) return true;
    return drawCPU(c, D, x, y, r, o);
  }

  FE.planet = { ready, disc, draw, drawMarkers, markerAt, face, drag, step(dt, still, speed) { step(dt * (speed || 1), still); turn(dt); }, NP, get rot() { return rot; },
    pulse() { PULSE = 1; }, get pulseV() { return PULSE; }, get heal() { return Math.max(0, HEAL); } };
});
