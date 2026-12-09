/* bigunits.js - how golems (tier 2) and primordials (tier 3) look on the battlefield, and their projectiles. Drawing only: how
 * they move and fight is in combat.js. The shapes come from the team's Golems and Primordials mock-ups (Crag Brawler, Ember Crown,
 * Twister and Orb Salvo). The mock-ups are drawn in their own pixels, with a golem body 100 across and a primordial body 300
 * across, so every drawing here is scaled from those numbers to the unit's size in map units.
 *
 * Every animation is tied to the unit's attack clock (u.cd counting down to the next hit, u.def.every long), so a hit always
 * lands at the moment of the animation that shows it. Load after effects.js and before combat.js. */
FE.module(function (FE) {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const hs = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const PAL = { fire: { c: '#ff6a33', c2: '#ffb36b' }, earth: { c: '#b9884e', c2: '#e0b97e' }, water: { c: '#3d8bf0', c2: '#8cc4ff' }, air: { c: '#bfe6f5', c2: '#ffffff' } };
  let g, K = 1, col = PAL.fire;            // the context, mock-up pixels -> device pixels (for glows, which ignore the transform), the element colours

  // ---- the mock-ups' drawing helpers, in mock-up pixels ----
  function sq(x, y, s, o = {}) {
    const c = o.col || col.c; g.save(); g.translate(x, y); g.rotate(o.rot || 0);
    g.shadowColor = c; g.shadowBlur = (o.glow ?? 14) * K; g.fillStyle = c; g.globalAlpha = o.a ?? 1;
    g.fillRect(-s / 2, -s / 2, s, s); g.shadowBlur = 0;
    if (o.bd) { g.strokeStyle = '#000'; g.lineWidth = o.bd * 2; g.strokeRect(-s / 2, -s / 2, s, s); }
    if (o.core !== 0) { g.fillStyle = o.cc || '#fff'; const c2 = s * (o.core || .5); g.fillRect(-c2 / 2, -c2 / 2, c2, c2); }
    g.restore();
  }
  function ring(x, y, s, c, w, a, rot) {
    g.save(); g.translate(x, y); g.rotate(rot || 0); g.strokeStyle = c; g.lineWidth = w; g.globalAlpha = clamp(a, 0, 1); g.shadowColor = c; g.shadowBlur = 12 * K;
    g.strokeRect(-s / 2, -s / 2, s, s); g.restore();
  }
  function poly(pts, fill, o = {}) {
    g.save(); g.globalAlpha = o.a ?? 1; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    if (o.glow) { g.shadowColor = o.gc || fill; g.shadowBlur = o.glow * K; }
    g.fillStyle = fill; g.fill(); g.shadowBlur = 0;
    if (o.bd) { g.strokeStyle = '#000'; g.lineWidth = o.bd * 2; g.lineJoin = 'round'; g.stroke(); }
    g.restore();
  }
  function line(pts, c, w, a, glow) {
    g.save(); g.globalAlpha = clamp(a ?? 1, 0, 1); g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowColor = c; g.shadowBlur = (glow ?? 10) * K;
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore();
  }
  function core(x, y, s, c, a, glow) { g.save(); g.globalAlpha = a ?? 1; g.fillStyle = c || '#fff'; g.shadowColor = c || '#fff'; g.shadowBlur = (glow ?? 40) * K; g.fillRect(x - s / 2, y - s / 2, s, s); g.restore(); }
  function body(x, y, o = {}) { sq(x, y, o.s || 300, { col: o.col || col.c, glow: o.glow ?? 40, core: 0, bd: 1.5, a: o.a }); }
  function clip(x, y, s, fn) { g.save(); g.beginPath(); g.rect(x - s / 2 + 2, y - s / 2 + 2, s - 4, s - 4); g.clip(); fn(); g.restore(); }

  // begin drawing a unit: move to it, turn to face its enemy (only left or right: the bodies are squares), and scale the
  // mock-up's pixels to map units. side = the mock-up's body size (100 for a golem, 300 for a primordial).
  function begin(ctx, u, k, side) {
    g = ctx; col = PAL[u.el];
    const f = u.size / side, dir = u.face && Math.cos(u.face) < -.3 ? -1 : 1;
    K = f * k;
    g.save(); g.translate(u.x, u.y);
    // every golem and the Crag Brawler turn their whole body toward the target (smoothly); combat.js throws from the turned body too
    // (only the golems and the Crag Brawler turn: the other primordials stay upright and aim from the side of the body nearest the enemy)
    if (u.big === 'golem' || u.el === 'earth') { const to = u.face || 0, from = u.turn ?? to, d = Math.atan2(Math.sin(to - from), Math.cos(to - from)); u.turn = from + d * .16; g.rotate(u.turn); }
    g.scale(f, f); void dir;
    if (u.born < 1) { g.globalAlpha = u.born; g.scale(.6 + .4 * u.born, .6 + .4 * u.born); }
  }
  // where the unit is in its attack: 0 just after a hit, 1 at the next one. P = the animation's length, at = when in it the hit
  // lands. Returns the mock-up's own clock, which passes `at` exactly when the hit lands.
  const phase = (u, P, at) => { const q = 1 - clamp(u.cd / u.def.every, 0, 1); return ((q * P + at) % P + P) % P; };

  // ================================================================ golems (tier 2): a 100 px body, 32 px fists
  const DIRT = ['#8a5f34', '#a47440', '#6b6258', '#d0aa70', '#5a5147'];
  function earthGolem(u, T) {                      // charge and slam: fists pull back and flare, then slam forward
    const P = 2.6, ph = phase(u, P, 1.65);
    let h, ch;
    if (ph < 1.5) { h = -ease(ph / 1.5); ch = ph / 1.5; } else if (ph < 1.65) { h = -1 + (ph - 1.5) / .15 * 1.6; ch = 1; } else { h = .6 * Math.max(0, 1 - (ph - 1.65) / .6); ch = Math.max(0, 1 - (ph - 1.65) / .5); }
    if (!u.busy) { h *= .25; ch *= .4; }
    const since = T - (u.hitT || -9), bob = ph < 1.5 ? -ch * 6 : since < .25 ? 4 * (1 - since / .25) : 0;
    if (since < .8) { const q = since / .8; ring(bob, 0, 100 + q * 140, col.c, 2, (1 - q) * .55); }
    [-1, 1].forEach(d => sq(10 + h * 62, d * (86 + h * 6), 32 + ch * 6, { glow: 8 + ch * 16, core: .3 + ch * .45, bd: 1 }));
    sq(bob, 0, 100, { glow: 12 + ch * 22, core: .45 + ch * .22, bd: 1 });
  }
  function fireGolem(u, T) {                       // no arms: the core swells, the fireball leaves (combat.js), the core resets
    const P = 3, ph = phase(u, P, 1.5), c = ph < 1.5 ? ph / 1.5 : Math.max(0, 1 - (ph - 1.5) / .25), cc = u.busy ? c : c * .3;
    sq(0, 0, 100, { glow: 20 + cc * 24, core: .5 + cc * .16, bd: 1 });
    if (u.busy && ph > .7 && ph < 1.5) sq(56, 0, 18 + 30 * (ph - .7) / .8, { glow: 26, core: .55, rot: T * 3, a: .9 });
  }
  function waterGolem(u, T) {                      // a diamond ripple spreads from the core: that is the heal
    const P = 3, ph = phase(u, P, 1), ch = Math.min(ph, 1), lift = ph < 1 ? ease(ph) : Math.max(0, 1 - (ph - 1) / .6);
    if (ph > 1) for (let k = 0; k < 2; k++) { const q = (ph - 1 - k * .18) / 1.6; if (q > 0 && q < 1) ring(0, 0, (70 + q * 230) * 1.414, col.c2, 2.5 - k, (1 - q) * .85, Math.PI / 4); }
    [-1, 1].forEach(d => sq(10 - lift * 34, d * 86, 32, { glow: 14 + lift * 14, core: .3 + lift * .3, bd: 1 }));
    sq(0, 0, 100, { glow: 22 + ch * 14, core: .5 + ch * .14 + Math.sin(T * 3) * .03, bd: 1 });
  }
  function airGolem(u, T) {                        // a dome shell, and fast jabs forward
    const r0 = 256 * FE.GOLEM.size / u.size;                          // (the dome keeps its size whatever size the body is)
    if (u.shield > 0) {
      const a = .35 + .55 * (u.shield / u.shieldMax), fl = u.domeHit || 0;
      g.save(); g.fillStyle = `rgba(255,255,255,${.05 + .1 * fl})`; g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = (12 + 20 * fl) * K; g.lineWidth = 2 + 3 * fl; g.globalAlpha = a;
      g.beginPath(); g.arc(0, 0, r0, 0, TAU); g.fill(); g.stroke(); g.shadowBlur = 0; g.globalAlpha = .25 * a; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, r0 - 8, 0, TAU); g.stroke(); g.restore();
    }
    const speed = u.busy ? 8 : 2.5;
    [-1, 1].forEach((d, i) => {
      const f = k => { const sw = Math.sin((T - k * .025) * speed + i * Math.PI); return [10 - sw * 38, d * (84 + sw * 14), sw]; };
      if (u.busy) for (let k = 4; k > 0; k--) { const [x, y] = f(k); sq(x, y, 32, { core: 0, glow: 0, a: .09 * (5 - k) / 1.5 }); }
      const [x, y, sw] = f(0), ce = Math.pow(Math.max(0, ((1 - sw) / 2 - .6) / .4), 2);
      sq(x, y, 32 + ce * 6, { glow: 16 + ce * 22, core: .4 + ce * .4, bd: 1 });
    });
    sq(0, 0, 100, { glow: 24, core: .6 + Math.sin(T * 4) * .04, bd: 1 });
  }

  // ================================================================ primordials (tier 3): a 300 px body
  const ROCK = ['#6e4a2a', '#835a32', '#99703f', '#5b3d24'];
  function rock(x, y, r, seed, rot = 0) {
    const n = 8, pts = [];
    for (let i = 0; i < n; i++) { const a = rot + i / n * TAU, d = r * (.72 + hs(seed + i) * .55); pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
    poly(pts, ROCK[Math.floor(hs(seed) * 4)], { bd: 1.5 });
    for (let i = 0; i < n; i += 2) poly([[x, y], pts[i], pts[(i + 1) % n]], i % 4 ? '#000' : '#e0b97e', { a: .18 });
  }
  function cracks(x, y, a, c) {
    [[-1, -1], [1, -.7], [-.8, 1], [1, .9]].forEach(([dx, dy], i) => { const p = [[x, y]]; for (let k = 1; k <= 4; k++) p.push([x + dx * k * 36 + (hs(i * 9 + k) - .5) * 34, y + dy * k * 36 + (hs(i * 13 + k) - .5) * 34]); line(p, c, 5, a, 14); });
  }
  // one punch: -1 = cocked back, 1 = landed
  const jab = d => d < -.4 || d > .35 ? 0 : d < -.12 ? -ease((d + .4) / .28) : d < 0 ? -1 + (d + .12) / .12 * 2 : 1 - ease(d / .35);
  function cragBrawler(u, T) {                     // craggy outgrowths; the fists take turns: one-two jabs
    const y = Math.sin(T * 1.5) * 4;
    [[-150, -120, 62], [-70, -165, 56], [40, -170, 48], [125, -140, 40], [-175, -20, 66], [-168, 95, 54], [-115, 162, 46], [20, 170, 36], [110, 156, 42], [160, -60, 30]]
      .forEach(([a, b, r], i) => rock(a, y + b, r, i * 11 + 3, i));
    body(0, y, { glow: 34 }); clip(0, y, 300, () => cracks(0, y, .6, '#ffe2ab')); core(0, y, 96, '#fff1d4');
    [[-118, -118, 40], [-130, 60, 30], [100, 118, 34], [-30, -140, 26]].forEach(([a, b, r], i) => rock(a, y + b, r, i * 17 + 5, i * 2));
    const next = u.hits % 2 ? 1 : -1;                     // the fist that throws the next punch
    [-1, 1].forEach((d, i) => {
      let h = jab(T - (u.fistT && u.fistT[d] || -9));                          // the punch it just threw
      if (d === next && u.busy && u.cd < .4) h = Math.min(h, jab(-u.cd));   // and the one it is winding up
      const reach = 265, fy = y + d * (165 - Math.max(h, 0) * 105), fx = h < 0 ? 190 + h * 95 : 190 + (reach + 30 - 190) * h;
      if (h > .3) [2, 1].forEach(k => sq(fx - k * 38, fy, 92, { col: col.c, core: 0, glow: 0, a: .13 * (3 - k) }));
      rock(fx, fy, 66 + Math.max(0, -h) * 10, 40 + i * 7, d * .3);
    });
  }
  const ball = (x, y, s, rot) => sq(x, y, s, { col: '#ff6a33', glow: 40, core: .55, cc: '#fff3d0', rot, bd: 1.5 });
  function emberCrown(u, T) {                      // a living sun: a spinning ember corona, and fireballs flung from its halo
    for (let i = 0; i < 14; i++) {
      const a = T * .45 + i / 14 * TAU, r = 222 + Math.sin(T * 3 + i) * 10, s = i % 2 ? 34 : 56;
      sq(Math.cos(a) * r, Math.sin(a) * r, s, { col: i % 2 ? '#ffb36b' : '#ff4a22', glow: 22, core: .35, cc: '#fff3d0', rot: a + Math.PI / 4, bd: 1 });
    }
    [0, 1].forEach(i => ring(0, 0, 326 + i * 26 + Math.sin(T * 4 + i * 2) * 8, i ? '#c8261a' : '#ff8a3d', 7 - i * 3, .8 - i * .3, Math.sin(T * 1.3 + i) * .07));
    body(0, 0, { col: '#e8431f', glow: 60 });
    clip(0, 0, 300, () => [[250, '#ff6a33'], [200, '#ff9a45'], [150, '#ffc766']].forEach(([s, c], i) => sq(0, 0, s + Math.sin(T * 3 + i * 1.4) * 10, { col: c, core: 0, glow: 30, rot: (i % 2 ? -1 : 1) * T * (.35 + i * .2) })));
    core(0, 0, 104 + Math.sin(T * 5) * 6, '#fff6dc', 1, 70);
    if (u.busy) {                                  // the next fireball gathers at its own spot, out in the air above and around it
      const [sx, sy] = FE.BIG.spot(u), q = 1 - clamp(u.cd / u.def.every, 0, 1);
      line([[sx * .42, sy * .42], [sx, sy]], '#ffb36b', 8, q * .6, 20); ball(sx, sy, 82 * q, T * 5);
    }
  }
  function swirl(x, y, rx, ry, a0, len, w, a) {
    const p = []; for (let k = 0; k <= 24; k++) { const an = a0 + len * k / 24; p.push([x + Math.cos(an) * rx, y + Math.sin(an) * ry]); }
    for (let k = 0; k < 4; k++) line(p.slice(k * 6, k * 6 + 7), k > 2 ? '#fff' : '#bfe6f5', w * (.3 + k * .25), a * (.25 + k * .25), 14);
  }
  function twisterShape(px, py, h, T) {
    const n = 13;
    for (let i = 0; i < n; i++) { const q = i / (n - 1), y = py + h / 2 - q * h, rx = h * (.07 + q * q * .33 + q * .05), ox = Math.sin(T * 9 + i * .7) * h * .05 * q; swirl(px + ox, y, rx, rx * .28, T * 14 + i * 1.1, 4.9, 7 + q * 9, .95); }
  }
  function twister(u, T) {                         // winds whip up as it charges, then the tornado leaves (combat.js)
    const q = u.busy ? 1 - clamp(u.cd / u.def.every, 0, 1) : .1, ch = ease(q), y = -20 + Math.sin(T * 2) * 9;
    const sp = u.spin || 0;                        // (combat.js turns it: faster as the charge builds)
    for (let i = 0; i < 6; i++) { const rx = 165 - i * 26; swirl(Math.sin(T * 4 + i) * i * 5, y + 160 + i * 28, rx, rx * .2, T * 8 + i * 1.4, 4.6, 15 - i * 1.6, .9); }
    for (let i = 0; i < 3; i++) swirl(0, y - 80 + i * 85, 235 + (i % 2) * 25, 62, sp + Math.PI + i * 2.1, 2.6, 14, .5);
    [[362, .14, .9], [324, .24, -1.4]].forEach(([s, a, v], i) => sq(0, y, s, { col: '#bfe6f5', a, core: 0, glow: 20, rot: Math.sin(T * v + i) * .22 }));
    body(0, y, { glow: 50 });
    clip(0, y, 300, () => { for (let i = 0; i < 5; i++) swirl(0, y, 50 + i * 27, 50 + i * 27, (i % 2 ? -1 : 1) * T * (3.4 - i * .35) + i * 1.9, 3.4, 11, 1); });
    core(0, y, 92 + ch * 22, '#ffffff', 1, 60);
    for (let i = 0; i < 3; i++) swirl(0, y - 50 + i * 80, 225 + (i % 2) * 30, 56, sp + i * 2.1, 2.8, 18, 1);
    if (u.busy && q > .3) { const [sx, sy] = FE.BIG.spot(u); twisterShape(sx, sy, 60 + ease((q - .3) / .7) * 300, T); }   // (gathers on the side facing the enemy)
  }
  function orbSalvo(u, T) {                        // a rippling liquid shell with trailing tendrils; orbs orbit it and fire one by one
    const ch = .3 + .4 * Math.sin(T * 1.6), y = -15 + Math.sin(T * 1.4) * 12;
    for (let i = 0; i < 5; i++) {
      const bx = -125 + i * 62;
      for (let k = 11; k >= 0; k--) { const f = k / 11; sq(bx - f * f * (70 - i * 8) + Math.sin(T * 2.4 + i * 1.3 - k * .55) * 34 * f, y + 135 + k * (15 + (i % 2) * 3), 52 - k * 3.6, { col: k > 7 ? '#8cc4ff' : '#2866c8', glow: 12, core: 0, bd: 1, rot: Math.sin(T * 2 + i - k * .4) * .35 * f }); }
    }
    const shell = (pad, amp, c, a, sp) => {
      const h = 150 + pad, p = [], n = 14;
      [[-1, -1, 1, 0], [1, -1, 0, 1], [1, 1, -1, 0], [-1, 1, 0, -1]].forEach(([sx, sy, dx, dy], e) => {
        for (let k = 0; k < n; k++) { const w = Math.sin(k / n * Math.PI * 4 + T * sp + e * 1.7) * amp * Math.sin(k / n * Math.PI); p.push([sx * h + dx * k / n * h * 2 + dy * w, y + sy * h + dy * k / n * h * 2 - dx * w]); }
      });
      poly(p, c, { a, glow: 34, bd: 1.5 });
    };
    shell(38, 17 + ch * 10, '#1a4fb0', .55, 3); shell(8, 10 + ch * 6, '#3d8bf0', 1, -4);
    clip(0, y, 280, () => { for (let i = 0; i < 14; i++) { const by = y + 160 - ((T * (30 + hs(i) * 45) + hs(i + 30) * 320) % 320), s = 10 + hs(i + 60) * 26; ring(-140 + hs(i + 9) * 280, by, s, '#bfe0ff', 3, .75, Math.PI / 4); } });
    core(0, y, 94 + ch * 26, '#eaf6ff', 1, 60);
    // the six orbs leave in one quick burst (orb 0 first), then all six grow back together until the next burst
    const left = u.burstLeft || 0, load = 1 - clamp(u.cd / u.def.every, 0, 1);
    for (let i = 0; i < 6; i++) {
      if (left > 0 && i < 6 - left) continue;      // already fired in this burst
      const a = T * 1.1 + i / 6 * TAU, ox = Math.cos(a) * (245 + ch * 20), oy = y + Math.sin(a) * (215 + ch * 15);
      const grow = left > 0 ? 1 : .2 + .8 * load;
      FE.BIG.orb(ox, oy, (58 + ch * 10) * grow, T * 2 + i);
    }
  }

  const GOLEM_DRAW = { earth: earthGolem, fire: fireGolem, water: waterGolem, air: airGolem };
  const PRIM_DRAW = { earth: cragBrawler, fire: emberCrown, air: twister, water: orbSalvo };
  FE.BIG = {
    // k = device pixels per map unit
    draw(ctx, u, k, T) {
      const gol = u.big === 'golem';
      begin(ctx, u, k, gol ? 100 : 300);
      (gol ? GOLEM_DRAW : PRIM_DRAW)[u.el](u, T);
      if (u.hit > 0) { g.globalAlpha = .55 * u.hit; g.fillStyle = '#fff'; g.fillRect(gol ? -50 : -150, gol ? -50 : -150, gol ? 100 : 300, gol ? 100 : 300); }
      g.restore(); g.globalAlpha = 1;
    },
    // Ember Crown and Twister: where the next fireball / tornado gathers (mock-up pixels): outside the body, on the side nearest
    // the enemy, with a little volatility (u.sp.j, a random angle picked afresh after every attack). The spot follows the enemy
    // while it charges. combat.js throws from there and then clears u.sp.
    spot(u) {
      if (!u.sp) u.sp = { j: (Math.random() * 2 - 1) * .6, r: u.el === 'fire' ? 300 + Math.random() * 120 : 330 };
      const a = (u.face || 0) + u.sp.j;
      return [Math.cos(a) * u.sp.r, Math.sin(a) * u.sp.r + (u.el === 'air' ? 10 : 0)];
    },
    orb(x, y, s, rot) { sq(x, y, s, { col: '#3d8bf0', glow: 28, core: .45, cc: '#eaf6ff', rot, bd: 1.5 }); ring(x, y, s * 1.28, '#8cc4ff', 3, .7, -rot); },
    // a projectile on its way: s.kind is fireball, ember, orb or twister. s.size = its size in map units.
    shot(ctx, s, k, T) {
      // the twister is drawn at the scale it had while it charged on the primordial (360 mock-up pixels tall), so its
      // lines and glow keep the same weight once it flies; drawn at 100 they were 3.6 times too thick and it looked blurred
      const side = s.kind === 'twister' ? 360 : 100;
      g = ctx; const f = s.size / side; K = f * k;
      g.save(); g.translate(s.x, s.y); g.scale(f, f);
      if (s.kind === 'twister') { col = PAL.air; twisterShape(0, 0, 360, T); }
      else if (s.kind === 'orb') FE.BIG.orb(0, 0, 100, s.age * 9);
      else { col = PAL.fire; ball(0, 0, 100, s.age * 7); }
      g.restore(); g.globalAlpha = 1;
    }
  };
});
