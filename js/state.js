/* state.js - the game state, saving, and values derived from it. Always read FE.state at call time (it is replaced on load).
 *
 * Layer 1 keeps its own progress in state.forest (forest.js); state.cur is only the element the game started on.
 * Crystals are shared across elements only as a list of counts (state.crystals[id]). Other files add their own parts
 * to the state by wrapping FE.freshState. */
FE.module(function (FE) {
  const ids = FE.ELEMENTS.map(e => e.id);
  FE.freshState = function () {
    return {
      cur: null,            // the element the game started on (set when the game starts; forest.js keeps the tab you are on)
      crystals: Object.fromEntries(ids.map(k => [k, 0])),
      layer2: false,        // the first crystal opens layer 2
      units: Object.fromEntries(ids.map(k => [k, 0])),   // layer 2: how many of each tier 1 unit you have
      stardust: 0,          // (shown to the player as Echoes) spent on the skill tree; units grant it when they die in combat
      cleared: {},          // maps beaten
      mapProg: {},          // what you have already destroyed on a map you have not cleared yet (see combat.js)
      target: null,         // the map Venture Forth sends you to: the last one entered, or the one after it once beaten. null = the first map not cleared
      expedition: null,     // units currently out in combat ({air: n, ...}); a reload while this is set counts as a retreat
      expStarted: false,    // false while the battle is waiting for a click: closing the page then hands the units back instead
      skills: {},           // skill tree nodes bought (permanent)
      invested: 0,          // echoes spent on the skill tree in all (shown on its core)
      cores: [],            // golem cores: {el: null (free) or the golem in it, readyAt: ms (a fallen golem is back then)}. See FE.GOLEM.
      coreGiven: false,     // The Golem's core was given (its first clear)
      prim: { el: null, readyAt: 0 },   // the one primordial: the type awakened (null = none) and when it is back after it falls
      introSeen: {},        // maps whose travel intro was seen: its text then appears at once (combat.js)
      played: 0,            // seconds played with the tab visible
      savedAt: 0
    };
  };
  FE.state = FE.freshState();

  const S = () => FE.state;
  FE.el = () => (S().forest && S().forest.cur) || S().cur;          // the element tab you are on (layer 1)
  FE.has = id => !!S().skills[id];

  // ---- layer 2 ----
  // the primordial's auras: Orb Salvo doubles the health of every other unit, Twister makes every unit 20% faster
  FE.primType = () => { const p = S().prim; return p && p.el ? FE.PRIMS.find(x => x.id === p.el) : null; };
  const primUp = () => { const p = FE.primType(); return p && FE.coreReady(S().prim) ? p : null; };   // a fallen primordial gives no aura until it is back
  FE.hpAura = () => { const p = primUp(); return p && p.hpAura || 1; };
  FE.speedAura = () => { const p = primUp(); return p && p.speedAura || 1; };
  // a tier 1 unit's health and damage (as the army tab shows them, and as they fight). War Banners and Resonance Totems
  // (FE.speckFlat, buildings.js) add to the base; the Echoes tree then doubles. Specks only.
  FE.unitStats = id => {
    const u = FE.UNITS.find(x => x.id === id), add = FE.speckFlat ? FE.speckFlat() : { hp: 0, atk: 0 };
    return { hp: (u.hp + add.hp) * (FE.has('x2hp') ? 2 : 1) * FE.hpAura(), atk: (u.atk + add.atk) * (FE.has('x2atk') ? 2 : 1) };
  };
  FE.golemStats = id => { const g = FE.GOLEMS.find(x => x.id === id); return { hp: Math.round(g.hp * FE.hpAura()), atk: g.atk, shield: g.shield || 0, heal: g.heal || 0 }; };
  FE.primStats = id => { const p = FE.PRIMS.find(x => x.id === id); return { hp: p.hp, atk: p.atk }; };

  // ---- what the Echoes tree changes ----
  // crystals one speck purchase costs
  FE.speckCost = () => 1 + (FE.has('x2atk') ? 1 : 0) + (FE.has('x2hp') ? 1 : 0);
  // echoes a unit leaves: kind 'speck' (id = its element; Conduit Pylons add to it), 'golem' or 'prim'
  FE.echoesFor = (kind, id) => {
    const base = kind === 'speck' ? FE.UNITS.find(x => x.id === id).dust + (FE.speckEcho ? FE.speckEcho() : 0) : (kind === 'golem' ? FE.GOLEM : FE.PRIM).dust;
    return base * (FE.has('x2echo') ? 2 : 1);
  };
  // seconds a fallen golem or primordial takes to come back
  FE.respawnOf = (kind, def) => (def.respawn ?? (kind === 'golem' ? FE.GOLEM : FE.PRIM).respawn) * (kind === 'golem' && FE.has('halfgolem') ? .5 : 1);
  // element production from the tree: the five 2x skills, and +1x for each full hour played
  FE.hoursPlayed = () => Math.floor((S().played || 0) / 3600);
  FE.skillProd = () => Math.pow(2, ['prod', 'prod2', 'prod3', 'prod4', 'prod5'].filter(FE.has).length) * (FE.has('hours') ? 1 + FE.hoursPlayed() : 1);

  // ---- golems and the primordial ----
  FE.golemOpen = id => FE.has('g-' + id);                         // its skill is bought
  FE.primOpen = id => FE.has('p-' + id);
  FE.freeCores = () => S().cores.filter(c => !c.el).length;
  FE.golemCount = id => S().cores.filter(c => c.el === id).length;
  FE.coreReady = c => !c.readyAt || Date.now() >= c.readyAt;      // a fallen golem (or primordial) is back
  // ready to fight: the golems in cores, and the primordial, that are not waiting to come back
  FE.readyBig = () => {
    const out = [];
    S().cores.forEach((c, i) => { if (c.el && FE.coreReady(c)) out.push({ kind: 'golem', el: c.el, core: i }); });
    const p = S().prim; if (p.el && FE.coreReady(p)) out.push({ kind: 'prim', el: p.el });
    return out;
  };
  FE.addCore = () => { S().cores.push({ el: null, readyAt: 0 }); };
  // the map Venture Forth sends you to: s.target (the last map entered or picked), otherwise the first map not cleared (or the last, once all are)
  FE.firstOpenMap = () => { const i = FE.MAPS.findIndex(m => !S().cleared[m.id]); return i < 0 ? FE.MAPS.length - 1 : i; };
  // developer tools are on with game.html?dev only
  FE.testingOn = () => FE.DEV;
  // the map selector (the arrows under Venture Forth): on once The Core is won (and in developer mode)
  FE.selectorOn = () => FE.testingOn() || !!S().cleared.thecore;
  FE.targetIdx = () => { const t = S().target; return Number.isInteger(t) && t >= 0 && t < FE.MAPS.length ? t : FE.firstOpenMap(); };

  // ---- build id: a hash of every file's source (see config.js), so a save only loads into the build that wrote it ----
  function hash(text) {   // FNV-1a, 32-bit, as base36
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(36);
  }
  FE.BUILD = null;        // set by game.js once every file has registered
  FE.computeBuild = () => hash(FE.code.join('\n'));

  FE.save = function () {
    if (!FE.BUILD) return;
    FE.state.savedAt = Date.now();
    try {
      localStorage.setItem(FE.SAVE_KEY, JSON.stringify(Object.assign({ build: FE.BUILD }, FE.state)));
      FE.$('save-status').textContent = 'saved.';
    } catch (e) {
      FE.$('save-status').textContent = 'saving is off in this browser.';
    }
  };
  // Saves from any other build (or from before builds existed, or unreadable ones) are deleted, not loaded.
  FE.loadStored = function () {
    try {
      const raw = localStorage.getItem(FE.SAVE_KEY);
      if (raw == null) return null;
      try {
        const saved = JSON.parse(raw);
        if (saved && saved.build === FE.BUILD) return saved;
      } catch (e) {}
      localStorage.removeItem(FE.SAVE_KEY);
      FE.clearedOldSave = true;
      return null;
    } catch (e) { return null; }
  };
  const merge = (d, v) => {
    if (!(d && typeof d === 'object' && !Array.isArray(d) && v && typeof v === 'object')) return v;
    for (const k in v) d[k] = merge(d[k], v[k]);
    return d;
  };
  FE.adopt = function (saved) {
    const s = FE.freshState();
    for (const k of Object.keys(s)) if (saved[k] != null) s[k] = merge(s[k], saved[k]);
    FE.state = s;
  };
});
