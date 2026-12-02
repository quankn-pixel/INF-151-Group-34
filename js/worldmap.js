/* worldmap.js - the mini-map: the broken world, and how much of it you have put back.
 *
 * The world is drawn as a cut through the planet. Each piece is one thing the player restores:
 *   the middle    four pieces, one per element: the forest under the ground (layer 1). A piece lights up as that element's
 *                 vessel grows (the largest tier it has ever reached), and gets a gem once a crystal has come out of it.
 *   the ring      one piece per battlefield (FE.MAPS), clockwise from the top: the surface. A piece is restored when its map is cleared.
 *   the centre    the star core, found when the last map is cleared.
 * A piece that is not restored is dark, cracked and has drifted out of place. When it is restored it slides back and lights up.
 * Gold marks the next battle. The white ring is where you are now. The thin arc round the edge is the share of the world restored.
 *
 * The small map sits in the top left corner. Put the pointer on a piece to read what it is; click the map for the large one
 * with the full list. A new FE.MAPS entry gets its own piece with no change here.
 * What has been restored is remembered in state.world, so a piece stays lit after its vessel is extinguished.
 * Load after forestplay.js and hover.js, and before onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };

  // ---------------------------------------------------------------- what is restored (kept for good)
  const blank = () => ({ best: Object.fromEntries(IDS.map(k => [k, 0])), gem: Object.fromEntries(IDS.map(k => [k, false])) });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { world: blank() });
  if (!FE.state.world) FE.state.world = blank();
  const Wd = () => FE.state.world || (FE.state.world = blank());
  const MAXT = FOR ? FOR.MAX_T : 3;
  function track() {
    const s = FE.state, w = Wd(), f = s.forest;
    IDS.forEach(k => {
      if (f && f.els[k].tier > w.best[k]) w.best[k] = f.els[k].tier;
      if (!w.gem[k] && (s.crystals[k] > 0 || s.units[k] > 0)) w.gem[k] = true;
    });
  }

  // ---------------------------------------------------------------- the pieces
  // a0, a1: the angles a piece spans. r0, r1: its inner and outer edge, as a share of the planet's radius.
  const GOOD = '#6fe3a3', NEXT = '#ffd36b', LINE = '#aebcff';
  function pieces() {
    const s = FE.state, w = Wd(), out = [], n = FE.MAPS.length, next = s.layer2 ? FE.MAPS.findIndex(m => !s.cleared[m.id]) : -1;
    IDS.forEach((k, i) => {
      const a0 = -Math.PI * .75 + i * TAU / 4;
      out.push({ id: 'el-' + k, kind: 'el', el: k, a0: a0 + .05, a1: a0 + TAU / 4 - .05, r0: .17, r1: .5, lvl: w.best[k] / MAXT, on: w.best[k] > 0, gem: w.gem[k], seed: i + 1 });
    });
    FE.MAPS.forEach((m, i) => {
      const a0 = -Math.PI / 2 + i * TAU / n, gap = Math.min(.07, TAU / n * .12);
      out.push({ id: 'map-' + m.id, kind: 'map', map: m, idx: i, a0: a0 + gap, a1: a0 + TAU / n - gap, r0: .62, r1: .95, lvl: s.cleared[m.id] ? 1 : 0, on: !!s.cleared[m.id], next: i === next, seed: 10 + i });
    });
    const c = s.core || {};
    out.push({ id: 'core', kind: 'core', r0: 0, r1: .12, lvl: c.got ? 1 : 0, on: !!c.got, ended: !!c.ended, seed: 40 });
    return out;
  }
  // the share of the world restored: every vessel tier, the first crystal of every element, every map, the core and the ending
  function progress() {
    const s = FE.state, w = Wd(), c = s.core || {};
    let done = 0, all = 0;
    IDS.forEach(k => { done += w.best[k] + (w.gem[k] ? 1 : 0); all += MAXT + 1; });
    FE.MAPS.forEach(m => { done += s.cleared[m.id] ? 1 : 0; all++; });
    done += (c.got ? 1 : 0) + (c.ended ? 1 : 0); all += 2;
    return done / all;
  }
  const pct = () => Math.round(progress() * 100);
  // where the player is: the forest (their element's piece), the army (between the forest and the surface), a battle (its piece), the sky
  function here() {
    const v = FE.view, s = FE.state;
    if (v === 0 && s.forest && s.forest.cur) { const i = IDS.indexOf(s.forest.cur), a = -Math.PI * .75 + (i + .5) * TAU / 4; return [Math.cos(a) * .34, Math.sin(a) * .34]; }
    if (v === 3 || (FE.combat && FE.combat.active)) { const i = FE.targetIdx(), n = FE.MAPS.length, a = -Math.PI / 2 + (i + .5) * TAU / n; return [Math.cos(a) * .78, Math.sin(a) * .78]; }
    if (v === 2) return [0, -.56];
    if (v === 1) return [0, 0];
    return null;
  }

  // ---------------------------------------------------------------- drawing
  const anim = {};                                                   // piece id -> how far it has slid back into place (0 broken .. 1 whole)
  let T = 0, hover = null;
  function shape(c, p, R, k) {                                       // the outline of a ring piece, moved out by k (0..1) while it is broken
    const mid = (p.a0 + p.a1) / 2, off = k * R * (p.kind === 'map' ? .085 : .05), tilt = k * (hs(p.seed, 2) - .5) * .22;
    const ox = Math.cos(mid) * off, oy = Math.sin(mid) * off;
    c.beginPath();
    c.arc(ox, oy, p.r1 * R, p.a0 + tilt, p.a1 + tilt);
    c.arc(ox, oy, p.r0 * R, p.a1 + tilt, p.a0 + tilt, true);
    c.closePath();
    return [ox, oy, mid + tilt];
  }
  function draw(c, size, big) {
    const u = big ? Math.max(1, size / 300) : 1;                     // the large map grows with the window: lines, gems and numbers grow with it
    const R = size / 2 * (big ? .84 : .8), lw = big ? 1.4 * Math.min(u, 1.5) : 1;
    c.clearRect(0, 0, size, size);
    c.save(); c.translate(size / 2, size / 2);
    c.lineJoin = 'round';

    // the share restored, round the edge
    const er = size / 2 - (big ? 4 * u : 2.5), pr = progress();
    c.lineWidth = big ? 3 * u : 2; c.strokeStyle = 'rgba(170,190,255,.16)'; c.beginPath(); c.arc(0, 0, er, 0, TAU); c.stroke();
    if (pr > 0) { c.strokeStyle = rgba(LINE, .9); c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, er, -Math.PI / 2, -Math.PI / 2 + TAU * pr); c.stroke(); c.lineCap = 'butt'; }

    for (const p of pieces()) {
      const tgt = p.on ? 1 : 0;
      if (anim[p.id] == null) anim[p.id] = tgt;
      const a = anim[p.id], k = 1 - a, hot = hover === p.id;
      if (p.kind === 'core') {
        const r = p.r1 * R, pu = .5 + .5 * Math.sin(T * 2.2);
        if (a > .02) { const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 3.2); g.addColorStop(0, `rgba(255,236,170,${(.55 + .2 * pu) * a})`); g.addColorStop(1, 'rgba(255,211,107,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 3.2, 0, TAU); c.fill(); }
        c.beginPath(); c.arc(0, 0, r, 0, TAU);
        c.fillStyle = a > .5 ? '#fff6d8' : '#0b1020'; c.fill();
        c.lineWidth = lw; c.strokeStyle = hot ? '#fff' : a > .5 ? '#ffd36b' : 'rgba(170,190,255,.4)'; c.stroke();
        continue;
      }
      const col = p.kind === 'el' ? FE.PAL[p.el].glow : GOOD;
      const [ox, oy, mid] = shape(c, p, R, k);
      c.fillStyle = '#0c1124'; c.fill();                                                      // dark rock under everything
      if (a > .02) { c.fillStyle = rgba(col, (p.kind === 'el' ? .16 + .6 * p.lvl : .5) * a); c.fill(); }
      c.lineWidth = lw * (hot ? 1.8 : 1);
      c.strokeStyle = hot ? '#fff' : a > .5 ? rgba(col, .95) : 'rgba(170,190,255,.3)';
      if (a > .5 && !hot) { c.shadowColor = col; c.shadowBlur = big ? 9 : 5; }
      c.stroke(); c.shadowBlur = 0;
      if (k > .05) {                                                                            // cracks across a broken piece
        c.save(); shape(c, p, R, k); c.clip();
        c.strokeStyle = `rgba(170,190,255,${.34 * k})`; c.lineWidth = lw * .8;
        for (let j = 0; j < 2; j++) {
          const f = .28 + .44 * hs(p.seed, 5 + j), an = p.a0 + (p.a1 - p.a0) * f;
          c.beginPath();
          for (let q = 0; q <= 4; q++) {
            const rr = (p.r0 + (p.r1 - p.r0) * q / 4) * R, aa = an + (hs(p.seed * 7 + q, 9 + j) - .5) * (p.a1 - p.a0) * .34;
            c[q ? 'lineTo' : 'moveTo'](ox + Math.cos(aa) * rr, oy + Math.sin(aa) * rr);
          }
          c.stroke();
        }
        c.restore();
      }
      if (p.next) {                                                                             // the next battle: a gold edge that breathes
        const pu = .5 + .5 * Math.sin(T * 3);
        shape(c, p, R, k); c.lineWidth = lw * 1.6; c.strokeStyle = rgba(NEXT, .55 + .45 * pu); c.shadowColor = NEXT; c.shadowBlur = (big ? 10 : 6) * pu; c.stroke(); c.shadowBlur = 0;
      }
      if (p.gem) {                                                                              // a crystal has come out of this element
        const rr = (p.r0 + p.r1) / 2 * R, gx = ox + Math.cos(mid) * rr, gy = oy + Math.sin(mid) * rr, g = big ? 6 * u : 3.2;
        c.fillStyle = FE.PAL[p.el].core; c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = big ? 1 : .7;
        c.beginPath(); c.moveTo(gx, gy - g); c.lineTo(gx + g * .62, gy); c.lineTo(gx, gy + g); c.lineTo(gx - g * .62, gy); c.closePath(); c.fill(); c.stroke();
      }
      if (big && p.kind === 'map') {                                                            // the large map numbers the battlefields
        const rr = (p.r0 + p.r1) / 2 * R;
        c.fillStyle = a > .5 ? '#04130c' : p.next ? NEXT : 'rgba(205,215,245,.75)'; c.font = `600 ${Math.round(13 * u)}px "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(p.idx + 1), ox + Math.cos(mid) * rr, oy + Math.sin(mid) * rr);
      }
    }
    const h = here();
    if (h) {                                                                                     // you are here
      const pu = (T * .9) % 1, x = h[0] * R, y = h[1] * R, r = big ? 4 * u : 2.4;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.strokeStyle = `rgba(255,255,255,${.8 * (1 - pu)})`; c.lineWidth = lw; c.beginPath(); c.arc(x, y, r + (big ? 12 * u : 7) * pu, 0, TAU); c.stroke();
    }
    c.restore();
  }
  // which piece is under a point (x, y measured from the middle, as a share of the planet's radius)
  function pieceAt(x, y) {
    const r = Math.hypot(x, y); let a = Math.atan2(y, x);
    for (const p of pieces()) {
      if (p.kind === 'core') { if (r <= .15) return p; continue; }
      if (r < p.r0 - .03 || r > p.r1 + .06) continue;
      for (const t of [a, a + TAU, a - TAU]) if (t >= p.a0 - .04 && t <= p.a1 + .04) return p;
    }
    return null;
  }

  // ---------------------------------------------------------------- what a piece says
  function about(p) {
    const s = FE.state;
    if (p.kind === 'el') {
      const e = s.forest ? s.forest.els[p.el] : null, best = Wd().best[p.el], nm = (t) => FOR ? FOR.vname(p.el, t) : `tier ${t}`;
      return { name: `The ${p.el} clearing`, state: best ? `restored ${best} of ${MAXT}` : 'dark',
        text: (best ? `Largest vessel so far: ${nm(best)} (tier ${best} of ${MAXT}).` : `No ${p.el} vessel has grown yet.`)
          + (e && e.tier !== best ? ` Now: ${nm(e.tier)}.` : '') + (p.gem ? ' A crystal has come out of it.' : ` No ${p.el} crystal yet.`),
        todo: best < MAXT ? `Grow the ${p.el} vessel to light this piece.` : p.gem ? '' : 'Extinguish the vessel for a crystal.' };
    }
    if (p.kind === 'map') {
      const walls = p.map.enemies.filter(x => x.type === 'wall').length, foes = p.map.enemies.length - walls;
      const what = [walls ? `${walls} wall${walls === 1 ? '' : 's'}` : '', foes ? `${foes} ${foes === 1 ? 'enemy' : 'enemies'}` : ''].filter(Boolean).join(' and ') || 'nothing';
      return { name: p.map.name, state: p.on ? 'restored' : p.next ? 'next battle' : 'broken',
        text: p.on ? 'You took this ground back.' : `The surface, piece ${p.idx + 1} of ${FE.MAPS.length}. It holds ${what}.`,
        todo: p.on ? '' : p.next ? 'Press Venture Forth on layer 2 to fight here.' : s.layer2 ? 'Clear the battles before it first.' : 'Get a crystal to open layer 2, the army.' };
    }
    return { name: 'The star core', state: p.ended ? 'the story is told' : p.on ? 'found' : 'lost',
      text: p.on ? 'The heart of the world is in your hands.' : 'The heart of the world. It was lost when the world broke.',
      todo: p.on ? '' : 'Clear every battle on the surface to find it.' };
  }
  const cls = p => p.on ? 't-good' : p.next ? 't-gold' : 't-dim';
  const tipHtml = p => { const a = about(p); return `<b>${a.name}</b><span class="${cls(p)}">${a.state}</span><br>${a.text}${a.todo ? `<br><span class="t-dim">${a.todo}</span>` : ''}`; };

  // ---------------------------------------------------------------- the small map, in the corner
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'wm'; btn.setAttribute('aria-label', 'the map of the world');
  btn.innerHTML = '<canvas aria-hidden="true"></canvas>';
  document.body.appendChild(btn);
  const cv = btn.firstChild, cx = cv.getContext('2d');
  let msize = 0;
  function fitMini() {
    const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth;
    if (!w) return false;
    if (w !== msize || cv.width !== Math.round(w * d)) { msize = w; cv.width = cv.height = Math.round(w * d); }
    cx.setTransform(d, 0, 0, d, 0, 0);
    return true;
  }
  const local = (canvas, e, share) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / (r.width / 2 * share), (e.clientY - r.top - r.height / 2) / (r.height / 2 * share)]; };
  let overMini = null, overBig = null;
  btn.addEventListener('pointermove', e => { const [x, y] = local(cv, e, .8); overMini = pieceAt(x, y); });
  btn.addEventListener('pointerleave', () => { overMini = null; });
  if (FE.tip) FE.tip(btn, () => overMini ? tipHtml(overMini) : `<b>The broken world</b>${pct()}% restored.<br><span class="t-dim">Put the pointer on a piece to read about it. Click for the large map.</span>`, 'right');
  btn.addEventListener('click', () => { if (!FE.modalOpen && !FE.collapsing && !(FE.combat && FE.combat.active)) showWorld(); });

  // ---------------------------------------------------------------- the large map (the shared panel, quests.js)
  function rowHtml(p) {
    const a = about(p), mark = p.on ? '&#10003;' : p.next ? '&#9656;' : '&middot;';
    return `<div class="wm-row ${p.on ? 'on' : p.next ? 'next' : ''}" data-p="${p.id}"><i>${mark}</i><span>${p.kind === 'map' ? `${p.idx + 1}. ` : ''}${a.name}</span><em>${a.state}</em></div>`;
  }
  function showWorld() {
    if (FE.hideTip) FE.hideTip();
    FE.openPanel({
      kind: 'world',
      close() { overBig = null; $('panel').classList.remove('wm-panel'); },
      sig: () => JSON.stringify([pieces().map(p => [p.on, p.lvl, p.gem, p.next]), pct()]),
      build(box) {
        const ps = pieces();
        box.classList.add('wm-panel');
        box.appendChild(FE.h('h3', '', 'The Broken World'));
        box.appendChild(FE.h('p', 'dim', `${pct()}% restored. Each piece lights up when you put it back.`));
        const wrap = FE.h('div', 'wm-wrap');
        const big = document.createElement('canvas'); big.id = 'wm-big'; big.setAttribute('aria-hidden', 'true');
        wrap.appendChild(big);
        const lst = FE.h('div', 'wm-list',
          `<h4>The surface</h4>${ps.filter(p => p.kind === 'map').map(rowHtml).join('')}`
          + `<h4>The forest below</h4>${ps.filter(p => p.kind === 'el').map(rowHtml).join('')}`
          + `<h4>The heart</h4>${ps.filter(p => p.kind === 'core').map(rowHtml).join('')}`);
        wrap.appendChild(lst);
        box.appendChild(wrap);
        box.appendChild(FE.h('p', 'dim wm-key', '<i class="k-here"></i> you are here &nbsp; <i class="k-next"></i> next battle &nbsp; <i class="k-on"></i> restored &nbsp; <i class="k-off"></i> broken'));
        box.appendChild(FE.h('div', 'btns')).appendChild(FE.panelButton('Close', FE.closePanel));
        big.addEventListener('pointermove', e => { const [x, y] = local(big, e, .84); overBig = pieceAt(x, y); });
        big.addEventListener('pointerleave', () => { overBig = null; });
        if (FE.tip) FE.tip(big, () => overBig ? tipHtml(overBig) : '', 'left');
        lst.addEventListener('pointerover', e => { const r = e.target.closest('.wm-row'); overBig = r ? pieces().find(p => p.id === r.dataset.p) || null : null; });
        lst.addEventListener('pointerleave', () => { overBig = null; });
        if (FE.tip) FE.tip(lst, (el, t) => { const r = t.closest && t.closest('.wm-row'), p = r && pieces().find(q => q.id === r.dataset.p); return p ? tipHtml(p) : ''; }, 'right');
      }
    });
  }
  FE.showWorld = showWorld;

  // ---------------------------------------------------------------- always running
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (document.hidden || !FE.state.cur) return;
    T += dt;
    for (const p of pieces()) {                                      // pieces slide back into place (or start in place when the game loads)
      const tgt = p.on ? 1 : 0;
      if (anim[p.id] == null) anim[p.id] = tgt; else anim[p.id] += (tgt - anim[p.id]) * Math.min(1, dt * 1.6);
    }
    const big = $('wm-big');
    if (big) {
      const d = Math.min(2, devicePixelRatio || 1), w = big.clientWidth;
      if (w) {
        if (Math.abs(big.clientHeight - w) > 1) big.style.height = w + 'px';     // always square, also in a browser without CSS aspect-ratio
        if (big.width !== Math.round(w * d)) big.width = big.height = Math.round(w * d);
        const c = big.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
        hover = overBig ? overBig.id : null; draw(c, w, true);
      }
    }
    if (!btn.hidden && !btn.classList.contains('ob-hide') && fitMini()) { hover = overMini ? overMini.id : null; draw(cx, msize, false); }
  }
  const oldRender = FE.render;
  FE.render = function () {
    oldRender();
    track();
    const off = FE.view === 3 || !!(FE.combat && FE.combat.active);     // the battlefield needs the corner for Retreat
    if (btn.hidden !== off) btn.hidden = off;
  };
  requestAnimationFrame(frame);
  FE.world = { pieces, progress, about };
});
