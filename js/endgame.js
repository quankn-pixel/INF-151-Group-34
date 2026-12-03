/* endgame.js - the story's spine. The player's goal is to defeat the Primordial, the ancient thing that holds their dead planet.
 * Nothing cosmic is left in the game (no stars, no planets, no galaxy, no core to choose): the battles of layer 2 are the road.
 *   Breach the Surface   cleared -> the vessel scene moves from the cave to the dark forest on the surface (forest.js sceneMode)
 *   Settlement           cleared -> the last 20% of the restoration bar unlocks (restore.js won())
 *   The Primordial       cleared -> the story ends (a short closing screen)
 * State: FE.state.core = { got, ended, victory }, kept in step with FE.state.cleared:
 *   got = the surface is won, victory = the settlement is taken (the last 20% opens), ended = the Primordial is down.
 * Load after combat.js and before ui.js. */
FE.module(function (FE) {
  const $ = FE.$;
  const blank = () => ({ got: false, ended: false, victory: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { core: blank() });
  if (!FE.state.core) FE.state.core = blank();
  const C = () => FE.state.core;
  const cl = id => !!(FE.state.cleared && FE.state.cleared[id]);

  let shown = false;
  function ending() {
    if (shown || $('eg-end')) return;
    shown = true;
    const lines = ['The Primordial falls.', 'The old thing that held this ground lies still, and the wind moves for the first time since the planet died.', 'The land is yours to restore.'];
    const d = document.createElement('div'); d.id = 'eg-end';
    lines.forEach((t, i) => { const p = document.createElement('p'); p.textContent = t; d.appendChild(p); setTimeout(() => p.classList.add('on'), 600 + i * 2800); });
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Keep playing'; d.appendChild(b);
    setTimeout(() => b.classList.add('on'), 600 + lines.length * 2800);
    b.addEventListener('click', () => d.remove());
    document.body.appendChild(d);
  }

  // keep the flags in step with the battles (a light check twice a second; nothing here is time-critical)
  function sync() {
    const c = C(); if (!c) return;
    c.got = cl('breach'); c.victory = cl('settlement');
    if (cl('primordial') && !c.ended) { c.ended = true; FE.save(); ending(); }
  }
  sync(); setInterval(sync, 500);

  FE.endgame = { C, victory: () => cl('settlement'), surface: () => cl('breach'), ended: () => !!C().ended };
});
