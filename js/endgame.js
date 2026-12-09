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
  css.textContent = `#eg-end{position:fixed;inset:0;z-index:90;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;text-align:center;font-family:"Times New Roman",serif;padding:30px;overflow:auto;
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
#eg-end .end-thanks{margin:6px 0 0;color:#8d9bc4;font-size:.95em}
#eg-cv{position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}
#eg-end .end-story,#eg-end .end-card{position:relative;z-index:1}#eg-end .end-skip{z-index:1}
#eg-end.scene .end-story{position:absolute;left:0;right:0;bottom:9%;padding:0 30px}
#eg-note{position:fixed;inset:0;z-index:95;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(2,3,10,.82);color:#fff;font-family:"Times New Roman",serif;text-align:center;overflow:auto}
#eg-note div{max-width:30em;margin:auto;padding:26px 30px;border:1px solid #ffd36b;border-radius:12px;background:#080b1a;box-shadow:0 0 40px -12px rgba(255,211,107,.6);line-height:1.5}
#eg-note h3{margin:0 0 10px;font-weight:normal;font-size:1.5em;letter-spacing:.08em;color:#ffe6a8}#eg-note p{margin:0 0 18px;font-size:1.1em;color:#d8e0f6}
#eg-note button{font:inherit;color:#fff;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.75);border-radius:6px;padding:8px 26px;cursor:pointer}
#eg-note button:hover,#eg-note button:focus-visible{background:rgba(190,205,255,.18)}
#eg-end.scene .end-card{padding:24px 30px;border-radius:14px;background:rgba(2,3,10,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);box-shadow:0 0 60px -12px rgba(255,211,107,.4)}`;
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
      const R = lerp(Math.min(W * .3, H * .3), Math.min(W * .32, H * .36), cardK), X = W / 2, Y = lerp(H * .42, H * .5, cardK);
      const inA = ease(clamp(t / 1.8, 0, 1)), dim = 1 - .5 * cardK;
      // the elements land one after another, and the planet fills with each
      IDS.forEach((k, i) => {
        if (!landed[i] && t >= LAND[i]) {
          landed[i] = true;
          if (t < LAND[i] + .5) { waves.push({ t: 0, col: FE.PAL[k].glow, to: .7, w: 4 }); if (PL && PL.pulse) PL.pulse(); if (FE.sfx) FE.sfx('conjure'); }
        }
        L[k] = Math.round((L0 + (1 - L0) * ease(clamp((t - LAND[i]) / 1.4, 0, 1))) * 25) / 25;   // (in steps: each step repaints the planet)
      });
      if (!bloomed && t >= BLOOM) { bloomed = true; if (t < BLOOM + .5) { waves.push({ t: 0, col: '#ffe6a8', to: 2.2, w: 7 }); if (PL && PL.pulse) PL.pulse(); if (FE.sfx) FE.sfx('condense'); } }
      // the air round the planet
      c.globalCompositeOperation = 'lighter';
      let g = c.createRadialGradient(X, Y, R * .98, X, Y, R * 1.3);
      g.addColorStop(0, `rgba(110,165,255,${(.12 + .3 * L.air) * inA * dim})`); g.addColorStop(1, 'rgba(110,165,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(X, Y, R * 1.3, 0, Math.PI * 2); c.arc(X, Y, R * .98, 0, Math.PI * 2, true); c.fill();
      c.globalCompositeOperation = 'source-over';
      // the planet: it heals once the first element is on its way
      if (PL) {
        PL.step(dt, t < LAND[0] - .4, 3);
        const n = Math.min(1200, Math.max(160, Math.round(R * 2 * dpr / 40) * 40));
        if (!disc || disc.n !== n) disc = PL.disc(n);
        c.globalAlpha = inA * dim; PL.draw(c, disc, X, Y, R, { L, T: t, lit: true }); c.globalAlpha = 1;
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
    addEventListener('keydown', keys, true);
    document.body.appendChild(d);
    const scene = endScene(cv, d);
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

  // keep the flags in step with the battles (a light check twice a second; nothing here is time-critical)
  function sync() {
    const c = C(); if (!c) return;
    c.got = cl('breach'); c.victory = cl('settlement');
    if (cl(CORE().id) && !c.ended) ending();
  }
  sync(); setInterval(sync, 500);

  FE.endgame = { C, victory: () => cl('settlement'), surface: () => cl('breach'), ended: () => !!C().ended, ending, notice };
});
