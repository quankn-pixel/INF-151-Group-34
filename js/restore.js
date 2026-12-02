/* restore.js - layer 2, to the right of the army: the restoration of the world. A glowing planet in the top right corner of the
 * army page opens it.
 *
 * The bar at the top is the world's restoration. It fills by itself, very slowly. Each element fills its own part of it, at a
 * rate set by how far that element has come (SCORE: builds bought, vessels grown and put out, the largest vessel, its nexus and
 * the buildings of that element on the map). One element can fill at most 20% of the bar, so every element has to be raised.
 * The last 20% is locked until the war is won (the heart of the galaxy taken, or the final boss beaten at your star: endgame.js);
 * after that, each element may fill 5% more. When an element has filled its 20%, its nexus can be upgraded (buildings.js).
 *
 * Under the bar, a round window looks at the whole planet from space. It starts barren and comes to life with the elements:
 *   earth  richer rock and soil, more relief        water  seas rise and turn blue
 *   fire   the ice caps melt back, warm highlands    air    an atmosphere, then clouds
 *   earth + water: forests. water + air: rain clouds. fire + air: auroras.
 * The zoom bar on the right starts all the way in. Zoom out to see the mechanical shell of the dead star behind the planet; it
 * burns again if the player chose to resurrect their star with the star core.
 *
 * FE.restore: share(el) (0 .. 1.25 of the element's 20%), total() (0 .. 1), milestone(el), danger() (1 .. 10, for endgame.js).
 * Load after buildings.js and before onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };

  // ---------------------------------------------------------------- numbers
  const PART = .2, BONUS = .05;                       // each element's part of the bar, and what it may add after the war is won
  const RATE = 1 / 260000, POW = .75;                 // share of an element's part filled per second = RATE x score^POW
  const SCORE = { buys: 1, grows: 5, ext: 30, best: 20, nexus: 25, bld: 4 };

  // ---------------------------------------------------------------- state
  const blank = () => ({ share: Object.fromEntries(IDS.map(k => [k, 0])), told: {}, open: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { rest: blank() });
  if (!FE.state.rest) FE.state.rest = blank();
  const R = () => FE.state.rest || (FE.state.rest = blank());
  const won = () => !!(FE.endgame && FE.endgame.victory());
  const cap = () => won() ? 1 + BONUS / PART : 1;     // how much of its part an element may fill (1 = 20%, 1.25 = 25%)
  function score(k) {
    const st = FOR.stat(k) || { buys: 0, grows: 0, ext: 0, best: 0 };
    if (!FE.elementOpen(k) && !st.buys) return 0;
    return st.buys * SCORE.buys + st.grows * SCORE.grows + st.ext * SCORE.ext + st.best * SCORE.best
      + (FE.bld ? FE.bld.nexusLvl(k) * SCORE.nexus + FE.bld.countFor(k) * SCORE.bld : 0);
  }
  const rateOf = k => RATE * Math.pow(score(k), POW);
  const share = k => R().share[k];
  const total = () => IDS.reduce((n, k) => n + Math.min(share(k), cap()) * PART, 0);
  const milestone = k => share(k) >= 1;
  const danger = () => 1 + Math.floor(clamp(total() / (PART * IDS.length), 0, 1) * 9);
  FE.restore = { share, total, milestone, danger, score, rateOf };

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageR{background:#010208;color:#e9eefc;transform:translate(100%,100%)}
#pages[data-view="0"] #pageR{transform:translateX(100%)}#pages[data-view="1"] #pageR{transform:translate(100%,200%)}
#pages[data-view="4"] #pageR{transform:translateX(200%)}#pages[data-view="5"] #pageR{transform:none}
#pages[data-view="5"] #page2{transform:translate(-100%,-100%)}#pages[data-view="5"] #pageF{transform:translateX(-100%)}#pages[data-view="5"] #page1{transform:translate(-100%,-200%)}#pages[data-view="5"] #page3{transform:translateY(-100%)}
#rs-cv{position:absolute;inset:0;width:100%;height:100%}
.rs-top{position:absolute;left:140px;right:90px;top:16px;z-index:2}
.rs-top h2{margin:0 0 8px;font-weight:normal;font-size:1.4em;letter-spacing:.06em;display:flex;align-items:baseline;gap:14px}.rs-top h2 span{font-size:.7em;color:#aab4d8}
.rs-bar{position:relative;height:22px;border:1px solid rgba(190,205,255,.55);border-radius:11px;overflow:hidden;background:rgba(8,12,30,.7);box-shadow:0 0 22px -8px rgba(150,175,255,.8)}
.rs-bar i{position:absolute;top:0;bottom:0;transition:width .8s ease,left .8s ease}
.rs-bar .lock{position:absolute;top:0;bottom:0;right:0;width:20%;background:repeating-linear-gradient(135deg,rgba(170,190,255,.1) 0 6px,transparent 6px 12px);border-left:1px dashed rgba(190,205,255,.5);display:grid;place-items:center;font-size:.72em;color:#aab4d8;letter-spacing:.08em}
.rs-ticks{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(90deg,transparent 0 calc(20% - 1px),rgba(255,255,255,.25) calc(20% - 1px) 20%)}
.rs-els{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px;font-size:.88em;color:#aab4d8}
.rs-els span b{font-weight:normal;color:var(--c)}.rs-els span.full b::after{content:" \\2713"}
.rs-zoom{position:absolute;right:22px;top:50%;transform:translateY(-50%);z-index:2;display:flex;flex-direction:column;align-items:center;gap:8px;color:#8d9bc4;font-size:.75em;letter-spacing:.1em;text-transform:uppercase}
.rs-zoom input{writing-mode:vertical-lr;width:22px;height:min(44vh,320px);accent-color:#aebcff;cursor:pointer}
.rs-info{position:absolute;left:24px;bottom:52px;z-index:2;max-width:min(26em,40vw);font-size:.88em;line-height:1.45;color:#aab4d8;text-shadow:0 0 8px #000}
#rs-go{position:absolute;right:16px;top:12px;z-index:7;width:58px;height:58px;padding:0;border:0;border-radius:50%;cursor:pointer;background:transparent}
#rs-go canvas{width:100%;height:100%;display:block;border-radius:50%;pointer-events:none}
#rs-go::after{content:attr(data-pct);position:absolute;left:50%;bottom:-16px;transform:translateX(-50%);font-size:.72em;color:#cdd7f5;white-space:nowrap;text-shadow:0 0 6px #000}
#rs-go:focus-visible{outline:2px solid #fff;outline-offset:3px}
body[data-view="0"] #sc-btn{right:92px}
@media (max-width:860px){.rs-top{left:84px;right:14px}.rs-info{max-width:none;right:60px}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageR'; page.setAttribute('aria-label', 'the restoration of the world'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="rs-cv" aria-hidden="true"></canvas>
    <header class="rs-top"><h2>The World, Restored <span id="rs-pct"></span></h2><div class="rs-bar" id="rs-bar"></div><div class="rs-els" id="rs-els"></div></header>
    <div class="rs-zoom"><span>in</span><input type="range" id="rs-zoom" min="0" max="100" value="0" aria-label="zoom out from the planet"><span>out</span></div>
    <p class="rs-info" id="rs-info"></p>
    <button class="side-nav left" id="rs-back" type="button">&#9664; layer 1</button>`;
  $('pages').appendChild(page);
  const btn = document.createElement('button');                                  // the glowing planet on the army page
  btn.id = 'rs-go'; btn.type = 'button'; btn.setAttribute('aria-label', 'the restoration of the world'); btn.innerHTML = '<canvas width="116" height="116"></canvas>';
  $('pageF').appendChild(btn);                                                   // top right of layer 1
  btn.addEventListener('click', () => FE.goto(5));
  $('rs-back').addEventListener('click', () => FE.goto(0));
  if (FE.tip) FE.tip(btn, () => `<b>The world</b>${(total() * 100).toFixed(2)}% restored.<br><span class="t-dim">See the planet you are bringing back to life, and how much each element has done.</span>`, 'left');

  const oldGoto = FE.goto;
  FE.goto = function (v, instant) {
    if (v === 5 && !FE.state.layer2) return;
    oldGoto.call(this, v, instant);
    if (FE.view !== v) return;
    page.inert = v !== 5; page.setAttribute('aria-hidden', String(v !== 5));
    if (v === 5) { R().open = true; renderTop(); }
  };

  // ---------------------------------------------------------------- the bar and the numbers
  let topSig = '';
  function renderTop() {
    const t = total(), c = cap();
    $('rs-pct').textContent = `${(t * 100).toFixed(2)}%`;
    let x = 0, bar = '';
    IDS.forEach(k => { const w = Math.min(share(k), c) * PART * 100; bar += `<i style="left:${x}%;width:${w}%;background:linear-gradient(90deg,${FE.PAL[k].mid},${FE.PAL[k].glow});box-shadow:0 0 12px ${FE.PAL[k].glow}"></i>`; x += w; });
    bar += '<div class="rs-ticks"></div>' + (won() ? '' : '<div class="lock">locked until the war is won</div>');
    const els = IDS.map(k => {
      const s = Math.min(share(k), c) * PART * 100, per = rateOf(k) * PART * 100 * 3600, full = share(k) >= c;
      return `<span class="${full ? 'full' : ''}" style="--c:${FE.PAL[k].glow}" data-el="${k}"><b>${k}</b> ${s.toFixed(2)}% of ${(c * PART * 100).toFixed(0)}%${full ? '' : per > 0 ? ` · +${per.toFixed(2)}% an hour` : ' · not started'}</span>`;
    }).join('');
    const sig = bar + els;
    if (sig !== topSig) { topSig = sig; $('rs-bar').innerHTML = bar; $('rs-els').innerHTML = els; }
    const lv = levels(), parts = [];
    if (lv.earth > .05) parts.push('the rock grows richer'); if (lv.water > .05) parts.push('seas gather'); if (lv.fire > .05) parts.push('the ice draws back');
    if (lv.air > .05) parts.push('air thickens'); if (Math.min(lv.earth, lv.water) > .15) parts.push('forests take root');
    const info = (parts.length ? `The planet stirs: ${parts.join(', ')}.` : 'The planet is barren, dry and cold. Nothing lives on it yet.')
      + ` Danger to your star: tier ${danger()} of 10.` + (won() ? ' The war is won: each element may now fill 5% more.' : ' The last 20% opens when the war is won.');
    if ($('rs-info').textContent !== info) $('rs-info').textContent = info;
  }
  if (FE.tip) FE.tip($('rs-els'), (el, t) => {
    const s = t.closest && t.closest('[data-el]'); if (!s) return '';
    const k = s.dataset.el, st = FOR.stat(k) || {};
    return `<b>${k}</b>Fills by itself, faster the further ${k} has come. Score ${FE.fmt(score(k))}: ${st.buys || 0} builds bought, ${st.grows || 0} grown, ${st.ext || 0} put out, largest tier ${st.best || 0}`
      + (FE.bld ? `, nexus level ${FE.bld.nexusLvl(k)}, ${FE.bld.countFor(k)} buildings placed` : '') + '.'
      + (milestone(k) ? '<br><span class="t-good">Its 20% is filled: its nexus can be upgraded.</span>' : `<br><span class="t-dim">At 20%, the ${k} nexus can be upgraded.</span>`);
  }, 'bottom');

  // ---------------------------------------------------------------- the planet
  // levels: how alive the planet is in each element, 0 .. 1 (an element's full 25% is 1)
  const levels = () => Object.fromEntries(IDS.map(k => [k, clamp(Math.min(share(k), cap()) / (1 + BONUS / PART), 0, 1)]));
  // the surface, as maps of height, moisture and cloud (value noise, made once)
  const TW = 384, TH = 192, NOISE = (() => {                                   // 3D value noise, so the sphere has no seam and no stretch
    const smooth = t => t * t * (3 - 2 * t);
    const h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
    const v = (x, y, z) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
      const l = (a, b, t) => a + (b - a) * t, c = (i, j, k) => h(xi + i, yi + j, zi + k);
      return l(l(l(c(0, 0, 0), c(1, 0, 0), xf), l(c(0, 1, 0), c(1, 1, 0), xf), yf), l(l(c(0, 0, 1), c(1, 0, 1), xf), l(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
    };
    return (x, y, z, oct) => { let s = 0, amp = 1, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += v(x * f + o * 17, y * f, z * f) * amp; n += amp; amp *= .5; f *= 2; } return s / n; };
  })();
  const HGT = new Float32Array(TW * TH), WET = new Float32Array(TW * TH), CLD = new Float32Array(TW * TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    // the point on the sphere for this spot of the map
    const lat = (y / (TH - 1) - .5) * Math.PI, lon = x / TW * TAU, px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
    const i = y * TW + x;
    HGT[i] = NOISE(px * 2.2 + 10, py * 2.2 + 10, pz * 2.2 + 10, 5);
    WET[i] = NOISE(px * 2.8 + 40, py * 2.8 + 40, pz * 2.8 + 40, 3);
    CLD[i] = NOISE(px * 3.5 + 70, py * 7 + 70, pz * 3.5 + 70, 4);                 // clouds are stretched along the winds
  }
  const COL = new Uint8ClampedArray(TW * TH * 3);
  let colSig = '';
  function paintSurface(L) {                                                    // colours from the levels (only when they change)
    const sig = IDS.map(k => L[k].toFixed(3)).join(); if (sig === colSig) return; colSig = sig;
    const { fire: f, water: w, earth: e, air: a } = L, sea = .28 + .26 * w, ice = .5 + .42 * f, green = Math.sqrt(e * w);
    const dryLand = [92, 88, 84], richLow = [118, 84, 52], richHigh = [150, 128, 104], forest = [38, 96, 52], deepSea = [18, 52, 120], murky = [60, 58, 54], shallow = [40, 150, 170];
    for (let y = 0; y < TH; y++) {
      const lat = Math.abs(y / (TH - 1) * 2 - 1);
      for (let x = 0; x < TW; x++) {
        const i = y * TW + x, h = HGT[i], m = WET[i];
        let c;
        if (h < sea && w > .02) {                                               // the sea: murky puddles at first, then deep blue; warm and bright by the coast with fire
          const d = clamp((sea - h) / .2, 0, 1);
          c = mix(mix(murky, deepSea, clamp(w * 1.3, 0, 1)), [10, 30, 80], d * w);
          if (d < .25) c = mix(c, shallow, (1 - d / .25) * .5 * w * (.4 + .6 * f));
        } else {
          const hi = clamp((h - sea) / .35, 0, 1);
          c = mix(dryLand, mix(richLow, richHigh, hi), clamp(e * 1.2, 0, 1));    // earth: rich soil and stone
          c = mix(c, [c[0] * (.7 + .6 * hi), c[1] * (.7 + .6 * hi), c[2] * (.7 + .6 * hi)], .3 + .5 * e);   // relief
          if (m > .5 - .25 * green && hi < .7) c = mix(c, forest, clamp((m - (.5 - .25 * green)) * 4, 0, 1) * clamp(green * 1.4, 0, 1));   // forests
          if (hi > .55 && f > .2 && e > .2) c = mix(c, [176, 96, 60], .25 * Math.min(f, e));      // warm highlands
          if (w < .05 && hi < .2) { const crack = Math.abs(Math.sin(x * .9 + y * 1.3) * Math.sin(y * .7 - x * .4)); if (crack < .08) c = mix(c, [40, 36, 34], .6); }   // dry cracked basins
        }
        if (lat > ice + (h - .5) * .2) c = mix(c, [232, 238, 246], .9);          // ice caps (fire melts them back)
        COL[i * 3] = c[0]; COL[i * 3 + 1] = c[1]; COL[i * 3 + 2] = c[2];
      }
    }
  }
  // the disc: worked out once per size. For every pixel: its row and column on the map, and how much light it gets.
  let PN = 0, pix = null, img = null, pcv = null, pctx = null;
  const TILT = .38, LIGHT = (() => { const v = [-.55, -.45, .7], l = Math.hypot(...v); return v.map(x => x / l); })();
  function makeDisc(n) {
    PN = n; pcv = document.createElement('canvas'); pcv.width = pcv.height = n; pctx = pcv.getContext('2d');
    img = pctx.createImageData(n, n); pix = [];
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const nx = (px + .5) / n * 2 - 1, ny = (py + .5) / n * 2 - 1, r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;
      const nz = Math.sqrt(1 - r2), y2 = ny * ct - nz * st, z2 = ny * st + nz * ct;
      const lat = Math.asin(clamp(-y2, -1, 1)), lon = Math.atan2(nx, z2);
      const light = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1);
      pix.push(py * n + px, Math.floor((lat / Math.PI + .5) * (TH - 1)), (lon / TAU + .5) * TW, .1 + .9 * light, clamp((1 - Math.sqrt(r2)) * n * .5, 0, 1), nz);
    }
  }
  function paintPlanet(rot, L, lit) {
    const d = img.data, cl = clamp(L.air * .8 + L.water * .5 - .25, 0, .9), cr = rot * 1.25, sun = lit ? 1.15 : 1;
    for (let i = 0; i < pix.length; i += 6) {
      const p = pix[i], row = pix[i + 1], u = ((Math.floor(pix[i + 2] + rot) % TW) + TW) % TW, sh = pix[i + 3] * sun, edge = pix[i + 4];
      const k = row * TW + u;
      let r = COL[k * 3], g = COL[k * 3 + 1], b = COL[k * 3 + 2];
      if (cl > 0) { const cu = ((Math.floor(pix[i + 2] + cr) % TW) + TW) % TW, cv = CLD[row * TW + cu], ca = clamp((cv - (.62 - cl * .3)) * 4, 0, 1) * cl; r = lerp(r, 245, ca); g = lerp(g, 248, ca); b = lerp(b, 252, ca); }
      const rim = Math.pow(1 - pix[i + 5], 3) * L.air;                         // the atmosphere glows at the edge
      const o = p * 4;
      d[o] = r * sh + rim * 90; d[o + 1] = g * sh + rim * 150; d[o + 2] = b * sh + rim * 255; d[o + 3] = 255 * edge;
    }
    pctx.putImageData(img, 0, 0);
  }

  // ---------------------------------------------------------------- the dead star: a mechanical shell, dark or burning
  function drawStar(c, x, y, r, lit, T) {
    c.save(); c.translate(x, y);
    if (lit) {
      c.globalCompositeOperation = 'lighter';
      let g = c.createRadialGradient(0, 0, r * .2, 0, 0, r * 3.2); g.addColorStop(0, 'rgba(255,220,150,.7)'); g.addColorStop(1, 'rgba(255,140,60,0)'); c.fillStyle = g; c.fillRect(-r * 3.2, -r * 3.2, r * 6.4, r * 6.4);
      c.globalCompositeOperation = 'source-over';
      g = c.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r); g.addColorStop(0, '#fffbe8'); g.addColorStop(.6, '#ffd36b'); g.addColorStop(1, '#f2683a'); c.fillStyle = g;
    } else {
      const g = c.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r); g.addColorStop(0, '#2a2230'); g.addColorStop(1, '#0c0a10'); c.fillStyle = g;
    }
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    if (!lit) for (let i = 0; i < 9; i++) {                                     // embers in the cracks of a dead star
      const a = hs(i, 3) * TAU, d = r * .8 * Math.sqrt(hs(i, 4)), pu = .4 + .6 * Math.pow(Math.sin(T * (.5 + hs(i, 5)) + i) * .5 + .5, 3);
      c.fillStyle = `rgba(255,${90 + 60 * hs(i, 6) | 0},60,${.25 * pu})`; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, r * .04, 0, TAU); c.fill();
    }
    // the construct: plates and girders wrapped round the star, and rings that turn
    c.strokeStyle = lit ? 'rgba(40,24,10,.85)' : 'rgba(120,130,160,.32)'; c.lineWidth = Math.max(1, r * .02);
    for (let i = -3; i <= 3; i++) { c.beginPath(); c.ellipse(0, 0, r, r * Math.abs(i) / 3.4 + .01, 0, 0, TAU); c.stroke(); }
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(0, 0, r * Math.abs(Math.cos(i * Math.PI / 6 + T * .05)) + .01, r, 0, 0, TAU); c.stroke(); }
    c.fillStyle = lit ? 'rgba(30,18,8,.8)' : 'rgba(60,64,84,.9)';
    for (let i = 0; i < 14; i++) { const a = hs(i, 8) * TAU, d = r * .7 * Math.sqrt(hs(i, 9)), s = r * (.08 + .07 * hs(i, 10)); c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(a); c.fillRect(-s, -s * .4, s * 2, s * .8); c.restore(); }
    c.strokeStyle = lit ? 'rgba(255,200,120,.5)' : 'rgba(150,160,190,.3)'; c.lineWidth = Math.max(1.5, r * .035);
    [[1.35, .28, T * .08], [1.6, .2, -T * .05]].forEach(([k, f, rot]) => { c.save(); c.rotate(.3); c.beginPath(); c.ellipse(0, 0, r * k, r * k * f, 0, 0, TAU); c.stroke();
      for (let j = 0; j < 8; j++) { const a = rot + j * TAU / 8; c.fillStyle = c.strokeStyle; c.fillRect(Math.cos(a) * r * k - 3, Math.sin(a) * r * k * f - 3, 6, 6); } c.restore(); });
    c.restore();
  }

  // ---------------------------------------------------------------- one frame
  const cv = $('rs-cv'), ctx = cv.getContext('2d'), zoomEl = $('rs-zoom');
  let W = 0, H = 0, dpr = 1, rot = 0, T = 0, last = performance.now(), zoom = 0, zoomT = 0, bg = null;
  zoomEl.addEventListener('input', () => { zoomT = zoomEl.value / 100; });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomT = clamp(zoomT + e.deltaY * .0012, 0, 1); zoomEl.value = Math.round(zoomT * 100); }, { passive: false });
  page.addEventListener('wheel', e => { if (e.target === cv || e.target === zoomEl) return; e.preventDefault(); zoomT = clamp(zoomT + e.deltaY * .0012, 0, 1); zoomEl.value = Math.round(zoomT * 100); }, { passive: false });
  function makeBg() {
    bg = document.createElement('canvas'); bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
    const c = bg.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#010208'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) { const z = .5 + 1.5 * Math.pow(hs(i, 4), 4); c.fillStyle = `rgba(255,255,255,${.15 + .6 * hs(i, 3)})`; c.fillRect(hs(i, 1) * W, hs(i, 2) * H, z, z); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (FE.view !== 5 || document.hidden) { drawIcon(dt); return; }
    T += dt; rot += dt * 3.2; zoom += (zoomT - zoom) * Math.min(1, dt * 5);
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    if (w !== W || h !== H) { W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); bg = null; }
    if (!bg) makeBg();
    const c = ctx, L = levels(), lit = !!(FE.state.core && FE.state.core.path === 'forge');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.drawImage(bg, 0, 0, W, H);
    // the orb: a round window, below the bar, as large as the page allows
    const top = 130, ox = W / 2, oy = top + (H - top - 40) / 2, OR = Math.max(80, Math.min(W * .4, (H - top - 50) / 2));
    c.save(); c.beginPath(); c.arc(ox, oy, OR, 0, TAU); c.clip();
    c.fillStyle = '#000005'; c.fillRect(ox - OR, oy - OR, OR * 2, OR * 2);
    for (let i = 0; i < 160; i++) { const sx = ox + (hs(i, 11) * 2 - 1) * OR, sy = oy + (hs(i, 12) * 2 - 1) * OR; c.fillStyle = `rgba(255,255,255,${(.15 + .5 * hs(i, 13)) * (.3 + .7 * zoom)})`; c.fillRect(sx, sy, 1.2, 1.2); }
    const z = zoom, pr = OR * lerp(.86, .2, z), px = ox + OR * lerp(0, .42, z), py = oy + OR * lerp(0, .32, z);
    if (z > .02) {                                                               // the star behind the planet
      const sr = OR * lerp(1.6, .42, z), sx = ox + OR * lerp(-1.4, -.22, z), sy = oy + OR * lerp(-1.3, -.18, z);
      c.globalAlpha = clamp(z * 2.5, 0, 1); drawStar(c, sx, sy, sr, lit, T); c.globalAlpha = 1;
    }
    const n = Math.min(260, Math.max(120, Math.round(pr * 2 * Math.min(dpr, 1.25) / 20) * 20));      // (in steps, so zooming does not remake the disc every frame)
    if (n !== PN) makeDisc(n);
    paintSurface(L); paintPlanet(rot, L, lit);
    c.globalCompositeOperation = 'lighter';                                      // the air's glow round the planet
    if (L.air > .02) { const g = c.createRadialGradient(px, py, pr * .95, px, py, pr * 1.18); g.addColorStop(0, `rgba(110,170,255,${.45 * L.air})`); g.addColorStop(1, 'rgba(110,170,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(px, py, pr * 1.2, 0, TAU); c.fill(); }
    if (L.air > .3 && L.fire > .3) { c.strokeStyle = `rgba(120,255,180,${.18 * Math.min(L.air, L.fire) * (.6 + .4 * Math.sin(T * 1.3))})`; c.lineWidth = pr * .04; c.beginPath(); c.ellipse(px - pr * .05, py - pr * .62, pr * .45, pr * .12, -.3, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); }   // auroras
    c.globalCompositeOperation = 'source-over';
    c.imageSmoothingEnabled = true; c.drawImage(pcv, px - pr, py - pr, pr * 2, pr * 2);
    c.restore();
    // the glass of the orb
    c.lineWidth = 3; c.strokeStyle = 'rgba(190,205,255,.55)'; c.beginPath(); c.arc(ox, oy, OR, 0, TAU); c.stroke();
    let g = c.createRadialGradient(ox - OR * .45, oy - OR * .5, 0, ox - OR * .45, oy - OR * .5, OR * .9); g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(ox, oy, OR, 0, TAU); c.fill();
    g = c.createRadialGradient(ox, oy, OR * .8, ox, oy, OR * 1.12); g.addColorStop(0, 'rgba(150,175,255,0)'); g.addColorStop(.75, 'rgba(150,175,255,.14)'); g.addColorStop(1, 'rgba(150,175,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(ox, oy, OR * 1.12, 0, TAU); c.fill();
  }
  // the small planet on the army page glows and turns
  const icv = btn.firstChild, ictx = icv.getContext('2d');
  let iT = 0;
  function drawIcon(dt) {
    if (btn.hidden) return;
    iT += dt;
    const c = ictx, L = levels(), s = 116, r = 30, pu = .5 + .5 * Math.sin(iT * 2);
    c.clearRect(0, 0, s, s);
    let g = c.createRadialGradient(58, 58, r * .8, 58, 58, 56); g.addColorStop(0, `rgba(150,190,255,${.5 + .25 * pu})`); g.addColorStop(1, 'rgba(150,190,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s);
    const land = mix([92, 88, 84], [70, 120, 70], Math.sqrt(L.earth * L.water)), sea = mix([60, 58, 54], [30, 80, 170], L.water);
    g = c.createRadialGradient(46, 46, 4, 58, 58, r); g.addColorStop(0, `rgb(${land.map(Math.round)})`); g.addColorStop(.7, `rgb(${sea.map(Math.round)})`); g.addColorStop(1, '#0a1020');
    c.fillStyle = g; c.beginPath(); c.arc(58, 58, r, 0, TAU); c.fill();
    c.strokeStyle = `rgba(200,220,255,${.6 + .3 * pu})`; c.lineWidth = 2; c.beginPath(); c.ellipse(58, 58, r * 1.5, r * .4, -.35, 0, TAU); c.stroke();
  }

  // ---------------------------------------------------------------- always running: the bar fills
  let lastT = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastT) / 1000, 3600); lastT = t;
    if (!FE.state.cur) return;
    const r = R(), c = cap();
    IDS.forEach(k => {
      const before = r.share[k];
      r.share[k] = Math.min(c, before + rateOf(k) * dt);
      if (before < 1 && r.share[k] >= 1 && !r.told[k]) { r.told[k] = true; FE.toast(`${k[0].toUpperCase() + k.slice(1)} has restored its part of the world (20%). Its nexus can now be upgraded on the building map.`, 7000); }
    });
    if (total() >= .999 && !r.told.whole) { r.told.whole = true; FE.toast('The world is whole again. Every element has done its part.', 8000); }
    if (FE.view === 5) renderTop();
    const pct = `${(total() * 100).toFixed(1)}%`; if (btn.dataset.pct !== pct) btn.dataset.pct = pct;
  }, 1000);
  const oldRender = FE.render;
  FE.render = function () {
    oldRender();
    btn.hidden = !FE.state.layer2;                                               // it stays on layer 1 (and slides away with it), so it never blinks out between layers
  };
  requestAnimationFrame(frame);
});
