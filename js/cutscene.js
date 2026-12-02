/* cutscene.js - the intro story, played by the home page (index.html) for a new game, between "play." and the magic circle.
 *
 * Standalone like the opening sequence: it does not use FE.module, so it is not part of the save hash and editing it
 * does not clear saves. Everything is drawn on one canvas, so there are no image files.
 *
 * FECutscene.play() returns a promise that resolves when the scenes are over (or skipped).
 * Click, space, Enter or the right arrow: next scene. Esc or "skip.": leave. Scenes also advance on their own.
 * To change the story, edit SCENES: each has a caption, a length in milliseconds and a draw function.
 */
(() => {
'use strict';
const TAU = Math.PI * 2;
const COL = { air: '#b9dcec', water: '#4a97e8', earth: '#b08050', fire: '#f2683a' };
const ORDER = ['air', 'water', 'earth', 'fire'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const span = (t, a, b) => smooth((t - a) / (b - a));
const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };   // stable pseudo-random

const CSS = `
  .cut { position: fixed; inset: 0; z-index: 45; background: #07070a; opacity: 0; transition: opacity .8s ease; cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  .cut.on { opacity: 1; }
  .cut canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .cut p { position: absolute; left: 50%; bottom: 11%; transform: translateX(-50%); width: min(88vw, 30em); margin: 0; text-align: center; color: #eeeeee; font-size: clamp(1rem, 2.4vw, 1.5rem); line-height: 1.4; text-shadow: 0 0 10px #000, 0 0 4px #000; }
  .cut button { position: absolute; right: 16px; top: 14px; font: inherit; font-size: .9em; color: #b4b4b4; background: rgba(0,0,0,.35); border: 1px solid #555; padding: 5px 14px; cursor: pointer; }
  .cut button:hover { color: #fff; border-color: #eee; }
  .cut button:focus-visible { outline: 2px solid #eee; outline-offset: 3px; }
`;

function play() {
  return new Promise(done => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;     // no shaking or flashing, one settled picture per scene
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    const root = document.createElement('div');
    root.className = 'cut'; root.tabIndex = -1;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'intro story');
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
    const cap = document.createElement('p'); cap.setAttribute('aria-live', 'polite');
    const skip = document.createElement('button'); skip.type = 'button'; skip.textContent = 'skip.';
    root.append(cv, cap, skip); document.body.appendChild(root);
    const c = cv.getContext('2d');

    // W, H: the screen. u: one drawing unit, so scenes keep their shape on phones and wide monitors.
    let W = 0, H = 0, u = 1;
    const resize = () => {
      const d = Math.min(2, devicePixelRatio || 1);
      W = innerWidth; H = innerHeight; u = Math.min(W / 100, H / 100);
      cv.width = Math.round(W * d); cv.height = Math.round(H * d); c.setTransform(d, 0, 0, d, 0, 0);
    };

    // ---- drawing pieces ----
    const glow = (x, y, r, col, a) => {
      if (a <= 0 || r <= 0) return;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col); g.addColorStop(1, col + '00');
      c.globalAlpha = clamp(a, 0, 1); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.globalAlpha = 1;
    };
    const orb = (x, y, id, size, a) => {
      glow(x, y, size * 4.5, COL[id], .55 * a);
      c.globalAlpha = a; c.fillStyle = COL[id]; c.beginPath(); c.arc(x, y, size, 0, TAU); c.fill(); c.globalAlpha = 1;
    };
    const sky = (top, bottom) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    };
    const stars = (t, a) => {
      c.fillStyle = '#eeeeee';
      for (let i = 0; i < 90; i++) {
        c.globalAlpha = a * (.25 + .5 * hs(i, 1)) * (.75 + .25 * Math.sin(t * 2 + i));
        c.fillRect(hs(i, 2) * W, hs(i, 3) * H * .7, 1.5, 1.5);
      }
      c.globalAlpha = 1;
    };
    // the hooded figure: feet at (x, y). lean: 0 standing, 1 flat on the ground
    const figure = (x, y, s, lean, col) => {
      c.save(); c.translate(x, y); c.rotate(lean * 1.45); c.fillStyle = col || '#050507';
      c.beginPath(); c.moveTo(-4 * s, 0); c.quadraticCurveTo(-3 * s, -7 * s, -1.8 * s, -9 * s); c.lineTo(1.8 * s, -9 * s); c.quadraticCurveTo(3 * s, -7 * s, 4 * s, 0); c.closePath(); c.fill();
      c.beginPath(); c.arc(0, -11 * s, 2.5 * s, 0, TAU); c.fill();
      c.restore();
    };
    // a ridge of land across the screen
    const ridge = (base, amp, seed, col) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(-20, H + 20);
      for (let i = 0; i <= 12; i++) c.lineTo(i / 12 * (W + 40) - 20, base - amp * hs(i, seed));
      c.lineTo(W + 20, H + 20); c.closePath(); c.fill();
    };
    const land = () => { ridge(H * .66, H * .2, 4, '#1c2a33'); ridge(H * .73, H * .1, 5, '#14201f'); ridge(H * .78, H * .025, 6, '#0b1210'); };
    // a jagged crack from (x, y) heading in direction a, drawn up to fraction p
    const crack = (x, y, a, len, p, seed) => {
      const n = 10, upto = Math.ceil(n * p);
      c.beginPath(); c.moveTo(x, y);
      for (let k = 1; k <= upto; k++) {
        const bend = a + (hs(seed + k, 7) - .5) * 1.5;
        x += Math.cos(bend) * len / n; y += Math.sin(bend) * len / n; c.lineTo(x, y);
      }
      c.stroke();
    };
    // the four elements circling the figure
    const circling = (x, y, r, t, a) => ORDER.forEach((id, i) => {
      const an = t * .8 + i * TAU / 4;
      orb(x + Math.cos(an) * r, y + Math.sin(an) * r * .38, id, u * 1.1, a);
    });

    // ---- the scenes. t: seconds into the scene, p: 0..1 through it ----
    const SCENES = [
      { text: 'Once, the four elements held the world in balance.', ms: 5200, draw(t) {
        const x = W / 2, y = H * .76;
        sky('#101a3a', '#4a3f5c'); stars(t, .6);
        glow(x, H * .56, u * 55, '#f6d9a0', .45);
        land(); figure(x, y, u * .9, 0);
        circling(x, y - u * 8, u * 17, t, span(t, 0, 1.2));
      } },
      { text: 'Then the sky broke, and the dark poured through.', ms: 5200, draw(t) {
        const x = W / 2, y = H * .76, p = span(t, .3, 2.6), rx = W / 2, ry = H * .24;
        sky('#0b0d1c', '#2a1830'); stars(t, .6 * (1 - p));
        c.strokeStyle = '#d7c8ff'; c.lineWidth = Math.max(1.5, u * .45); c.shadowColor = '#9b6bff'; c.shadowBlur = u * 3;
        for (let i = 0; i < 7; i++) crack(rx, ry, i * TAU / 7 + .3, u * (26 + 30 * hs(i, 8)), p, i * 20);
        c.shadowBlur = 0;
        const grow = span(t, 1.6, 4.8) * u * 30;
        glow(rx, ry, grow * 2.2, '#5a2a8a', .7);
        c.fillStyle = '#000000'; c.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = i / 40 * TAU, r = grow * (.75 + .25 * Math.sin(a * 7 + t * 3));
          c[i ? 'lineTo' : 'moveTo'](rx + Math.cos(a) * r, ry + Math.sin(a) * r * .7);
        }
        c.fill();
        land(); figure(x, y, u * .9, 0);
        circling(x, y - u * 8, u * 17, t, 1);
      } },
      { text: 'The world shattered.', ms: 4400, draw(t) {
        sky('#05040a', '#3a1410');
        glow(W / 2, H * .62, u * 70, '#c94a1e', .5 * (1 - span(t, 1.5, 4)));
        const burst = Math.max(0, t - .5);
        for (let i = 0; i < 46; i++) {                       // the land comes apart into rock
          const sx = hs(i, 9) * W, sy = H * (.62 + .36 * hs(i, 10)), s = u * (3 + 8 * hs(i, 11));
          const x = sx + (sx - W / 2) * burst * .3, y = sy - burst * u * (6 + 22 * hs(i, 12)) + burst * burst * u * 2.5;
          c.save(); c.translate(x, y); c.rotate(burst * (hs(i, 13) - .5) * 2.4);
          c.fillStyle = i % 3 ? '#1a1210' : '#2c1c16';
          c.beginPath(); c.moveTo(-s, -s * .4); c.lineTo(s * .3, -s); c.lineTo(s, s * .2); c.lineTo(-s * .2, s * .8); c.closePath(); c.fill();
          c.restore();
        }
        if (!still) { c.globalAlpha = .55 * span(t, .35, .55) * (1 - span(t, .55, 1.6)); c.fillStyle = '#ffe6d0'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }   // one soft flash
      } },
      { text: 'You stood against it, and you fell.', ms: 5000, draw(t) {
        const x = W / 2, y = H * .72, hit = span(t, 1.9, 2.7), reach = span(t, .5, 1.9);
        sky('#040308', '#150c1c');
        for (let i = 0; i < 6; i++) {                        // the dark reaching in from above
          const sx = W * (i / 5), ex = lerp(sx, x, reach), ey = lerp(-H * .05, y - u * 9, reach);
          c.strokeStyle = '#000000'; c.lineCap = 'round'; c.shadowColor = '#7a3fc0'; c.shadowBlur = u * 4; c.lineWidth = u * (2 + 2 * hs(i, 14));
          c.globalAlpha = 1 - span(t, 3, 4.6);
          c.beginPath(); c.moveTo(sx, -H * .05); c.quadraticCurveTo(sx + Math.sin(t * 2 + i) * u * 8, y * .6, ex, ey); c.stroke();
        }
        c.globalAlpha = 1; c.shadowBlur = 0;
        c.fillStyle = '#0a070c'; c.fillRect(-20, y, W + 40, H - y + 20);
        glow(x, y - u * 8, u * 24, '#8a6ab0', .5);
        figure(x, y, u * 1.2, hit, '#000000');
        circling(x, y - u * 9, u * 17, t, 1 - .5 * hit);
      } },
      { text: 'Your power was torn from you and scattered.', ms: 5000, draw(t) {
        const x = W / 2, y = H * .72, p = span(t, .4, 3.8);
        sky('#030207', '#0e0914');
        c.fillStyle = '#0a070c'; c.fillRect(-20, y, W + 40, H - y + 20);
        glow(x, y, u * 20, '#8a6ab0', .35 * (1 - p));
        figure(x, y, u * 1.2, 1, '#26202e');
        const ends = [[.1, .14], [.9, .18], [.84, .58], [.14, .54]];
        ORDER.forEach((id, i) => {
          const at = q => [lerp(x, W * ends[i][0], q), lerp(y - u * 6, H * ends[i][1], q) - Math.sin(q * Math.PI) * u * 12];
          for (let k = 12; k > 0; k--) { const [tx, ty] = at(clamp(p - k * .018, 0, 1)); glow(tx, ty, u * 3, COL[id], .3 * (1 - k / 13) * (1 - span(t, 3.4, 4.4))); }
          const [ox, oy] = at(p);
          orb(ox, oy, id, u * 1.2 * (1 - .65 * p), 1 - .7 * span(t, 3.2, 4.8));
        });
      } },
      { text: 'You wake in a forest where no light reaches.', ms: 6200, draw(t) {
        sky('#020405', '#071310'); stars(t, .12);
        for (let layer = 0; layer < 3; layer++) {            // three rows of trees, near ones darker and taller
          c.fillStyle = ['#0b1a17', '#061110', '#020807'][layer];
          const base = H * (.74 + layer * .09), n = 9 + layer * 2;
          for (let i = 0; i <= n; i++) {
            const x = (i + (hs(i, 15 + layer) - .5) * .8) / n * W;
            if (layer && Math.abs(x - W / 2) < u * 11 * layer) continue;      // a clearing around you
            const h = H * (.22 + .12 * layer + .16 * hs(i, 18 + layer)), w = h * .17;
            c.beginPath(); c.moveTo(x, base - h);
            for (let k = 1; k <= 4; k++) { c.lineTo(x + w * k / 4, base - h * (1 - k / 4.6)); c.lineTo(x + w * k / 9, base - h * (1 - k / 4.6)); }
            c.lineTo(x + w * .12, base); c.lineTo(x - w * .12, base);
            for (let k = 4; k >= 1; k--) { c.lineTo(x - w * k / 9, base - h * (1 - k / 4.6)); c.lineTo(x - w * k / 4, base - h * (1 - k / 4.6)); }
            c.closePath(); c.fill();
          }
          c.fillRect(-20, base - 1, W + 40, H - base + 20);
        }
        const rise = span(t, 2.2, 3.6);
        figure(W / 2, H * .83, u * 1.1, 1 - rise, '#000000');
        ORDER.forEach((id, i) => {                           // faint glimmers of the lost power
          const a = span(t, 3 + i * .35, 4 + i * .35) * (.65 + .35 * Math.sin(t * 3 + i * 2));
          orb(W * (.2 + .2 * i), H * (.4 + .08 * hs(i, 22)) + Math.sin(t + i) * u, id, u * .5, a);
        });
        const open = still ? 1 : span(t, .2, 2) - .5 * span(t, .8, 1.1) * (1 - span(t, 1.1, 1.4));      // eyes opening, with one blink
        const lid = H * .5 * (1 - clamp(open, 0, 1));
        c.fillStyle = '#000000';
        c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, lid); c.quadraticCurveTo(W / 2, lid * 1.5, 0, lid); c.fill();
        c.beginPath(); c.moveTo(0, H); c.lineTo(W, H); c.lineTo(W, H - lid); c.quadraticCurveTo(W / 2, H - lid * 1.5, 0, H - lid); c.fill();
      } }
    ];

    // ---- running it ----
    let i = 0, t0 = 0, raf = 0, over = false;
    const show = (n, now) => { i = n; t0 = now; cap.textContent = SCENES[i].text; };
    const next = () => { if (over) return; if (i + 1 < SCENES.length) show(i + 1, performance.now()); else finish(); };
    const frame = now => {
      const sc = SCENES[i], el = Math.max(0, now - t0);
      const t = still ? sc.ms * .8 / 1000 : el / 1000;
      c.clearRect(0, 0, W, H);
      c.save();
      if (!still && i === 2) { const k = u * 1.2 * span(t, .35, .6) * (1 - span(t, .8, 2.6)); c.translate((Math.random() - .5) * k, (Math.random() - .5) * k); }
      sc.draw(t);
      c.restore();
      const dark = 1 - Math.min(span(el, 0, 600), 1 - span(el, sc.ms - 600, sc.ms));     // fade through black between scenes
      if (dark > 0) { c.globalAlpha = dark; c.fillStyle = '#07070a'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      cap.style.opacity = 1 - dark;
      if (el >= sc.ms) next();
      if (!over) raf = requestAnimationFrame(frame);
    };
    const key = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { e.preventDefault(); finish(); return; }
      if (e.target === skip) return;                                        // Enter or space on "skip." presses it
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); if (!e.repeat) next(); }
    };
    function finish() {
      if (over) return; over = true;
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize); document.removeEventListener('keydown', key);
      root.classList.remove('on'); root.style.pointerEvents = 'none';
      setTimeout(() => { root.remove(); style.remove(); done(); }, 850);     // faded out: hand the page back
    }

    root.addEventListener('click', next);
    skip.addEventListener('click', e => { e.stopPropagation(); finish(); });
    document.addEventListener('keydown', key);
    addEventListener('resize', resize);
    resize();
    show(0, performance.now());
    raf = requestAnimationFrame(frame);
    root.getBoundingClientRect();                                            // so the fade in runs
    root.classList.add('on'); root.focus({ preventScroll: true });
  });
}

window.FECutscene = { play };
})();
