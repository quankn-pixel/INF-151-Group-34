/* panel.js - the panel in the middle of the screen (#modal / #panel in game.html). The quests (forestplay.js), the mini-map
 * (worldmap.js) and the win screen (endgame.js) open it. While it is open (FE.modalOpen) nothing behind it hears the keyboard,
 * the wheel or a swipe. (This was the top of the old quests.js; the rest of that file belonged to the old star layer.) */
FE.module(function (FE) {
  const $ = FE.$;

  // FE.panel = {kind, sig(), build(box), update(), close()}. build runs again only when sig() changes (so a button is never
  // replaced between the mouse going down on it and coming up); update() refreshes numbers in place.
  FE.panel = null; FE.modalOpen = false;
  FE.openPanel = function (p) {
    FE.panel = p; p.last = null;
    $('modal').hidden = false; FE.modalOpen = true;
    FE.renderPanel();
    const f = $('panel').querySelector('button'); if (f) f.focus({ preventScroll: true });
  };
  FE.closePanel = function () {
    const p = FE.panel;
    FE.panel = null; FE.modalOpen = false; $('modal').hidden = true; $('panel').innerHTML = '';
    if (p && p.close) p.close();
  };
  FE.renderPanel = function () {
    const p = FE.panel; if (!p) return;
    const sig = p.sig();
    if (sig !== p.last) { p.last = sig; const b = $('panel'); b.innerHTML = ''; p.build(b); }
    if (p.update) p.update();
  };
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  FE.h = h;
  FE.panelButton = (label, fn, cls) => { const b = h('button', 'el ' + (cls || ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; };

  $('modal').addEventListener('pointerdown', e => { if (e.target === $('modal') && !(FE.panel && FE.panel.noBackdrop)) FE.closePanel(); });
  // while a panel is open nothing behind it hears the keyboard or the wheel (the panel's own keys are Escape, Tab and Enter)
  addEventListener('keydown', e => {
    if (!FE.panel || FE.settingsOpen) return;                                   // the settings dialog (audio.js) sits on top and takes its own keys
    if (e.key === 'Escape') { e.stopPropagation(); FE.closePanel(); return; }
    if (e.key !== 'Tab' && e.key !== 'Enter') e.stopPropagation();
  }, true);
  addEventListener('wheel', e => { if (FE.panel) e.stopPropagation(); }, true);
  addEventListener('touchstart', e => { if (FE.panel) e.stopPropagation(); }, true);
});
