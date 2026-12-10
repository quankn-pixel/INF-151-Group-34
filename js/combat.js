/* combat.js - layer 3, the battlefield. An autobattler: your units spawn at the left edge, column by column, swarm one enemy
 * together and hit it once a second. The player cannot steer them; clicking a unit only selects it (its tag below is highlighted).
 * Nothing happens until you click the screen that covers the map when you arrive.
 *
 * Scale: everything here is in map units (see FE.COMBAT, FE.ENEMIES and FE.MAPS in config.js). The screen scale is worked out
 * from the map width, and a unit is always the same size in map units, so a larger map makes the army feel smaller and slower.
 *
 * Enemies are heavy: nothing pushes them, your units flow around them. Each kind has its own small brain (see enemiesAct):
 * sleepers do nothing, melee enemies charge whatever they notice, the mage zaps from range.
 *
 * Units out on an expedition are taken out of state.units when you venture forth (state.expedition) and only come back
 * as survivors. Echoes from a death are added to the state at once. What you destroy on a map is kept in state.mapProg. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const easeOut = p => 1 - Math.pow(1 - p, 3);
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const blend = (a, b, t) => { const A = rgb(a), B = rgb(b); return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`; };
  const CFG = FE.COMBAT;
  const HEAL = '#8fdcff', ZAP = '#ffe45c', LASER = '#ff5a4a';              // the colour of healing, of the mage's lightning, and of the cannon's laser

  const C = FE.combat = { active: false };
  if (FE.DEV) C.dbg = () => ({ units, enemies, roster, shots, target, T });     // developer mode only: lets a test read the field
  let cv, ctx, dpr = 1, cw = 0, ch = 0, sc = 1, ox = 0, oy = 0;          // canvas size, map units -> pixels
  let squadOn = {}, map, roster, units, queue, waves, wi, enemies, target, parts, rings, bolts, lasers, orbs, shots = [], hz = [], eshots = [], cross = null, selected, swarm = { x: 0, y: 0 }, SPD = CFG.unitSpeed;
  let T = 0, running = false, started = false, paused = false, modal = false, speedIdx = 0, spawnT = 0, over = false, endT = 0, dustGained = 0, armedAt = 0, last = performance.now();
  let arrows = [], tagSig = '', kills = {}, wallHit = {}, blast = null;                 // blast: the Golem's explosion                  // what this fight destroyed: enemies killed by kind, damage dealt to each wall
  const spr = {};

  const totalDust = list => list.reduce((n, u) => n + u.dust, 0);
  const small = () => roster.filter(u => !u.big);                       // tier 1 units: golems and the primordial are never abandoned

  // a soft glow, one per colour
  function sprite(key, color) {
    if (spr[key]) return spr[key];
    const k = document.createElement('canvas'); k.width = k.height = 64;
    const g = k.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32), c = color || FE.PAL[key].glow;
    gr.addColorStop(0, rgba(c, 1)); gr.addColorStop(.3, rgba(c, .5)); gr.addColorStop(.65, rgba(c, .12)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (spr[key] = k);
  }

  // ---------------------------------------------------------------- the map
  // a wall is a thin curve across the whole height of the map. Its ends bend back toward the left, so it cups your units.
  const wallX = (e, y) => { const u = (y - map.height / 2) / (map.height / 2); return e.cx + (e.sgn || -1) * map.bow * u * u; };
  function makeWall(w, i) {
    const e = { kind: 'wall', i, hp: w.hp, max: w.hp, atk: 0, cx: map.width * w.at, pts: [], flash: 0, dead: false, deadT: 0, thick: w.thick || 1, sgn: w.curve === 'right' ? 1 : -1, flag: !!w.flag, runes: !!w.runes, labelGap: w.labelGap || 0,
                towers: w.towers || 0, layer: w.layer || null, depth: (w.depth || 0) * map.width, pulse: w.pulse || null, pT: w.pulse ? w.pulse.every : 0, pN: 0, pIdle: 0, pFlash: 0, seal: w.seal || 0, sealN: 0 };
    for (let k = 0; k <= 32; k++) { const y = map.height * k / 32; e.pts.push([wallX(e, y), y]); }
    return e;
  }
  // a body: sleeper, brute, stick fighter, mage, giant, cannon (see FE.ENEMIES)
  // map.turbo: the same enemy, moving and attacking twice as fast (arrows fly faster and cannons swing round faster too)
  const turboOf = t => Object.assign({}, t, { turbo: true, speed: (t.speed || 0) * 2, every: t.every / 2 },
    t.arrowSpeed ? { arrowSpeed: t.arrowSpeed * 1.5 } : {}, t.turn ? { turn: t.turn * 2 } : {});
  function makeFoe(f, i) {
    const t = map.turbo ? turboOf(FE.ENEMIES[f.type]) : FE.ENEMIES[f.type], x = map.width * f.x + (f.dx || 0), y = map.height / 2 + (f.dy || 0);
    return { kind: f.type, t, i, hp: t.hp, max: t.hp, r: t.r, x, y, hx: x, hy: y, cd: t.cannon ? t.every : (t.every || 1) * .5, cool: 0, lastFace: Math.PI, wheel: 0, aimErr: 0, thinkT: 0, tgt: null, aggroed: false, squad: f.squad || (map.squadAll ? 'all' : map.squad) || null, squadGo: false,
             flash: 0, swingP: 0, face: Math.PI, dead: false, deadT: 0,
             ...(t.corrupt ? { el: f.el || 'earth', big: t.corrupt, size: t.r * 2, born: 1, hit: 0, hits: 0, fistT: {}, spin: 0, busy: false, burstLeft: 0, def: { every: 1 }, shiftT: t.shift || 0 } : {}) };
  }
  // the nearest point on a wall to (px, py)
  function nearest(e, px, py) {
    let best = null, bd = Infinity;
    for (let i = 0; i < e.pts.length - 1; i++) {
      const [ax, ay] = e.pts[i], [bx, by] = e.pts[i + 1], dx = bx - ax, dy = by - ay;
      const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1), x = ax + dx * t, y = ay + dy * t, d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    return { x: best[0], y: best[1], d: bd };
  }
  // how far (px, py) is from the surface of anything that is an enemy
  const surfaceDist = (e, px, py) => e.kind === 'wall' ? nearest(e, px, py).d : Math.hypot(px - e.x, py - e.y) - e.r;
  const surfacePoint = (e, px, py) => {
    if (e.kind === 'wall') return nearest(e, px, py);
    const dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy) || 1;
    return { x: e.x + dx / d * e.r, y: e.y + dy / d * e.r, d: d - e.r };
  };

  // ---------------------------------------------------------------- canyons, and enemies out of reach
  // map.canyon: [[x, top, bottom], ...] in map units, x rising: the only passable ground, with rock above and below. Between two
  // points the band is straight. Units, golems and walking enemies are kept inside it, and the waves come in through its mouth.
  function band(x) {
    const c = map && map.canyon; if (!c) return null;
    if (x <= c[0][0]) return [c[0][1], c[0][2]];
    for (let i = 1; i < c.length; i++) if (x <= c[i][0]) { const a = c[i - 1], b = c[i], t = (x - a[0]) / (b[0] - a[0] || 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
    const l = c[c.length - 1]; return [l[1], l[2]];
  }
  function keepIn(o, r) {
    const b = band(o.x); if (!b) return;
    const lo = b[0] + r, hi = b[1] - r;
    if (o.y < lo) { o.y = lo; if (o.vy < 0) o.vy = 0; } else if (o.y > hi) { o.y = hi; if (o.vy > 0) o.vy = 0; }
  }
  // scenery: an enemy on the cliffs (t.scenery). It cannot be reached or hit, is never a target and does not count for the win;
  // some of them attack (the storm temple, the ghost of Xeros: see sceneryAct)
  const scenery = e => !!(e.t && e.t.scenery);

  // ---------------------------------------------------------------- what stays destroyed
  // state.mapProg[map id][enemy index] = { dead: 1 } or, for a wall, { hp }. Walls never heal, whatever died stays dead, and
  // enemies that are still alive come back at full health. A map that is fully cleared forgets all of it (see finish).
  function remember(e) {
    const m = FE.state.mapProg, p = m[map.id] || (m[map.id] = {});
    p[e.i] = e.dead ? { dead: 1 } : { hp: e.hp };
  }
  function applyProgress() {
    const p = FE.state.mapProg[map.id];
    if (!p) return;
    enemies.forEach(e => {
      const q = p[e.i]; if (!q) return;
      if (q.dead) { e.dead = true; e.hp = 0; e.deadT = 99; }
      else if (e.kind === 'wall' && q.hp != null) e.hp = q.hp;
    });
  }

  // ---------------------------------------------------------------- starting and ending
  FE.venture = function () { ventureTo(FE.targetIdx()); };

  function ventureTo(idx) {
    const s = FE.state;
    if (C.active || FE.collapsing || (FE.UNITS.every(u => !s.units[u.id]) && !FE.readyBig().length)) return;
    s.expedition = {}; s.expStarted = false;
    FE.UNITS.forEach(u => { s.expedition[u.id] = s.units[u.id]; s.units[u.id] = 0; });
    s.target = idx;                                                  // Venture Forth (and the map selector) stays on the map last entered
    FE.save();
    begin(FE.MAPS[idx]);
  }

  function begin(m) {
    map = m; C.active = true;
    roster = []; units = []; queue = []; waves = []; wi = 0; parts = []; rings = []; bolts = []; lasers = []; arrows = []; orbs = []; shots = []; hz = []; eshots = []; blast = null; selected = null; target = null;
    SPD = CFG.unitSpeed * FE.speedAura();                                          // Twister: every unit is 20% faster
    squadOn = {}; dustGained = 0; over = false; endT = 0; T = 0; spawnT = 0; kills = {}; wallHit = {};
    running = false; started = false; paused = false; modal = false; speedIdx = 0; tagSig = '';
    let id = 0;
    FE.UNITS.forEach(u => {
      const st = FE.unitStats(u.id);
      for (let i = 0; i < FE.state.expedition[u.id]; i++) {
        const r = Math.random();
        roster.push({ id: ++id, el: u.id, name: u.name, size: CFG.unitSize * (u.size || 1), hp: st.hp, max: st.hp, atk: st.atk, dust: FE.echoesFor('speck', u.id), spawned: false, dead: false,
                      x: 0, y: 0, vx: 0, vy: 0, cd: 0, age: 0, flare: 0, heal: 0, hit: 0, pend: 0,
                      slot: rand(-Math.PI, Math.PI), lay: r < .55 ? 0 : r < .87 ? 1 : 2 });   // slot / lay: where around an enemy this unit likes to stand
      }
    });
    // golems and the primordial that are ready (a fallen one is still on its way back: see FE.readyBig)
    FE.readyBig().forEach(b => {
      const golem = b.kind === 'golem', def = (golem ? FE.GOLEMS : FE.PRIMS).find(x => x.id === b.el), cfg = golem ? FE.GOLEM : FE.PRIM;
      const st = golem ? FE.golemStats(b.el) : Object.assign({ shield: 0 }, FE.primStats(b.el));
      roster.push({ id: ++id, el: b.el, name: def.name, big: b.kind, def, core: b.core, size: cfg.size * (def.sz || 1), speed: def.speed ?? cfg.speed, hp: st.hp, max: st.hp, atk: st.atk, dust: FE.echoesFor(b.kind),
                    shield: st.shield, shieldMax: st.shield, domeHit: 0, spawned: false, dead: false, x: 0, y: 0, vx: 0, vy: 0, cd: golem ? def.every * rand(.5, 1) : def.burst ? .3 : def.every, burstLeft: 0, burstT: 0, age: 0, born: 0,   // (a primordial starts with a full charge to build; Orb Salvo starts loaded)
                    flare: 0, heal: 0, hit: 0, pend: 0, hits: 0, hitT: -9, fistT: {}, face: 0, busy: false, spin: 0, slot: rand(-Math.PI, Math.PI), lay: 0 });
    });
    queue = roster.slice().sort((a, b) => b.max - a.max || a.atk - b.atk);        // most health first, then least damage first
    // one wave (a column) per kind of unit, in that order; a kind with more units than fit in a column fills several
    const sb = band(CFG.spawnX), cap = map.spawnCap || Math.max(1, Math.floor(((sb ? sb[1] - sb[0] : map.height) - 2) / CFG.colSpacing)), kinds = [];   // (map.spawnCap: thin waves in a pass)
    const bigs = queue.filter(u => u.big);
    if (bigs.length) waves.push(bigs);                                              // golems and the primordial come first, in one column of their own
    queue.forEach(u => { if (u.big) return; let g = kinds.find(k => k.el === u.el); if (!g) kinds.push(g = { el: u.el, list: [] }); g.list.push(u); });
    kinds.forEach(g => { for (let i = 0; i < g.list.length; i += cap) waves.push(g.list.slice(i, i + cap)); });

    enemies = map.enemies.map((f, i) => f.type === 'wall' ? makeWall(f, i) : makeFoe(f, i));
    applyProgress();
    cross = map.cross && FE.CROSS[map.cross] ? setupCross(FE.CROSS[map.cross]) : null; coreN = 0;
    $('c-title').textContent = map.name;
    $('c-pause').textContent = 'Pause'; $('c-speed').innerHTML = CFG.speeds[0] + '&times;'; $('c-paused').hidden = true;
    closePanel();
    $('c-start').hidden = true; $('c-retreat').style.display = '';
    FE.goto(3);
    fit(); drawTags();
    if (introsOn) startTrip(m);                                                      // the travel intro; the start screen comes when it lands
    else { trip = null; $('trip').hidden = true; showStart(); }                      // turned off in the settings: straight to the battlefield
  }
  // after the travel intro: nothing happens until the start screen is clicked
  function showStart() {
    const cs = $('c-start'), m = map;
    cs.hidden = false; cs.classList.add('wait');                                    // it fades in, and a click only counts once it can be seen
    armedAt = performance.now() + 350;
    setTimeout(() => { if (C.active && map === m && !started) { cs.classList.remove('wait'); cs.focus({ preventScroll: true }); } }, 350);
  }

  // ---------------------------------------------------------------- the settings menu: battle intros on / off (kept between games)
  const INTRO_KEY = 'four-elements-intros-v1';
  let introsOn = true;
  try { introsOn = localStorage.getItem(INTRO_KEY) !== 'off'; } catch (e) {}
  function paintIntros() { const b = $('intros-btn'); b.textContent = introsOn ? 'battle intros on.' : 'battle intros off.'; b.setAttribute('aria-pressed', String(introsOn)); }
  paintIntros();
  $('intros-btn').addEventListener('click', () => {
    introsOn = !introsOn; paintIntros();
    try { localStorage.setItem(INTRO_KEY, introsOn ? 'on' : 'off'); } catch (e) {}
    if (!introsOn && trip) tripSkip();                                              // one is playing: end it now
  });

  // ---------------------------------------------------------------- the travel intro (the team's Travel Intro mock-up)
  // Specks of light streak past while the map's text is written out, letter by letter. Click to Continue (or press Enter or the
  // space bar) writes the rest at once; a second click turns the letters to dust, the journey slows down, and the battlefield
  // slides in from the right. A map you have been to before shows its text at once. Escape skips to the battlefield.
  // Distances are in the mock-up's pixels: the field is REF_W wide.
  const TRIP = { REF_W: 1122, PAD: 60, v: 1250, f: .5, count: 80, s0: .9, s1: 1.8, a0: .5, a1: 1, streak: .02, rate: 28, pPeriod: .3, pComma: .15,
                 fadeIn: 1.5, fadeDelay: 1.8, fadeOut: 1.6, dotDelay: .2, textDelay: 1.4, accT: 3, landT: 3, ease: 3 };
  let trip = null, tripCv, tripCtx, tripK = 1, tripH = 628;
  const tripSpecks = Array.from({ length: TRIP.count }, (_, i) => ({ u: hs(i, 1), y: .02 + .96 * hs(i, 2), s: TRIP.s0 + (TRIP.s1 - TRIP.s0) * hs(i, 3), a: TRIP.a0 + (TRIP.a1 - TRIP.a0) * hs(i, 4), c: hs(i, 5) < .18 ? '#cfe0ff' : '#ffffff' }));
  function tripText(m) {
    const segs = [{ t: m.intro ? m.intro[0] : m.name }];
    const box = $('trip-letter'), chars = []; let acc = TRIP.textDelay;
    box.textContent = '';
    for (const seg of segs) for (const tok of seg.t.split(/(\s+)/)) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) { box.appendChild(document.createTextNode(' ')); continue; }
      const w = document.createElement('span'); w.className = 'w';
      for (const ch of tok) {
        const el = document.createElement('span'); el.className = 'c' + (seg.cls ? ' ' + seg.cls : ''); el.textContent = ch;
        w.appendChild(el); chars.push({ el, time: acc });
        acc += 1 / TRIP.rate + (ch === '.' ? TRIP.pPeriod : ch === ',' ? TRIP.pComma : 0);
      }
      acc += 1 / TRIP.rate; box.appendChild(w);
    }
    return chars;
  }
  function startTrip(m) {
    const seen = FE.state.introSeen || (FE.state.introSeen = {}), again = !!seen[m.id];
    seen[m.id] = true;
    trip = { phase: 'travel', cam: 0, prevCam: 0, vCur: 0, visV: 0, typeT: 0, nextIdx: 0, dotA: 0, dot0: 1, fadeT: 0, travelT: 0, accelT: 0, landing: null, camEnd: Infinity,
             chars: tripText(m), dust: [], pending: [], pendIdx: 0, dustT: 0, t: 0 };
    if (again) trip.chars.forEach(c => { c.time = TRIP.textDelay * .6; });           // been here before: the text appears at once
    $('trip').hidden = false; $('trip').classList.remove('gone', 'passive'); $('trip-cont').classList.remove('hide');
    tripFit();
  }
  function tripFit() {
    const f = $('c-field'); if (!tripCv || !f) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    tripCv.width = Math.max(1, Math.round(f.clientWidth * d)); tripCv.height = Math.max(1, Math.round(f.clientHeight * d));
    tripK = tripCv.width / TRIP.REF_W; tripH = tripCv.height / tripK;
  }
  const reveal = (c, instant) => c.el.classList.add('on', ...(instant ? ['instant'] : []));
  function tripContinue() {
    if (!trip || trip.phase !== 'travel') return;
    if (trip.nextIdx < trip.chars.length) { while (trip.nextIdx < trip.chars.length) reveal(trip.chars[trip.nextIdx++], true); return; }
    // the letters turn to dust, left to right, and the journey slows down onto the battlefield
    trip.phase = 'landing'; $('trip-cont').classList.add('hide'); $('trip').classList.add('passive');
    const cr = tripCv.getBoundingClientRect(), sx = TRIP.REF_W / (cr.width || 1);
    const items = trip.chars.map(c => { const r = c.el.getBoundingClientRect(); return { el: c.el, x: (r.left - cr.left) * sx, y: (r.top - cr.top) * sx, w: r.width * sx, h: r.height * sx }; });
    const minX = Math.min(...items.map(i => i.x)), span = Math.max(...items.map(i => i.x)) - minX || 1;
    for (const it of items) it.delay = (it.x - minX) / span * 1.25 + Math.random() * .3;
    trip.pending = items.sort((a, b) => a.delay - b.delay);
    const n = TRIP.ease, D = Math.max(trip.vCur * TRIP.landT / n, 1.5 * TRIP.REF_W);
    trip.landing = { t: 0, T: TRIP.landT, x0: trip.cam, D, v: n * D / TRIP.landT, n }; trip.dot0 = trip.dotA; trip.fadeT = 0; trip.camEnd = trip.cam + D;
  }
  function tripSkip() {                                                             // straight to the battlefield
    if (!trip) return;
    trip.chars.forEach(c => c.el.classList.add('gone'));
    trip.phase = 'landed'; trip.cam = trip.camEnd = 0; trip.landing = null; trip.dotA = 0; trip.dust = [];
    endTrip();
  }
  function endTrip() {
    if (!trip) return;
    trip = null; $('trip').classList.add('gone');
    setTimeout(() => { if (!trip) $('trip').hidden = true; }, 700);
    if (C.active && !started && !over && $('c-start').hidden) showStart();
  }
  // the battlefield's offset while it slides in, in screen pixels (Infinity while it is still far away)
  const tripOffset = () => !trip ? 0 : trip.camEnd === Infinity ? Infinity : (trip.camEnd - trip.cam) * (cw / TRIP.REF_W);
  function stepTrip(raw) {
    const t = trip; t.t += raw;
    if (t.phase === 'travel') {
      t.typeT += raw;
      while (t.nextIdx < t.chars.length && t.chars[t.nextIdx].time <= t.typeT) reveal(t.chars[t.nextIdx++], false);
      t.travelT += raw; t.dotA = clamp((t.travelT - TRIP.dotDelay) / TRIP.fadeIn, 0, 1);     // the specks fade in first, before the text
    }
    let vNow;
    if (t.landing) {
      const L = t.landing; L.t += raw; const u = Math.min(1, L.t / L.T);
      t.cam = L.x0 + L.D * (1 - Math.pow(1 - u, L.n)); vNow = L.v * Math.pow(1 - u, L.n - 1);
      if (u >= 1) { t.cam = t.camEnd; t.landing = null; t.phase = 'landed'; vNow = 0; }
    } else if (t.phase === 'landed') vNow = 0;
    else { t.accelT += raw; const u = Math.min(1, t.accelT / TRIP.accT); t.vCur = TRIP.v * u * u * (3 - 2 * u); t.cam += t.vCur * raw; vNow = t.vCur; }   // a smooth ease-in
    if (t.phase !== 'travel') { t.fadeT += raw; t.dotA = Math.max(0, t.dot0 * (1 - (t.fadeT - TRIP.fadeDelay) / TRIP.fadeOut)); }   // the specks outlast the text, then fade
    if (raw > 0) t.visV += ((t.cam - t.prevCam) / raw - t.visV) * .4;
    t.prevCam = t.cam;
    if (t.pendIdx < t.pending.length) {
      t.dustT += raw;
      while (t.pendIdx < t.pending.length && t.pending[t.pendIdx].delay <= t.dustT) {
        const it = t.pending[t.pendIdx++]; it.el.classList.add('gone');
        for (let i = 0; i < 7; i++) t.dust.push({ x: it.x + Math.random() * it.w, y: it.y + it.h * .25 + Math.random() * it.h * .6, vx: -(20 + Math.random() * 120), vy: -50 + Math.random() * 75,
          s: .8 + Math.random() * 1.5, age: 0, life: 1 + Math.random() * 1.4, a: .5 + Math.random() * .5, ph: Math.random() * TAU });
      }
    }
    for (let i = t.dust.length - 1; i >= 0; i--) {
      const p = t.dust[i]; p.age += raw;
      if (p.age >= p.life) { t.dust.splice(i, 1); continue; }
      const drag = Math.max(0, 1 - 1.2 * raw); p.vx *= drag; p.vy *= drag;
      p.x += p.vx * raw - vNow * .3 * raw; p.y += p.vy * raw + Math.sin(t.t * 4 + p.ph) * 14 * raw;
    }
    if (t.phase === 'landed' && t.dotA <= 0 && !t.dust.length) endTrip();
    else if (t.phase === 'landed' && !t.started) { t.started = true; if (C.active && !started && !over) showStart(); }
  }
  function drawTrip() {
    const t = trip, c = tripCtx, P = TRIP.REF_W + 2 * TRIP.PAD;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, tripCv.width, tripCv.height);
    if (t.phase === 'travel' || t.landing) {                                         // a faint glow of deep space behind the specks (the mock-up was a little too dark)
      const a = t.phase === 'travel' ? clamp(t.travelT / 1.2, 0, 1) : clamp(1 - t.landing.t / t.landing.T, 0, 1);
      const gr = c.createRadialGradient(tripCv.width * .45, tripCv.height * .5, 0, tripCv.width * .45, tripCv.height * .5, tripCv.width * .7);
      gr.addColorStop(0, `rgba(40,52,110,${.34 * a})`); gr.addColorStop(.55, `rgba(16,22,58,${.22 * a})`); gr.addColorStop(1, 'rgba(2,3,10,0)');
      c.fillStyle = `rgba(3,5,16,${.94 * a})`; c.fillRect(0, 0, tripCv.width, tripCv.height); c.fillStyle = gr; c.fillRect(0, 0, tripCv.width, tripCv.height);
    }
    c.setTransform(tripK, 0, 0, tripK, 0, 0);
    if (t.dotA > 0) {
      c.lineCap = 'round';
      for (const d of tripSpecks) {
        const x = (((d.u * P - t.cam * TRIP.f) % P) + P) % P - TRIP.PAD, y = d.y * tripH, len = t.visV * TRIP.f * TRIP.streak;
        c.globalAlpha = d.a * t.dotA; c.fillStyle = c.strokeStyle = d.c;
        if (len > d.s * 1.2) { c.lineWidth = d.s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke(); }
        else { c.beginPath(); c.arc(x, y, d.s * .6, 0, TAU); c.fill(); }
      }
    }
    c.fillStyle = '#e6ebff';
    for (const p of t.dust) { c.globalAlpha = p.a * Math.pow(1 - p.age / p.life, 1.2); c.fillRect(p.x, p.y, p.s, p.s); }
    c.globalAlpha = 1;
  }

  function startBattle() {
    if (!C.active || started || over || performance.now() < armedAt) return;
    started = true; running = true; FE.state.expStarted = true;
    $('c-start').hidden = true; $('c-start').classList.remove('wait');
    if (map.cross) $('c-retreat').style.display = 'none';                          // a crossing cannot be left once it has begun
    FE.save();
  }

  function leave() {
    C.active = false; running = false;
    if (trip) { trip = null; $('trip').hidden = true; }
    $('c-start').hidden = true;
    FE.goto(2);
    setTimeout(() => { if (!C.active) closePanel(); }, 1000);
    FE.render(); FE.save();
  }

  // units that were out when the page was closed count as retreated: all of them are lost, and all of them give their echoes.
  // (If the battle had not started yet, nothing happened to them: they simply come home.)
  FE.recoverExpedition = function () {
    const s = FE.state, ex = s.expedition;
    if (!ex) return;
    if (!s.expStarted) { FE.UNITS.forEach(u => { s.units[u.id] += ex[u.id] || 0; }); s.expedition = null; return; }
    let n = 0, d = 0;
    FE.UNITS.forEach(u => { n += ex[u.id] || 0; d += (ex[u.id] || 0) * FE.echoesFor('speck', u.id); });
    s.stardust += d; s.expedition = null; s.expStarted = false;
    if (n) setTimeout(() => FE.toast(`Your ${n} units were still out in battle. They were abandoned: +${FE.fmt(d)} ${FE.echoWord(d)}.`, 6000), 600);
  };

  // Retreat before the battle began: nothing is lost, the units just come home
  function cancelVenture() {
    const s = FE.state;
    FE.UNITS.forEach(u => { s.units[u.id] += (s.expedition && s.expedition[u.id]) || 0; });
    s.expedition = null; s.expStarted = false;
    FE.toast('Your units came home.', 2600);
    leave();
  }

  function retreat() {
    const s = FE.state, t1 = small(), n = t1.length, d = totalDust(t1);
    s.stardust += d; dustGained += d; s.expedition = null; s.expStarted = false;
    FE.toast(n ? `${n} unit${n === 1 ? '' : 's'} abandoned: +${FE.fmt(d)} ${FE.echoWord(d)}.` : 'You left the field.', 4200);
    leave();
  }

  function finish(win) {
    over = true; running = false;
    const s = FE.state, idx = FE.MAPS.indexOf(map), next = FE.MAPS[idx + 1];
    if (win) {                                                       // survivors come home at once, so closing the page cannot lose them
      roster.forEach(u => { if (!u.big) s.units[u.el]++; });          // (golems and the primordial never left their cores)
      s.expedition = null; s.expStarted = false;
      const first = !s.cleared[map.id];
      s.cleared[map.id] = true;
      delete s.mapProg[map.id];                                      // the whole map is cleared: everything comes back next time (for testing; Venture Forth moves on anyway)
      s.target = Math.min(idx + 1, FE.MAPS.length - 1);              // beaten: on to the map after it
      FE.save(); FE.render();
      // what the first clear gives (map.gives): The Golem gives a golem core, Awaken the Primordial opens the primordial skills
      let rewardHtml = '';
      if (map.gives === 'core') {
        if (!s.coreGiven) { s.coreGiven = true; FE.addCore(); FE.save(); rewardHtml = '<div class="reward"><b>+1 Golem Core</b><br>Golems are open in the Echoes tree. Forge one in the Tier 2 tab.</div>'; }
        else rewardHtml = '<p class="dim">golem core (already claimed)</p>';
      } else if (map.gives === 'primordials') rewardHtml = first ? '<div class="reward"><b>The Primordials</b><br>Their skills are open in the Echoes tree. Awaken one in the Tier 3 tab.</div>' : '';
      if (map.core && first) rewardHtml += '<div class="reward"><b>Map Selector Unlocked</b><br>Use the arrows under Venture Forth to visit any battlefield.</div>';
      const stab = FE.STABILIZERS[map.id];
      if (stab && first) rewardHtml += `<div class="reward"><b>Tier ${stab} Stabilizer</b><br>Your vessels on layer 1 can now grow to tier ${stab}.</div>`;
      if (cross && cross.giftN) { const U = FE.UNITS.find(x => x.id === cross.c.el); rewardHtml += `<div class="reward gift"><b>+${cross.giftN} ${U.name.replace('Speck', 'Specks')}</b></div>`; }
      panel(`<h3>${map.title}</h3>
        <p>echoes gained: <span class="dust">${FE.fmt(dustGained)}</span>${FE.echoIcon}</p>
        ${roster.length ? `<p class="dim">${dustGained === 0 ? 'every unit survived.' : `${roster.length} unit${roster.length === 1 ? '' : 's'} survived.`}</p>` : '<p class="dim">no one survived.</p>'}
        ${cross ? '' : report()}
        ${rewardHtml}
        <div class="btns"><button class="el" id="p-back" type="button">Back</button>${roster.length && next ? `<button class="el" id="p-next" type="button">Next: ${next.name}</button>` : ''}</div>
        <p class="dim">Back keeps your surviving units.</p>`);
      $('p-back').onclick = leave;
      if ($('p-next')) $('p-next').onclick = () => {
        C.active = false; ventureTo(idx + 1);                                // the survivors go straight on to the next map (the button only exists when there is one)
      };
    } else {
      const safe = roster.filter(u => u.merged && !u.big);                    // units that passed into a seal are safe: they come home
      safe.forEach(u => { s.units[u.el]++; });
      s.expedition = null; s.expStarted = false; FE.save(); FE.render();
      const healer = safe.length ? `<p class="dim">${safe.length} unit${safe.length === 1 ? '' : 's'} inside the seal came home.</p>`
        : roster.length ? '<p class="dim">The Water Golem cannot fight alone. It came home.</p>' : '';
      panel(`<h3>${roster.length ? 'Your army could not win' : 'Your army fell'}</h3><p>echoes gained: <span class="dust">${FE.fmt(dustGained)}</span>${FE.echoIcon}</p>${healer}
        ${report()}
        ${s.mapProg[map.id] ? '<p class="rep">what you destroyed stays destroyed.</p>' : ''}
        <div class="btns"><button class="el" id="p-back" type="button">Back</button></div>`);
      $('p-back').onclick = leave;
    }
  }

  // the end-of-fight table: enemies killed on the left, damage to walls on the right. The biggest wall on the map is the main wall,
  // the others are auxiliary walls (numbered from the left).
  function report() {
    const names = { cgolem: 'corrupted golem', theGolem: 'Golem', thePrimordial: 'Primordial', cprim: 'corrupted primordial', sunEater: 'Sun-Eater', sleeper: 'sleeper', brute: 'brute', stick: 'stick fighter', mage: 'mage', giant: 'giant', golem: 'golem', primordial: 'primordial', archer: 'archer', cannon: 'cannon', knight: 'knight', longbow: 'longbow', shieldbearer: 'shield bearer', spearman: 'spearman', archmage: 'elite wizard' };   // (enemies)
    const k = Object.keys(kills).map(t => `${kills[t]} ${kills[t] === 1 ? names[t] || t : /man$/.test(names[t] || t) ? (names[t] || t).replace(/man$/, 'men') : (names[t] || t) + 's'}`);
    const walls = enemies.filter(e => e.kind === 'wall'), main = walls.reduce((b, e) => !b || e.max > b.max ? e : b, null);
    const aux = walls.filter(e => e !== main).sort((x, y) => x.cx - y.cx);
    const w = walls.map(e => ({ e, d: wallHit[e.i] || 0, n: e === main ? 'main wall' : `auxiliary wall ${aux.indexOf(e) + 1}` })).filter(x => x.d > 0)
      .sort((x, y) => (x.e === main ? -1 : y.e === main ? 1 : x.e.cx - y.e.cx))
      .map(x => `${x.n}: ${FE.fmt(x.d)} damage (${x.e.dead ? 'destroyed' : `${FE.fmt(x.e.hp)} of ${FE.fmt(x.e.max)} left`})`);
    const col = (h, l) => `<div><b>${h}</b>${l.length ? l.map(t => `<p class="rep">${t}</p>`).join('') : '<p class="rep">none</p>'}</div>`;
    return `<div class="rep-table">${col('enemies killed', k)}${col('damage to walls', w)}</div>`;
  }

  // ---------------------------------------------------------------- the pop-up panel
  function panel(html) { $('c-panel').innerHTML = html; $('c-modal').hidden = false; const b = $('c-panel').querySelector('button'); if (b) b.focus(); }
  function closePanel() { $('c-modal').hidden = true; modal = false; }
  function askRetreat() {
    if (!C.active || over) return;
    if (!started) { cancelVenture(); return; }
    if (map.cross) return;                                                           // a crossing is more like a cutscene: no retreat once it has begun
    modal = true;
    const t1 = small(), n = t1.length, d = totalDust(t1), b = roster.length - n;
    panel(`<h3>Retreat?</h3>
      ${n ? `<p>Abandon your ${n} unit${n === 1 ? '' : 's'}? They are lost for good.</p>
      <p>You would gain <span class="dust">${FE.fmt(d)}</span> ${FE.echoWord(d)} from them.</p>` : '<p>Leave the field?</p>'}
      ${b ? `<p class="dim">${b === 1 ? 'Your golem or primordial comes' : 'Your golems and primordial come'} home unharmed.</p>` : ''}
      <div class="btns"><button class="el" id="p-yes" type="button">${n ? 'Abandon them' : 'Leave'}</button><button class="el" id="p-no" type="button">Keep fighting</button></div>`);
    $('p-yes').onclick = retreat;
    $('p-no').onclick = closePanel;
  }

  // ---------------------------------------------------------------- effects
  function burst(x, y, c, n, vmin, vmax) {
    for (let i = 0; i < n; i++) { const a = rand(TAU), v = rand(vmin || 2, vmax || 9); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rand(.3, .7), c, r: rand(.15, .3) }); }
  }
  const ring = (x, y, c, life, r0, r1, fill) => rings.push({ x, y, c, age: 0, life, r0, r1, fill: !!fill });

  // a unit is gone: a flash, two rings and a spray of sparks, so a death is never missed
  function pop(u) {
    const c = FE.PAL[u.el].glow;
    ring(u.x, u.y, '#ffffff', .22, .2, 1.4, true);
    ring(u.x, u.y, c, .5, .4, 2.8);
    burst(u.x, u.y, c, 16, 3, 11);
  }
  function breakWall(e) {
    e.dead = true; e.deadT = 0;
    e.pts.forEach(([x, y], i) => { if (i % 2 === 0) for (let k = 0; k < 2; k++) parts.push({ x, y, vx: rand(-3, 8), vy: rand(-5, 5), age: 0, life: rand(.5, 1.1), c: '#ffffff', r: rand(.1, .22) }); });
  }
  function breakFoe(e) {
    e.dead = true; e.deadT = 0;
    if (e.t && e.t.golemBoss) { explodeGolem(e); return; }
    ring(e.x, e.y, '#ffffff', .6, e.r, e.r + 3 + e.r * .6);
    burst(e.x, e.y, '#ffffff', 14 + Math.round(e.r * 3), 2, 6 + e.r);
  }

  // ---------------------------------------------------------------- the simulation
  function hurt(u, dmg) {
    if (u.dead) return;
    u.hp -= dmg; u.hit = 1;
    if (u.hp > 0) return;
    u.hp = 0; u.dead = true;
    const i = units.indexOf(u); if (i >= 0) units.splice(i, 1);
    const j = roster.indexOf(u); if (j >= 0) roster.splice(j, 1);
    if (selected === u.id) selected = null;
    FE.state.stardust += u.dust; dustGained += u.dust;
    const ex = FE.state.expedition; if (!u.big && ex && ex[u.el] > 0) ex[u.el]--;   // (FE.recoverExpedition pays only for those still out)
    pop(u);
    if (u.big) {                                                                      // it is not lost: it comes back after a while
      const rs = FE.respawnOf(u.big, u.def), back = Date.now() + rs * 1000;
      if (u.big === 'golem') { const c = FE.state.cores[u.core]; if (c) c.readyAt = back; } else FE.state.prim.readyAt = back;
      ring(u.x, u.y, FE.PAL[u.el].glow, .9, u.size * .5, u.size * 2.2); burst(u.x, u.y, '#ffffff', 30, 3, 14);
      FE.toast(`${u.name} fell: +${FE.fmt(u.dust)} echoes. It comes back in ${FE.minutes(rs)}.`, 4200);
      FE.save();
    }
  }

  // an enemy takes damage from (fx, fy): a unit's hit, a golem's slam, a fireball
  function damage(e, dmg, el, fx, fy) {
    if (e.dead) return;
    if (e.seal) { e.flash = Math.max(e.flash, .4); return; }                     // the seal cannot be hurt: only touch opens it (touchSeal)
    if (e.t && e.t.armor) dmg = Math.max(dmg - e.t.armor, .5);                   // a knight's armour takes some of every hit
    if (e.kind === 'wall') wallHit[e.i] = (wallHit[e.i] || 0) + Math.min(dmg, e.hp);
    e.hp -= dmg; e.flash = 1; e.aggroed = true; if (e.squad) alertSquad(e.squad);
    const q = surfacePoint(e, fx, fy);
    for (let i = 0; i < 2; i++) parts.push({ x: q.x, y: q.y, vx: rand(-6, 1), vy: rand(-4, 4), age: 0, life: rand(.15, .35), c: FE.PAL[el].glow, r: rand(.12, .22) });
    if (e.hp <= 0) { e.hp = 0; e.kind === 'wall' ? breakWall(e) : (breakFoe(e), kills[e.kind] = (kills[e.kind] || 0) + 1); }
    if (e.kind === 'wall' || e.dead) remember(e);
  }
  // a unit hits an enemy
  function strike(u, e) { u.flare = 1; damage(e, u.atk, u.el, u.x, u.y); }

  // a water speck mends the most hurt ally nearby with a tiny orb, instead of attacking. It never heals past full health:
  // orbs still in flight count toward an ally's health (pend), so no one is sent more than they can use.
  function healAlly(u) {
    let best = null, bs = Infinity;
    for (const o of units) {
      if (o === u || o.dead || o.hp + o.pend >= o.max) continue;
      const d = Math.hypot(o.x - u.x, o.y - u.y);
      if (d > CFG.healRange) continue;
      const score = (o.hp + o.pend) / o.max + d * .001;
      if (score < bs) { bs = score; best = o; }
    }
    if (!best) return false;
    const amt = Math.min(CFG.healAmount, best.max - best.hp - best.pend);
    best.pend += amt;
    orbs.push({ x: u.x, y: u.y, to: best, amt, age: 0 });
    u.flare = 1;
    return true;
  }
  function stepOrbs(dt) {
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i], t = o.to; o.age += dt;
      if (t.dead) { orbs.splice(i, 1); burst(o.x, o.y, HEAL, 3, 1, 3); continue; }
      const dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy), st = CFG.orbSpeed * dt;
      if (d <= st + .25) {                                                          // it arrives
        t.pend = Math.max(0, t.pend - o.amt);
        t.hp = Math.min(t.max, t.hp + o.amt); t.heal = 1;
        burst(t.x, t.y, HEAL, 6, 1, 4); ring(t.x, t.y, HEAL, .4, .3, 1.8);
        orbs.splice(i, 1); continue;
      }
      o.x += dx / d * st; o.y += dy / d * st;
      if (Math.random() < .6) parts.push({ x: o.x, y: o.y, vx: rand(-.5, .5), vy: rand(-.5, .5), age: 0, life: rand(.12, .25), c: HEAL, r: .13 });
    }
  }

  // ---------------------------------------------------------------- golems and the primordial
  // The Air Golem's dome stops arrows and lightning that cross it (not lasers), until its shield is used up. Returns where the shot
  // met the dome (and takes the damage off the shield), or null when no dome is in the way.
  const domeR = () => FE.GOLEM.size * 2.56;                 // (the dome keeps its size whatever size the Air Golem's body is)
  function domeBlock(x1, y1, x2, y2, dmg) {
    let best = null, bt = Infinity;
    for (const u of units) {
      if (u.big !== 'golem' || u.el !== 'air' || u.shield <= 0) continue;
      const R = domeR(u), dx = x2 - x1, dy = y2 - y1, fx = x1 - u.x, fy = y1 - u.y, a = dx * dx + dy * dy || 1e-6, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - R * R;
      if (c <= 0) continue;                                                 // the shot starts inside the dome: nothing to stop
      const disc = b * b - 4 * a * c; if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t <= 1 && t < bt) { bt = t; best = u; }
    }
    if (!best) return null;
    const x = x1 + (x2 - x1) * bt, y = y1 + (y2 - y1) * bt;
    best.shield = Math.max(0, best.shield - dmg); best.domeHit = 1;
    burst(x, y, '#ffffff', 8, 2, 7); ring(x, y, '#ffffff', .3, .2, 1.4);
    if (best.shield <= 0) { ring(best.x, best.y, '#ffffff', .6, domeR(best), domeR(best) * 1.6); burst(best.x, best.y, '#dff4fc', 24, 4, 12); }
    return { x, y };
  }
  // the Water Golem: every few seconds a ripple heals every unit near it (itself too)
  function pulseHeal(u) {
    const R = u.def.healR;
    for (const o of units) {
      if (o.dead || o.hp >= o.max || Math.hypot(o.x - u.x, o.y - u.y) > R + o.size / 2) continue;
      o.hp = Math.min(o.max, o.hp + u.def.heal); o.heal = 1;
    }
    u.flare = 1; ring(u.x, u.y, HEAL, .9, u.size * .6, R);
  }
  // a golem or the primordial attacks: melee ones hit at once, ranged ones throw something (stepShots)
  const SHOT = { golem: { kind: 'fireball', speed: 24, size: 1.1 }, fire: { kind: 'ember', speed: 30, size: 1.75 }, water: { kind: 'orb', speed: 28, size: 1.5 }, air: { kind: 'twister', speed: 13, size: 7.5 } };   // (sizes match what the bigger primordials gather)
  function attackBig(u, e) {
    const d = u.def, dir = Math.cos(u.face) < -.3 ? -1 : 1;
    u.flare = 1;
    if (d.range) {
      const sh = u.big === 'golem' ? SHOT.golem : SHOT[u.el], f = u.size / (u.big === 'golem' ? 100 : 300);
      let [ox, oy] = u.big === 'golem' ? [60, 0] : u.el === 'earth' ? [0, 0] : u.el === 'water'
        ? (() => { const a = T * 1.1 + (u.hits % 6) / 6 * TAU; return [Math.cos(a) * 255, -15 + Math.sin(a) * 225]; })() : FE.BIG.spot(u);   // (fire and air: wherever round the body is nearest the enemy: bigunits.js)
      const ta = u.big === 'prim' && u.el !== 'earth' ? 0 : u.turn ?? u.face ?? 0, x = u.x + (ox * Math.cos(ta) - oy * Math.sin(ta)) * f, y = u.y + (ox * Math.sin(ta) + oy * Math.cos(ta)) * f;   // (from the body as it is turned, if it turns: bigunits.js)
      void dir;
      shots.push({ kind: sh.kind, x, y, tx: x, ty: y, e, dmg: u.atk, el: u.el, size: sh.size, speed: sh.speed * SPD / CFG.unitSpeed, age: 0 });
      if (u.big === 'prim' && (u.el === 'fire' || u.el === 'air')) u.sp = null;   // the next one gathers somewhere new
      burst(x, y, FE.PAL[u.el].glow, 10, 2, 7);
    } else {
      if (u.big === 'prim') u.fistT[u.hits % 2 ? 1 : -1] = T;                        // the fist that threw this punch (bigunits.js)
      damage(e, u.atk, u.el, u.x, u.y);
      const q = surfacePoint(e, u.x, u.y);
      ring(q.x, q.y, FE.PAL[u.el].glow, .4, .3, u.el === 'earth' ? 3.2 : 1.6);
      burst(q.x, q.y, u.el === 'earth' ? '#c89a62' : '#ffffff', u.el === 'earth' ? 14 : 6, 2, 9);
    }
    u.hits++; u.hitT = T;
  }
  function stepShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.age += dt;
      if (!s.e.dead) { const q = surfacePoint(s.e, s.x, s.y); s.tx = q.x; s.ty = q.y; }       // it follows its target
      const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy), st = s.speed * dt;
      if (d <= st + s.size * .3) {
        if (!s.e.dead) damage(s.e, s.dmg, s.el, s.x, s.y);
        const c = s.kind === 'twister' ? '#dff4fc' : FE.PAL[s.el].glow;
        ring(s.tx, s.ty, '#ffffff', .25, .2, s.size * 1.2, true); ring(s.tx, s.ty, c, .6, .4, s.size * 2.6); burst(s.tx, s.ty, c, 22, 3, 13);
        shots.splice(i, 1); continue;
      }
      s.x += dx / d * st; s.y += dy / d * st;
      if (Math.random() < .7) parts.push({ x: s.x - dx / d * s.size * .5, y: s.y + rand(-.3, .3) * s.size, vx: -dx / d * 3 + rand(-1, 1), vy: rand(-1.5, 1.5), age: 0, life: rand(.2, .45), c: s.kind === 'twister' ? '#dff4fc' : FE.PAL[s.el].glow, r: rand(.12, .3) });
    }
  }
  // golems and the primordial: each goes for the swarm's target, near enough to hit it (or, for the ranged ones, to throw at it)
  function stepBig(dt, wall, solid, noFoes) {
    for (const u of units) {
      if (!u.big) continue;
      const d = u.def, spd = SPD * u.speed, e = target && !target.dead ? target : null;
      u.born = Math.min(1, u.age / .4); u.domeHit = Math.max(0, u.domeHit - dt * 3);
      let wx = 0, wy = 0, inRange = false;
      if (d.heal) {                                                                       // the Water Golem keeps a little behind the others
        let n = 0, mx = 0, my = 0; for (const o of units) if (o !== u) { mx += o.x; my += o.y; n++; }
        let gx = u.x, gy = u.y;
        if (n) { gx = mx / n - 2.5; gy = my / n; }
        else if (e) { const q = surfacePoint(e, u.x, u.y); if (q.d > (e.seal ? 0 : 7)) { gx = q.x; gy = q.y; } }   // alone: it walks up, but never fights (a seal it walks right into)
        else if (noFoes) gx = u.x + 5;
        const gd = Math.hypot(gx - u.x, gy - u.y);
        if (gd > 1.2) { wx = (gx - u.x) / gd * spd; wy = (gy - u.y) / gd * spd; }
        inRange = true; u.face = 0;
      } else if (!e) { if (noFoes) wx = spd; u.face = 0; }
      else {
        const q = surfacePoint(e, u.x, u.y), gap = q.d - u.size / 2, reach = d.range || d.reach;
        u.face = Math.atan2(q.y - u.y, q.x - u.x);
        inRange = gap <= reach;
        // each one has its own place (u.slot), so they do not pile up on the same spot: along a wall, or on a ring around a body
        let gx, gy;
        const stand = d.range ? Math.min(reach * .7, 8) : .3;
        // a wall: straight to it at its own height, then stop and hit it (as the small units do), never sliding along it
        if (e.kind === 'wall') { const p = nearest(e, u.x, u.y); gx = p.x - stand - u.size / 2; gy = u.y; }
        else { const a = (e.baseA === undefined ? Math.atan2(swarm.y - e.y, swarm.x - e.x) : e.baseA) + u.slot * .6, hold = e.r + u.size / 2 + stand; gx = e.x + Math.cos(a) * hold; gy = e.y + Math.sin(a) * hold; }
        const gd = Math.hypot(gx - u.x, gy - u.y);
        if (gd > .5 && !(inRange && d.range)) {
          const [ax, ay] = e.kind === 'wall' ? [gx, gy] : around(u, e, gx, gy), L = Math.hypot(ax - u.x, ay - u.y) || 1, sp = inRange ? Math.min(spd, CFG.settleSpeed + gd) : spd;
          wx = (ax - u.x) / L * sp; wy = (ay - u.y) / L * sp;
        }
      }
      if (u.big === 'prim' && u.el === 'air') {                                            // Twister is always in motion: up and down the space it has, wobbling forward and back
        const lo = u.size / 2 + .3, hi = map.height - u.size / 2 - .3, vmax = spd * .8;
        if (!u.pdir) u.pdir = Math.random() < .5 ? -1 : 1;
        if (u.y <= lo + .1) u.pdir = 1; else if (u.y >= hi - .1) u.pdir = -1;
        u.stall = Math.abs(u.y - (u.py ?? u.y)) < vmax * dt * .2 ? (u.stall || 0) + dt : 0; u.py = u.y;   // held up by a cliff wall or a body: turn round
        if (u.stall > .3) { u.pdir = -u.pdir; u.stall = 0; }
        wy = u.pdir * vmax;
        const wob = Math.cos(T * 1.8 + u.slot) * spd * .7, q = e ? surfacePoint(e, u.x, u.y) : null;
        if (q && Math.abs(q.x - u.x) > 1 && !inRange) wx = Math.sign(q.x - u.x) * spd;       // out of range: close in sideways while it sweeps
        else if (!q && noFoes) wx = spd;
        else wx = wob;
      }
      u.busy = inRange && (!!e || !!d.heal);
      if (u.busy) u.arrived = true;
      // a primordial charges its attack only once it is in range (bigunits.js shows the charge): on the way there the timer
      // stays full, so the first attack is not fired the moment it arrives
      if (u.big === 'prim' && !d.heal && !d.burst && !u.busy && !u.arrived) u.cd = Math.max(u.cd, d.every);   // (Twister sweeps in and out of range once it is there: its charge is kept)
      // Orb Salvo fires a burst: d.burst orbs, d.gap seconds apart, then reloads all of them for d.every seconds
      if (u.burstLeft > 0 && (u.burstT -= dt) <= 0 && inRange && e) { attackBig(u, e); u.burstLeft--; u.burstT = d.gap; }
      u.cd -= dt;
      if (u.cd <= 0) {
        if (d.heal) { pulseHeal(u); u.cd += d.every; }
        else if (inRange && e) { if (d.burst) { u.burstLeft = d.burst; u.burstT = 0; } else attackBig(u, e); u.cd += d.every; }
        else u.cd = 0;
      }
      if (u.big === 'prim') { const q = u.busy ? 1 - clamp(u.cd / d.every, 0, 1) : .1; u.spin += dt * (2.8 + 26 * q * q); }
      u.vx += (wx - u.vx) * Math.min(1, dt * 6); u.vy += (wy - u.vy) * Math.min(1, dt * 6);
      u.x += u.vx * dt; u.y += u.vy * dt;
    }
    // bodies: big ones shove each other, small ones give way to them, and they keep out of enemies, walls and the map's edge
    for (const u of units) {
      if (!u.big) continue;
      for (const o of units) {
        if (o === u) continue;
        const dx = o.x - u.x, dy = o.y - u.y, dd = Math.hypot(dx, dy) || .001, min = (u.size + o.size) / 2 * (o.big ? 1.2 : .95);
        if (dd >= min) continue;
        const k = (min - dd) / dd;
        if (o.big) { o.x += dx * k * .5; o.y += dy * k * .5; u.x -= dx * k * .5; u.y -= dy * k * .5; } else { o.x += dx * k; o.y += dy * k; }
      }
      for (const e of solid) {
        const dx = u.x - e.x, dy = u.y - e.y, dd = Math.hypot(dx, dy) || .001, min = e.r + u.size / 2 + .05;
        if (dd < min) { u.x = e.x + dx / dd * min; u.y = e.y + dy / dd * min; }
      }
      if (wall) { const lim = wallX(wall, u.y) - u.size / 2 - .2; if (u.x > lim) { u.x = lim; if (u.vx > 0) u.vx = 0; } }
      u.x = clamp(u.x, u.size / 2, map.width - u.size / 2); u.y = clamp(u.y, u.size / 2, map.height - u.size / 2); keepIn(u, u.size / 2);
    }
  }

  // the mage: a zigzag of lightning from its hat to a unit. It appears at once, hurts at once, and fades over a second.
  function zap(e, u) {
    const sx = e.x, sy = e.y - e.r * .7 - e.r * 1.5 * e.t.wizard, block = domeBlock(sx, sy, u.x, u.y, e.t.atk), tx = block ? block.x : u.x, ty = block ? block.y : u.y;
    const dx = tx - sx, dy = ty - sy, L = Math.hypot(dx, dy) || 1, n = Math.max(3, Math.round(L / 1.3)), nx = -dy / L, ny = dx / L;
    const pts = [[sx, sy]];
    for (let i = 1; i < n; i++) { const t = i / n, off = (i % 2 ? 1 : -1) * rand(.35, .9); pts.push([sx + dx * t + nx * off, sy + dy * t + ny * off]); }
    pts.push([tx, ty]);
    bolts.push({ pts, age: 0, life: 1 });
    e.cd = e.t.every; e.flash = Math.max(e.flash, .5);
    burst(tx, ty, ZAP, 8, 2, 8);
    if (!block) hurt(u, e.t.atk);
  }

  // the archer: an arrow is a small white line that flies perfectly straight from where it was loosed, aimed at where the target
  // was at that moment (plus a little spread). It hits the first unit it touches, so it can miss, or hit someone else.
  function fireArrow(e, u) {
    const a = Math.atan2(u.y - e.y, u.x - e.x) + rand(-e.t.spread, e.t.spread), c = Math.cos(a), s = Math.sin(a);
    arrows.push({ x: e.x + c * (e.r + .4), y: e.y + s * (e.r + .4), vx: c * e.t.arrowSpeed, vy: s * e.t.arrowSpeed, dmg: e.t.atk, c, s });
    for (let k = 1; k < (e.t.volley || 1); k++) {                                    // a longbow looses more than one arrow at a time
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .06, cb = Math.cos(b), sb = Math.sin(b);
      arrows.push({ x: e.x + cb * (e.r + .4), y: e.y + sb * (e.r + .4), vx: cb * e.t.arrowSpeed, vy: sb * e.t.arrowSpeed, dmg: e.t.atk, c: cb, s: sb });
    }
    e.cd = e.t.every; e.flash = Math.max(e.flash, .35);
  }
  function stepArrows(dt) {
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i], nx = a.x + a.vx * dt, ny = a.y + a.vy * dt, dx = nx - a.x, dy = ny - a.y, L2 = dx * dx + dy * dy || 1e-6;
      if (domeBlock(a.x, a.y, nx, ny, a.dmg)) { arrows.splice(i, 1); continue; }      // the Air Golem's dome takes it
      let hit = null, ht = Infinity;
      for (const u of units) {
        const t = clamp(((u.x - a.x) * dx + (u.y - a.y) * dy) / L2, 0, 1);       // (u.size: a golem is a bigger target)
        if (Math.hypot(u.x - (a.x + dx * t), u.y - (a.y + dy * t)) < u.size / 2 + .12 && t < ht) { ht = t; hit = u; }
      }
      if (hit) { burst(a.x + dx * ht, a.y + dy * ht, '#ffffff', 5, 1, 5); arrows.splice(i, 1); hurt(hit, a.dmg); continue; }
      a.x = nx; a.y = ny;
      if (nx < -4 || nx > map.width + 4 || ny < -4 || ny > map.height + 4) arrows.splice(i, 1);
    }
  }

  // the cannon's mouth: the tip of its barrel, which points the way it faces (at its target)
  const mouthAt = e => ({ x: e.x + Math.cos(e.face) * e.r * 1.1, y: e.y + Math.sin(e.face) * e.r * 1.1 });
  // the cannon: a straight laser from its mouth to a unit. It appears at once, hurts at once, and fades over a second, and it
  // ends in an explosion of sparks. The mouth then dims (e.cool counts the dimming down) and the cannon starts charging again.
  function fireCannon(e, u) {
    const m = mouthAt(e), hx = u.x, hy = u.y;                              // (a laser goes through the Air Golem's dome)
    lasers.push({ x1: m.x, y1: m.y, x2: hx, y2: hy, age: 0, life: 1 });
    e.cd = e.t.every; e.cool = 1; e.flash = Math.max(e.flash, .6);
    burst(m.x, m.y, LASER, 8, 2, 6);                                      // a flash at the mouth
    ring(hx, hy, '#ffffff', .22, .2, 1.7, true);                          // and the explosion where it hits
    ring(hx, hy, LASER, .55, .4, 3.6);
    burst(hx, hy, LASER, 26, 3, 13);
    burst(hx, hy, '#ffffff', 8, 2, 7);
    hurt(u, e.t.atk);                                                      // (a laser goes through the Air Golem's dome)
  }

  // ---------------------------------------------------------------- the crossings (crossings.js): no enemies, just the way
  // The army wanders from the edge to the last checkpoint, where it stands in a ring, each element on its own arc (golems and
  // the primordial wait just outside it). The first time a crossing is made, 20 crystals' worth of the map's element
  // (60 Specks of Air, or 20 of the others) forms inside the ring and comes home with the army.
  function setupCross(c) {
    const first = !FE.state.cleared[map.id] && !map.restored, U = FE.UNITS.find(x => x.id === c.el);
    const giftN = first ? 20 * (U.per || 1) : 0, gs = CFG.unitSize * (U.size || 1), gc = Math.max(.75, gs + .2);
    const inner = giftN ? gc * Math.sqrt(giftN) + 1 : 1.5, sq = .72;
    const small = roster.filter(u => !u.big), GA = 2.39996323, k0 = Math.ceil(Math.pow(inner / 1.15, 2));
    const slots = small.map((_, j) => { const k = k0 + j, r = 1.15 * Math.sqrt(k), a = k * GA; return [Math.cos(a) * r, Math.sin(a) * r * sq]; })
      .sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    small.forEach((u, i) => { u.fx = slots[i][0]; u.fy = slots[i][1]; });       // (the roster is already in element order: each element gets one arc)
    // the ring's middle: the end of the path, moved in just enough for the whole ring to stay on the map
    const R = small.length ? 1.15 * Math.sqrt(k0 + small.length) + 1 : inner + 1;
    const cx = clamp(c.end[0], R + .5, map.width - R - .5), cy = clamp(c.end[1], R * sq + .5, map.height - R * sq - .5);
    // golems and the primordial stop just outside the ring, on the side the army comes from
    const last = c.way[c.way.length - 2], back = Math.atan2(last.y - cy, last.x - cx), bigs = roster.filter(u => u.big);
    bigs.forEach((u, i) => {
      const a = back + (i - (bigs.length - 1) / 2) * .8, d = R + u.size / 2 + .5;
      u.fx = clamp(cx + Math.cos(a) * d, u.size / 2, map.width - u.size / 2) - cx; u.fy = clamp(cy + Math.sin(a) * d * sq, u.size / 2, map.height - u.size / 2) - cy;
    });
    return { c, giftN, gc, cx, cy, sq, done: false, t: 0, late: 0, U };
  }
  // Units move as they do in battle (they speed up, turn and push each other apart), heading from checkpoint to checkpoint.
  function stepCross(dt) {
    const c = cross.c, way = c.way, spd0 = SPD * (map.walk || 1.6), G = CFG.sepDist * 1.2, grid = new Map();
    let waiting = 0;
    for (const u of units) { if (u.big || u.gift) continue; const k = Math.floor(u.x / G) * 4096 + Math.floor(u.y / G); (grid.get(k) || grid.set(k, []).get(k)).push(u); }
    for (const u of units) {
      u.born = Math.min(1, u.age / .4);
      if (u.gift) continue;
      const spd = spd0 * (u.big ? u.speed : u.spj);
      let wx = 0, wy = 0;
      if (u.cp < way.length - 1) {                                               // on the way: to its own spot by the next checkpoint
        const p = way[u.cp], prev = u.cp ? way[u.cp - 1] : { x: c.from[0], y: c.from[1] };
        const gx = p.x + u.ox * p.r, gy = p.y + u.oy * p.r, d = Math.hypot(gx - u.x, gy - u.y) || .001;
        const a = Math.atan2(gy - u.y, gx - u.x) + Math.sin(T * u.wf + u.wp) * u.wa * Math.min(1, d / 6);   // it meanders, less as it gets close
        wx = Math.cos(a) * spd; wy = Math.sin(a) * spd;
        // reached: close to the checkpoint, or already past it (and not far off to the side), or stuck on the way too long
        const sx = p.x - prev.x, sy = p.y - prev.y, past = (u.x - p.x) * sx + (u.y - p.y) * sy > 0, off = Math.hypot(u.x - p.x, u.y - p.y);
        u.cpT += dt;
        if (d < 1.5 || off < p.r * .7 || (past && off < p.r * 2) || u.cpT > 5) { u.cp++; u.cpT = 0; }
        waiting++;
      } else {                                                                    // the last stretch: to its place in or by the ring
        const gx = cross.cx + u.fx, gy = cross.cy + u.fy, d = Math.hypot(gx - u.x, gy - u.y) || .001, v = Math.min(spd, d * 5);
        if (d > .15) { wx = (gx - u.x) / d * v; wy = (gy - u.y) / d * v; }
        if (d < (u.big ? 2 : 1.2)) u.in = true;
        if (!u.in) waiting++;
      }
      const turn = Math.min(1, dt * (u.big ? 6 : 10));
      u.vx += (wx - u.vx) * turn; u.vy += (wy - u.vy) * turn;
      u.x += u.vx * dt; u.y += u.vy * dt;
      if (Math.hypot(u.vx, u.vy) > 1) u.face = Math.atan2(u.vy, u.vx);
    }
    // push overlapping units apart (big ones move the small ones), and keep everyone on the map and on the bridge
    for (const u of units) {
      if (u.gift) continue;
      if (u.big) {
        for (const o of units) {
          if (o === u || o.gift) continue;
          const dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy) || .001, min = (u.size + o.size) / 2 * (o.big ? 1.2 : .95);
          if (d >= min) continue;
          const k = (min - d) / d;
          if (o.big) { o.x += dx * k * .5; o.y += dy * k * .5; u.x -= dx * k * .5; u.y -= dy * k * .5; } else { o.x += dx * k; o.y += dy * k; }
        }
      } else {
        const gx = Math.floor(u.x / G), gy = Math.floor(u.y / G);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const cell = grid.get((gx + a) * 4096 + gy + b); if (!cell) continue;
          for (const o of cell) {
            if (o === u) continue;
            let dx = u.x - o.x, dy = u.y - o.y, d = Math.hypot(dx, dy);
            const mind = CFG.sepDist * (u.size + o.size) / (2 * CFG.unitSize);
            if (d >= mind) continue;
            if (d < .001) { dx = rand(-1, 1); dy = rand(-1, 1); d = Math.hypot(dx, dy) || 1; }
            const push = (mind - d) * .5; u.x += dx / d * push; u.y += dy / d * push;
          }
        }
      }
      const m = Math.max(.5, u.size / 2);
      u.x = clamp(u.x, m, map.width - m); u.y = clamp(u.y, m, map.height - m);
      const br = c.bridge; if (br && u.cp < c.way.length - 1 && u.x > br[0] && u.x < br[1]) u.y = clamp(u.y, br[2], br[3]);
    }
    if (wi < waves.length) return;
    if (waiting) cross.late += dt;
    if (!cross.done && (!waiting || cross.late > 40)) {          // (never held up for good by a straggler)
      cross.done = true;
      if (cross.giftN) {                                                          // the reward forms inside the ring
        const U = cross.U, st = FE.unitStats(U.id), GA = 2.39996323;
        for (let i = 0; i < cross.giftN; i++) {
          const r = cross.gc * Math.sqrt(i + .5), a = i * GA, x = cross.cx + Math.cos(a) * r, y = cross.cy + Math.sin(a) * r * cross.sq;
          const u = { id: 100000 + i, el: U.id, name: U.name, size: CFG.unitSize * (U.size || 1), hp: st.hp, max: st.hp, atk: st.atk, dust: FE.echoesFor('speck', U.id), spawned: true, dead: false, gift: true,
                      x, y, vx: 0, vy: 0, cd: 0, age: 0, flare: 1, heal: 0, hit: 0, pend: 0, slot: 0, lay: 0 };
          roster.push(u); units.push(u);
        }
        ring(cross.cx, cross.cy, FE.PAL[U.id].glow, 1, 1, 8); burst(cross.cx, cross.cy, FE.PAL[U.id].glow, 40, 3, 12);
      }
    }
    if (cross.done) { cross.t += dt; if (cross.t > (cross.giftN ? .6 : 1.2)) finish(true); }
  }

  // ---------------------------------------------------------------- what the cliffs throw (the canyon maps)
  const VOID = '#a487ff';                                                 // the colour of Xeros's dark magic
  // a zigzag of lightning between two points (the storm temple; the mage's zap draws its own)
  function boltTo(sx, sy, tx, ty) {
    const dx = tx - sx, dy = ty - sy, L = Math.hypot(dx, dy) || 1, n = Math.max(3, Math.round(L / 1.3)), nx = -dy / L, ny = dx / L, pts = [[sx, sy]];
    for (let i = 1; i < n; i++) { const t = i / n, off = (i % 2 ? 1 : -1) * rand(.4, 1.1); pts.push([sx + dx * t + nx * off, sy + dy * t + ny * off]); }
    pts.push([tx, ty]); bolts.push({ pts, age: 0, life: .8 });
  }
  // the powerful bolt: thicker, and a different zigzag from the small ones: a few long, sharp jags that lean the same way, with forks
  function bigBolt(sx, sy, tx, ty) {
    const dx = tx - sx, dy = ty - sy, L = Math.hypot(dx, dy) || 1, n = Math.max(4, Math.round(L / 3.6)), nx = -dy / L, ny = dx / L, pts = [[sx, sy]], forks = [];
    for (let i = 1; i < n; i++) {
      const t = i / n, off = (i % 3 === 0 ? -1.2 : i % 3 === 1 ? 2.6 : .4) * rand(.8, 1.3) * (1 + Math.sin(t * Math.PI));
      pts.push([sx + dx * t + nx * off, sy + dy * t + ny * off]);
      if (i % 2 === 0) { const a = Math.atan2(dy, dx) + (i % 4 ? 1 : -1) * rand(.5, .9), l = rand(2, 4.5); forks.push([pts[i], [pts[i][0] + Math.cos(a) * l, pts[i][1] + Math.sin(a) * l]]); }
    }
    pts.push([tx, ty]); bolts.push({ pts, forks, big: true, age: 0, life: 1.3 });
  }
  const anyOf = list => list[Math.floor(Math.random() * list.length)];
  function sceneryAct(e, dt) {
    const t = e.t; if (t.storm && e.strikes === undefined) { e.strikes = 0; e.charge = 0; }
    if (t.storm) {                                                        // the storm temple: lightning at random units, with a little splash
      if (e.charge > 0) {                                                 // every bigEvery strikes it holds still, and the storm builds
        e.charge -= dt; e.flash = 1;
        if (Math.random() < dt * 60) { const a = rand(0, TAU), d = rand(1.5, 4); parts.push({ x: e.x + Math.cos(a) * d, y: e.y - e.r + Math.sin(a) * d, vx: -Math.cos(a) * 8, vy: -Math.sin(a) * 8, age: 0, life: .3, c: '#fff6c0', r: .25 }); }
        if (e.charge <= 0) {                                              // one thick bolt, at the strongest unit
          let u = null; for (const o of units) if (!u || o.max > u.max) u = o;
          if (u) {
            bigBolt(e.x, e.y - e.r * 1.1, u.x, u.y);
            hurt(u, t.bigDmg); ring(u.x, u.y, '#fff6c0', .7, .5, t.splash * 2.4); ring(u.x, u.y, ZAP, 1, .5, t.splash * 3.6); burst(u.x, u.y, '#fff6c0', 30, 3, 14);
          }
          e.strikes = 0; e.cd = t.every;
        }
        return;
      }
      e.cd -= dt;
      if (e.cd > 0 || !units.length) return;
      e.cd = t.every * rand(.8, 1.2); e.flash = 1;
      const u = anyOf(units);
      boltTo(e.x, e.y - e.r * 1.1, u.x, u.y);
      const near = units.filter(o => o !== u && Math.hypot(o.x - u.x, o.y - u.y) < t.splash);
      hurt(u, t.atk); near.forEach(o => hurt(o, t.atk / 2));
      ring(u.x, u.y, ZAP, .5, .3, t.splash * 1.2); burst(u.x, u.y, ZAP, 12, 2, 9);
      if (++e.strikes >= t.bigEvery) e.charge = t.bigCharge;
    }
    if (t.ghost) {                                                        // Xeros the Sun-Starved: dark spears at the golems, blight on the rest
      e.cdA = (e.cdA ?? t.spearEvery * .5) - dt; e.cdB = (e.cdB ?? t.blightEvery * .5) - dt;
      if (e.cdA <= 0) { e.cdA = t.spearEvery; const bigs = units.filter(o => o.big); if (bigs.length) spear(e, anyOf(bigs)); }
      if (e.cdB <= 0) {
        e.cdB = t.blightEvery * rand(.85, 1.15);
        const smalls = units.filter(o => !o.big);
        if (smalls.length) { const u = anyOf(smalls); hz.push({ kind: 'blight', x: u.x + rand(-1, 1), y: u.y + rand(-1, 1), r: t.blightR, age: 0, warn: t.blightWarn, life: t.blightWarn + .7, done: false }); e.flash = .6; }
      }
    }
  }
  // ---------------------------------------------------------------- corrupted golems and the corrupted primordial
  // They fight like the player's own big units, turned against them (FE.ENEMIES.cgolem / cprim, t.forms[element]):
  //   slam      everything within `radius` of its body          jab       one unit, fast
  //   fireball  a fireball at a unit, with `splash`             heal      mends the other corrupted ones near it
  //   tornado   a line through the army, `width` wide           orbs      a burst of n orbs at n units
  // The corrupted primordial changes form every t.shift seconds: earth, fire, air, water, and round again.
  const CORRUPT = '#b48cff', FORMS = ['earth', 'fire', 'air', 'water'];
  function corruptAct(e, dt, alive) {
    const t = e.t;
    if (t.shift) {
      e.shiftT -= dt;
      if (e.shiftT <= 0) { e.shiftT = t.shift; e.el = FORMS[(FORMS.indexOf(e.el) + 1) % 4]; e.flash = 1; e.cd = .9; e.burstLeft = 0; e.spot = null; ring(e.x, e.y, CORRUPT, .8, e.r, e.r * 2.2); burst(e.x, e.y, FE.PAL[e.el].glow, 30, 3, 12); }
    }
    const F = t.forms[e.el]; e.def.every = F.every;
    e.cd = Math.max(0, e.cd - dt); e.spin += dt * (2.8 + 20 * Math.pow(1 - e.cd / F.every, 2)); e.hit = e.flash * .5;
    if (F.kind === 'heal') {                                                     // the corrupted water golem keeps behind its allies and mends them
      const allies = alive.filter(o => o !== e && o.t && o.t.corrupt);
      if (allies.length) { let mx = 0, my = 0; allies.forEach(o => { mx += o.x; my += o.y; }); mx /= allies.length; my /= allies.length; const gx = mx + 4, d = Math.hypot(gx - e.x, my - e.y); if (d > 1) { e.x += (gx - e.x) / d * t.speed * dt; e.y += (my - e.y) / d * t.speed * dt; } }
      if (e.cd <= 0) { e.cd = F.every; e.flash = .6; [e].concat(allies).forEach(o => { if (Math.hypot(o.x - e.x, o.y - e.y) <= F.radius + o.r) o.hp = Math.min(o.max, o.hp + F.heal); }); ring(e.x, e.y, HEAL, .9, e.r * .6, F.radius); }
      e.busy = true; return;
    }
    if (e.burstLeft > 0) {                                                       // an orb burst in progress
      e.burstT -= dt;
      if (e.burstT <= 0) { const u = anyOf(units); if (u) eshot(e, u, 'orb', F); e.burstLeft--; e.burstT = .09; e.hits++; }
    }
    if (e.tgt && e.tgt.dead) e.tgt = null;
    e.thinkT -= dt;
    if ((!e.tgt || e.thinkT <= 0) && units.length) {                             // the nearest unit it can notice
      let best = null, bd = Infinity;
      for (const u of units) { const d = Math.hypot(u.x - e.x, u.y - e.y); if (d < bd) { bd = d; best = u; } }
      e.tgt = bd - e.r <= t.aggro || e.aggroed ? best : null; e.thinkT = .3;
    }
    const u = e.tgt; e.busy = false;
    if (!u) return;
    const dx = u.x - e.x, dy = u.y - e.y, dist = Math.hypot(dx, dy) || .001, gap = dist - e.r - u.size / 2;
    e.face = Math.atan2(dy, dx);
    if (gap > F.reach) { const st = Math.min(t.speed * dt, gap - F.reach * .5); e.x += dx / dist * st; e.y += dy / dist * st; return; }
    e.busy = true;
    if (e.cd > 0) return;
    e.cd = F.every; e.hits++; e.flash = Math.max(e.flash, .4);
    if (F.kind === 'slam' || F.kind === 'jab') {
      if (e.big === 'prim') e.fistT[e.hits % 2 ? 1 : -1] = T;
      const hit = F.kind === 'jab' ? [u] : units.filter(o => Math.hypot(o.x - e.x, o.y - e.y) - e.r - o.size / 2 <= F.radius);
      hit.forEach(o => hurt(o, F.dmg));
      if (F.kind === 'slam') { ring(e.x, e.y, CORRUPT, .5, e.r, e.r + F.radius); burst(u.x, u.y, '#c89a62', 14, 2, 9); } else burst(u.x, u.y, '#ffffff', 4, 1, 5);
    } else if (F.kind === 'fireball') eshot(e, u, 'fireball', F);
    else if (F.kind === 'orbs') { e.burstLeft = F.n; e.burstT = 0; e.hits--; }
    else if (F.kind === 'tornado') {                                            // a tornado tears a straight line through the army
      const ux = dx / dist, uy = dy / dist, L = F.reach + e.r + 6;
      units.filter(o => { const a = (o.x - e.x) * ux + (o.y - e.y) * uy, off = Math.abs((o.x - e.x) * uy - (o.y - e.y) * ux); return a > 0 && a < L && off < F.width + o.size / 2; }).forEach(o => hurt(o, F.dmg));
      hz.push({ kind: 'spear', x1: e.x, y1: e.y, x2: e.x + ux * L, y2: e.y + uy * L, age: 0, life: .7 });
      for (let k = 0; k < 10; k++) { const a = rand(e.r, L); burst(e.x + ux * a, e.y + uy * a, '#dff4fc', 3, 2, 8); }
    }
  }
  // what a corrupted one throws: a fireball or an orb, aimed at where the unit stood; it hurts everything within `splash`
  function eshot(e, u, kind, F) {
    const a = Math.atan2(u.y - e.y, u.x - e.x), sx = e.x + Math.cos(a) * e.r, sy = e.y + Math.sin(a) * e.r - (kind === 'fireball' && e.big === 'prim' ? e.r * .6 : 0);
    eshots.push({ kind, x: sx, y: sy, tx: u.x, ty: u.y, speed: kind === 'orb' ? 26 : 20, dmg: F.dmg, splash: F.splash || .8, size: kind === 'orb' ? 1.1 : 1.2, age: 0 });
  }
  function stepEShots(dt) {
    for (let i = eshots.length - 1; i >= 0; i--) {
      const s = eshots[i]; s.age += dt;
      const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy), st = s.speed * dt;
      if (d <= st) {
        units.filter(o => Math.hypot(o.x - s.tx, o.y - s.ty) <= s.splash + o.size / 2).forEach(o => hurt(o, s.dmg));
        burst(s.tx, s.ty, s.kind === 'orb' ? '#8cc4ff' : '#ff8a3d', 12, 2, 9); ring(s.tx, s.ty, CORRUPT, .4, .2, s.splash * 1.3);
        eshots.splice(i, 1); continue;
      }
      s.x += dx / d * st; s.y += dy / d * st;
    }
  }
  function drawCorrupt(e, px) {
    e.size = e.r * 2; e.born = 1;
    FE.BIG.draw(ctx, e, dpr * sc, T);
    const h = e.r * (e.big === 'prim' ? .55 : 1);                               // the corruption: a violet shade over its body, and a sickly glow
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgb(215,190,245)'; ctx.fillRect(e.x - h, e.y - h, h * 2, h * 2); ctx.restore();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .35 + .3 * Math.sin(T * 3) * .5 + .3 * e.flash;
    ctx.drawImage(sprite('corrupt', CORRUPT), e.x - h * 1.6, e.y - h * 1.6, h * 3.2, h * 3.2);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    drawHealth(e, px);
  }

  // ---------------------------------------------------------------- Xeros the Sun-Eater (the boss before The Core)
  // It never moves. Its corona burns everything next to its body; it sends a flare (a wide cone, with a warning) at the army;
  // and it drops falling suns (with a warning) on random units, which hit golems and the primordial too. Numbers: t.corona,
  // t.flare, t.meteor in FE.ENEMIES.sunEater.
  const SUN = '#ffc35a';
  function bossAct(e, dt) {
    const t = e.t, near = () => units.filter(u => Math.hypot(u.x - e.x, u.y - e.y) - e.r - u.size / 2 <= t.corona.reach);
    e.cA = (e.cA ?? t.corona.every) - dt; e.cB = (e.cB ?? t.flare.every * .6) - dt; e.cC = (e.cC ?? t.meteor.every * .8) - dt;
    if (e.cA <= 0) {
      e.cA = t.corona.every; e.flash = 1;
      near().forEach(u => hurt(u, t.corona.dmg));
      ring(e.x, e.y, SUN, .7, e.r, e.r + t.corona.reach + 1); burst(e.x, e.y, SUN, 30, 4, 14);
    }
    if (e.cB <= 0 && units.length) {
      e.cB = t.flare.every;
      const a = Math.atan2(swarm.y - e.y, swarm.x - e.x);
      hz.push({ kind: 'flare', x: e.x, y: e.y, a, arc: t.flare.arc, r0: e.r, r1: e.r + t.flare.range, dmg: t.flare.dmg, age: 0, warn: t.flare.warn, life: t.flare.warn + .6, done: false });
    }
    if (e.cC <= 0 && units.length) {
      e.cC = t.meteor.every;
      for (let k = 0; k < t.meteor.n; k++) { const u = anyOf(units); hz.push({ kind: 'meteor', x: u.x + rand(-1.5, 1.5), y: u.y + rand(-1.5, 1.5), r: t.meteor.r, dmg: t.meteor.dmg, age: -k * .25, warn: t.meteor.warn, life: t.meteor.warn + .7, done: false }); }
    }
  }
  function drawSunEater(e, px) {
    const t = e.t, r = e.r, f = e.flash, q = 1 - clamp(e.cA / t.corona.every, 0, 1);
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .45 + .35 * q + .2 * f;
    ctx.drawImage(sprite('sun', SUN), -r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 28; i++) {                                         // the corona: spikes that lengthen as it charges
      const a = T * .25 + i / 28 * TAU, L = r * (.25 + .2 * (i % 2) + .35 * q + .1 * Math.sin(T * 4 + i));
      ctx.beginPath(); ctx.moveTo(Math.cos(a - .07) * r, Math.sin(a - .07) * r); ctx.lineTo(Math.cos(a) * (r + L), Math.sin(a) * (r + L)); ctx.lineTo(Math.cos(a + .07) * r, Math.sin(a + .07) * r);
      ctx.fillStyle = i % 2 ? `rgba(255,170,70,${.55 + .4 * q})` : `rgba(255,225,150,${.6 + .4 * q})`; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = '#05040a'; ctx.fill();        // the eclipse: a black disc with a burning rim
    ctx.strokeStyle = `rgba(255,235,180,${.85 + .15 * f})`; ctx.lineWidth = 2.2 * px; ctx.stroke();
    const sx = Math.cos(T * .6) * r * .35, sy = Math.sin(T * .6) * r * .2;                 // a captured sun inside it, half eaten
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r * .95, 0, TAU); ctx.clip();
    ctx.beginPath(); ctx.arc(sx, sy, r * .38, 0, TAU); ctx.fillStyle = 'rgba(255,210,120,.9)'; ctx.fill();
    ctx.beginPath(); ctx.arc(sx + r * .2, sy - r * .05, r * .36, 0, TAU); ctx.fillStyle = '#05040a'; ctx.fill();
    ctx.restore();
    for (const s of [-1, 1]) {                                             // eyes: two thin slits of light
      ctx.beginPath(); ctx.ellipse(s * r * .38, -r * .38, r * .16, r * .035 + f * r * .03, s * .25, 0, TAU); ctx.fillStyle = 'rgba(255,240,200,.95)'; ctx.fill();
    }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = `italic ${13 * px}px "Times New Roman", serif`; ctx.fillStyle = 'rgba(255,220,160,.75)'; ctx.fillText('Xeros the Sun-Eater', e.x, e.y + r + 3.4);
  }
  // ---------------------------------------------------------------- The Golem: one big grey block (FE.ENEMIES.theGolem)
  // It never moves. It winds up one of four attacks, picked at random but never the same one twice in a row: a machine gun (it jumps to a random corner first, then 40 arrows at
  // the units with the most health nearby), a pulse (pushes every unit back, no damage, and it acts again at once), a meteor shower (it goes on for a while, and the golem can use other moves meanwhile, but two showers never overlap) and a laser (a thin line,
  // then the beam). When it falls it explodes and takes every unit with it.
  const GOLEM_MOVES = ['gun', 'pulse', 'meteors', 'laser'], GOLEM_GLOW = { gun: '#ffe9a0', pulse: '#e6f0ff', meteors: '#ff8a50', laser: '#ff5a4a' };
  function golemAct(e, dt) {
    const t = e.t;
    if (e.gWait === undefined) { e.gWait = t.first; e.gLast = ''; e.gCast = null; e.gShow = 0; e.gMt = 0; }
    if (e.gShow > 0 && units.length) {                                           // a meteor shower is running
      e.gShow -= dt; e.gMt -= dt;
      while (e.gMt <= 0) { e.gMt += t.meteors.every; golemMeteor(e); }
    }
    if (e.gJump) {                                                               // jumping to a corner
      const J = e.gJump; J.t += dt; const q = clamp(J.t / J.T, 0, 1), k = q * q * (3 - 2 * q);
      e.x = lerp(J.x0, J.x1, k); e.y = lerp(J.y0, J.y1, k); e.lift = Math.sin(q * Math.PI) * 5;
      if (q >= 1) {                                                              // it lands: a shock ring, then the guns
        e.gJump = null; e.lift = 0; e.flash = 1;
        ring(e.x, e.y, '#ffe9a0', .5, e.r, e.r * 2.4); burst(e.x, e.y, '#c9ccd6', 24, 3, 12);
        if (units.length) golemGun(e);
      }
    }
    if (e.gGun) {                                                                // the machine gun is firing
      const G = e.gGun, t2 = e.t.gun; G.t -= dt;
      while (G.left > 0 && G.t <= 0 && units.length) { G.t += t2.every; G.left--; golemShoot(e, G); }
      if (G.left <= 0 || !units.length) e.gGun = null;
    }
    if (!units.length) return;
    if (e.gCast) {                                                               // winding up
      const c = e.gCast; c.left -= dt;
      if (c.left <= 0) { e.gCast = null; golemDo(e, c.kind); e.gWait = c.kind === 'pulse' ? t.pulse.after : c.kind === 'gun' ? t.gun.jump + t.gun.n * t.gun.every + t.gap : t.gap; }
      return;
    }
    e.gWait -= dt; if (e.gWait > 0) return;
    const pool = GOLEM_MOVES.filter(m => m !== e.gLast && !(m === 'meteors' && e.gShow > 0));
    const bag = pool.flatMap(m => m === 'pulse' ? [m, m] : [m]), kind = bag[Math.floor(Math.random() * bag.length)];   // (the pulse is twice as likely)
    e.gLast = kind; e.gCast = { kind, left: t[kind].cast, total: t[kind].cast };
  }
  function golemGun(e) {                                                         // after the landing: pick the targets (the most health first, within range) and fire
    const t = e.t, near = units.filter(o => Math.hypot(o.x - e.x, o.y - e.y) - e.r - o.size / 2 <= t.gun.range), pool = (near.length ? near : units).slice().sort((a, b) => b.hp - a.hp);
    e.gGun = { left: t.gun.n, t: 0, targets: pool.slice(0, 3), k: 0 };
  }
  function golemShoot(e, G) {                                                    // one arrow of the machine gun, at the next of its targets
    G.targets = G.targets.filter(o => !o.dead);
    if (!G.targets.length) G.targets = units.slice().sort((a, b) => b.hp - a.hp).slice(0, 3);
    const u = G.targets[G.k++ % G.targets.length], g = e.t.gun, a = Math.atan2(u.y - e.y, u.x - e.x) + rand(-g.spread, g.spread), c = Math.cos(a), s = Math.sin(a);
    arrows.push({ x: e.x + c * (e.r + .4), y: e.y + s * (e.r + .4), vx: c * g.speed, vy: s * g.speed, dmg: g.dmg, c, s });
    e.flash = Math.max(e.flash, .3); parts.push({ x: e.x + c * (e.r + .4), y: e.y + s * (e.r + .4), vx: c * 6, vy: s * 6, age: 0, life: .15, c: GOLEM_GLOW.gun, r: .2 });
  }
  function golemMeteor(e) {                                                      // one meteor: anywhere on the field
    const M = e.t.meteors; let x, y;
    x = rand(1, map.width - 1); y = rand(1, map.height - 1);                   // anywhere on the whole map, not aimed at units
    hz.push({ kind: 'meteor', x: clamp(x, 1, map.width - 1), y: clamp(y, 1, map.height - 1), r: M.r, dmg: M.dmg, age: 0, warn: M.warn, life: M.warn + .7, done: false, golem: true });
  }
  function golemDo(e, kind) {
    const t = e.t, u = anyOf(units);
    if (kind === 'gun') {                                                        // first a jump to a random corner (not the one it is in)
      const m = e.r + 6, all = [[m, m], [map.width - m, m], [m, map.height - m], [map.width - m, map.height - m]], dist = p => Math.hypot(p[0] - e.x, p[1] - e.y);
      const near = all.reduce((a, b) => dist(b) < dist(a) ? b : a), cs = all.filter(p => p !== near && dist(p) > e.r);        // never the nearest corner (or the one it is in): always across the map
      const c = anyOf(cs); e.gJump = { x0: e.x, y0: e.y, x1: c[0], y1: c[1], t: 0, T: t.gun.jump };
      burst(e.x, e.y, '#c9ccd6', 14, 2, 8);
    } else if (kind === 'pulse') {
      for (const o of units) {
        const dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy) || .001, k = t.pulse.push * (1 - .5 * clamp(d / 70, 0, 1));
        o.kx = (o.kx || 0) + dx / d * k; o.ky = (o.ky || 0) + dy / d * k;
      }
      ring(e.x, e.y, '#e6f0ff', .55, e.r, 70); ring(e.x, e.y, '#ffffff', .35, e.r, 40, true); burst(e.x, e.y, '#e6f0ff', 30, 4, 16);
    } else if (kind === 'meteors') {
      e.gShow = t.meteors.dur; e.gMt = .1;
      ring(e.x, e.y, GOLEM_GLOW.meteors, .7, e.r, e.r * 2.6); burst(e.x, e.y, GOLEM_GLOW.meteors, 20, 3, 12);
    } else {
      hz.push({ kind: 'beam', x: e.x, y: e.y, a: Math.atan2(u.y - e.y, u.x - e.x), len: t.laser.len, width: t.laser.width, dmg: t.laser.dmg, age: 0, warn: t.laser.warn, life: t.laser.warn + .6, done: false });
      burst(e.x, e.y, LASER, 12, 2, 8);
    }
  }
  // the pulse's shove: units slide away from the golem and slow down by themselves; they stay on the map, in the pass and off the wall
  function stepKnock(dt, wall) {
    const f = Math.exp(-4.5 * dt);
    for (const u of units) {
      if (!u.kx && !u.ky) continue;
      u.x += u.kx * dt; u.y += u.ky * dt; u.kx *= f; u.ky *= f;
      if (Math.hypot(u.kx, u.ky) < .3) u.kx = u.ky = 0;
      const m = u.size / 2 + .5;
      u.x = clamp(u.x, m, map.width - m); u.y = clamp(u.y, m, map.height - m); keepIn(u, u.size / 2);
      if (wall) { const lim = wallX(wall, u.y) - .5; if (u.x > lim) u.x = lim; }
    }
  }
  // it falls: a flash and shock rings, and what it had in the air is gone. Your units come through unharmed.
  function explodeGolem(e) {
    blast = { x: e.x, y: e.y, age: 0 };
    hz = []; eshots = []; arrows = [];
    ring(e.x, e.y, '#ffffff', .5, e.r, e.r * 5, true); ring(e.x, e.y, '#ffb060', 1, e.r, 80); burst(e.x, e.y, '#ffffff', 60, 4, 26); burst(e.x, e.y, '#ffb060', 60, 3, 20);
  }
  function drawGolemBoss(e, px) {
    const r = e.r, h = r * .8, c = e.gCast, q = c ? 1 - clamp(c.left / c.total, 0, 1) : 0, f = e.flash, col = c ? GOLEM_GLOW[c.kind] : null;
    if (e.dead) {                                                            // shards of the block fly apart as the flash covers them
      const t = e.deadT, a = Math.max(0, 1 - t / 1.2); if (a <= 0) return;
      for (let k = 0; k < 14; k++) {
        const ang = hs(k, 5) * TAU, d = t * (6 + hs(k, 6) * 22), s = h * (.18 + .22 * hs(k, 7));
        ctx.save(); ctx.translate(e.x + Math.cos(ang) * (h * .4 + d), e.y + Math.sin(ang) * (h * .4 + d)); ctx.rotate(t * (2 + hs(k, 8) * 4));
        ctx.fillStyle = `rgba(150,153,162,${a})`; ctx.fillRect(-s, -s, s * 2, s * 2); ctx.restore();
      }
      return;
    }
    const lift = e.lift || 0;
    if (lift > .05) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + h * .2, h * (1 - lift * .03), h * .55 * (1 - lift * .03), 0, 0, TAU); ctx.fill(); }   // its shadow stays on the ground
    ctx.save(); ctx.translate(e.x, e.y - lift);
    if (c) {                                                                 // winding up: a glow in the colour of the attack that grows
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .15 + .5 * q;
      const g = r * (1.8 + .6 * q); ctx.drawImage(sprite('gg-' + c.kind, col), -g, -g, g * 2, g * 2);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = `rgb(${Math.round(128 + 90 * f)},${Math.round(131 + 90 * f)},${Math.round(139 + 90 * f)})`; ctx.fillRect(-h, -h, h * 2, h * 2);      // a plain grey square
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(-h * .62, -h * .62, h * 1.24, h * 1.24);
    ctx.strokeStyle = c ? rgba(col, .45 + .55 * q) : 'rgba(205,208,218,.9)'; ctx.lineWidth = (c ? 2 + 2 * q : 2) * px; ctx.strokeRect(-h, -h, h * 2, h * 2);
    if (e.gShow > 0) { ctx.strokeStyle = rgba(GOLEM_GLOW.meteors, .35 + .2 * Math.sin(T * 5)); ctx.lineWidth = 1.2 * px; ctx.strokeRect(-h * 1.12, -h * 1.12, h * 2.24, h * 2.24); }   // a shower is falling
    ctx.restore();
    drawHealth(e, px);
  }
  // ---------------------------------------------------------------- The Core: the heart of the world, at the right
  // Once its walls are down, every unit that reaches it goes into it (and comes home with the survivors); the core wakes in
  // the four colours as they arrive. When the last one has gone in, the map is cleared and the ending plays (endgame.js).
  let coreN = 0;
  const coreAt = () => ({ x: map.width * .92, y: map.height / 2, r: 4.2 });
  function touchCore() {
    const c = coreAt();
    for (const u of units.slice()) {
      if (Math.hypot(u.x - c.x, u.y - c.y) > c.r + u.size / 2 + .5 && u.x < c.x - c.r) continue;
      units.splice(units.indexOf(u), 1); u.merged = true; coreN += u.big ? 10 : 1;
      ring(u.x, u.y, FE.PAL[u.el].glow, .5, .2, u.big ? 4 : 1.5); burst(c.x, c.y, FE.PAL[u.el].glow, u.big ? 24 : 4, 2, 9);
      if (selected === u.id) selected = null;
    }
  }
  function drawCore(px) {
    const c = coreAt(), q = clamp(coreN / Math.max(1, roster.length), 0, 1), walls = enemies.some(e => e.kind === 'wall' && !e.dead);
    ctx.save(); ctx.translate(c.x, c.y);
    ctx.globalCompositeOperation = 'lighter';
    ['earth', 'water', 'air', 'fire'].forEach((k, i) => {                     // the four elements wake around it as the army pours in
      const a = T * (.4 + i * .07) + i * TAU / 4, R = c.r * (1.6 + .3 * Math.sin(T + i));
      ctx.globalAlpha = .15 + .7 * q; ctx.drawImage(sprite(k), Math.cos(a) * R - c.r, Math.sin(a) * R - c.r, c.r * 2, c.r * 2);
    });
    ctx.globalAlpha = .4 + .6 * q; ctx.drawImage(sprite('core', '#fff6d8'), -c.r * 2.4, -c.r * 2.4, c.r * 4.8, c.r * 4.8);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.arc(0, 0, c.r, 0, TAU); ctx.fillStyle = walls ? 'rgba(20,16,30,.85)' : `rgba(255,246,216,${.2 + .6 * q})`; ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,.8)'; ctx.lineWidth = 1.6 * px; ctx.stroke();
    ctx.restore();
    ctx.font = `italic ${13 * px}px "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,210,.8)';
    ctx.fillText('the heart of the world', c.x, c.y + c.r + 3);
  }

  // a dark spear from Xeros through a golem and on: 20 to the first thing it meets, 10 to everything behind it
  function spear(e, tgt) {
    const sx = e.x, sy = e.y + e.r * .4, dx = tgt.x - sx, dy = tgt.y - sy, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, far = L + 40;
    const hit = [];
    for (const u of units) {
      const along = (u.x - sx) * ux + (u.y - sy) * uy, off = Math.abs((u.x - sx) * uy - (u.y - sy) * ux);
      if (along > 0 && along < far && off < u.size / 2 + .35) hit.push([along, u]);
    }
    hit.sort((a, b) => a[0] - b[0]);
    hit.forEach(([, u], i) => { hurt(u, i ? e.t.spearBehind : e.t.spearFirst); burst(u.x, u.y, VOID, i ? 5 : 12, 2, 8); });
    hz.push({ kind: 'spear', x1: sx, y1: sy, x2: sx + ux * far, y2: sy + uy * far, age: 0, life: .9 });
    e.flash = 1;
  }
  // blights land, and runic walls pulse. A wall wakes when a melee unit comes within `near` of it; from then on, every `every`
  // seconds it hurts every unit on the field for n x n (1, 4, 9, 16...). When the field has been empty for a whole pulse, it
  // sleeps again and the count starts again from 1.
  const isMelee = u => !(u.big && (u.def.range || u.def.heal));
  function stepHazards(dt) {
    for (const h of hz) {
      h.age += dt;
      if (h.kind === 'flare' && !h.done && h.age >= h.warn) {                    // the Sun-Eater's flare: a cone of fire from its body
        h.done = true;
        const near = units.filter(u => { const d = Math.hypot(u.x - h.x, u.y - h.y), a = Math.atan2(u.y - h.y, u.x - h.x); return d >= h.r0 - 1 && d <= h.r1 && Math.abs(Math.atan2(Math.sin(a - h.a), Math.cos(a - h.a))) <= h.arc; });
        near.forEach(u => hurt(u, h.dmg));
        for (let k = 0; k < 8; k++) { const a = h.a + (k / 7 - .5) * 2 * h.arc, d = rand(h.r0, h.r1); burst(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, SUN, 6, 3, 10); }
      }
      if (h.kind === 'meteor' && !h.done && h.age >= h.warn) {                   // a falling sun: everything under it, golems too
        h.done = true;
        const near = units.filter(u => Math.hypot(u.x - h.x, u.y - h.y) < h.r + u.size / 2);
        near.forEach(u => hurt(u, h.dmg));
        const gb = h.golem && enemies.find(g => g.t && g.t.golemBoss && !g.dead);            // a meteor that lands on the Golem itself explodes (meteors.self)
        if (gb && Math.max(Math.abs(h.x - gb.x), Math.abs(h.y - gb.y)) < gb.r * .8 + h.r * .5) {
          damage(gb, gb.t.meteors.self, 'fire', h.x, h.y); gb.flash = 1;
          ring(gb.x, gb.y, '#ffffff', .5, gb.r, gb.r * 3.2, true); ring(gb.x, gb.y, SUN, .9, gb.r * .6, gb.r * 2.4); burst(gb.x, gb.y, '#ffb060', 50, 3, 18); burst(gb.x, gb.y, '#ffffff', 24, 3, 12);
        }
        ring(h.x, h.y, '#ffffff', .3, .2, h.r * .8, true); ring(h.x, h.y, SUN, .7, h.r * .3, h.r * 1.4); burst(h.x, h.y, SUN, 26, 3, 13);
      }
      if (h.kind === 'beam' && !h.done && h.age >= h.warn) {                     // the Golem's laser: everything in a thin path
        h.done = true;
        const ux = Math.cos(h.a), uy = Math.sin(h.a);
        units.filter(u => { const al = (u.x - h.x) * ux + (u.y - h.y) * uy, off = Math.abs((u.x - h.x) * uy - (u.y - h.y) * ux); return al > 0 && al < h.len && off < h.width / 2 + u.size / 2; }).forEach(u => hurt(u, h.dmg));
        for (let k = 0; k < 18; k++) { const al = rand(5, 60); burst(h.x + ux * al, h.y + uy * al, LASER, 3, 2, 7); }
      }
      if (h.kind === 'blight' && !h.done && h.age >= h.warn) {
        h.done = true;
        const near = units.filter(u => !u.big && Math.hypot(u.x - h.x, u.y - h.y) < h.r + u.size / 2);
        near.forEach(u => hurt(u, Math.random() < .5 ? 3 : 4));
        ring(h.x, h.y, VOID, .6, h.r * .3, h.r * 1.15); burst(h.x, h.y, VOID, 24, 3, 10);
      }
    }
    hz = hz.filter(h => h.age < h.life);
    for (const e of enemies) {
      const p = e.pulse; if (!p || e.dead) continue;
      e.pFlash = Math.max(0, e.pFlash - dt * 2);
      if (!units.length) { e.pIdle += dt; if (e.pIdle >= p.every) { e.pN = 0; e.pT = p.every; e.pArmed = false; } continue; }
      e.pIdle = 0;
      if (!e.pArmed && units.some(u => isMelee(u) && surfaceDist(e, u.x, u.y) <= p.near + u.size / 2)) { e.pArmed = true; e.flash = 1; }
      if (!e.pArmed) continue;
      e.pT -= dt;
      if (e.pT > 0) continue;
      e.pT += p.every; e.pN++; e.pFlash = 1; e.flash = 1;
      const dmg = e.pN * e.pN;
      units.slice().forEach(u => hurt(u, dmg));
      for (let k = 0; k < 6; k++) { const y = map.height * (k + .5) / 6; ring(wallX(e, y) - 4.5, y, '#cdb8ff', .6, 1, 6.5); ring(wallX(e, y) * .5, y, '#cdb8ff', .6, 1, 6.5); }
    }
  }
  // the seal at the end of the canyon (Wrath of the Dread Gods): a unit that reaches it passes into it and is safe (it comes
  // home with the survivors); a golem or the primordial counts as ten. When `seal` units have passed in, it breaks.
  function touchSeal(e) {
    for (const u of units.slice()) {
      if (nearest(e, u.x, u.y).d - u.size / 2 > CFG.range) continue;
      units.splice(units.indexOf(u), 1); u.merged = true;
      e.sealN += u.big ? 10 : 1; e.flash = 1;
      ring(u.x, u.y, VOID, .45, .2, u.big ? 4 : 1.4); burst(u.x, u.y, FE.PAL[u.el].glow, u.big ? 20 : 5, 2, 7);
      if (selected === u.id) selected = null;
      if (e.sealN >= e.seal) { e.sealN = e.seal; e.hp = 0; breakWall(e); remember(e); break; }
    }
  }

  // a column of one kind of unit appears at once at the left edge
  function spawnWave(list) {
    const n = list.length, sb = band(CFG.spawnX), mid = sb ? (sb[0] + sb[1]) / 2 : map.height / 2, gaps = list.map(u => Math.max(CFG.colSpacing, u.size * 1.15)), tot = gaps.reduce((a, b) => a + b, 0);
    let at = mid - tot / 2;
    list.forEach((u, k) => {
      u.spawned = true; u.x = CFG.spawnX + (u.big ? u.size / 2 : 0); u.y = u.big ? at + gaps[k] / 2 : mid + (k - (n - 1) / 2) * CFG.colSpacing; at += gaps[k];
      u.vx = SPD * (u.speed || 1); u.vy = 0; if (!u.big) u.cd = rand(.2, 1); u.age = 0;
      if (cross) {                                                    // a crossing: the column comes in from its own edge, facing the first checkpoint
        const c = cross.c, a = Math.atan2(c.way[0].y - c.from[1], c.way[0].x - c.from[0]), side = u.big ? (k - (n - 1) / 2) * 3 : (k - (n - 1) / 2) * CFG.colSpacing + rand(-.4, .4);
        u.x = clamp(c.from[0] + Math.cos(a) - Math.sin(a) * side, .5, map.width - .5); u.y = clamp(c.from[1] + Math.sin(a) + Math.cos(a) * side, .5, map.height - .5);
        u.vx = Math.cos(a) * SPD; u.vy = Math.sin(a) * SPD; u.face = a; u.cp = 0; u.cpT = 0; u.in = false;
        const oa = rand(0, TAU), or = Math.sqrt(Math.random()) * .8; u.ox = Math.cos(oa) * or; u.oy = Math.sin(oa) * or;       // its own spot by every checkpoint
        u.spj = rand(.85, 1.15); u.wf = rand(1.5, 3.5); u.wp = rand(0, TAU); u.wa = u.big ? .1 : rand(.15, .55);
      }
      units.push(u);
      ring(u.x, u.y, FE.PAL[u.el].glow, .35, .2, 1.5);
    });
  }

  // does this enemy stand on our side of the first standing wall? (anything behind it cannot be reached yet)
  const reachable = (e, wall) => e.kind === 'wall' ? e === wall : (!wall || e.x < wallX(wall, e.y));

  // the swarm picks one enemy together: the one nearest to its middle, and it sticks with it unless another is clearly nearer
  function chooseTarget(alive, wall, dt) {
    if (!units.length) { target = null; return; }
    let cx = 0, cy = 0; for (const u of units) { cx += u.x; cy += u.y; } cx /= units.length; cy /= units.length;
    swarm.x = cx; swarm.y = cy;
    let best = null, bd = Infinity;
    for (const e of alive) { if (scenery(e) || !reachable(e, wall)) continue; const d = surfaceDist(e, cx, cy); if (d < bd) { bd = d; best = e; } }
    if (target && !target.dead && reachable(target, wall) && target !== best && surfaceDist(target, cx, cy) <= bd + 3) best = target;
    target = best;
    // the side of the enemy the units like to stand on follows the swarm, but slowly, so they do not keep circling it
    if (target && target.kind !== 'wall') {
      const want = Math.atan2(cy - target.y, cx - target.x);
      if (target.baseA === undefined) target.baseA = want;
      else { const d = Math.atan2(Math.sin(want - target.baseA), Math.cos(want - target.baseA)); target.baseA += d * Math.min(1, dt * .5); }
    }
  }

  // the point to head for: the goal, or a point beside the enemy's body when the body is in the way
  function around(u, e, gx, gy) {
    const vx = gx - u.x, vy = gy - u.y, L2 = vx * vx + vy * vy;
    if (L2 < .01) return [gx, gy];
    const t = ((e.x - u.x) * vx + (e.y - u.y) * vy) / L2;
    if (t <= 0 || t >= 1) return [gx, gy];
    const px = u.x + vx * t, py = u.y + vy * t, Ra = e.r + u.size * .5 + .5;
    if (Math.hypot(px - e.x, py - e.y) >= Ra) return [gx, gy];
    const L = Math.sqrt(L2), nx = -vy / L, ny = vx / L, side = vx * (e.y - u.y) - vy * (e.x - u.x) > 0 ? -1 : 1;
    return [e.x + nx * Ra * 1.2 * side, e.y + ny * Ra * 1.2 * side];
  }

  function spawn(dt) {
    spawnT -= dt;
    while (spawnT <= 0 && wi < waves.length) { spawnWave(waves[wi++]); spawnT += cross ? Math.min(map.spawnGap, 5 / Math.max(1, waves.length)) : (map.spawnGap || CFG.colGap); }   // (map.spawnGap: faster waves in a pass)
    if (wi >= waves.length) spawnT = 0;
  }

  // Squads: when one of a squad engages (it has a target, or is hit), all of it does, and each goes for the nearest army unit it can
  // find wherever it is (it never gives up the chase). A squad listed `after` it (map.squads) engages with it, one step behind.
  function alertSquad(id) {
    if (!id || squadOn[id]) return;
    squadOn[id] = true;
    for (const o of enemies) if (!o.dead && o.squad === id) { o.aggroed = true; o.squadGo = true; o.thinkT = 0; if (o.kind !== 'wall') o.tgt = null; }
    const links = map.squads || {};
    for (const k in links) if (links[k].after === id) alertSquad(k);
  }
  // who an enemy goes for: of the units it can see, the one with the most health (then the nearest)
  function pickFor(e) {
    const t = e.t, seeR = t.ranged ? t.range : e.squadGo ? Infinity : e.aggroed ? Math.max(t.aggro * 3, 30) : t.aggro;
    let best = null, bm = -1, bd = Infinity;
    for (const u of units) {
      const d = Math.hypot(u.x - e.x, u.y - e.y) - e.r - u.size / 2;
      if (d > seeR) continue;
      if (u.max > bm || (u.max === bm && d < bd)) { best = u; bm = u.max; bd = d; }
    }
    if (best && e.squad) alertSquad(e.squad);                                   // it has found someone: the whole squad has
    return best;
  }

  function enemiesAct(dt, alive, wall) {
    for (const e of alive) {
      const t = e.t;
      if (e.kind === 'wall' || t.sleeps) continue;
      if (t.scenery) { sceneryAct(e, dt); continue; }
      if (t.golemBoss) { golemAct(e, dt); continue; }
      if (t.boss) { bossAct(e, dt); continue; }
      if (t.corrupt) { corruptAct(e, dt, alive); continue; }
      if (!t.cannon) e.cd = Math.max(0, e.cd - dt);                                  // (a cannon only charges while it has a target)
      e.thinkT -= dt;
      if (e.tgt && e.tgt.dead) e.tgt = null;
      if (!e.tgt && e.thinkT <= 0) { e.tgt = pickFor(e); e.thinkT = .25; }
      const u = e.tgt;
      if (!u) continue;
      if (t.cannon) e.cd = Math.max(0, e.cd - dt);
      const dx = u.x - e.x, dy = u.y - e.y, dist = Math.hypot(dx, dy) || .001, gap = dist - e.r - u.size / 2;
      const want = Math.atan2(dy, dx);
      if (t.turn) {                                                                    // a cannon swings round (its wheels turn): it cannot fire until it points at its target
        const d = Math.atan2(Math.sin(want - e.face), Math.cos(want - e.face)), st = clamp(d, -t.turn * dt, t.turn * dt);
        e.face += st; e.aimErr = Math.abs(d - st);
      } else e.face = want;
      if (t.ranged) { if (gap > t.range) e.tgt = null; else if (e.cd <= 0 && (!t.turn || e.aimErr < .05)) (t.cannon ? fireCannon : t.archer ? fireArrow : zap)(e, u); continue; }
      if (gap > t.reach) {                                                             // out of reach: walk up to it
        if (!e.squadGo && gap > Math.max(t.aggro * 3, 30)) { e.tgt = null; continue; }   // it got away (a squad does not give up)
        const st = Math.min(t.speed * dt, gap - t.reach * .5);
        e.x += dx / dist * st; e.y += dy / dist * st;
      } else if (e.cd <= 0 && !t.pacifist) {                                           // in reach: stand still and hit it (a shield bearer only stands)
        e.cd = t.every; e.swingP = 1;
        burst(u.x, u.y, '#ffffff', 4, 1, 5);
        hurt(u, t.atk);
      }
    }
    // enemies are heavy: only their own kind can shove them. They keep out of each other, out of walls they started behind, and in the map.
    const solid = alive.filter(e => e.kind !== 'wall');
    for (const e of solid) {
      if (e.t.sleeps || !e.t.speed) continue;
      for (const o of solid) {
        if (o === e) continue;
        const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || .001, over = e.r + o.r - d;
        if (over > 0) { const k = (o.t.sleeps || !o.t.speed ? 1 : .5) * over; e.x += dx / d * k; e.y += dy / d * k; }
      }
      for (const w of alive) if (w.kind === 'wall' && e.hx > w.cx) e.x = Math.max(e.x, wallX(w, e.y) + e.r + .1);
      e.x = clamp(e.x, e.r, map.width - e.r); e.y = clamp(e.y, e.r, map.height - e.r); keepIn(e, e.r);
    }
  }

  function step(dt) {
    T += dt;
    for (const p of parts) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; }
    parts = parts.filter(p => p.age < p.life);
    for (const r of rings) r.age += dt; rings = rings.filter(r => r.age < r.life);
    if (blast) blast.age += dt;
    for (const b of bolts) b.age += dt; bolts = bolts.filter(b => b.age < b.life);
    for (const b of lasers) b.age += dt; lasers = lasers.filter(b => b.age < b.life);
    for (const e of enemies) { e.flash = Math.max(0, e.flash - dt * 4); e.swingP = Math.max(0, e.swingP - dt * 3.5); if (e.cool) e.cool = Math.max(0, e.cool - dt); if (e.dead) e.deadT += dt; }
    for (const u of roster) { u.flare = Math.max(0, u.flare - dt * 4); u.heal = Math.max(0, u.heal - dt * 2); u.hit = Math.max(0, u.hit - dt * 5); u.age += dt; }
    stepOrbs(dt);
    if (over) return;
    spawn(dt);
    if (cross) { stepCross(dt); return; }
    const alive = enemies.filter(e => !e.dead);
    const wall = alive.reduce((b, e) => e.kind === 'wall' && (!b || e.cx < b.cx) ? e : b, null);   // the first wall still standing stops everyone
    chooseTarget(alive, wall, dt);
    const solid = alive.filter(e => e.kind !== 'wall' && !scenery(e));
    const noFoes = !map.enemies.some(e => e.type !== 'wall' && !(FE.ENEMIES[e.type] || {}).scenery);   // Breach the Surface, the empty maps and the wall-only maps

    // separation grid
    const grid = new Map(), G = CFG.sepDist * 1.2;                    // (the grid cell is as wide as the biggest unit needs)
    for (const u of units) { if (u.big) continue; const k = Math.floor(u.x / G) * 4096 + Math.floor(u.y / G); (grid.get(k) || grid.set(k, []).get(k)).push(u); }

    for (const u of units) {
      if (u.big) continue;                                            // golems and the primordial: stepBig
      let wx = 0, wy = 0, inRange = false;
      if (!target) { if (noFoes) wx = SPD; }                // nothing left to fight: on a map with no enemies (only walls, or nothing) units head for the right wall; on any other map they stop
      else {
        if (target.kind === 'wall') {
          const p = nearest(target, u.x, u.y), d = p.d;
          if (d > CFG.approach) { wx = (p.x - u.x) / d * SPD; wy = (p.y - u.y) / d * SPD; }
          inRange = d <= CFG.range;
        } else {
          // spread out around the enemy: every unit has its own place on a ring around it, and goes round the body to get there
          const e = target, dist = Math.hypot(u.x - e.x, u.y - e.y);
          inRange = dist - e.r <= CFG.range;
          const base = e.baseA === undefined ? Math.atan2(swarm.y - e.y, swarm.x - e.x) : e.baseA, a = base + u.slot * .95, hold = e.r + .75 + u.lay * .85;
          const gx = e.x + Math.cos(a) * hold, gy = e.y + Math.sin(a) * hold, gd = Math.hypot(gx - u.x, gy - u.y);
          if (gd > .6) {
            const [ax, ay] = around(u, e, gx, gy), L = Math.hypot(ax - u.x, ay - u.y) || 1;
            const sp = inRange ? Math.min(SPD, CFG.settleSpeed + gd * 1.5) : SPD;   // already in range: only creep
            wx = (ax - u.x) / L * sp; wy = (ay - u.y) / L * sp;
          }
        }
      }
      // a unit acts once a second: a water speck mends a hurt ally instead of hitting
      u.cd -= dt;
      if (u.cd <= 0) {
        if (u.el === 'water' && healAlly(u)) u.cd += 1 / FE.UNIT_APS;
        else if (inRange && target && !target.dead) { strike(u, target); u.cd += 1 / FE.UNIT_APS; }
        else u.cd = Math.max(0, u.cd);
      }
      if (!inRange && u.el !== 'water') u.cd = Math.max(u.cd, .15);      // (water specks keep checking for hurt allies even when they cannot attack)
      u.vx += (wx - u.vx) * Math.min(1, dt * 10); u.vy += (wy - u.vy) * Math.min(1, dt * 10);
      u.x += u.vx * dt; u.y += u.vy * dt;
    }
    // push overlapping units apart, keep them in the map, on their side of the wall, and out of the enemies' bodies
    for (const u of units) {
      if (u.big) continue;
      const gx = Math.floor(u.x / G), gy = Math.floor(u.y / G);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const cell = grid.get((gx + a) * 4096 + gy + b); if (!cell) continue;
        for (const o of cell) {
          if (o === u) continue;
          let dx = u.x - o.x, dy = u.y - o.y, d = Math.hypot(dx, dy);
          const mind = CFG.sepDist * (u.size + o.size) / (2 * CFG.unitSize);       // bigger units keep more room
          if (d >= mind) continue;
          if (d < .001) { dx = rand(-1, 1); dy = rand(-1, 1); d = Math.hypot(dx, dy) || 1; }
          const push = (mind - d) * .5; u.x += dx / d * push; u.y += dy / d * push;
        }
      }
      for (const e of solid) {                                   // heavy: the unit gives way, the enemy does not
        const dx = u.x - e.x, dy = u.y - e.y, d = Math.hypot(dx, dy) || .001, min = e.r + u.size / 2 + .05;
        if (d < min) { u.x = e.x + dx / d * min; u.y = e.y + dy / d * min; const vn = (u.vx * dx + u.vy * dy) / d; if (vn < 0) { u.vx -= vn * dx / d; u.vy -= vn * dy / d; } }
      }
      if (wall) { const lim = wallX(wall, u.y) - .5; if (u.x > lim) { u.x = lim; if (u.vx > 0) u.vx = 0; } }
      u.x = clamp(u.x, .5, map.width - .5); u.y = clamp(u.y, .5, map.height - .5); keepIn(u, u.size / 2);
    }

    stepBig(dt, wall, solid, noFoes);
    stepKnock(dt, wall);
    stepShots(dt);
    enemiesAct(dt, alive, wall);
    stepArrows(dt);
    stepEShots(dt);
    if (wall && wall.seal) touchSeal(wall);
    if (map.core && !wall) touchCore();
    stepHazards(dt);
    for (const e of enemies) if (e.kind === 'cannon') { e.wheel += Math.atan2(Math.sin(e.face - e.lastFace), Math.cos(e.face - e.lastFace)); e.lastFace = e.face; }

    if (!enemies.some(e => !e.dead && !scenery(e))) { if (!map.core || (!units.length && wi >= waves.length)) { endT += dt; if (endT > (map.core ? 2.2 : blast ? 1.9 : 1.3)) finish(true); } }   // (The Core: once every unit has gone into it)
    else if (wall && wall.seal && !units.length && wi >= waves.length) { endT += dt; if (endT > 1.2) finish(false); }   // nobody left to reach the seal
    else if (!roster.length) { endT += dt; if (endT > .9) finish(false); }
    else if (!roster.some(u => !u.def || !u.def.heal)) { endT += dt; if (endT > 1.5) finish(false); }   // only the Water Golem is left: it cannot fight
  }

  // ---------------------------------------------------------------- drawing
  function fit() {
    const f = $('c-field'); if (!f || !map) return;
    cw = f.clientWidth; ch = f.clientHeight; if (!cw) return;
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    sc = Math.min(cw / map.width, ch / map.height) * .985;                      // pixels per map unit
    ox = (cw - map.width * sc) / 2; oy = (ch - map.height * sc) / 2;
  }

  // runes (Elder Futhark style): polylines in a box from -1 to 1 tall and -.5 to .5 wide, carved in a row along a wall that has `runes`
  const RUNES = [
    [[[-.3, -1], [-.3, 1]], [[-.3, -.35], [.4, -.9]], [[-.3, .1], [.4, -.45]]],
    [[[-.35, 1], [-.35, -1], [.35, -.35], [.35, 1]]],
    [[[-.3, -1], [-.3, 1]], [[-.3, -.5], [.4, 0], [-.3, .5]]],
    [[[-.3, -1], [-.3, 1]], [[-.3, -1], [.4, -.4]], [[-.3, -.2], [.4, .4]]],
    [[[-.3, -1], [-.3, 1]], [[-.3, -1], [.35, -.55], [-.3, -.1], [.35, 1]]],
    [[[.35, -.6], [-.3, 0], [.35, .6]]],
    [[[-.4, -.8], [.4, .8]], [[.4, -.8], [-.4, .8]]],
    [[[-.3, -1], [-.3, 1]], [[.3, -1], [.3, 1]], [[-.3, -.25], [.3, .25]]],
    [[[0, -1], [0, 1]]],
    [[[.3, -1], [-.3, -.3], [.3, .3], [-.3, 1]]],
    [[[0, -1], [0, 1]], [[-.4, -.4], [0, -1], [.4, -.4]]],
    [[[-.4, -.9], [-.4, .9], [.4, -.9], [.4, .9], [-.4, -.9]]],
    [[[0, -1], [-.4, -.45], [.4, .45], [0, 1], [-.4, .45], [.4, -.45], [0, -1]]]
  ];
  function drawRunes(e, px) {
    const n = 14, h = 2.3, glow = .8 + .2 * e.flash;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let k = 0; k < n; k++) {
      const y = map.height * (k + .5) / n, x = wallX(e, y), g = RUNES[Math.floor(hs(k, 7 + e.i) * RUNES.length)];
      for (const [col, w] of [['rgba(6,9,26,.92)', 3.6], ['rgba(150,190,255,' + glow + ')', 1.3]]) {   // a dark cut with a pale glow inside it
        ctx.strokeStyle = col; ctx.lineWidth = w * px;
        for (const line of g) {
          ctx.beginPath();
          line.forEach(([gx, gy], i) => { const X = x + gx * h * .55, Y = y + gy * h * .5; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
          ctx.stroke();
        }
      }
    }
  }

  // a layer of the planet (The Core): a band from the wall's face back toward the next one. Crust: bedded rock and stones.
  // Mantle: darker, slow folds and glowing cracks. Lava: molten, with plates of cooled rock drifting on it and bubbles.
  function drawLayer(e, px, alpha) {
    const H = map.height, D = e.depth, kind = e.layer, at = (u, y) => wallX(e, y) + u * D;             // u: 0 = the face, 1 = the back
    const along = (u, wob, ph) => { for (let k = 0; k <= 32; k++) { const y = H * k / 32, x = at(u, y) + wob * Math.sin(y * .45 + ph); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } };
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); e.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let i = e.pts.length - 1; i >= 0; i--) ctx.lineTo(e.pts[i][0] + D, e.pts[i][1]);
    ctx.closePath(); ctx.clip();
    const g = ctx.createLinearGradient(e.cx, 0, e.cx + D + map.bow, 0);
    const cols = { crust: ['#6e4f34', '#53391f', '#3b2818'], mantle: ['#5e2416', '#471a12', '#2f100d'], lava: ['#ff7a1f', '#e8430f', '#a51f06'] }[kind];
    cols.forEach((c, i) => g.addColorStop(i / 2, c));
    ctx.fillStyle = g; ctx.fillRect(e.cx - 1, 0, D + map.bow + 2, H);
    const blob = (x, y, r, n, seed, spin) => { ctx.beginPath(); for (let v = 0; v < n; v++) { const a = v / n * TAU + spin, k = .65 + .5 * hs(seed + v, 11), X = x + Math.cos(a) * r * k, Y = y + Math.sin(a) * r * k; v ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.closePath(); };
    if (kind === 'crust') {
      [.24, .5, .76].forEach((u, i) => { ctx.beginPath(); along(u, .55, i * 2.1); ctx.strokeStyle = i % 2 ? 'rgba(255,214,160,.2)' : 'rgba(20,10,4,.45)'; ctx.lineWidth = .7; ctx.stroke(); });
      for (let i = 0; i < 90; i++) {
        const y = H * hs(i, 1), x = at(.06 + .9 * hs(i, 2), y);
        blob(x, y, .25 + .9 * Math.pow(hs(i, 3), 3), 6, i * 7, 0); ctx.fillStyle = i % 3 ? 'rgba(186,146,102,.55)' : 'rgba(35,22,12,.6)'; ctx.fill();
      }
    } else if (kind === 'mantle') {
      for (let i = 0; i < 5; i++) { ctx.beginPath(); along(.14 + i * .18, 1.1, i * 1.7 + T * .35); ctx.strokeStyle = i % 2 ? 'rgba(255,110,50,.2)' : 'rgba(10,2,2,.4)'; ctx.lineWidth = 1.3; ctx.stroke(); }
      ctx.lineCap = ctx.lineJoin = 'round';
      for (let i = 0; i < 15; i++) {
        let y = H * (i + hs(i, 4)) / 15, x = at(.1 + .75 * hs(i, 5), y);
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += .5 + hs(i * 5 + k, 6); y += (hs(i * 5 + k, 7) - .5) * 2.6; ctx.lineTo(x, y); }
        const q = .55 + .45 * Math.sin(T * 1.6 + i * 2);
        ctx.strokeStyle = `rgba(255,120,40,${.2 * q})`; ctx.lineWidth = .8; ctx.stroke();
        ctx.strokeStyle = `rgba(255,176,90,${.75 * q})`; ctx.lineWidth = .18; ctx.stroke();
      }
    } else {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {                                                                    // hot upwellings
        const y = (H * hs(i, 8) + T * (.5 + hs(i, 9))) % (H + 6) - 3, x = at(.1 + .8 * hs(i, 10) + .08 * Math.sin(T * .7 + i), y), r = 1.6 + 2.6 * hs(i, 11);
        ctx.globalAlpha = alpha * (.35 + .3 * Math.sin(T * 1.4 + i * 3)); ctx.drawImage(sprite('lava', '#ffd04a'), x - r, y - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = alpha;
      for (let i = 0; i < 24; i++) {                                                                    // plates of cooled rock, drifting
        const y = (H * (i + .5 * hs(i, 12)) / 24 + T * .55) % (H + 4) - 2, x = at(.12 + .76 * hs(i, 13), y);
        blob(x, y, .55 + 1.2 * hs(i, 14), 7, i * 9, T * .08 * (i % 2 ? 1 : -1));
        ctx.fillStyle = 'rgba(52,12,6,.82)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,190,70,.75)'; ctx.lineWidth = .16; ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {                                                                    // bubbles that swell and burst
        const q = (T * (.35 + .25 * hs(i, 15)) + hs(i, 16)) % 1, y = H * hs(i, 17), x = at(.1 + .8 * hs(i, 18), y);
        ctx.beginPath(); ctx.arc(x, y, .2 + 1.1 * q, 0, TAU); ctx.strokeStyle = `rgba(255,236,150,${1 - q})`; ctx.lineWidth = .2; ctx.stroke();
      }
    }
    ctx.beginPath(); along(1, 0, 0); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = .9; ctx.stroke();
    if (e.flash > .02) { ctx.fillStyle = `rgba(255,255,255,${.16 * e.flash})`; ctx.fillRect(e.cx - 1, 0, D + map.bow + 2, H); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round';                                          // the face your units strike
    ctx.beginPath(); e.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    const edge = { crust: '240,205,160', mantle: '255,140,90', lava: '255,226,120' }[kind];
    ctx.strokeStyle = `rgba(${edge},.28)`; ctx.lineWidth = 10 * px; ctx.stroke();
    ctx.strokeStyle = `rgba(${edge},${.85 + .15 * e.flash})`; ctx.lineWidth = (2.5 + 2 * e.flash) * px; ctx.stroke();
    ctx.restore();
  }
  function drawWall(e, px) {
    if (e.dead) {
      const t = e.deadT, a = Math.max(0, 1 - t / 1.1);
      if (a <= 0) return;
      if (e.layer) drawLayer(e, px, a * a);
      ctx.strokeStyle = `rgba(255,255,255,${.85 * a})`; ctx.lineWidth = 1.6 * px * e.thick; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < e.pts.length - 1; i++) {
        if (hs(i, e.i) < .3) continue;
        const dx = (hs(i, 3 + e.i) - .3) * t * 5, dy = (hs(i, 9) - .5) * t * 4;
        ctx.moveTo(e.pts[i][0] + dx, e.pts[i][1] + dy); ctx.lineTo(e.pts[i + 1][0] + dx, e.pts[i + 1][1] + dy);
      }
      ctx.stroke();
      return;
    }
    if (e.layer) {                                                 // its number sits on the layer itself, near the top
      drawLayer(e, px, 1);
      const y = 2.8, x = wallX(e, y) + e.depth / 2;
      ctx.font = `${20 * px}px "Times New Roman", serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 4 * px; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(10,5,2,.85)'; ctx.strokeText(String(e.hp), x, y);
      ctx.fillStyle = '#fff'; ctx.fillText(String(e.hp), x, y);
      return;
    }
    ctx.lineCap = 'round'; ctx.beginPath();
    e.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = `rgba(190,205,255,${.1 + .25 * e.flash})`; ctx.lineWidth = 7 * px * e.thick; ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${.78 + .22 * e.flash})`; ctx.lineWidth = (1.5 + e.flash) * px * e.thick; ctx.stroke();
    ctx.fillStyle = 'rgba(233,238,252,.85)'; ctx.font = `${17 * px}px "Times New Roman", serif`; ctx.textAlign = 'center';
    if (e.runes) drawRunes(e, px);
    if (e.towers) drawTowers(e, px);
    const y0 = map.canyon ? band(e.cx - 3)[0] + 1.6 : 0, ly = y0 + 1.7;             // (in a canyon the label sits just inside the top of the pass)
    const num = e.seal ? `${e.sealN} / ${e.seal}` : String(e.hp);
    // the number stands clear of the wall on your side: left of the curve over its whole height, past the glow (or further, labelGap)
    const edge = Math.min(wallX(e, ly - 13 * px), wallX(e, ly + 2 * px)) - (3.5 * e.thick + 5) * px;
    const lx = Math.min(edge - ctx.measureText(num).width / 2, wallX(e, ly) - e.labelGap);
    ctx.fillStyle = e.seal ? '#d9ccff' : 'rgba(233,238,252,.85)'; ctx.fillText(num, lx, ly);
    if (e.flag) {                                                  // a small flag on a pole, to the right of the wall's upper end
      ctx.save(); ctx.translate(0, y0);
      const fx = wallX(e, y0) + 1.3 + .3 * e.thick, w = Math.sin(T * 3) * .25;
      ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.3 * px;
      ctx.beginPath(); ctx.moveTo(fx, .5); ctx.lineTo(fx, 4.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx, .5); ctx.lineTo(fx + 2.3, 1.35 + w); ctx.lineTo(fx, 2.2); ctx.closePath();
      ctx.fillStyle = 'rgba(190,205,255,.18)'; ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // a fortified wall (w.towers): battlements along its back, and round towers with banners spread along it
  function drawTowers(e, px) {
    const H = map.height, n = e.towers, side = e.sgn > 0 ? 1 : -1, off = .55 * e.thick + .5;
    ctx.fillStyle = 'rgba(6,9,26,.95)'; ctx.strokeStyle = 'rgba(220,228,255,.7)'; ctx.lineWidth = px;
    for (let y = 1; y < H - .6; y += 1.5) { const x = wallX(e, y) + off; ctx.beginPath(); ctx.rect(x, y - .4, .7, .8); ctx.fill(); ctx.stroke(); }
    for (let k = 0; k < n; k++) {
      const y = H * (k + .5) / n, x = wallX(e, y) + .15 * e.thick, r = 1.3 + .1 * e.thick;        // (built into the wall, clear of what stands behind it)
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = `rgba(230,236,255,${.75 + .25 * e.flash})`; ctx.lineWidth = 1.4 * px; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, r * .6, 0, TAU); ctx.strokeStyle = 'rgba(190,205,255,.35)'; ctx.stroke();
      const wv = Math.sin(T * 3 + k) * .2;                                       // a banner
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y - r - 2.2); ctx.lineTo(x + 1.6, y - r - 1.7 + wv); ctx.lineTo(x, y - r - 1.2); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2 * px; ctx.stroke();
      ctx.fillStyle = 'rgba(255,211,107,.35)'; ctx.fill(); ctx.fillStyle = 'rgba(6,9,26,.95)';
    }
    void side;
  }
  // the sea at the right edge of a shore map (map.sea): a band of water with waves rolling in
  function drawSea(px) {
    const W = map.width, H = map.height, x0 = W - 5;
    const g = ctx.createLinearGradient(x0, 0, W, 0); g.addColorStop(0, 'rgba(40,110,200,0)'); g.addColorStop(1, 'rgba(40,110,200,.35)');
    ctx.fillStyle = g; ctx.fillRect(x0, 0, 5, H);
    ctx.strokeStyle = 'rgba(150,200,255,.45)'; ctx.lineWidth = px;
    for (let k = 0; k < 3; k++) {
      const q = (T * .25 + k / 3) % 1, x = W - .5 - q * 4;
      ctx.globalAlpha = Math.sin(Math.PI * q); ctx.beginPath();
      for (let y = 0; y <= H; y += 1) ctx[y ? 'lineTo' : 'moveTo'](x + Math.sin(y * .6 + k) * .35, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // an enemy's health, in the same style as a wall's: the number above it, and a thin ring around it with one segment (and a
  // little divider) for each hit point. Bodies with a lot of health (the giant) get a plain ring that simply drains.
  function drawHealth(e, px) {
    const R = e.r + .65, n = e.max <= 12 ? e.max : 0, top = e.y - R - (e.t && e.t.wizard ? e.r * 1.5 * e.t.wizard : 0);
    ctx.lineCap = 'butt'; ctx.lineWidth = 2.2 * px;
    if (n) {
      const seg = TAU / n, gap = Math.min(.18, seg * .3);
      for (let i = 0; i < n; i++) {
        const a0 = -Math.PI / 2 + i * seg + gap / 2;
        ctx.strokeStyle = i < e.hp ? `rgba(215,225,255,${.7 + .3 * e.flash})` : 'rgba(190,205,255,.1)';
        ctx.beginPath(); ctx.arc(e.x, e.y, R, a0, a0 + seg - gap); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(190,205,255,.1)'; ctx.beginPath(); ctx.arc(e.x, e.y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(215,225,255,${.7 + .3 * e.flash})`; ctx.beginPath(); ctx.arc(e.x, e.y, R, -Math.PI / 2, -Math.PI / 2 + TAU * e.hp / e.max); ctx.stroke();
    }
    if (e.t && e.t.golemBoss) return;                                  // (the Golem's number is drawn later, over the units)
    ctx.fillStyle = 'rgba(233,238,252,.85)'; ctx.font = `${17 * px}px "Times New Roman", serif`; ctx.textAlign = 'center';
    ctx.fillText(String(e.hp), e.x, top - .5);
  }

  function drawWeapon(e, px) {
    const w = e.t.weapon; if (!w) return;
    if (w === 'spear') { drawSpear(e, px); return; }
    const wa = e.face + .85 - 1.7 * Math.sin(Math.PI * (1 - e.swingP)), ca = Math.cos(wa), sa = Math.sin(wa);   // rests at the side, chops across the way it faces
    const len = e.r * (w === 'club' ? .95 : w === 'sword' ? 1.45 : 1.25), bx = e.x + ca * e.r * .92, by = e.y + sa * e.r * .92, tx = e.x + ca * (e.r + len), ty = e.y + sa * (e.r + len);
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(190,205,255,${.12 + .2 * e.swingP})`; ctx.lineWidth = Math.max(6 * px, e.r * .5); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = Math.max(1.8 * px, e.r * (w === 'club' ? .2 : w === 'sword' ? .08 : .1)); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
    if (w === 'club') { ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(tx, ty, e.r * .27, 0, TAU); ctx.fill(); }
    if (w === 'sword') {                                                           // a crossguard at the hilt
      const gx = bx + ca * e.r * .18, gy = by + sa * e.r * .18, g = e.r * .32;
      ctx.lineWidth = Math.max(1.6 * px, e.r * .12); ctx.beginPath(); ctx.moveTo(gx - sa * g, gy + ca * g); ctx.lineTo(gx + sa * g, gy - ca * g); ctx.stroke();
    }
  }
  // a spear, twice as long as a knight's sword: held at the side, pointing where its bearer faces, and thrust forward to strike
  function drawSpear(e, px) {
    const len = 2 * 1.45 * FE.ENEMIES.knight.r, jab = Math.sin(Math.PI * (1 - e.swingP)) * 1.4, y = e.r * 1.05, tip = e.r + len + jab, head = 1.2;
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.face);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.7 * px; ctx.beginPath(); ctx.moveTo(-e.r + jab, y); ctx.lineTo(tip - head, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tip, y); ctx.lineTo(tip - head * .7, y - .38); ctx.lineTo(tip - head, y); ctx.lineTo(tip - head * .7, y + .38); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // a shield bearer's shield: a tall curved plate across its whole front, wider than its body
  function drawTowerShield(e, px) {
    const r = e.r, h = r * 1.5, f = e.flash;
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.face);
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(r * .55, -h); ctx.quadraticCurveTo(r * 1.85, 0, r * .55, h); ctx.lineTo(r * 1.05, h); ctx.quadraticCurveTo(r * 2.5, 0, r * 1.05, -h); ctx.closePath();
    ctx.fillStyle = 'rgba(30,38,72,.97)'; ctx.fill(); ctx.fillStyle = `rgba(190,205,255,${.18 + .3 * f})`; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.7 * px; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(r * 1.45, 0, r * .17, 0, TAU); ctx.fill();          // the boss
    ctx.restore();
  }
  // a knight's shield: a thick arc on the side it faces
  function drawShield(e, px) {
    const R = e.r + .35;
    ctx.lineCap = 'butt'; ctx.strokeStyle = `rgba(190,205,255,${.35 + .3 * e.flash})`; ctx.lineWidth = e.r * .45;
    ctx.beginPath(); ctx.arc(e.x, e.y, R, e.face - .75, e.face + .75); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.4 * px; ctx.stroke();
  }
  // the cannon, seen from above like a ship's cannon: the barrel is the whole enemy (a tapered tube with a rounded rear, bands and
  // a lip), on an axle with a big wheel each side. When it swings round the wheels turn (e.wheel), in opposite directions.
  function drawCannon(e, px) {
    const r = e.r, H = r * 1.1, f = e.flash;
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.face);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.3 * px;
    ctx.beginPath(); ctx.moveTo(-.15 * r, -.95 * r); ctx.lineTo(-.15 * r, .95 * r); ctx.stroke();               // the axle
    const wl = .9 * r, ww = .3 * r, step = wl / 4;
    for (const sd of [-1, 1]) {
      const cy = sd * .78 * r, x0 = -.15 * r - wl / 2;
      ctx.beginPath(); ctx.rect(x0, cy - ww / 2, wl, ww);
      ctx.fillStyle = 'rgba(6,9,26,.95)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
      ctx.lineWidth = 1.1 * px; ctx.strokeStyle = 'rgba(190,205,255,.75)';
      const ph = ((sd * e.wheel * .8 * r) % step + step) % step;                                               // spokes roll along the wheel
      for (let k = -1; k <= 4; k++) { const x = x0 + ph + k * step; if (x > x0 + .02 && x < x0 + wl - .02) { ctx.beginPath(); ctx.moveTo(x, cy - ww / 2); ctx.lineTo(x, cy + ww / 2); ctx.stroke(); } }
    }
    const body = () => {
      ctx.beginPath(); ctx.moveTo(-H + .35 * r, -.4 * r); ctx.lineTo(H, -.3 * r); ctx.lineTo(H, .3 * r); ctx.lineTo(-H + .35 * r, .4 * r);
      ctx.quadraticCurveTo(-H - .08 * r, 0, -H + .35 * r, -.4 * r); ctx.closePath();
    };
    body(); ctx.fillStyle = 'rgba(6,9,26,.95)'; ctx.fill();
    ctx.fillStyle = `rgba(190,205,255,${.05 + .14 * f})`; ctx.fill();
    ctx.strokeStyle = `rgba(190,205,255,${.1 + .25 * f})`; ctx.lineWidth = 7 * px; ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${.78 + .22 * f})`; ctx.lineWidth = (1.5 + f) * px; ctx.stroke();
    ctx.lineWidth = 1.1 * px; ctx.strokeStyle = 'rgba(255,255,255,.5)';
    for (const bx of [-.35 * r, .3 * r]) { const hw = (.35 + .05 * (bx / r + 1)) * r; ctx.beginPath(); ctx.moveTo(bx, -hw); ctx.lineTo(bx, hw); ctx.stroke(); }   // bands
    ctx.restore();
  }
  // the cannon's mouth. Right after a shot it flares, then dims almost to nothing for about a second; after that it glows
  // brighter and brighter until the next shot (e.cd counts the charge down, e.cool the dimming).
  function drawMouth(e, px) {
    const ch = 1 - e.cd / e.t.every, ramp = clamp((ch - .2) / .8, 0, 1), cool = e.cool || 0;
    const b = cool > 0 ? .1 + .9 * cool : .1 + .9 * Math.pow(ramp, 1.6);        // 0.1 = dim, 1 = about to fire
    // no visible opening: the glow sits at the very end of the barrel and only the half outside it can be seen, as if the light
    // were inside the barrel and only what escapes shows
    const H = e.r * 1.1, g = e.r * (.3 + 1.1 * b);
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.face);
    ctx.beginPath(); ctx.rect(H, -e.r * 4, e.r * 4, e.r * 8); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, b * 1.1); ctx.drawImage(sprite('laser', LASER), H - g, -g, g * 2, g * 2);
    if (b > .45) { const h = g * .45; ctx.globalAlpha = (b - .45) / .55; ctx.drawImage(sprite('laserhot', '#fff0e0'), H - h, -h, h * 2, h * 2); }
    ctx.restore();
  }
  // the archer's bow: an arc on the side it faces, with a string that is drawn back (and an arrow nocked) just before it shoots
  function drawBow(e, px) {
    const R = e.r * 1.45, sp = .85, f = e.face, pull = clamp(1 - e.cd / .7, 0, 1);
    const ax = e.x + Math.cos(f - sp) * R, ay = e.y + Math.sin(f - sp) * R, bx = e.x + Math.cos(f + sp) * R, by = e.y + Math.sin(f + sp) * R;
    const mr = R * Math.cos(sp) - pull * e.r * .6, mx = e.x + Math.cos(f) * mr, my = e.y + Math.sin(f) * mr;
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 1.5 * px;
    ctx.beginPath(); ctx.arc(e.x, e.y, R, f - sp, f + sp); ctx.stroke();
    ctx.lineWidth = 1 * px; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(mx, my); ctx.lineTo(bx, by); ctx.stroke();
    if (pull > 0) { ctx.strokeStyle = `rgba(255,255,255,${.4 + .5 * pull})`; ctx.lineWidth = 1.2 * px; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(e.x + Math.cos(f) * (R + .5), e.y + Math.sin(f) * (R + .5)); ctx.stroke(); }
  }
  function drawHat(e, px) {
    const r = e.r, by = e.y - r * .7, tip = by - r * 1.5, charge = e.cd < .8 ? 1 - e.cd / .8 : 0;
    ctx.save(); ctx.translate(e.x, by); ctx.scale(e.t.wizard, e.t.wizard); ctx.translate(-e.x, -by);   // (an elite wizard's hat is bigger)
    px /= e.t.wizard;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(e.x - r * .72, by); ctx.quadraticCurveTo(e.x - r * .05, by - r * .8, e.x + r * .22, tip); ctx.quadraticCurveTo(e.x + r * .35, by - r * .7, e.x + r * .72, by); ctx.closePath();
    ctx.fillStyle = 'rgba(190,205,255,.1)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(e.x - r * 1.05, by); ctx.lineTo(e.x + r * 1.05, by); ctx.stroke();                       // the brim
    if (charge > 0) { const g = r * 1.9 * charge; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .9 * charge; ctx.drawImage(sprite('zap', ZAP), e.x + r * .22 - g, tip - g, g * 2, g * 2); ctx.restore(); }
    ctx.restore();
  }
  function drawZzz(e, px) {
    ctx.textAlign = 'left';
    for (let k = 0; k < 3; k++) {
      const ph = (T * .4 + k / 3) % 1, a = Math.sin(Math.PI * ph);
      ctx.font = `italic ${(11 + 9 * ph) * px}px "Times New Roman", serif`;
      ctx.fillStyle = `rgba(233,238,252,${.8 * a})`;
      ctx.fillText(k % 2 ? 'z' : 'Z', e.x + e.r * .55 + ph * e.r * 1.2 + Math.sin(ph * 6 + k) * .25, e.y - e.r * .5 - ph * e.r * 2.3);
    }
  }
  function drawFoe(e, px) {
    if (e.t && e.t.golemBoss) { drawGolemBoss(e, px); return; }
    if (e.t && e.t.turbo && !e.dead) {
      const g = e.r * (2.1 + .25 * Math.sin(T * 14 + e.i));
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .5; ctx.drawImage(sprite('turbo', '#ff5a1e'), e.x - g, e.y - g, g * 2, g * 2); ctx.restore();
    }
    if (e.dead) {                                                // the shell breaks into arcs that drift apart and fade
      const t = e.deadT, a = Math.max(0, 1 - t / 1.1);
      if (a <= 0) return;
      ctx.strokeStyle = `rgba(255,255,255,${.85 * a})`; ctx.lineWidth = 1.6 * px; ctx.lineCap = 'round';
      for (let k = 0; k < 9; k++) {
        const a0 = k / 9 * TAU + hs(k, e.i) * .25, mid = a0 + .3, drift = t * (1.5 + hs(k, 3) * 4);
        ctx.beginPath(); ctx.arc(e.x + Math.cos(mid) * drift, e.y + Math.sin(mid) * drift, e.r, a0, a0 + .6); ctx.stroke();
      }
      return;
    }
    if (e.kind === 'cannon') { drawCannon(e, px); drawMouth(e, px); drawHealth(e, px); return; }
    if (e.t.boss) { drawSunEater(e, px); drawHealth(e, px); return; }
    if (e.t.corrupt) { drawCorrupt(e, px); return; }
    const f = e.flash;
    drawWeapon(e, px);
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU);
    ctx.fillStyle = `rgba(6,9,26,.9)`; ctx.fill();                                              // opaque, so a weapon never shows through the body
    ctx.fillStyle = `rgba(190,205,255,${.05 + .14 * f})`; ctx.fill();
    ctx.strokeStyle = `rgba(190,205,255,${.1 + .25 * f})`; ctx.lineWidth = 7 * px; ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${.78 + .22 * f})`; ctx.lineWidth = (1.5 + f) * px; ctx.stroke();
    if (e.kind === 'giant' || e.kind === 'golem' || e.kind === 'primordial') { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = px; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * .8, 0, TAU); ctx.stroke(); }
    if (e.t.wizard) drawHat(e, px);
    if (e.t.archer) drawBow(e, px);
    if (e.t.shield) drawShield(e, px);
    if (e.t.towerShield) drawTowerShield(e, px);
    if (e.t.elite) { ctx.setLineDash([.5, .45]); ctx.strokeStyle = 'rgba(255,230,170,.75)'; ctx.lineWidth = px; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * .65, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    if (e.t.sleeps) drawZzz(e, px);
    drawHealth(e, px);
  }

  // ---------------------------------------------------------------- the canyon maps: rock, the cliff dwellers, what they throw
  function drawCanyon(px) {
    const c = map.canyon, W = map.width, H = map.height;
    const edge = (side, off) => c.map(([x, a, b]) => [x, side ? b + off : a - off]);
    for (const side of [0, 1]) {
      const pts = edge(side, 0), y0 = side ? H : 0;
      ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(0, pts[0][1]); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(W, pts[pts.length - 1][1]); ctx.lineTo(W, y0); ctx.closePath();
      ctx.fillStyle = '#070912'; ctx.fill();
      ctx.save(); ctx.clip();
      for (let k = 1; k <= 5; k++) {                                     // strata: the cliff edge echoed deeper into the rock
        const q = edge(side, k * 1.6 + k * k * .25);
        ctx.beginPath(); q.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.strokeStyle = `rgba(190,200,240,${.16 - k * .025})`; ctx.lineWidth = px; ctx.stroke();
      }
      for (let i = 0; i < 26; i++) {                                     // cracks
        const x = hs(i, side + 2) * W, b = band(x), y = side ? b[1] + 1 + hs(i, 5) * 9 : b[0] - 1 - hs(i, 5) * 9, a = hs(i, 7) * TAU;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 1.4, y + Math.sin(a) * 1.4); ctx.lineTo(x + Math.cos(a + .7) * 2.4, y + Math.sin(a + .7) * 2.4);
        ctx.strokeStyle = 'rgba(190,200,240,.1)'; ctx.stroke();
      }
      ctx.restore();
      ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(200,210,250,.1)'; ctx.lineWidth = 6 * px; ctx.stroke();
      ctx.strokeStyle = 'rgba(215,222,250,.55)'; ctx.lineWidth = 1.4 * px; ctx.stroke();
    }
  }
  function drawScenery(e, px) {
    const t = e.t, f = e.flash, x = e.x, y = e.y, r = e.r;
    ctx.lineJoin = ctx.lineCap = 'round';
    const stroke = (a, w) => { ctx.strokeStyle = `rgba(225,230,250,${a})`; ctx.lineWidth = w * px; ctx.stroke(); };
    if (t.storm || t.rubble) {                                            // a small temple on the cliff (or what is left of it)
      const broken = !!t.rubble;
      ctx.beginPath(); ctx.rect(x - r * 1.3, y + r * .55, r * 2.6, r * .3); ctx.fillStyle = '#0b0e1c'; ctx.fill(); stroke(.6, 1.3);
      for (let k = 0; k < 4; k++) {
        const cx = x - r * .95 + k * r * .63, h = broken ? r * (.25 + hs(k, 4) * .8) : r * 1.1;
        ctx.beginPath(); ctx.rect(cx - r * .12, y + r * .55 - h, r * .24, h); ctx.fillStyle = '#0b0e1c'; ctx.fill(); stroke(.55, 1.1);
      }
      if (!broken) {
        ctx.beginPath(); ctx.moveTo(x - r * 1.35, y - r * .55); ctx.lineTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.35, y - r * .55); ctx.closePath();
        ctx.fillStyle = '#0b0e1c'; ctx.fill(); stroke(.7, 1.3);
        const g = .35 + .65 * f + .15 * Math.sin(T * 6) + (e.charge > 0 ? 1 - e.charge / t.bigCharge : 0);   // a storm gathers over it (and swells while the big bolt builds)
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, g);
        ctx.drawImage(sprite('zap', ZAP), x - r * 1.4, y - r * 2.5, r * 2.8, r * 2.8);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      } else for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.rect(x - r * 1.6 + hs(k, 9) * r * 3.2, y + r * .35 + hs(k, 11) * r * .2, r * .35, r * .22); stroke(.35, 1); }
    }
    if (t.ghost) {                                                        // the ghost of Xeros the Sun-Starved, huge and faint over the pass
      const bob = Math.sin(T * 1.3) * .6, a = .55 + .35 * f, top = y - r * 1.6 + bob;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .35 + .4 * f;
      ctx.drawImage(sprite('void', VOID), x - r * 2.6, y - r * 2.8 + bob, r * 5.2, r * 5.2);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();                                                    // a hooded shape that frays into wisps below
      ctx.moveTo(x, top);
      ctx.bezierCurveTo(x + r * 1.1, top, x + r * 1.3, y + bob, x + r * 1.5, y + r * 1.4 + bob);
      for (let k = 0; k <= 6; k++) { const wx = x + r * 1.5 - k * r * .5, wy = y + r * 1.4 + bob + (k % 2 ? -r * .45 : 0) + Math.sin(T * 3 + k) * .4; ctx.lineTo(wx, wy); }
      ctx.bezierCurveTo(x - r * 1.3, y + bob, x - r * 1.1, top, x, top);
      ctx.fillStyle = `rgba(18,12,40,${.65 * a})`; ctx.fill();
      ctx.strokeStyle = `rgba(190,170,255,${.7 * a})`; ctx.lineWidth = 1.4 * px; ctx.stroke();
      for (const s of [-1, 1]) {                                          // eyes like dead suns
        ctx.beginPath(); ctx.arc(x + s * r * .32, top + r * .75, r * .1 + f * r * .05, 0, TAU);
        ctx.fillStyle = `rgba(235,225,255,${.85 + .15 * f})`; ctx.fill();
      }
      ctx.font = `italic ${13 * px}px "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(205,190,255,.75)';
      ctx.fillText('Xeros the Sun-Starved', x, y + r * 2.4 + bob);
    }
  }
  // the ground in front of a pulsing runic wall. Asleep: a dashed line marks how close wakes it. Awake: the whole field in front
  // fills with light as the next pulse charges, and flashes when it lands.
  function drawPulse(e, px) {
    const p = e.pulse; if (!p || e.dead) return;
    const q = e.pArmed ? 1 - clamp(e.pT / p.every, 0, 1) : 0;
    if (e.pArmed || e.pFlash > 0) {
      ctx.beginPath(); ctx.moveTo(0, 0);
      e.pts.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.lineTo(0, map.height); ctx.closePath(); ctx.fillStyle = `rgba(190,165,255,${.03 + .1 * q * q + .35 * e.pFlash})`; ctx.fill();
    } else {
      ctx.setLineDash([.8, .8]); ctx.beginPath(); e.pts.forEach(([x, y], i) => i ? ctx.lineTo(x - p.near, y) : ctx.moveTo(x - p.near, y));
      ctx.strokeStyle = 'rgba(205,185,255,.45)'; ctx.lineWidth = px; ctx.stroke(); ctx.setLineDash([]);
    }
    const n = e.pN + 1;
    ctx.font = `${13 * px}px "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(215,200,255,.85)';
    ctx.fillText(e.pArmed ? `next pulse: ${n * n}` : 'it wakes when you come close', wallX(e, 3.4) - 10, 3.4);
  }
  function drawHazards(px) {
    if (!hz.length) return;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, map.width, map.height); ctx.clip();          // (a spear flies on past the map's edge)
    for (const h of hz) {
      if (h.kind === 'spear') {                                           // a dark spear: a black core with a violet edge, then it fades
        const a = Math.pow(1 - h.age / h.life, 1.3);
        ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(h.x1, h.y1); ctx.lineTo(h.x2, h.y2);
        ctx.strokeStyle = rgba(VOID, .4 * a); ctx.lineWidth = (4 + 6 * a) * px; ctx.stroke();
        ctx.strokeStyle = `rgba(20,10,40,${.95 * a})`; ctx.lineWidth = (1.2 + 2 * a) * px; ctx.stroke();
      } else if (h.kind === 'flare') {                                    // a wedge that fills with light, then flashes
        const w = clamp(h.age / h.warn, 0, 1), a = h.done ? 1 - (h.age - h.warn) / (h.life - h.warn) : w;
        ctx.beginPath(); ctx.moveTo(h.x + Math.cos(h.a - h.arc) * h.r0, h.y + Math.sin(h.a - h.arc) * h.r0); ctx.arc(h.x, h.y, h.r1, h.a - h.arc, h.a + h.arc); ctx.arc(h.x, h.y, h.r0, h.a + h.arc, h.a - h.arc, true); ctx.closePath();
        ctx.fillStyle = h.done ? `rgba(255,200,110,${.45 * a})` : `rgba(255,190,90,${.06 + .16 * w})`; ctx.fill();
        if (!h.done) { ctx.setLineDash([.7, .7]); ctx.strokeStyle = rgba(SUN, .4 + .5 * w); ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.setLineDash([]); }
      } else if (h.kind === 'meteor') {                                   // a falling sun: a ring on the ground and a light dropping onto it
        if (h.age < 0) continue;
        const w = clamp(h.age / h.warn, 0, 1);
        if (!h.done) {
          ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fillStyle = `rgba(255,190,90,${.08 + .2 * w})`; ctx.fill();
          ctx.setLineDash([.6, .6]); ctx.strokeStyle = rgba(SUN, .5 + .4 * w); ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.setLineDash([]);
          const fy = h.y - (1 - w) * 16;
          ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(sprite('sun', SUN), h.x - 2, fy - 2, 4, 4); ctx.globalCompositeOperation = 'source-over';
        }
      } else if (h.kind === 'beam') {                                     // the Golem's laser: a thin line that flickers, then a bright beam that fades
        const w = clamp(h.age / h.warn, 0, 1), ex = h.x + Math.cos(h.a) * h.len, ey = h.y + Math.sin(h.a) * h.len;
        ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(ex, ey);
        if (!h.done) { ctx.setLineDash([1.2, .8]); ctx.strokeStyle = rgba(LASER, .25 + .5 * w); ctx.lineWidth = 1.5 * px; ctx.stroke(); ctx.setLineDash([]); }
        else {
          const a = Math.pow(1 - (h.age - h.warn) / (h.life - h.warn), 1.2);
          ctx.strokeStyle = rgba(LASER, .5 * a); ctx.lineWidth = h.width * (1.3 + .6 * a); ctx.stroke();
          ctx.strokeStyle = `rgba(255,240,230,${.95 * a})`; ctx.lineWidth = h.width * .45 * a + .1; ctx.stroke();
        }
      } else if (h.kind === 'blight') {                                   // a warning ring that closes in, then a dark burst
        const w = clamp(h.age / h.warn, 0, 1);
        if (!h.done) {
          ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fillStyle = `rgba(30,15,60,${.15 + .35 * w})`; ctx.fill();
          ctx.setLineDash([.6, .6]); ctx.strokeStyle = rgba(VOID, .4 + .5 * w); ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(h.x, h.y, h.r * (1 - w * .85), 0, TAU); ctx.strokeStyle = rgba(VOID, .7); ctx.stroke();
        } else {
          const a = 1 - (h.age - h.warn) / (h.life - h.warn);
          ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fillStyle = `rgba(40,20,80,${.5 * a})`; ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    const slide = tripOffset();
    if (slide > cw * 1.2) return;                                         // the travel intro: the battlefield is still far away
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (ox + slide), dpr * oy);
    const px = 1 / sc;
    if (cross) FE.drawCross(ctx, map.cross, T, px, !!map.restored);
    else { ctx.strokeStyle = 'rgba(190,205,255,.1)'; ctx.lineWidth = px; ctx.strokeRect(0, 0, map.width, map.height); }

    for (const e of enemies) if (e.kind === 'wall') { drawPulse(e, px); drawWall(e, px); }
    if (map.sea) drawSea(px);
    if (map.core) drawCore(px);
    if (map.canyon) drawCanyon(px);                                         // the rock hides the walls' ends outside the pass
    for (const e of enemies) if (e.kind !== 'wall') scenery(e) ? drawScenery(e, px) : drawFoe(e, px);

    // units: a small square with a soft glow of its element. The glow is quiet while it waits and flares to full strength
    // when the unit hits something (or heals someone), so you can see who is doing damage.
    ctx.globalCompositeOperation = 'lighter';
    for (const u of units) {
      if (u.big) continue;
      const glFull = Math.max(u.size * 2.6, 24 * px), f = u.flare, gl = glFull * (.78 + .22 * f), born = Math.min(1, u.age / .25);
      ctx.globalAlpha = (.2 + .55 * f) * born;
      ctx.drawImage(sprite(u.el), u.x - gl, u.y - gl, gl * 2, gl * 2);
      if (u.heal > 0) { const hg = glFull * (.9 + .3 * u.heal); ctx.globalAlpha = .75 * u.heal; ctx.drawImage(sprite('heal', HEAL), u.x - hg, u.y - hg, hg * 2, hg * 2); }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    for (const u of units) {
      if (u.big) continue;
      const s = u.size, p = FE.PAL[u.el], k = Math.min(1, u.age / .2), q = s * k;
      ctx.fillStyle = p.glow; ctx.fillRect(u.x - q / 2, u.y - q / 2, q, q);
      const h = u.heal, cs = q / 2 * (1 + .45 * h);                       // a healed unit's core flashes light blue (and swells a little)
      ctx.fillStyle = h > .02 ? blend(p.core, HEAL, Math.min(1, h * 1.5)) : p.core; ctx.fillRect(u.x - cs / 2, u.y - cs / 2, cs, cs);
      if (u.hit > 0) { ctx.fillStyle = `rgba(255,255,255,${.85 * u.hit})`; ctx.fillRect(u.x - q / 2, u.y - q / 2, q, q); }
      if (u.id === selected) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * px; ctx.strokeRect(u.x - s * .85, u.y - s * .85, s * 1.7, s * 1.7); }
      if (u.hp < u.max) { ctx.fillStyle = p.glow; ctx.fillRect(u.x - s / 2, u.y + s * .7, s * u.hp / u.max, 2 * px); }
    }
    // golems and the primordial (bigunits.js), then what they throw. They are too tanky for pips: their health is a number.
    for (const u of units) if (u.big) FE.BIG.draw(ctx, u, dpr * sc, T);
    for (const s of shots) FE.BIG.shot(ctx, s, dpr * sc, T);
    for (const s of eshots) FE.BIG.shot(ctx, s, dpr * sc, T);
    ctx.textAlign = 'center';
    for (const u of units) {
      if (!u.big) continue;
      const top = u.y - u.size * (u.big === 'prim' ? .95 : .78);
      ctx.font = `${15 * px}px "Times New Roman", serif`; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(FE.fmt(Math.ceil(u.hp)), u.x + px, top + px);
      ctx.fillStyle = u.hp < u.max * .3 ? '#ffb0a0' : '#f2f5ff'; ctx.fillText(FE.fmt(Math.ceil(u.hp)), u.x, top);
      if (u.shieldMax) { ctx.font = `${12 * px}px "Times New Roman", serif`; ctx.fillStyle = u.shield > 0 ? 'rgba(223,244,252,.9)' : 'rgba(223,244,252,.35)'; ctx.fillText(u.shield > 0 ? `shield ${Math.ceil(u.shield)}` : 'shield down', u.x, top - 16 * px); }
      if (u.id === selected) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * px; ctx.strokeRect(u.x - u.size * .7, u.y - u.size * .7, u.size * 1.4, u.size * 1.4); }
    }

    for (const e of enemies) if (e.t && e.t.golemBoss && !e.dead) {      // the Golem's health number: over the units, so it can always be read
      ctx.textAlign = 'center'; ctx.font = `${17 * px}px "Times New Roman", serif`;
      const top = e.y - (e.r + .65) - .5;
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(String(e.hp), e.x + px, top + px);
      ctx.fillStyle = 'rgba(233,238,252,.95)'; ctx.fillText(String(e.hp), e.x, top);
    }

    drawHazards(px);
    ctx.globalCompositeOperation = 'lighter';
    for (const b of bolts) {                                              // lightning: there at once, then it fades
      const a = Math.pow(1 - b.age / b.life, 1.4);
      ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath();
      b.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.strokeStyle = rgba(ZAP, (b.big ? .5 : .4) * a); ctx.lineWidth = (b.big ? 16 : 6) * px; ctx.stroke();
      ctx.strokeStyle = `rgba(255,252,225,${.95 * a})`; ctx.lineWidth = (b.big ? 5 : 1.7) * px; ctx.stroke();
      if (b.forks) for (const [p, q] of b.forks) {
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
        ctx.strokeStyle = rgba(ZAP, .4 * a); ctx.lineWidth = 7 * px; ctx.stroke(); ctx.strokeStyle = `rgba(255,252,225,${.9 * a})`; ctx.lineWidth = 2 * px; ctx.stroke();
      }
    }
    for (const b of lasers) {                                             // lasers: there at once, then they thin out and fade
      const a = Math.pow(1 - b.age / b.life, 1.4);
      ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.strokeStyle = rgba(LASER, .35 * a); ctx.lineWidth = (3 + 9 * a) * px; ctx.stroke();
      ctx.strokeStyle = `rgba(255,238,225,${.95 * a})`; ctx.lineWidth = (.6 + 2.2 * a) * px; ctx.stroke();
    }
    ctx.lineCap = 'round';
    for (const a of arrows) {                                             // arrows: small white lines
      ctx.strokeStyle = 'rgba(190,205,255,.3)'; ctx.lineWidth = 4 * px; ctx.beginPath(); ctx.moveTo(a.x - a.c * 1.5, a.y - a.s * 1.5); ctx.lineTo(a.x, a.y); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5 * px; ctx.stroke();
    }
    for (const o of orbs) {                                               // the tiny water orbs
      const g = 1.1; ctx.globalAlpha = .9; ctx.drawImage(sprite('heal', HEAL), o.x - g, o.y - g, g * 2, g * 2);
      ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(o.x, o.y, .2, 0, TAU); ctx.fill();
    }
    for (const r of rings) {
      const q = r.age / r.life, rad = lerp(r.r0, r.r1, easeOut(q));
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU);
      if (r.fill) { ctx.fillStyle = rgba(r.c, .5 * (1 - q)); ctx.fill(); }
      ctx.strokeStyle = rgba(r.c, .85 * (1 - q)); ctx.lineWidth = (2.2 - 1.2 * q) * px; ctx.stroke();
    }
    for (const q of parts) { ctx.fillStyle = rgba(q.c, 1 - q.age / q.life); ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, TAU); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (blast) {                                                          // the Golem's explosion: a white flash and shock rings that sweep the field
      const a = blast.age, fl = Math.max(0, 1 - a / 1.3);
      ctx.fillStyle = `rgba(255,248,235,${.85 * fl * fl})`; ctx.fillRect(-ox / sc, -oy / sc, cw / sc, ch / sc);
      for (const [d, c] of [[0, '255,255,255'], [.18, '255,190,120'], [.36, '255,140,90']]) {
        const q = clamp((a - d) / 1.1, 0, 1); if (q <= 0 || q >= 1) continue;
        ctx.beginPath(); ctx.arc(blast.x, blast.y, 3 + q * 90, 0, TAU); ctx.strokeStyle = `rgba(${c},${.9 * (1 - q)})`; ctx.lineWidth = (10 * (1 - q) + 1) * px; ctx.stroke();
      }
    }
  }

  // ---------------------------------------------------------------- the row of unit tags along the bottom
  // sorted by lowest health percentage, then highest max health. Units that are unhurt share one tag per kind.
  // Each tag has a health bar with a divider between hit points, and glows light blue when its unit is healed.
  const hpBar = (hp, max) => {
    if (max > 24) return `<span class="hpb solid"><s class="on" style="width:${(hp / max * 100).toFixed(0)}%"></s></span>`;
    let h = ''; for (let i = 0; i < max; i++) h += `<s${i < hp ? ' class="on"' : ''}></s>`;
    return `<span class="hpb">${h}</span>`;
  };
  function drawTags() {
    const groups = {}, singles = [];
    for (const u of roster) { if (u.hp >= u.max && !u.big) (groups[u.el] = groups[u.el] || []).push(u); else singles.push(u); }
    const list = singles.map(u => ({ pct: u.hp / u.max, max: u.max, atk: u.atk || 0, name: u.name, u, us: [u] }));
    for (const el in groups) { const g = groups[el]; list.push({ pct: 1, max: g[0].max, atk: g[0].atk || 0, name: g[0].name, el, g, us: g }); }
    list.sort((a, b) => a.pct - b.pct || b.max - a.max || b.atk - a.atk || a.name.localeCompare(b.name));
    const total = roster.filter(u => !u.dead).length;                                // the grey tag in front: everyone still alive
    const sig = total + '#' + list.map(t => t.u ? `u${t.u.id}:${Math.ceil(t.u.hp)}:${Math.ceil(t.u.shield || 0)}:${t.u.id === selected}` : `c${t.el}:${t.g.length}:${t.g.some(u => u.id === selected)}`).join('|');
    const box = $('c-tags');
    if (sig !== tagSig) {
      tagSig = sig;
      box.innerHTML = `<div class="ctag total" data-el="total">Total<i>&times;${total}</i></div>` + list.map(t => t.u
        ? `<button class="ctag${t.u.id === selected ? ' sel' : ''}${t.u.big ? ' big' : ''}" data-el="${t.u.el}" data-uid="${t.u.id}" type="button">${t.name}<i>${FE.fmt(Math.ceil(t.u.hp))}/${FE.fmt(t.u.max)}${t.u.shieldMax ? ` · shield ${Math.ceil(t.u.shield)}` : ''}</i>${hpBar(t.u.hp, t.u.max)}</button>`
        : `<button class="ctag${t.g.some(u => u.id === selected) ? ' sel' : ''}" data-el="${t.el}" data-clump="${t.el}" type="button">${t.name}<i>&times;${t.g.length}</i>${hpBar(t.max, t.max)}</button>`).join('');
    }
    const kids = Array.from(box.children).slice(1);                                    // the glow when healed (the order matches the list: the signature says so)
    for (let i = 0; i < kids.length && i < list.length; i++) {
      let h = 0; for (const u of list[i].us) if (u.heal > h) h = u.heal;
      const v = h.toFixed(2);
      if (kids[i]._h !== v) { kids[i]._h = v; kids[i].style.setProperty('--heal', v); }
    }
  }

  // ---------------------------------------------------------------- loop and input
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(.05, (now - last) / 1000); last = now;
    if (!C.active || FE.view !== 3 || document.hidden || !cw) return;
    if (running && !paused && !modal) {
      const total = raw * CFG.speeds[speedIdx] * CFG.timeScale, n = Math.max(1, Math.ceil(total / .03));
      for (let i = 0; i < n; i++) step(total / n);
    }
    if (trip) { stepTrip(raw); if (trip) drawTrip(); }
    { const g = C.active && enemies && enemies.find(e => e.t && e.t.golemBoss);                     // the boss fight: its health is in the title
      const t = g ? `${map.name}: ${Math.ceil(g.hp)}/${g.max}` : (map ? map.name : ''), el = $('c-title'); if (el.textContent !== t) el.textContent = t; }
    draw(); drawTags();
  }

  function pick(e) {
    const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left - ox) / sc, my = (e.clientY - r.top - oy) / sc;
    let best = null, bd = Math.max(1, 12 / sc);
    for (const u of units) { const d = Math.hypot(u.x - mx, u.y - my); if (d < bd) { bd = d; best = u; } }
    selected = best ? best.id : null;
    drawTags();
  }

  FE.buildCombat = function () {
    cv = $('c-cv'); ctx = cv.getContext('2d');
    const tr = document.createElement('div'); tr.className = 'trip'; tr.id = 'trip'; tr.hidden = true;
    tr.innerHTML = '<canvas id="trip-cv" aria-hidden="true"></canvas><div class="trip-letter" id="trip-letter" aria-live="polite"></div><button class="trip-btn" id="trip-cont" type="button">Click to Continue</button>';
    $('c-field').appendChild(tr);
    tripCv = $('trip-cv'); tripCtx = tripCv.getContext('2d');
    tr.addEventListener('click', e => { if (trip) { e.stopPropagation(); tripContinue(); } });
    addEventListener('keydown', e => {
      if (!trip || trip.phase !== 'travel' || FE.view !== 3 || !C.active || modal) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); tripContinue(); }
      else if (e.key === 'Escape') { e.preventDefault(); tripSkip(); }
    }, true);
    new ResizeObserver(() => { fit(); tripFit(); }).observe($('c-field'));
    cv.addEventListener('pointerdown', e => { if (C.active && !over) pick(e); });
    $('c-start').addEventListener('click', startBattle);
    $('c-retreat').addEventListener('click', askRetreat);
    $('c-pause').addEventListener('click', () => { paused = !paused; $('c-pause').textContent = paused ? 'Resume' : 'Pause'; $('c-paused').hidden = !paused; });
    $('c-speed').addEventListener('click', () => { speedIdx = (speedIdx + 1) % CFG.speeds.length; $('c-speed').innerHTML = CFG.speeds[speedIdx] + '&times;'; });
    $('c-tags').addEventListener('click', e => {
      const b = e.target.closest('.ctag'); if (!b || b.classList.contains('total')) return;
      if (b.dataset.uid) { const id = +b.dataset.uid; selected = selected === id ? null : id; }
      else {
        const g = roster.filter(u => !u.big && u.el === b.dataset.clump && u.hp >= u.max), cur = g.find(u => u.id === selected);
        selected = cur ? null : (g.find(u => u.spawned) || g[0] || {}).id || null;
      }
      drawTags();
    });
    requestAnimationFrame(frame);
  };
});
