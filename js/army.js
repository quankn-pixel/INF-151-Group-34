/* army.js - layer 2, the Army tab and the unit list. Each unit you own is a faintly glowing dot that drifts around the left
 * side like a firefly, easing away from the edges. Buying condenses new dots into being. Units are made from crystals of their
 * own element. Venture Forth (combat.js) sends them all into battle. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, CAP = 150;           // at most CAP dots are drawn per element; the counts stay exact
  const rand = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeOut = p => 1 - Math.pow(1 - p, 3);
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };

  // dot sizes follow the combat sizes (UNITS size), measured from the smallest kind, which keeps the size every dot used to have
  const SZ = {}; { const min = Math.min(...FE.UNITS.map(u => u.size || 1)); FE.UNITS.forEach(u => { SZ[u.id] = (u.size || 1) / min; }); }
  const dots = [], spr = {};
  let cv, ctx, W = 0, H = 0, T = 0, prev = performance.now(), scatter = false;

  // a soft round glow, drawn once per element colour
  function sprite(el) {
    if (spr[el]) return spr[el];
    const k = document.createElement('canvas'); k.width = k.height = 64;
    const g = k.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32), c = FE.PAL[el].glow;
    gr.addColorStop(0, rgba(c, 1)); gr.addColorStop(.25, rgba(c, .55)); gr.addColorStop(.6, rgba(c, .12)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (spr[el] = k);
  }

  // anim: the dot condenses into being (a ring closes in, a flash, the dot settles); otherwise it is simply there
  function spawn(el, anim) {
    const m = 36, a = rand(TAU), sp = rand(9, 20);
    dots.push({ el, x: rand(m, Math.max(m + 1, W - m)), y: rand(m, Math.max(m + 1, H - m)), a, sp, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, p: rand(TAU), w: rand(.4, 1), age: anim ? 0 : 9 });
  }
  const have = el => { let n = 0; for (const d of dots) if (d.el === el) n++; return n; };

  // every dot starts over from a random spot: asked for when the army tab or layer 2 is opened, done once it is on screen
  FE.scatterDots = () => { scatter = true; };
  function doScatter() {
    const m = 36;
    for (const d of dots) {
      d.x = rand(m, Math.max(m + 1, W - m)); d.y = rand(m, Math.max(m + 1, H - m));
      d.a = rand(TAU); d.vx = Math.cos(d.a) * d.sp; d.vy = Math.sin(d.a) * d.sp;
    }
    scatter = false;
  }

  // dots follow the counts (loading a save, or a change made while the tab was hidden)
  function sync() {
    FE.UNITS.forEach(({ id }) => {
      const want = Math.min(FE.state.units[id], CAP);
      let n = have(id);
      for (; n < want; n++) spawn(id, false);
      for (let i = dots.length - 1; n > want && i >= 0; i--) if (dots[i].el === id) { dots.splice(i, 1); n--; }
    });
  }

  // how many crystals one click spends: 1, or 10 while shift is held, or 100 while ctrl is held (ctrl wins if both are down)
  let held = { shift: false, ctrl: false };
  const buyQty = m => { const c = m ? m.ctrlKey || m.metaKey : held.ctrl, s = m ? m.shiftKey : held.shift; return c ? 100 : s ? 10 : 1; };   // m: a click (its own key state), or none: the keys held now
  const buyLabel = id => { const q = buyQty(); return `${q} ${id} crystal${q === 1 ? '' : 's'}`; };
  function refreshBuy() {                                  // the button text and whether it can be pressed follow the keys
    const q = buyQty();
    FE.UNITS.forEach(({ id }) => {
      const b = $('ub-' + id); if (!b) return;
      text(b, buyLabel(id));
      const off = FE.state.crystals[id] < q; if (b.disabled !== off) b.disabled = off;
    });
  }

  FE.buyUnit = function (id, q) {
    const s = FE.state, u = FE.UNITS.find(x => x.id === id), n = q || 1;
    if (!u || s.crystals[id] < n) return;
    s.crystals[id] -= n; s.units[id] += u.per * n;
    if (W > 0 && !$('pane-army').hidden) { let c = have(id); for (let i = 0; i < u.per * n && c < CAP; i++, c++) spawn(id, true); }
    FE.render(); FE.save();
  };

  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    if (!W) return;                                          // the tab is hidden: leave the dots alone (they used to be squashed into a corner)
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const d of dots) { d.x = clamp(d.x, 6, Math.max(7, W - 6)); d.y = clamp(d.y, 6, Math.max(7, H - 6)); }
  }

  // ---- golems and the primordial on the army tab (the Golem Gravity mock-up). Every light is drawn toward the golems near it;
  // the primordial sits in the middle and pulls everything into orbit around it, and only the golems get its sideways swirl.
  // Golems do not pull each other. A golem or primordial that fell in battle is drawn faint until it is back. ----
  const bodies = [], fx = [];
  const BCOL = { air: '#cfeaff', water: '#3b8cf0', earth: '#c89a62', fire: '#ff5a2e' };
  const centre = () => [W / 2, H * .72];                 // below the crystal counts, so they stay readable
  function syncBodies() {
    const s = FE.state, want = [];
    s.cores.forEach((c, i) => { if (c.el) want.push({ key: 'g' + i, kind: 'golem', el: c.el, c }); });
    if (s.prim.el) want.push({ key: 'p', kind: 'prim', el: s.prim.el, c: s.prim });
    for (let i = bodies.length - 1; i >= 0; i--) if (!want.some(w => w.key === bodies[i].key && w.el === bodies[i].el)) bodies.splice(i, 1);
    want.forEach(w => {
      if (bodies.some(b => b.key === w.key)) return;
      const [cx, cy] = centre(), th = rand(TAU), r = rand(120, Math.max(130, Math.min(W, H) * .4));
      const b = { key: w.key, kind: w.kind, el: w.el, x: cx + Math.cos(th) * r, y: cy + Math.sin(th) * r, vx: rand(-15, 15), vy: rand(-15, 15), ph: rand(1), acc: 0, age: 0 };
      b.dir = ((b.x - cx) * b.vy - (b.y - cy) * b.vx) >= 0 ? -1 : 1;
      bodies.push(b);
    });
    bodies.forEach(b => { const w = want.find(x => x.key === b.key); b.ready = FE.coreReady(w.c); b.back = w.c.readyAt; });
  }
  // a pull toward the middle (the primordial), with a sideways swirl that turns the fall into an orbit (sw)
  function orbit(o, dt, A, sw) {
    if (A <= 0) return;
    const [cx, cy] = centre(), dx = cx - o.x, dy = cy - o.y, r = Math.sqrt(dx * dx + dy * dy) || 1;
    let q = 1; if (r < 90) { q = r / 90; q *= q; }
    const nx = dx / r, ny = dy / r, d = o.dir || 1, tx = -ny * d, ty = nx * d;
    o.vx += nx * A * q * dt; o.vy += ny * A * q * dt;
    const vt = o.vx * tx + o.vy * ty, vtar = Math.sqrt(A * r), k = Math.min(1, (sw || 0) * dt) * q;
    o.vx += tx * (vtar - vt) * k; o.vy += ty * (vtar - vt) * k;
  }
  function emit(x, y, R, el, k) {                       // each element sheds its own kind of mote
    const a = rand(TAU), d = Math.sqrt(Math.random()) * R * .9, p = { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, age: 0, sz: rand(1.2, 2) * k, c: BCOL[el] };
    if (el === 'fire') { p.vx = rand(-8, 8) * k; p.vy = rand(-45, -25) * k; p.life = rand(.8, 1.4); p.c = '#ff8a4c'; }
    else if (el === 'water') { p.vx = rand(-5, 5) * k; p.vy = rand(10, 25) * k; p.life = rand(1, 1.6); }
    else if (el === 'air') { p.vx = rand(-30, 30) * k; p.vy = rand(-10, 10) * k; p.life = rand(.8, 1.2); }
    else { p.vx = rand(-8, 8) * k; p.vy = rand(15, 30) * k; p.life = rand(1, 1.6); p.c = '#a67c4e'; }
    if (fx.length < 400) fx.push(p);
  }
  const G = 800000, CAPV = 130, A = 28, SWIRL = .04;
  function stepBodies(dt) {
    const prim = bodies.find(b => b.kind === 'prim'), [cx, cy] = centre();
    for (const b of bodies) {
      b.age += dt;
      if (b.kind === 'prim') { b.x += (cx - b.x) * Math.min(1, dt * 2); b.y += (cy - b.y) * Math.min(1, dt * 2); b.acc += (b.ready ? 22 : 6) * dt; while (b.acc >= 1) { b.acc--; emit(b.x, b.y, primR(), b.el, 1.8); } continue; }
      b.vx += (Math.random() - .5) * 20 * dt; b.vy += (Math.random() - .5) * 20 * dt;
      if (prim) orbit(b, dt, A * .4, SWIRL);
      let gs = Math.hypot(b.vx, b.vy);
      if (gs > CAPV) { b.vx *= CAPV / gs; b.vy *= CAPV / gs; }
      else if (gs < 15) { if (gs < .5) { b.vx = 1; b.vy = 0; gs = 1; } const gb = 1 + (15 / gs - 1) * Math.min(1, 2 * dt); b.vx *= gb; b.vy *= gb; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.ready) { b.acc += 6 * dt; while (b.acc >= 1) { b.acc--; emit(b.x, b.y, 13, b.el, 1); } }
      if (b.x < 40) { b.x = 40; b.vx = Math.abs(b.vx); } if (b.x > W - 40) { b.x = W - 40; b.vx = -Math.abs(b.vx); }
      if (b.y < 40) { b.y = 40; b.vy = Math.abs(b.vy); } if (b.y > H - 40) { b.y = H - 40; b.vy = -Math.abs(b.vy); }
    }
    for (let i = fx.length - 1; i >= 0; i--) { const p = fx[i]; p.age += dt; if (p.age >= p.life) { fx.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; }
  }
  const primR = () => clamp(Math.min(W, H) * .085, 30, 56);
  // a light near golems: drawn toward each (not too hard up close, and not at all from far off), and into orbit round the primordial
  function pull(d, dt) {
    let ax = (Math.random() - .5) * 60, ay = (Math.random() - .5) * 60;
    for (const b of bodies) {
      if (b.kind !== 'golem' || !b.ready) continue;
      const dx = b.x - d.x, dy = b.y - d.y, r = Math.sqrt(dx * dx + dy * dy), d2 = r * r + 900, dd = Math.sqrt(d2);
      let f = G / d2; if (r < 55) { const q = r / 55; f *= q * q; } if (r > 90) f *= Math.max(0, (160 - r) / 70);
      ax += f * dx / dd; ay += f * dy / dd;
    }
    d.vx += ax * dt; d.vy += ay * dt;
    if (bodies.some(b => b.kind === 'prim' && b.ready)) orbit(d, dt, A);
    let sp = Math.hypot(d.vx, d.vy);
    if (sp < 30) { if (sp < .5) { const a = rand(TAU); d.vx = Math.cos(a); d.vy = Math.sin(a); sp = 1; } const b = 1 + (30 / sp - 1) * Math.min(1, 2 * dt); d.vx *= b; d.vy *= b; }
    else if (sp > CAPV) { d.vx *= CAPV / sp; d.vy *= CAPV / sp; }
  }
  function drawBodies() {
    ctx.globalCompositeOperation = 'source-over';
    for (const p of fx) { const f = 1 - p.age / p.life; ctx.globalAlpha = .55 * f; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.sz * (.5 + .5 * f), 0, TAU); ctx.fill(); }
    for (const b of bodies) {
      const c = BCOL[b.el], prim = b.kind === 'prim', R = prim ? primR() : 13, born = clamp(b.age / .8, 0, 1), a = (b.ready ? 1 : .3) * born;
      ctx.save(); ctx.globalAlpha = a; ctx.shadowColor = c; ctx.shadowBlur = prim ? 60 : 20; ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(b.x, b.y, R * (.6 + .4 * born), 0, TAU); ctx.fill(); ctx.restore();
      const u = (prim ? FE.PRIMS : FE.GOLEMS).find(x => x.id === b.el);
      ctx.globalAlpha = .7 * born; ctx.fillStyle = c; ctx.font = `${prim ? 15 : 13}px Georgia, "Times New Roman", serif`; ctx.textAlign = 'center';
      ctx.fillText(b.ready ? u.name : `${u.name} · back in ${FE.clock(Math.max(0, Math.ceil((b.back - Date.now()) / 1000)))}`, b.x, b.y + R + 21);
    }
    ctx.globalAlpha = 1;
  }

  function update(dt) {
    const M = 44, grav = bodies.some(b => b.ready && (b.kind === 'golem' || b.kind === 'prim'));
    for (const d of dots) {
      if (grav) {                                                                          // golems about: the gravity mock-up's motion
        d.age += dt; pull(d, dt);
        d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.x < 4) { d.x = 4; d.vx = Math.abs(d.vx); } else if (d.x > W - 4) { d.x = W - 4; d.vx = -Math.abs(d.vx); }
        if (d.y < 4) { d.y = 4; d.vy = Math.abs(d.vy); } else if (d.y > H - 4) { d.y = H - 4; d.vy = -Math.abs(d.vy); }
        d.a = Math.atan2(d.vy, d.vx);
        continue;
      }
      d.age += dt;
      d.a += (Math.sin(T * d.w + d.p) * .7 + (Math.random() - .5) * 1.2) * dt;          // a lazy wander
      d.vx += (Math.cos(d.a) * d.sp - d.vx) * dt * 1.2;
      d.vy += (Math.sin(d.a) * d.sp - d.vy) * dt * 1.2;
      if (d.x < M) d.vx += (M - d.x) * 1.6 * dt; else if (d.x > W - M) d.vx -= (d.x - (W - M)) * 1.6 * dt;   // too close to an edge: ease back in
      if (d.y < M) d.vy += (M - d.y) * 1.6 * dt; else if (d.y > H - M) d.vy -= (d.y - (H - M)) * 1.6 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.x < 6) { d.x = 6; d.vx = Math.abs(d.vx); } else if (d.x > W - 6) { d.x = W - 6; d.vx = -Math.abs(d.vx); }   // and if it still gets there, it bounces
      if (d.y < 6) { d.y = 6; d.vy = Math.abs(d.vy); } else if (d.y > H - 6) { d.y = H - 6; d.vy = -Math.abs(d.vy); }
      d.a = Math.atan2(d.vy, d.vx);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (const d of dots) {
      const k = clamp(d.age / .9, 0, 1), e = easeOut(k), pulse = .75 + .25 * Math.sin(T * 1.6 + d.p), c = FE.PAL[d.el].glow, sp = sprite(d.el), m = SZ[d.el];
      const gr = 15 * m * (1 + (1 - e) * 1.8);                                          // the glow starts wide and settles
      ctx.globalAlpha = clamp(.3 * pulse * (.3 + .7 * e) + (1 - e) * .55, 0, 1);
      ctx.drawImage(sp, d.x - gr, d.y - gr, gr * 2, gr * 2);
      ctx.globalAlpha = .45 + .25 * pulse;
      const cr = (5 * e + .5) * m; ctx.drawImage(sp, d.x - cr, d.y - cr, cr * 2, cr * 2);
      ctx.globalCompositeOperation = 'source-over';                                     // the dot itself is the element's colour, not white
      ctx.globalAlpha = clamp(.7 + .3 * e, 0, 1); ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(d.x, d.y, 1.7 * m * e, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      if (k < 1) {                                                                       // the ring that closes in
        ctx.globalAlpha = 1; ctx.strokeStyle = rgba(c, .8 * Math.sin(k * Math.PI)); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(d.x, d.y, 4 + 38 * (1 - e), 0, TAU); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - prev) / 1000); prev = now;
    if (FE.view !== 2 || document.hidden || $('pane-army').hidden || !W) return;
    T += dt; sync(); syncBodies(); if (scatter) doScatter(); stepBodies(dt); update(dt); draw(); drawBodies();
  }

  // ---- the unit page: stat lines with shimmering keywords, in the look of the Unit Keyword Shimmer mock-up ----
  // *words between stars* become keywords: the unit's colour at rest, with a soft light band that sweeps across when you hover the
  // unit and every few seconds on its own. Water's also glows while the band passes. (--a rest colour, --h2 the light of the band.)
  const KW = {
    air:   { a: '#aee0f7', h2: '#f4fbff', g: '#8fd3f5' },
    water: { a: '#6fb3ff', h2: '#a9d2ff', g: '#3d8bf0', glow: true },
    earth: { a: '#e2ad6e', h2: '#f8dba8', g: '#e2ad6e' },
    fire:  { a: '#ff875a', h2: '#ffcbb0', g: '#ff5a2e' }
  };
  const md = s => s.replace(/\*(.+?)\*/g, '<span class="kw">$1</span>');
  // the echo icon after "echo" in the tier headings: (1 echo [icon] on death)
  document.querySelectorAll('.tier-label span').forEach(sp => {
    if (!sp.querySelector('span') && /on death/.test(sp.textContent)) sp.innerHTML = sp.textContent.replace(/(echo(?:es)?)/, '$1 ' + FE.echoIcon);
  });
  const statHtml = u => {
    const st = FE.unitStats(u.id), kw = (id, t) => u.id === id ? `<span class="kw">${t}</span>` : t;
    let x = '';
    if (u.per > 1) { const w = FE.NUM_WORD(u.per); x = `<span>${md(`*${w[0].toUpperCase() + w.slice(1)}*`)} <i class="ic"></i> per ${FE.gemHtml(u.id)}</span>`; }
    else if (u.id === 'water') x = `<span>${md(`*heal ${FE.COMBAT.healAmount}*`)}</span>`;
    // a special stat (three per crystal, heal) has its own line under health and attack, so the line never wraps
    return `<span>${kw('earth', `health ${st.hp}`)} · ${kw('fire', `attack ${st.atk}`)}</span>${x ? `<span class="u-sp">${x}</span>` : ''}`;
  };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function shimmer(row, id) {
    const k = KW[id], f0 = 'drop-shadow(0 0 0 rgba(0,0,0,0))', fb = `drop-shadow(0 0 5px ${k.g}99)`;
    row._play = () => {
      if (reduceMotion || FE.view !== 2) return;
      row.querySelectorAll('.kw').forEach(w => {
        if (w._an) w._an.cancel();
        w._an = !k.glow ? w.animate([{ backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0' }], { duration: 1300, easing: 'ease-in-out' })
          : w.animate([{ backgroundPosition: '100% 0', filter: f0 }, { filter: fb, offset: .5 }, { backgroundPosition: '0% 0', filter: f0 }], { duration: 1300, easing: 'ease-in-out' });
      });
    };
    row.addEventListener('pointerenter', row._play);
    return row;
  }

  // ---- tier 2 and tier 3: golems (bound to golem cores) and the one primordial ----
  // A golem is forged into a free core and recycled out of it at any time; the core keeps its respawn timer either way.
  const waitText = ms => `back in ${FE.clock(Math.max(0, Math.ceil(ms / 1000)))}`;
  FE.forgeGolem = function (id) {
    const s = FE.state; if (!FE.golemOpen(id) || (FE.combat && FE.combat.active)) return;
    const free = s.cores.filter(c => !c.el).sort((a, b) => (a.readyAt || 0) - (b.readyAt || 0))[0];   // the core that is ready first
    if (!free) return;
    free.el = id;
    FE.render(); FE.save();
  };
  FE.recycleGolem = function (id) {
    const s = FE.state; if (FE.combat && FE.combat.active) return;
    const c = s.cores.filter(k => k.el === id).sort((a, b) => (b.readyAt || 0) - (a.readyAt || 0))[0];   // a fallen one first: the ready ones keep fighting
    if (!c) return;
    c.el = null;
    FE.render(); FE.save();
  };
  FE.awaken = function (id) {
    const p = FE.state.prim; if (!FE.primOpen(id) || (FE.combat && FE.combat.active)) return;
    p.el = p.el === id ? null : id;                      // the same button releases it
    FE.render(); FE.save();
  };
  const gStat = g => {
    const st = FE.golemStats(g.id), kw = t => `<span class="kw">${t}</span>`;
    return `<span>health ${st.hp}</span> · <span>${g.heal ? kw(`heal ${g.heal}`) : `attack ${g.atk}`}${g.shield ? ` · ${kw(`shield ${g.shield}`)}` : ''}</span>`;
  };
  const pStat = p => { const st = FE.primStats(p.id); return `<span>health ${FE.fmt(st.hp)}</span> · <span>attack ${FE.fmt(st.atk)}</span>`; };
  function bigRow(box, kind, u) {
    const r = document.createElement('div');
    r.className = 'unit big'; r.dataset.el = u.id; r.id = `${kind}-${u.id}`; r.hidden = true;
    const k = KW[u.id]; r.style.setProperty('--a', k.a); r.style.setProperty('--h2', k.h2);
    r.innerHTML = `<span class="u-name">${u.name}</span><span class="u-stat"><span id="${kind}s-${u.id}"></span><span class="u-wait" id="${kind}w-${u.id}"></span></span><span class="u-desc">${md(u.blurb)}</span>`
      + `<span class="u-n" id="${kind}n-${u.id}">0</span><span class="u-btns"><button class="el" id="${kind === 'p' ? 'awk' : 'gb'}-${u.id}" type="button"></button>`
      + (kind === 'g' ? `<button class="link" id="gr-${u.id}" type="button">recycle.</button>` : '') + '</span>';
    box.appendChild(r); shimmer(r, u.id);
    r.querySelector('button.el').addEventListener('click', () => kind === 'g' ? FE.forgeGolem(u.id) : FE.awaken(u.id));
    if (kind === 'g') r.querySelector('button.link').addEventListener('click', () => FE.recycleGolem(u.id));
  }
  let tier = 1;
  function setTier(n) {
    tier = n;
    [1, 2, 3].forEach(k => { $('tp-' + k).hidden = k !== n; const b = $('tt-' + k); b.classList.toggle('active', k === n); b.setAttribute('aria-selected', String(k === n)); });
    FE.render();
  }
  FE.setTier = setTier;
  function renderBig() {
    const s = FE.state, now = Date.now(), t2 = FE.layerOpen(2), t3 = FE.layerOpen(3);
    if ($('tier-tabs').hidden === t2) $('tier-tabs').hidden = !t2;
    if ($('tt-2').hidden === t2) $('tt-2').hidden = !t2;
    if ($('tt-3').hidden === t3) $('tt-3').hidden = !t3;
    if ((tier === 2 && !t2) || (tier === 3 && !t3)) setTier(1);
    if (tier === 2) {
      const n = s.cores.length, free = FE.freeCores();
      text($('core-count'), n ? `golem cores: ${free} free of ${n}` : 'no golem cores');
      let open = 0;
      FE.GOLEMS.forEach(g => {
        const row = $('g-' + g.id), on = FE.golemOpen(g.id); if (row.hidden === on) row.hidden = !on; if (!on) return; open++;
        { const el = $('gs-' + g.id), h = gStat(g); if (el._h !== h) { el._h = h; el.innerHTML = h; } }
        const mine = s.cores.filter(c => c.el === g.id), wait = mine.filter(c => !FE.coreReady(c)).map(c => c.readyAt - now);
        text($('gn-' + g.id), String(mine.length));
        text($('gw-' + g.id), wait.length ? ' · ' + waitText(Math.min(...wait)) : '');
        const b = $('gb-' + g.id); text(b, '1 golem core'); const off = !free; if (b.disabled !== off) b.disabled = off;
        const rb = $('gr-' + g.id); if (rb.hidden === !!mine.length) rb.hidden = !mine.length;
      });
      text($('golem-note'), !n ? 'Beat The Golem for a golem core.' : !open ? 'Each golem type is opened in the Echoes tree, for 100 echoes. A golem costs a golem core; recycle it to get the core back.'
        : free ? 'A golem costs a golem core. Recycle it at any time to get the core back.' : FE.has('gslot') ? 'Every golem core is in use. Recycle a golem to free its core.' : 'Every golem core is in use. Golem Slot, in the Echoes tree, gives another.');
    }
    if (tier === 3) {
      const p = s.prim; let open = 0;
      FE.PRIMS.forEach(u => {
        const row = $('p-' + u.id), on = FE.primOpen(u.id); if (row.hidden === on) row.hidden = !on; if (!on) return; open++;
        { const el = $('ps-' + u.id), h = pStat(u); if (el._h !== h) { el._h = h; el.innerHTML = h; } }
        const mine = p.el === u.id;
        text($('pn-' + u.id), mine ? '1' : '0');
        text($('pw-' + u.id), mine && !FE.coreReady(p) ? ' · ' + waitText(p.readyAt - now) : '');
        text($('awk-' + u.id), mine ? 'Release' : 'Awaken');
      });
      text($('prim-note'), !open ? 'Each primordial is opened in the Echoes tree, for 1,000 echoes, after Golem Slot. You only ever have one.'
        : p.el ? 'You only ever have one primordial. Awaken another to take its place; a fallen one is still on its way back.' : 'You only ever have one primordial. Awaken one to add it to your army.');
    }
  }

  FE.buildArmy = function () {
    cv = $('army-cv'); ctx = cv.getContext('2d');
    new ResizeObserver(size).observe(cv); size();
    FE.UNITS.forEach(u => {
      const r = document.createElement('div');
      r.className = 'unit'; r.dataset.el = u.id; r.id = 'unit-' + u.id;
      const k = KW[u.id]; r.style.setProperty('--a', k.a); r.style.setProperty('--h2', k.h2);
      r.innerHTML = `<span class="u-name">${u.name}</span><span class="u-stat" id="us-${u.id}"></span><span class="u-desc">${md(FE.unitBlurb(u))}</span>`
        + `<span class="u-n" id="un-${u.id}">0</span><button class="el" id="ub-${u.id}" type="button">1 ${u.id} crystal</button>`;
      r.querySelector('button').addEventListener('click', e => FE.buyUnit(u.id, buyQty(e)));
      $('units').appendChild(r); shimmer(r, u.id);
    });
    FE.UNITS.forEach((u, i) => setTimeout(() => { $('unit-' + u.id)._play(); setInterval($('unit-' + u.id)._play, 4200); }, 600 + i * 350));
    FE.GOLEMS.forEach(g => bigRow($('golems'), 'g', g));
    FE.PRIMS.forEach(p => bigRow($('prims'), 'p', p));
    [1, 2, 3].forEach(n => $('tt-' + n).addEventListener('click', () => setTier(n)));
    $('btn-venture').addEventListener('click', () => FE.venture());
    const keys = e => { const h = { shift: e.shiftKey, ctrl: e.ctrlKey }; if (h.shift !== held.shift || h.ctrl !== held.ctrl) { held = h; refreshBuy(); } };
    window.addEventListener('keydown', keys); window.addEventListener('keyup', keys);
    window.addEventListener('blur', () => { held = { shift: false, ctrl: false }; refreshBuy(); });
    $('tgt-prev').addEventListener('click', () => FE.cycleTarget(-1));            // TESTING ONLY
    $('tgt-next').addEventListener('click', () => FE.cycleTarget(1));
    requestAnimationFrame(frame);
  };

  // ---- TESTING ONLY: the arrows under Venture Forth choose which map you venture to. Normally you are sent to the next map that
  // is not cleared yet; this lets you jump to any map to try it out. Delete this, the #tgt block in game.html and renderArmy's
  // part of it before release. ----
  FE.cycleTarget = function (dir) {
    const s = FE.state, i = FE.targetIdx(), j = Math.max(0, Math.min(FE.MAPS.length - 1, i + dir));
    if (j === i) return;
    s.target = j; FE.save(); FE.render();
  };

  FE.renderArmy = function () {
    FE.UNITS.forEach(({ id }) => {
      { const el = $('us-' + id), h = statHtml(FE.UNITS.find(x => x.id === id)); if (el._h !== h) { el._h = h; el.innerHTML = h; } }
      text($('un-' + id), FE.fmt(FE.state.units[id]));
    });
    refreshBuy();
    renderBig();
    const v = $('btn-venture'), none = FE.UNITS.every(u => !FE.state.units[u.id]) && !FE.readyBig().length;
    if (v.disabled !== none) v.disabled = none;

    // the target map, listed under Venture Forth once TESTING ONLY has been pressed (the arrows are TESTING ONLY, see cycleTarget)
    const tg = $('tgt'), shown = FE.testingOn();
    if (tg.hidden === shown) tg.hidden = !shown;
    if (shown) {
      const i = FE.targetIdx();
      text($('tgt-name'), FE.MAPS[i].name);
      $('tgt-prev').disabled = i === 0; $('tgt-next').disabled = i === FE.MAPS.length - 1;
    }
  };
});
