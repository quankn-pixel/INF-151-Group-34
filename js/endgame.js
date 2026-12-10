/* endgame.js - the story's spine. The player's goal is to take the whole surface back from what holds the dead planet.
 * Nothing cosmic is left in the game (no stars, no galaxy, no core to choose): the battles of layer 2 are the road.
 *   Breach the Surface   cleared -> the vessel scene moves from the cave to the dark forest on the surface (forest.js sceneMode)
 *   The Core             cleared -> the story ends: a few lines of story, then the win screen. It also restores the
 *                        world (restore.js), whatever the restoration tiers show. The maps after it are post-game.
 * State: FE.state.core = { got, ended, victory }, kept in step with FE.state.cleared:
 *   got = the surface is won, victory = the settlement is taken, ended = The Core is cleared.
 * Merged from Jerry's build (the story spine) and henry/gold-master (the win screen). Load after combat.js and before ui.js. */
FE.module(function (FE) {
  const $ = FE.$;
  const blank = () => ({ got: false, ended: false, victory: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { core: blank() });
  if (!FE.state.core) FE.state.core = blank();
  const C = () => FE.state.core;
  const cl = id => !!(FE.state.cleared && FE.state.cleared[id]);
  const CORE = () => FE.MAPS.find(m => m.core);

  const css = document.createElement('style');
  css.textContent = `#eg{position:fixed;inset:0;z-index:70;background:#02030a;color:#e9eefc;display:flex;flex-direction:column;font-family:"Times New Roman",Times,serif}
#eg[hidden]{display:none}.eg-top{display:flex;align-items:center;gap:18px;padding:12px 20px;border-bottom:1px solid rgba(170,190,255,.2)}
.eg-top b{font-size:1.5em;font-weight:normal;letter-spacing:.08em}.eg-top span{margin-left:auto;color:#aab4d8;font-variant-numeric:tabular-nums}
.eg-main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 320px;grid-template-rows:minmax(0,1fr)}#eg-cv{width:100%;height:100%;min-width:0;min-height:0;display:block;cursor:pointer}
#eg-side{padding:16px 18px;border-left:1px solid rgba(170,190,255,.2);overflow:auto;line-height:1.45;font-size:.95em}#eg-side h4{margin:0 0 6px;font-weight:normal;font-size:1.3em}
#eg-side .dim{color:#8d9bc4}#eg-side p{margin:6px 0}#eg-side hr{border:0;border-top:1px solid rgba(170,190,255,.2);margin:12px 0}
#eg-side .pl{padding:8px 0;border-top:1px solid rgba(170,190,255,.14)}#eg-side .pl b{font-weight:normal;font-size:1.05em}#eg-side .pl small{display:block;color:#a9b5da}
#eg-side .bad{color:#ff9a8a}#eg-side .good{color:#9fe8c0}
#eg button,#sc-btn{font:inherit;color:#e9eefc;background:rgba(255,255,255,.05);border:1px solid rgba(190,205,255,.55);border-radius:6px;padding:5px 14px;cursor:pointer;margin:4px 6px 4px 0}
#eg button:hover:not(:disabled),#sc-btn:hover{background:rgba(190,205,255,.18)}#eg button:disabled{color:#6c7799;border-color:rgba(190,205,255,.2);cursor:default}
#sc-btn{position:fixed;top:10px;right:14px;z-index:31;box-shadow:0 0 16px -4px #ffd36b;border-color:#ffd36b;color:#ffe6a8}#sc-btn[hidden]{display:none}
#sc-btn.alert{border-color:#ff7a6a;color:#ffd0c8;box-shadow:0 0 22px 0 #ff5a4a;animation:scping 1.1s ease-in-out infinite}@keyframes scping{50%{box-shadow:0 0 6px -2px #ff5a4a}}
#eg-end{position:fixed;inset:0;z-index:90;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;text-align:center;font-family:"Times New Roman",serif;padding:30px;overflow:auto;
background:radial-gradient(ellipse at 50% 42%,rgba(255,211,107,.16),rgba(120,140,255,.06) 38%,transparent 70%),#02030a;animation:egin 1.6s ease}
@keyframes egin{from{opacity:0}}
#eg-end .end-story{display:flex;flex-direction:column;gap:18px;transition:opacity 1.2s ease}#eg-end.card .end-story{display:none}
#eg-end .end-story p{margin:0;font-size:1.7em;letter-spacing:.04em;opacity:0;transition:opacity 2s ease;text-shadow:0 0 22px rgba(190,205,255,.6)}#eg-end .end-story p.on{opacity:1}
#eg-end .end-skip{position:absolute;bottom:18px;left:0;right:0;color:#6c7799;font-size:.9em}#eg-end.card .end-skip{display:none}
#eg-end .end-card{display:none;flex-direction:column;align-items:center;gap:14px;max-width:560px;width:100%}#eg-end.card .end-card{display:flex;animation:egin 1.4s ease}
#eg-end .end-kicker{color:#ffd36b;letter-spacing:.4em;text-transform:uppercase;font-size:.85em}
#eg-end h2{margin:0;font-weight:normal;font-size:3.2em;letter-spacing:.12em;text-shadow:0 0 30px rgba(255,211,107,.55)}
#eg-end .end-sub{margin:0;color:#c4cdee;font-style:italic;font-size:1.15em}
#eg-end dl{display:grid;grid-template-columns:1fr auto;gap:6px 28px;margin:10px 0 6px;padding:14px 22px;width:100%;box-sizing:border-box;border:1px solid rgba(190,205,255,.25);border-radius:10px;background:rgba(255,255,255,.03);text-align:left}
#eg-end dt{color:#9aa6cc}#eg-end dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
#eg-end .end-btns{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;min-height:2.6em;align-items:center}
#eg-end button{font:inherit;color:#fff;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.75);border-radius:6px;padding:8px 22px;cursor:pointer}
#eg-end button:hover,#eg-end button:focus-visible{background:rgba(190,205,255,.18)}#eg-end button.main{border-color:#ffd36b;color:#ffe6a8;box-shadow:0 0 16px -4px #ffd36b}
#eg-end .end-thanks{margin:6px 0 0;color:#8d9bc4;font-size:.95em}`;
  document.head.appendChild(css);

  // ================================================================ the ending scene: the planet, healed by the elements
  // Behind the story lines: the planet comes up out of the dark and a light grows at its heart (line 1); the four elements fly
  // in one after another, and as each lands the planet fills with it (line 2); then a burst of light (line 3). The win card
  // shows over the planet, which keeps turning, dimmed. skip() jumps to the end. Times in seconds from the start.
  const LINE_AT = [.8, 3.8, 7.6], CARD_AT = 11.5, LAND = [5, 5.55, 6.1, 6.65], FLY = 1.3, BLOOM = 7.4;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IDS = FE.ELEMENTS.map(e => e.id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = u => u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
  function endScene(cv, box) {
    const PL = FE.planet, c = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, disc = null, t = 0, t0 = performance.now(), last = t0, bloomed = false, cardK = 0;
    const L0 = .12, L = Object.fromEntries(IDS.map(k => [k, L0])), landed = IDS.map(() => false), waves = [];
    const stars = Array.from({ length: 260 }, (_, i) => [hs(i, 1), hs(i, 2), .5 + 1.4 * Math.pow(hs(i, 3), 4), hs(i, 4) * 30]);
    const ring = (x, y, r, col, a, lw) => { c.strokeStyle = rgba(col, a); c.lineWidth = lw; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); };
    function frame(now) {
      if (!box.isConnected) return;
      requestAnimationFrame(frame);
      const dt = Math.min(.05, (now - last) / 1000); last = now; t = Math.max(t, (now - t0) / 1000);   // (real time: in step with the story lines)
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      if (w !== W || h !== H) { W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      cardK += ((box.classList.contains('card') ? 1 : 0) - cardK) * Math.min(1, dt * 1.8);
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      const after = t > BLOOM ? 1 : 0, bloom = STILL ? 0 : clamp((t - BLOOM) / .25, 0, 1) * (1 - clamp((t - BLOOM - .25) / 2.2, 0, 1));
      for (const [sx, sy, sz, ph] of stars) {                                          // the stars, brighter once the world is whole
        c.fillStyle = `rgba(225,232,255,${clamp((.22 + .3 * Math.sin(t * 1.3 + ph)) * (1 + .7 * after), 0, 1)})`; c.fillRect(sx * W, sy * H, sz, sz);
      }
    });
  }
  scBtn.addEventListener('click', () => { if (C().path) open(); else showChoice(); });

  // ================================================================ the ending: a few lines of story, then the win screen
  // ending(true) shows it again for a game that has already ended (the button in the galaxy / star system panel).
  const BASE_MAPS = FE.MAPS.slice();                    // the layer 2 maps (a conquest adds its own battles to FE.MAPS later)
  const longTime = sec => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
  function ending(again) {
    if ((C().ended && !again) || $('eg-end')) return;
    if (!C().ended) { C().ended = true; C().endedAt = Date.now(); C().endPlayed = FE.state.played; FE.save(); }
    const conquest = C().path === 'conquest', st = S();
    const lines = conquest
      ? ['The heart of the galaxy answers to you.', 'Every star you took burns for you, and the cold has nowhere left to hide.', 'The world is not saved by one fire, but by many.']
      : ['Your star burns, steady and bright.', 'Every invader that came was turned back by the worlds you made.', 'The cold recedes, and the sky remembers warmth.'];
    const stats = [
      ['Time to win', longTime(C().endPlayed != null ? C().endPlayed : FE.state.played)],
      ['Path', conquest ? 'Conquest' : 'Your own star'],
      ['Battlefields reclaimed', `${BASE_MAPS.filter(m => FE.state.cleared[m.id]).length} / ${BASE_MAPS.length}`],
      conquest ? ['Star systems taken', String(nConq())] : ['Invasions held back', `${st.wins} (lost ${st.losses})`],
      ['Army left standing', FE.fmt(armyCount()) + ' units'],
      ['Echoes', FE.fmt(FE.state.stardust)],
      ['Quests done', String(FE.state.quests ? FE.state.quests.done : 0)]
    ];
    const d = document.createElement('div'); d.id = 'eg-end'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'end-title');
    const story = FE.h('div', 'end-story'); d.appendChild(story);
    const timers = [];
    lines.forEach((t, i) => { const p = document.createElement('p'); p.textContent = t; story.appendChild(p); timers.push(setTimeout(() => p.classList.add('on'), 500 + i * 2400)); });
    d.appendChild(FE.h('div', 'end-skip', 'click or press any key to skip'));
    const card = FE.h('div', 'end-card'); d.appendChild(card);
    card.appendChild(FE.h('div', 'end-kicker', 'the world is saved'));
    const h2 = FE.h('h2', '', 'Victory'); h2.id = 'end-title'; card.appendChild(h2);
    card.appendChild(FE.h('p', 'end-sub', conquest ? 'The Conqueror’s Ending' : 'The Keeper’s Ending'));
    const dl = document.createElement('dl');
    stats.forEach(([k, v]) => { dl.appendChild(FE.h('dt', '', k)); const dd = document.createElement('dd'); dd.textContent = v; dl.appendChild(dd); });
    card.appendChild(dl);
    const btns = FE.h('div', 'end-btns'); card.appendChild(btns);
    card.appendChild(FE.h('p', 'end-thanks', 'Thank you for playing Four Elements.'));
    const close = () => { removeEventListener('keydown', keys, true); d.remove(); FE.render(); };
    const btn = (label, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.addEventListener('click', fn); btns.appendChild(b); return b; };
    function mainButtons() {
      btns.textContent = '';
      btn('Keep playing', close, 'main').focus();
      btn('Title screen', () => { close(); $('back-btn').click(); });                   // controls.js: saves, then goes home
      btn('New game', () => {                                                           // asks once, in place
        btns.textContent = ''; btns.appendChild(FE.h('span', '', 'Erase this world and start over?'));
        btn('Yes, start over', () => $('restart-yes').click());                         // controls.js: erases the save, back to the opening
        btn('No', mainButtons).focus();
      });
    }
    function showCard() {
      if (d.classList.contains('card')) return;
      timers.forEach(clearTimeout); d.classList.add('card'); mainButtons();
    }
    timers.push(setTimeout(showCard, 500 + lines.length * 2400 + 1200));
    d.addEventListener('click', () => { if (!d.classList.contains('card')) showCard(); });
    // while the screen is up, the keys belong to it: nothing reaches the layers behind (gathering, moving between layers)
    function keys(e) {
      e.stopPropagation();
      if (!d.classList.contains('card')) { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); showCard(); } return; }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }
    addEventListener('keydown', keys, true);
    if (FE.panel) FE.closePanel();
    document.body.appendChild(d);
  }

  // ================================================================ conquest: the galaxy map
  const R = () => Math.min(W - 40, H - 20) * .47;
  const gp = s => [W / 2 + s.x * R(), H / 2 + s.y * R()];
  function makeBg() {
    gbg = document.createElement('canvas'); gbg.width = Math.round(W * DPR); gbg.height = Math.round(H * DPR);
    const c = gbg.getContext('2d'); c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.fillStyle = '#02030a'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,255,255,${.1 + .45 * hs(i, 3)})`; c.fillRect(hs(i, 1) * W, hs(i, 2) * H, 1.3, 1.3); }
    const cx = W / 2, cy = H / 2, r0 = R();
    c.globalCompositeOperation = 'lighter';
    for (let a = 0; a < ARMS; a++) {                                  // the broad glow of each arm
      for (let k = 0; k < 60; k++) {
        const r = .95 - k / 60 * .9, th = armAngle(a, r), x = cx + Math.cos(th) * r * r0, y = cy + Math.sin(th) * r * r0, rad = r0 * (.1 + .06 * r);
        const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, `rgba(${Math.round(120 + 110 * (1 - r))},${Math.round(150 + 60 * (1 - r))},255,${.05 + .04 * (1 - r)})`); g.addColorStop(1, 'rgba(60,90,200,0)');
        c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // the light at the heart of the world: it grows with the story, and with each element that lands
      c.globalCompositeOperation = 'lighter';
      const heart = (clamp((t - .8) / 3, 0, 1) * .45 + landed.filter(Boolean).length * .1 + bloom * .8) * (.85 + .15 * Math.sin(t * 2.4)) * dim;
      if (heart > .01) {
        g = c.createRadialGradient(X, Y, 0, X, Y, R * (.3 + .5 * Math.min(1, heart)));
        g.addColorStop(0, `rgba(255,240,200,${.55 * Math.min(1, heart)})`); g.addColorStop(.4, `rgba(255,211,107,${.25 * Math.min(1, heart)})`); g.addColorStop(1, 'rgba(255,211,107,0)');
        c.fillStyle = g; c.beginPath(); c.arc(X, Y, R, 0, Math.PI * 2); c.fill();
      }
      // the four elements fly in from the dark, each a comet of its own colour
      if (!STILL) IDS.forEach((k, i) => {
        const u0 = (t - (LAND[i] - FLY)) / FLY; if (u0 <= 0 || u0 >= 1) return;
        const col = FE.PAL[k].glow, a0 = -2.4 + i * 1.6, D = Math.max(W, H) * .42 + R;
        for (let j = 12; j >= 0; j--) {
          const u = u0 - j * .022; if (u <= 0) continue;
          const e = Math.pow(u, 1.5), an = a0 + e * 1.7, d = lerp(D, R * .05, e), x = X + Math.cos(an) * d, y = Y + Math.sin(an) * d * .8, s = (18 - j) * (1 + u) * 1.3;
          g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, rgba(col, j ? .5 * (1 - j / 13) : 1)); g.addColorStop(1, rgba(col, 0));
          c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2);
          if (!j) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 2.2, 0, Math.PI * 2); c.fill(); }
        }
      });
      // rings of light: one as each element lands, a large one at the end
      for (let i = waves.length - 1; i >= 0; i--) {
        const v = waves[i]; v.t += dt; const u = v.t / 1.6; if (u >= 1 || STILL) { waves.splice(i, 1); continue; }
        ring(X, Y, R * (1.01 + v.to * (1 - Math.pow(1 - u, 3))), v.col, .8 * Math.pow(1 - u, 2), v.w * (1 - u) + .5);
      }
      c.globalCompositeOperation = 'source-over';
      if (bloom > .01) { c.fillStyle = `rgba(255,246,225,${.6 * bloom})`; c.fillRect(0, 0, W, H); }
    }
    requestAnimationFrame(frame);
    return { skip() { if (t < CARD_AT) { t0 -= (CARD_AT - 1 - t) * 1000; t = CARD_AT - 1; landed.fill(true); bloomed = true; } } };
  }
  function endFight() {
    if (!fight) return;
    const f = fight, won = !!FE.state.cleared[f.id]; fight = null;
    delete FE.state.cleared[f.id];
    const k = FE.MAPS.findIndex(m => m.id === f.id); if (k >= 0) FE.MAPS.splice(k, 1);
    FE.state.target = null;
    if (won) { delete FE.state.mapProg[f.id]; conquer(f.i); }
    if (C().path === 'conquest') setTimeout(open, 150);
  }
  const cp = $('c-panel');
  if (cp) new MutationObserver(() => { if (fight) { const n = $('p-next'); if (n) n.remove(); } }).observe(cp, { childList: true, subtree: true });   // there is no "next map" in a conquest
  const armyCount = () => FE.UNITS.reduce((n, u) => n + FE.state.units[u.id], 0);
  function sideConquest() {
    const s = SYS[sel], k = nConq();
    let h = `<h4>The Galaxy</h4><p>Systems taken: <b>${k}</b><br>Your army: <b>${FE.fmt(armyCount())}</b> units</p><p class="dim">Fight inward from the rim. You can invade any system linked to one you hold. Every invasion is a battle like the ones in layer 2. Take the heart of the galaxy to win.</p>`;
    if (C().ended) h += '<p class="good">The galaxy is yours. You may keep playing.</p><button type="button" data-act="ending">See the win screen again</button>';
    h += `<p>Core weapon level ${C().weapon} / ${WEAPON_MAX}: all units ×${(1 + WEAPON_STEP * C().weapon).toFixed(2)} health and damage</p><button type="button" data-act="weapon" ${C().weapon >= WEAPON_MAX || FE.state.stardust < weaponCost() ? 'disabled' : ''}>${C().weapon >= WEAPON_MAX ? 'Fully charged' : `Charge the core: ${FE.fmt(weaponCost())} echoes`}</button>`;
    h += '<hr>';
    if (!s) return h + '<p class="dim">Click a system on the map.</p>';
    h += `<h4>${s.name}</h4>`;
    if (s.home) return h + '<p class="dim">Your dead star, on the rim. Everything starts here.</p>';
    h += `<p>${s.center ? 'The heart of the galaxy.' : `Element: ${s.el}`}<br>Danger: ${s.tier}<br>Defenders: ${forces(mapFor(sel))}<br>Yield when taken: ${FE.fmt(s.yield)} ${s.center ? 'of every element' : s.el}/s</p>`;
    if (owned(sel)) h += '<p class="good">Taken. It is feeding you.</p>';
    else if (!reachable(sel)) h += '<p class="dim">Out of reach. Take a linked system first.</p>';
    else h += '<button type="button" data-act="invade">Invade: send your army into battle</button><p class="dim">Survivors come home. Fallen units are gone, but give echoes.</p>';
    return h;
  }
  function conquestClick(x, y) { sel = -1; SYS.forEach((s, i) => { const [nx, ny] = gp(s); if (Math.hypot(x - nx, y - ny) < 22) sel = i; }); }

  // ================================================================ your own star: the defence
  // the field is 2000 x 2000 units with the star in the middle, so the fight is the same on every screen
  let D = null;                                                         // the invasion in progress, or null
  let ringA = { air: 0, water: 0, earth: 0, fire: 0 }, shots = [], fx = [], beams = [];
  const ringW = el => (el === 'air' || el === 'earth' ? 1 : -1) * .5 * Math.pow(290 / PL[el].ring, .8);
  const planetPos = (el, k, n) => { const a = ringA[el] + k * TAU / n; return [Math.cos(a) * PL[el].ring, Math.sin(a) * PL[el].ring]; };
  const starHpNow = () => D ? D.hp : starMax();

  // ================================================================ the ending: a few lines of story, then the win screen
  // ending(true) shows it again for a game that has already ended.
  const longTime = sec => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
  const armyCount = () => FE.UNITS.reduce((n, u) => n + FE.state.units[u.id], 0);
  function ending(again) {
    if ((C().ended && !again) || $('eg-end')) return;
    if (!C().ended) { C().ended = true; C().endedAt = Date.now(); C().endPlayed = FE.state.played; FE.save(); }
    const lines = ['The army reaches the heart of the world.', 'Every speck pours itself into the core, and the elements wake together: water, earth, air and fire.', 'The world is restored.'];
    const story_maps = FE.MAPS.slice(0, FE.MAPS.indexOf(CORE()) + 1);            // the battles up to The Core: what comes after is post-game
    const gol = (FE.state.cores || []).filter(c => c.el).length, pt = FE.primType ? FE.primType() : null;
    const big = [gol ? `${gol} golem${gol === 1 ? '' : 's'}` : '', pt ? pt.name : ''].filter(Boolean).join(' · ');
    const stats = [
      ['Time to win', longTime(C().endPlayed != null ? C().endPlayed : FE.state.played)],
      ['Battlefields reclaimed', `${story_maps.filter(m => FE.state.cleared[m.id]).length} / ${story_maps.length}`],
      ['Army left standing', FE.fmt(armyCount()) + ' units' + (big ? ` · ${big}` : '')],
      ['Echoes', FE.fmt(FE.state.stardust)]
    ];
    const d = document.createElement('div'); d.id = 'eg-end'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'end-title');
    const cv = document.createElement('canvas'); cv.id = 'eg-cv'; cv.setAttribute('aria-hidden', 'true'); d.appendChild(cv);
    d.classList.add('scene');
    const story = FE.h('div', 'end-story'); d.appendChild(story);
    const timers = [];
    lines.forEach((t, i) => { const p = document.createElement('p'); p.textContent = t; story.appendChild(p); timers.push(setTimeout(() => p.classList.add('on'), (LINE_AT[i] != null ? LINE_AT[i] : LINE_AT[LINE_AT.length - 1] + 3 * (i - LINE_AT.length + 1)) * 1000)); });
    d.appendChild(FE.h('div', 'end-skip', 'click or press any key to skip'));
    const card = FE.h('div', 'end-card'); d.appendChild(card);
    card.appendChild(FE.h('div', 'end-kicker', 'the world is saved'));
    const h2 = FE.h('h2', '', 'Victory'); h2.id = 'end-title'; card.appendChild(h2);
    card.appendChild(FE.h('p', 'end-sub', 'The heart of the world is yours again.'));
    const dl = document.createElement('dl');
    stats.forEach(([k, v]) => { dl.appendChild(FE.h('dt', '', k)); const dd = document.createElement('dd'); dd.textContent = v; dl.appendChild(dd); });
    card.appendChild(dl);
    const btns = FE.h('div', 'end-btns'); card.appendChild(btns);
    card.appendChild(FE.h('p', 'end-thanks', 'Thank you for playing Four Elements.'));
    const wasModal = FE.modalOpen; FE.modalOpen = true;                              // the layers behind ignore the keys while it is up
    const close = () => { removeEventListener('keydown', keys, true); d.remove(); FE.modalOpen = wasModal; FE.render(); };
    const btn = (label, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.addEventListener('click', fn); btns.appendChild(b); return b; };
    function mainButtons() {
      btns.textContent = '';
      btn('Continue', () => { close(); notice(); }, 'main').focus();
      btn('Title screen', () => { close(); $('back-btn').click(); });                   // controls.js: saves, then goes home
      btn('New game', () => {                                                           // asks once, in place
        btns.textContent = ''; btns.appendChild(FE.h('span', '', 'Erase this world and start over?'));
        btn('Yes, start over', () => $('restart-yes').click());                         // controls.js: erases the save, back to the opening
        btn('No', mainButtons).focus();
      });
    }
    function showCard() {
      if (d.classList.contains('card')) return;
      timers.forEach(clearTimeout); d.classList.add('card'); scene.skip(); mainButtons();
    }
    timers.push(setTimeout(showCard, CARD_AT * 1000));
    d.addEventListener('click', () => { if (!d.classList.contains('card')) showCard(); });
    // while the screen is up, the keys belong to it: nothing reaches the layers behind (gathering, moving between layers)
    function keys(e) {
      e.stopPropagation();
      if (!d.classList.contains('card')) { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); showCard(); } return; }
      if (e.key === 'Escape') { e.preventDefault(); close(); notice(); }
    }
    c.globalCompositeOperation = 'lighter';
    for (const b of beams) { c.strokeStyle = `rgba(255,90,80,${.8 * (1 - b.t / .25)})`; c.lineWidth = 2; c.beginPath(); c.moveTo(X(b.x), Y(b.y)); c.lineTo(cx, cy); c.stroke(); }
    for (const s of shots) { c.fillStyle = s.P.col; c.beginPath(); c.arc(X(s.x), Y(s.y), s.el === 'earth' ? 5 : 3, 0, TAU); c.fill(); }
    for (const f of fx) { c.strokeStyle = rgba(f.col, 1 - f.t / f.life); c.lineWidth = 2; c.beginPath(); c.arc(X(f.x), Y(f.y), f.r * k * (.4 + f.t / f.life), 0, TAU); c.stroke(); }
    c.globalCompositeOperation = 'source-over';
    const bw = Math.min(360, W * .5);
    c.fillStyle = 'rgba(190,205,255,.15)'; c.fillRect(cx - bw / 2, 18, bw, 8); c.fillStyle = D.hp / D.max > .4 ? '#9fe8c0' : '#ff7a6a'; c.fillRect(cx - bw / 2, 18, bw * D.hp / D.max, 8);
    c.fillStyle = '#e9eefc'; c.font = '17px "Times New Roman",serif'; c.textAlign = 'center';
    c.fillText(D.over ? (D.res && D.res.win ? 'The invasion is beaten' : 'The star has fallen') : `Invasion ${D.n + 1} · wave ${Math.min(D.wi, D.waves)} / ${D.waves}`, cx, 50);
  }
  function sideStar() {
    const st = S();
    let h = `<h4>Your star system</h4><p>Invasions beaten: <b>${st.wins} / ${NEED_WINS}</b> · lost: ${st.losses}</p>`;
    h += '<p id="sd-status" class="dim"></p><p>Star: <b id="sd-hp"></b></p>';
    h += '<p class="dim">Condense a star of an element to unlock its planet. Planets circle your star and shoot invaders; the invaders lock their orbit on the outer edge and fire on the star. Lose a battle and you lose resources, builds and planets.</p><hr>';
    IDS.forEach(el => {
      const P = PL[el], n = st.planets[el], un = st.unlocked[el];
      h += `<div class="pl"><b>${P.name}</b> (${el}) ${n} / ${PL_MAX}<small>${P.blurb} · damage ×${dmgMult(el).toFixed(1)} from your ${el} star</small>`;
      if (!un) h += '<small>Locked: condense a star of this element.</small>';
      else h += `<button type="button" data-act="planet" data-el="${el}" id="pb-${el}" ${n >= PL_MAX ? 'disabled' : ''}>${n >= PL_MAX ? 'Full orbit' : `Add a planet: ${FE.fmt(planetCost(el))} ${el}`}</button>`;
      h += '</div>';
    });
    if (st.wins >= NEED_WINS) h += '<p class="good">The world is saved. You may keep defending.</p>' + (C().ended ? '<button type="button" data-act="ending">See the win screen again</button>' : '');
    return h;
  }

  // ================================================================ after the story: what follows is unfinished
  // Shown on leaving the win screen to keep playing, and each time a game that has finished the story is opened again.
  function notice() {
    if ($('eg-note')) return;
    const d = document.createElement('div'); d.id = 'eg-note'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'eg-note-t');
    d.innerHTML = '<div><h3 id="eg-note-t">Beyond The Core</h3><p>The story ends at The Core. Everything after it is <b>unfinished content</b> and is not part of the core game experience.</p><button type="button">Continue</button></div>';
    const wasModal = FE.modalOpen; FE.modalOpen = true;
    const shownAt = performance.now();
    const keys = e => {                                      // nothing behind the notice hears the keys; a key still held from
      e.stopImmediatePropagation(); e.preventDefault();       // playing (space) does not close it
      if ((e.key === 'Escape' || e.key === 'Enter') && !e.repeat && performance.now() - shownAt > 700) close();
    };
    const close = () => { removeEventListener('keydown', keys, true); d.remove(); FE.modalOpen = wasModal; FE.render(); };
    addEventListener('keydown', keys, true);
    d.querySelector('button').addEventListener('click', close);
    document.body.appendChild(d);
  }

  // ================================================================ input and the loop
  cvs.addEventListener('pointerdown', e => {
    const r = cvs.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    if (C().path === 'conquest') { conquestClick(x, y); sideSig = ''; }
  });
  side.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'invade') startFight(sel);
    else if (a === 'ending') ending(true);
    else if (a === 'weapon') { if (FE.state.stardust >= weaponCost() && C().weapon < WEAPON_MAX) { FE.state.stardust -= weaponCost(); C().weapon++; FE.save(); FE.render(); } }
    else if (a === 'planet') { const el = b.dataset.el, c = planetCost(el); if (S().unlocked[el] && S().planets[el] < PL_MAX && FE.state.els[el].count >= c) { FE.state.els[el].count -= c; S().planets[el]++; FE.save(); FE.render(); } }
    sideSig = '';
  });
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now; T += dt;
    if (eg.hidden) return;
    if (cvs.clientWidth !== W || cvs.clientHeight !== H) fit();
    if (!W) return;
    if (C().path === 'conquest') {
      drawGalaxy(); $('eg-title').textContent = 'The Galaxy'; text('eg-res', `army ${FE.fmt(armyCount())} · echoes ${FE.fmt(FE.state.stardust)}`);
      const html = sideConquest(); if (html !== sideSig) { sideSig = html; side.innerHTML = html; }
    } else {
      stepDef(dt); drawDef(); $('eg-title').textContent = 'Your Star System'; text('eg-res', `planets ${IDS.reduce((n, k) => n + S().planets[k], 0)}`);
      const html = sideStar(); if (html !== sideSig) { sideSig = html; side.innerHTML = html; }
      liveStar();
    }
  }
  sync(); setInterval(sync, 500);

  // ================================================================ always running
  let lastT = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastT) / 1000, 3600); lastT = t;
    const s = FE.state; if (!s.cur) return;
    const c = C();
    if (c.path === 'conquest') {                                                    // every system you hold makes resources for the forest by itself
      const Fo = FE.forest && FE.forest.state && FE.forest.state();
      if (Fo && Fo.els) SYS.forEach((sy, i) => {
        if (!c.conq[i]) return;
        (sy.center ? IDS : [sy.el]).forEach(k => { Fo.els[k].count += (sy.yield + .1 * FE.forest.rate(k)) * dt; });
      });
      if (fight && !(FE.combat && FE.combat.active)) endFight();
    }
    if (c.path === 'forge') {
      unlockCheck();
      if (S().started && !D && Date.now() >= S().nextAt && !(FE.combat && FE.combat.active)) startInvasion();
      if (eg.hidden || document.hidden) stepDef(dt);
    }
    if (!c.got && s.cleared && s.cleared.reclaim3 && !(FE.combat && FE.combat.active)) { c.got = true; FE.save(); }
    if (c.got && !c.path && !asked && !FE.modalOpen && FE.view < 3 && !(FE.combat && FE.combat.active)) showChoice();
    scBtn.hidden = !(c.got && FE.view < 3 && eg.hidden && !FE.modalOpen && !(FE.combat && FE.combat.active) && !FE.collapsing && !fight);
    scBtn.textContent = c.path === 'conquest' ? 'Galaxy Map' : c.path === 'forge' ? (D && !D.over ? 'Invasion! Star System' : 'Star System') : 'Star Core';
    scBtn.classList.toggle('alert', !!(D && !D.over && eg.hidden));
  }, 100);
  FE.endgame = { C, SYS, HOME, HEART, mapFor, startInvasion, stepDef, def: () => D, planetCost, PL, open, ending };
});
