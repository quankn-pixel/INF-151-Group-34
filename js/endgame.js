/* endgame.js - the story's spine. The player's goal is to take the whole surface back from what holds the dead planet.
 * Nothing cosmic is left in the game (no stars, no galaxy, no core to choose): the battles of layer 2 are the road.
 *   Breach the Surface   cleared -> the vessel scene moves from the cave to the dark forest on the surface (forest.js sceneMode)
 *   the last map         cleared -> the story ends: a few lines of story, then the win screen (the last entry of FE.MAPS,
 *                        The Core). It also restores the world (restore.js), whatever the restoration tiers show.
 * State: FE.state.core = { got, ended, victory }, kept in step with FE.state.cleared:
 *   got = the surface is won, victory = the settlement is taken, ended = the last map is cleared.
 * Merged from Jerry's build (the story spine) and henry/gold-master (the win screen). Load after combat.js and before ui.js. */
FE.module(function (FE) {
  const $ = FE.$;
  const blank = () => ({ got: false, ended: false, victory: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { core: blank() });
  if (!FE.state.core) FE.state.core = blank();
  const C = () => FE.state.core;
  const cl = id => !!(FE.state.cleared && FE.state.cleared[id]);
  const LAST = () => FE.MAPS[FE.MAPS.length - 1];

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
#eg-end .end-thanks{margin:6px 0 0;color:#8d9bc4;font-size:.95em}`;
  document.head.appendChild(css);

  // ================================================================ the ending: a few lines of story, then the win screen
  // ending(true) shows it again for a game that has already ended.
  const longTime = sec => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
  const armyCount = () => FE.UNITS.reduce((n, u) => n + FE.state.units[u.id], 0);
  function ending(again) {
    if ((C().ended && !again) || $('eg-end')) return;
    if (!C().ended) { C().ended = true; C().endedAt = Date.now(); C().endPlayed = FE.state.played; FE.save(); }
    // TODO(group): Jerry's lines were written for "The Primordial" as the last fight; the last map is now LAST().name
    const lines = LAST().core ? ['The army reaches the heart of the world.', 'Every speck pours itself into the core, and the elements wake together: water, earth, air and fire.', 'The world is restored.']
      : [`${LAST().name} falls.`, 'The old thing that held this ground lies still, and the wind moves for the first time since the planet died.', 'The land is yours to restore.'];
    const gol = (FE.state.cores || []).filter(c => c.el).length, pt = FE.primType ? FE.primType() : null;
    const big = [gol ? `${gol} golem${gol === 1 ? '' : 's'}` : '', pt ? pt.name : ''].filter(Boolean).join(' · ');
    const stats = [
      ['Time to win', longTime(C().endPlayed != null ? C().endPlayed : FE.state.played)],
      ['Battlefields reclaimed', `${FE.MAPS.filter(m => FE.state.cleared[m.id]).length} / ${FE.MAPS.length}`],
      ['Army left standing', FE.fmt(armyCount()) + ' units' + (big ? ` · ${big}` : '')],
      ['Echoes', FE.fmt(FE.state.stardust)]
    ];
    const d = document.createElement('div'); d.id = 'eg-end'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'end-title');
    const story = FE.h('div', 'end-story'); d.appendChild(story);
    const timers = [];
    lines.forEach((t, i) => { const p = document.createElement('p'); p.textContent = t; story.appendChild(p); timers.push(setTimeout(() => p.classList.add('on'), 500 + i * 2400)); });
    d.appendChild(FE.h('div', 'end-skip', 'click or press any key to skip'));
    const card = FE.h('div', 'end-card'); d.appendChild(card);
    card.appendChild(FE.h('div', 'end-kicker', 'the world is saved'));
    const h2 = FE.h('h2', '', 'Victory'); h2.id = 'end-title'; card.appendChild(h2);
    card.appendChild(FE.h('p', 'end-sub', 'The surface is yours again.'));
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
    document.body.appendChild(d);
  }

  // keep the flags in step with the battles (a light check twice a second; nothing here is time-critical)
  function sync() {
    const c = C(); if (!c) return;
    c.got = cl('breach'); c.victory = cl('settlement');
    if (cl(LAST().id) && !c.ended) ending();
  }
  sync(); setInterval(sync, 500);

  FE.endgame = { C, victory: () => cl('settlement'), surface: () => cl('breach'), ended: () => !!C().ended, ending };
});
