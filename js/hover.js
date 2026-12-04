/* hover.js - hover info. The page shows names and numbers only; the explanation of a thing appears when the pointer rests on it
 * (or when the keyboard focuses it, or on a touch). One box (#tipbox) serves the whole game, so every explanation looks the same.
 *
 * Three ways to give something hover info:
 *   FE.tip(element, text or function, side)   the function gets (element, the node under the pointer) and returns HTML ('' = no box)
 *   FE.tipFor(id, text or function, side)     the same, for an element that does not exist yet (it is looked up by id)
 *   data-tip="..."                            plain text in the HTML
 * A build card with no info of its own shows its .card-note (the note is hidden on the card by polish.css), so the star layer's
 * cards work without a change to ui.js. side is where the box goes: 'top' (default), 'bottom', 'left' or 'right'; it flips when
 * there is no room. While the box is open its text is refreshed, so the numbers in it stay true.
 * Load after forestplay.js. */
FE.module(function (FE) {
  const $ = FE.$, IDS = FE.ELEMENTS.map(e => e.id);
  const box = document.createElement('div');
  box.id = 'tipbox'; box.setAttribute('role', 'tooltip'); box.hidden = true;
  document.body.appendChild(box);

  const REG = {};                                                   // id -> { t, side } for elements made later
  FE.tip = (el, t, side) => { if (!el) return el; el._tip = t; if (side) el._tipSide = side; el.removeAttribute('title'); return el; };
  FE.tipFor = (id, t, side) => { REG[id] = { t, side }; };

  // the nearest thing with info, from the node under the pointer upward
  function find(n) {
    for (; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (n._tip != null || n.dataset.tip || (n.id && REG[n.id])) return n;
      if (n.classList.contains('card') && n.querySelector('.card-note')) return n;
    }
    return null;
  }
  function html(el, target) {
    let t = el._tip != null ? el._tip : el.id && REG[el.id] ? REG[el.id].t : el.dataset.tip;
    if (t == null && el.classList.contains('card')) {                // a build card of the star layer: its title and its note
      const n = el.querySelector('.card-note'), h = el.querySelector('.card-title');
      return n && n.innerHTML ? `<b>${h ? h.textContent.replace(/ ×\d+$/, '') : ''}</b>${n.innerHTML}` : '';
    }
    if (typeof t === 'function') t = t(el, target);
    return t || '';
  }
  // (build cards sit in the panel on the right edge, so their box opens to the left of them)
  const sideOf = el => el._tipSide || (el.id && REG[el.id] && REG[el.id].side) || el.dataset.tipSide || (el.classList.contains('card') ? 'left' : 'top');

  let cur = null, curTarget = null, wait = 0, last = '', touchTimer = 0, px = 0, py = 0;
  document.addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; }, { passive: true });
  // put a fixed box next to an element, on the side asked for; another side is used when it does not fit (onboard.js uses this too)
  FE.placeNear = function (bx, el, side) {
    const r = el.getBoundingClientRect(), bw = bx.offsetWidth, bh = bx.offsetHeight, W = innerWidth, H = innerHeight, G = 10;
    const fits = { top: r.top - bh - G >= 4, bottom: r.bottom + bh + G <= H - 4, left: r.left - bw - G >= 4, right: r.right + bw + G <= W - 4 };
    const opp = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
    let s = side || 'top';
    if (!fits[s]) s = fits[opp[s]] ? opp[s] : ['top', 'bottom', 'right', 'left'].find(k => fits[k]) || s;
    let x, y;
    if (s === 'top' || s === 'bottom') { x = r.left + r.width / 2 - bw / 2; y = s === 'top' ? r.top - bh - G : r.bottom + G; }
    else { y = r.top + r.height / 2 - bh / 2; x = s === 'left' ? r.left - bw - G : r.right + G; }
    bx.style.left = Math.round(Math.max(6, Math.min(W - bw - 6, x))) + 'px';
    bx.style.top = Math.round(Math.max(6, Math.min(H - bh - 6, y))) + 'px';
  };
  function place() { if (cur) FE.placeNear(box, cur, sideOf(cur)); }
  function refresh() {
    if (!cur) return;
    if (!cur.isConnected || cur.closest('[hidden], [inert], .ob-hide')) { hide(); return; }
    // lists that are written again every second (the notices under the goal line) replace the node under the pointer: find the new one
    if (curTarget && !curTarget.isConnected) { const n = document.elementFromPoint(px, py); curTarget = n && cur.contains(n) ? n : cur; }
    const h = html(cur, curTarget || cur);
    if (!h) { box.hidden = true; last = ''; return; }
    if (h !== last) { last = h; box.innerHTML = h; }
    if (box.hidden) { box.hidden = false; box.classList.remove('on'); void box.offsetWidth; box.classList.add('on'); }
    place();
  }
  function show(el, target, now) {
    clearTimeout(wait);
    cur = el; curTarget = target; last = '';
    if (now) refresh(); else { box.hidden = true; wait = setTimeout(refresh, 180); }    // a short pause, so the box does not flicker as the pointer crosses the page
  }
  function hide() { clearTimeout(wait); clearTimeout(touchTimer); cur = curTarget = null; last = ''; box.hidden = true; }
  FE.hideTip = hide;
  // the box at once, beside a rectangle (a point under the pointer, a row): for pages that follow the pointer themselves,
  // like the planet on the world page. html '' hides it.
  FE.tipAt = function (h, rect, side) {
    if (cur) { clearTimeout(wait); cur = curTarget = null; }
    if (!h) { box.hidden = true; last = ''; return; }
    if (h !== last) { last = h; box.innerHTML = h; }
    if (box.hidden) { box.hidden = false; box.classList.remove('on'); void box.offsetWidth; box.classList.add('on'); }
    FE.placeNear(box, { getBoundingClientRect: () => rect }, side);
  };

  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const t = find(e.target);
    if (!t) { if (cur) hide(); return; }
    if (t !== cur) show(t, e.target, !box.hidden); else curTarget = e.target;      // moving from one thing to the next: no pause
  });
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('pointerdown', e => {                                   // a touch: the box shows for a few seconds
    if (e.pointerType !== 'touch') return;
    const t = find(e.target);
    if (!t) { hide(); return; }
    show(t, e.target, true); clearTimeout(touchTimer); touchTimer = setTimeout(hide, 3200);
  }, true);
  document.addEventListener('focusin', e => { const t = find(e.target); if (t && e.target.matches && e.target.matches(':focus-visible')) show(t, e.target, true); });
  document.addEventListener('focusout', () => { if (cur && !cur.matches(':hover')) hide(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
  addEventListener('scroll', hide, true); addEventListener('resize', hide); addEventListener('blur', hide);
  setInterval(refresh, 200);

  // ================================================================ what the things say
  const fmt = FE.fmt, FOR = FE.forest;
  const key = id => FE.ELEMENTS.find(e => e.id === id).key;
  const kbd = k => `<kbd>${k}</kbd>`;
  const ink = id => `<span class="ink-${id}">${id}</span>`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  if (FOR) {
    const F = () => FOR.state();
    // ---- layer 1, the forest ----
    IDS.forEach(id => {
      const info = cur => {
        const e = F().els[id], on = F().cur === id;
        const fl = FOR.flow(id);
        return `<b>${id} ${kbd(key(id))}</b>${FOR.vname(id, e.tier)}, tier ${e.tier} of ${FOR.MAX_T}<br>${fmt(e.count)} held · +${fmt(FOR.rate(id))}/s`
          + (on ? `<br>momentum ×${FOR.momMult(id).toFixed(2)}: click the vessel to raise it` : '') + `<br>production ×${FOR.mult(id).toFixed(1)}`
          + (e.gems > 0 || fl.take > 0 ? `<br>${fmt(e.gems)} ${FOR.gemName(id)} · refiners +${fmt(fl.gems)}/s · catalysts +${fmt(fl.out)} ${id}/s` : '')
          + `<br><span class="t-dim">${FOR.TRAITS[id].text}</span>`
          + (cur && !on ? `<br><span class="t-dim">Click, or press ${kbd(key(id))}, to go to this element.</span>` : '');
      };
      FE.tip($('ftab-' + id), () => info(true), 'right');
      FE.tip($('fsrow-' + id), () => info(false), 'right');
    });
    FE.tip($('fz-grow'), () => {
      const el = F().cur, e = F().els[el], c = FOR.tierCost(e.tier);
      if (c == null) return '';
      return `<b>${FOR.verb(el)}</b>Spend ${fmt(c)} ${ink(el)}: the ${FOR.vname(el, e.tier)} becomes a ${FOR.vname(el, e.tier + 1)}.<br>Each size multiplies all ${el} production by ${FE.STAR_MULT}.`
        + (e.tier + 1 >= FOR.EXT_MIN ? `<br>You can then ${FOR.extWord()} it for crystals.` : `<br><span class="t-dim">From tier ${FOR.EXT_MIN} you can ${FOR.extWord()} it for crystals.</span>`);
    });
    FE.tip($('fz-ext'), () => {
      const el = F().cur, e = F().els[el], n = FOR.yieldOf(e.tier);
      const w = FOR.extWord();
      return `<b>${w[0].toUpperCase() + w.slice(1)}</b>You get ${plural(n, el + ' crystal')}.<br><span class="t-bad">You lose this vessel, the ${el} you hold and all ${el} builds.</span><br>`
        + (e.tier < FOR.MAX_T ? `A tier ${FOR.MAX_T} vessel gives ${FOR.yieldOf(FOR.MAX_T)} crystals.<br>` : '')
        + '<span class="t-dim">Crystals make units on layer 2. Click two times to confirm.</span>';
    });
    FE.tip($('fp-qb'), '<b>Quests</b>Tasks with a time limit. Finish one for a reward. Fail it and you pay the price that the quest shows.', 'bottom');
    FE.tip($('fp-gb'), '<b>Mini-games</b>Four short games. Each pays shards and a reward that grows with your score. Spend shards in the Workshop.', 'bottom');
    FE.tip($('fp-chips'), (el, t) => {
      const c = t.closest && t.closest('.chip'); if (!c) return '';
      const x = c.textContent;
      if (x.startsWith('quest')) return '<b>Active quest</b>The time that is left. Open Quests to see the task, the reward and the price of failure.';
      if (x.startsWith('warm spell')) return '<b>Warm spell</b>A reward. All forest production is multiplied until the time runs out.';
      if (x.startsWith('echo')) return '<b>Echo</b>A reward. Each of these clicks builds six times the momentum.';
      if (x.startsWith('frost')) return '<b>Frost</b>The price of a failed quest. All forest production is ×0.4 until the time runs out.';
      if (x.startsWith('damp')) return '<b>Damp wood</b>The price of a failed quest. Each click builds a quarter of the usual momentum until the time runs out.';
      if (x.includes('wisp')) return '<b>Wisps</b>Lights that drift across the forest. Click one for a burst of its element. They fade after a short time.';
      if (x.includes('shard')) return '<b>Shards</b>Paid by mini-games and kept for good. Spend them in the Workshop, in the Mini-games panel.';
      return '';
    }, 'bottom');
    FE.tip($('fz-up'), '<b>Layer 2: the army</b>Crystals become units there. You can also scroll up or press the up arrow.', 'bottom');
  }

  // ---- layer 2, the army ----
  IDS.forEach(id => {
    FE.tipFor('cr-' + id, () => {
      const u = FE.UNITS.find(x => x.id === id);
      return `<b>${id} crystals</b>You get them when you extinguish a ${id} vessel of tier 2 or more on layer 1.<br>One crystal makes ${FE.NUM_WORD(u.per)} ${u.name}${u.per === 1 ? '' : ' units'}.`;
    }, 'right');
    FE.tipFor('ub-' + id, () => {
      const u = FE.UNITS.find(x => x.id === id), st = FE.unitStats(id);
      return `<b>${u.name}</b>Costs 1 ${id} crystal. You get ${u.per}. Hold shift for 10 at once, ctrl for 100.<br>health ${st.hp} · attack ${st.atk}, ${FE.UNIT_APS} time a second` + (FE.state.crystals[id] < 1 ? `<br><span class="t-bad">You have no ${id} crystals.</span>` : '');
    }, 'left');
  });
  FE.GOLEMS.forEach(g => {
    FE.tipFor('gb-' + g.id, () => {
      const st = FE.golemStats(g.id);
      return `<b>${g.name}</b>Costs a golem core. Recycle it at any time to get the core back.<br>health ${st.hp} · ${g.heal ? `heals ${g.heal} to every unit near it` : `attack ${g.atk}`}${g.shield ? ` · dome ${g.shield}` : ''}, every ${g.every} s<br>If it falls: +${FE.GOLEM.dust} echoes, back in ${FE.minutes(FE.GOLEM.respawn)}.` + (FE.freeCores() ? '' : '<br><span class="t-bad">Every golem core is in use.</span>');
    }, 'left');
    FE.tipFor('gr-' + g.id, `<b>Recycle</b>The ${g.name} goes back into its core, and the core is free again. A golem that is on its way back keeps its timer.`, 'left');
  });
  FE.PRIMS.forEach(p => FE.tipFor('awk-' + p.id, () => FE.state.prim.el === p.id
    ? `<b>Release</b>${p.name} leaves your army. You can awaken it again at any time.`
    : `<b>${p.name}</b>health ${FE.fmt(p.hp)} · attack ${FE.fmt(p.atk)}, ${p.move}.<br>You only ever have one primordial${FE.state.prim.el ? ': this one takes the place of the one you have' : ''}.<br>If it falls: +${FE.fmt(FE.PRIM.dust)} echoes, back in ${FE.minutes(FE.PRIM.respawn)}.`, 'left'));
  FE.tipFor('core-count', '<b>Golem cores</b>Each golem lives in a core. The Golem gives the first one; Golem Slot, in the Echoes tree, gives a second.', 'bottom');
  FE.tipFor('tt-1', '<b>Tier 1</b>Specks: made from crystals. They are lost for good when they fall.', 'bottom');
  FE.tipFor('tt-2', '<b>Tier 2: golems</b>Made with golem cores. A golem that falls comes back.', 'bottom');
  FE.tipFor('tt-3', '<b>Tier 3: the primordial</b>One giant. It comes back after it falls.', 'bottom');
  FE.tipFor('echo-total', '<b>Echoes</b>A unit leaves an echo when it dies in combat, or when you abandon it with a retreat.<br>Spend echoes on the Echoes tab. Skills last for good.', 'bottom');
  FE.tipFor('l2t-stardust', '<b>Echoes</b>The skill tree. You pay for skills with echoes.', 'bottom');
  FE.tipFor('l2t-army', '<b>Army</b>Your crystals and the units you own. Each light is one unit.', 'bottom');
  FE.tipFor('nav-down', '<b>Layer 1</b>Go back to gather and get more crystals. You can also scroll down or press the down arrow.', 'top');
  FE.tipFor('nav-l3', '<b>Layer 3: the sky</b>The stars. You can also scroll up or press the up arrow.', 'bottom');
  FE.tipFor('nav-l2', '<b>Layer 2: the army</b>You can also scroll down or press the down arrow.', 'top');

  // ---- combat ----
  FE.tipFor('c-retreat', () => FE.combat && FE.combat.active
    ? '<b>Retreat</b>Before the battle starts, your units come home and nothing is lost.<br><span class="t-bad">After it starts, the units on the field are abandoned.</span> You get their echoes.' : '', 'bottom');
  FE.tipFor('c-speed', '<b>Speed</b>Click to change how fast the battle runs: 1×, 2× or 4×.', 'bottom');
  FE.tipFor('c-pause', '<b>Pause</b>Stop the battle to look at the field. Nothing moves until you resume.', 'bottom');
  FE.tipFor('c-tags', (el, t) => t.closest && t.closest('.ctag') ? '<b>Your units</b>The bar is health. Click a tag to mark that unit on the field. Click it again to remove the mark.' : '', 'top');

  // ---- the star layer (the stores open a line of detail; the rest of it is here) ----
  IDS.forEach(id => {
    FE.tipFor('srow-' + id, () => {
      const s = FE.state, e = s.els[id], on = s.cur === id;
      const star = e.exo ? FE.EXO[e.exo.kind].name : e.strange ? 'strange star' : e.tier ? `${FE.STAR_NAMES[e.tier]} star, tier ${e.tier}` : 'no star yet';
      return `<b>${id} ${kbd(key(id))}</b>${star}<br>${fmt(e.count)} held · +${fmt(FE.rate(id))}/s` + (on && !e.exo ? `<br>click: +${fmt(FE.clickGain())}` : '') + `<br>production ×${FE.multiplier(id).toFixed(1)}`;
    }, 'right');
    FE.tipFor('tab-' + id, () => {
      const e = FE.state.els[id];
      return `<b>${id} ${kbd(key(id))}</b>${e.tier ? `${FE.STAR_NAMES[e.tier]} star, tier ${e.tier}` : 'no star yet'}<br>${fmt(e.count)} held · +${fmt(FE.rate(id))}/s`;
    }, 'right');
  });
  FE.tipFor('btn-collapse', () => {
    const el = FE.el(), n = FE.crystalYield(FE.E().tier);
    return `<b>Collapse</b>You get ${plural(n, el + ' crystal')}.<br><span class="t-bad">You lose this star, the ${el} you hold and all ${el} builds.</span><br><span class="t-dim">Click two times to confirm.</span>`;
  });
  FE.tipFor('hud-quests', '<b>Quests</b>Tasks with a time limit. Finish one for a reward. Fail it and you pay the price that the quest shows.', 'bottom');
  FE.tipFor('hud-games', '<b>Mini-games</b>Short games with perks that last.', 'bottom');
});
