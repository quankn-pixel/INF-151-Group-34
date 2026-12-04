/* controls.js - footer controls: back, text size, restart. */
FE.module(function (FE) {
  const $ = FE.$;

  // ---- back: save, then return to the home page. The element goes in the address (?el=air) so the home page can show
  // it even when the browser keeps the two files' storage apart. ----
  $('back-btn').addEventListener('click', () => {
    FE.save();
    window.location.href = 'index.html' + (FE.el() ? '?el=' + FE.el() : '');
  });

  // ---- text size ----
  const SIZES = [12, 14, 16, 18, 20, 24, 28];
  let sizeIdx = 2;
  function applySize() {
    document.documentElement.style.setProperty('--fs', SIZES[sizeIdx] + 'px');
    $('size-down').disabled = sizeIdx === 0;
    $('size-up').disabled = sizeIdx === SIZES.length - 1;
    try { localStorage.setItem(FE.SIZE_KEY, String(sizeIdx)); } catch (e) {}
  }
  try {
    const v = parseInt(localStorage.getItem(FE.SIZE_KEY), 10);
    if (v >= 0 && v < SIZES.length) sizeIdx = v;
  } catch (e) {}
  $('size-down').addEventListener('click', () => { if (sizeIdx > 0) { sizeIdx--; applySize(); } });
  $('size-up').addEventListener('click', () => { if (sizeIdx < SIZES.length - 1) { sizeIdx++; applySize(); } });
  applySize();

  // ---- restart: erase the save and go back to the home page, which starts over with its opening sequence ----
  function showConfirm(on) {
    $('restart-wrap').hidden = on;
    $('restart-confirm').hidden = !on;
    (on ? $('restart-no') : $('restart-btn')).focus();
  }
  $('restart-btn').addEventListener('click', () => showConfirm(true));
  $('restart-no').addEventListener('click', () => showConfirm(false));
  $('restart-yes').addEventListener('click', () => {
    try { localStorage.removeItem(FE.SAVE_KEY); } catch (e) {}
    FE.BUILD = null;          // FE.save does nothing from here, so leaving the page cannot write the old game back
    window.location.href = 'index.html?reset=1';
  });

  // (moving between the layers, and the keys of layer 1, are in forest.js; the building map's in buildings.js)
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('restart-confirm').hidden) showConfirm(false);
  });
});
