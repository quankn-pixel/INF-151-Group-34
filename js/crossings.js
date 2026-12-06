/* crossings.js - the four crossings between Outpost and The Golem: Dead Winds, Desolate Seas, Shattered Mountains and Extinct
 * Caldera. They have no enemies. The army comes in from an edge of the map, follows a winding path through the land and
 * gathers at its end (combat.js, map.cross); the first time a crossing is made, 20 crystals' worth of that map's element joins
 * the army there (60 Specks of Air, or 20 of water, earth or fire) and comes home with it.
 *
 * Everything here is drawn from the team's mock-ups (the "noncombat map mockups" design canvas): shapes, paths and art are
 * written in the mock-up's pixels (a 1390 x 744 field) and scaled to map units (86.4 wide) when drawn. Each map has
 *   shape   the map's outline (an SVG path): the land outside it is empty
 *   path    the way the army walks (an SVG path: M, L, C and A), from the edge to the end point
 *   el      the element of the reward;  art(c, T, w)  its picture (w = one screen pixel, in mock-up pixels)
 *   restored  the same map, alive again (the restored crossings after The Last Bastion use it: see FE.CROSS_RESTORED)
 * Load after config.js and before combat.js. */
FE.module(function (FE) {
  const TAU = Math.PI * 2, PW = 1390, PH = 744, K = 86.4 / PW;           // mock-up pixels -> map units
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const cache = {};
  const P = d => cache[d] || (cache[d] = new Path2D(d));

  // ---------------------------------------------------------------- the path: an SVG path, sampled into points (map units)
  function sample(d) {
    const tok = d.match(/[MLCA]|-?\d*\.?\d+/g), pts = [];
    let i = 0, cx = 0, cy = 0, cmd = 'M';
    const num = () => parseFloat(tok[i++]);
    const push = (x, y) => pts.push([x * K, y * K]);
    while (i < tok.length) {
      if (/[MLCA]/.test(tok[i])) cmd = tok[i++];
      if (cmd === 'M' || cmd === 'L') { cx = num(); cy = num(); push(cx, cy); }
      else if (cmd === 'C') {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
        for (let k = 1; k <= 24; k++) { const t = k / 24, u = 1 - t; push(u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y); }
        cx = x; cy = y;
      } else if (cmd === 'A') {                                   // an elliptical arc (no rotation), from SVG endpoint form to its centre
        let rx = num(), ry = num(); num(); const fa = num(), fs = num(), x = num(), y = num();
        const dx = (cx - x) / 2, dy = (cy - y) / 2, l = dx * dx / (rx * rx) + dy * dy / (ry * ry);
        if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
        const sg = fa === fs ? -1 : 1, num2 = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx, co = sg * Math.sqrt(Math.max(0, num2 / (rx * rx * dy * dy + ry * ry * dx * dx)));
        const ccx = co * rx * dy / ry + (cx + x) / 2, ccy = -co * ry * dx / rx + (cy + y) / 2;
        const a0 = Math.atan2((cy - ccy) / ry, (cx - ccx) / rx); let da = Math.atan2((y - ccy) / ry, (x - ccx) / rx) - a0;
        if (fs && da < 0) da += TAU; else if (!fs && da > 0) da -= TAU;
        const n = Math.max(8, Math.ceil(Math.abs(da) * 12));
        for (let k = 1; k <= n; k++) { const a = a0 + da * k / n; push(ccx + Math.cos(a) * rx, ccy + Math.sin(a) * ry); }
        cx = x; cy = y;
      } else i++;
    }
    // arc length along the points, so a unit can stand at "distance s along the path"
    const len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { pts, len, L: len[len.length - 1] };
  }
  // the point at distance s along a sampled path, and the direction there
  function at(p, s) {
    s = clamp(s, 0, p.L);
    let lo = 0, hi = p.len.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.len[m] < s) lo = m; else hi = m; }
    const a = p.pts[lo], b = p.pts[hi], seg = p.len[hi] - p.len[lo] || 1, t = (s - p.len[lo]) / seg, dx = (b[0] - a[0]) / seg, dy = (b[1] - a[1]) / seg;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx, dy };
  }

  // ---------------------------------------------------------------- drawing helpers (mock-up pixels)
  let c, w = 1, alive = 0;                                         // alive: 0 the dead land, 1 the restored land
  const line = (d, col, lw, dash) => { c.strokeStyle = col; c.lineWidth = Math.max(lw, w); c.setLineDash(dash || []); c.stroke(P(d)); c.setLineDash([]); };
  const fill = (d, col, edge, lw) => { c.fillStyle = col; c.fill(P(d)); if (edge) line(d, edge, lw || 1.2); };
  const label = (t, x, y, col) => { c.font = `${11 * Math.max(1, w * .9)}px system-ui, sans-serif`; c.fillStyle = col || 'rgba(170,180,216,.9)'; c.textAlign = 'left'; c.fillText(t.split('').join(' '), x, y); };
  const glow = (x, y, rx, ry, col, a) => {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill(); c.restore();
  };
  // a tile of salt-crust cracks (Desolate Seas)
  let salt = null;
  function saltPattern() {
    if (salt) return salt;
    const k = document.createElement('canvas'); k.width = 64; k.height = 56;
    const g = k.getContext('2d'); g.strokeStyle = 'rgba(215,225,250,.12)'; g.lineWidth = 1;
    g.stroke(new Path2D('M0 18 L14 10 L30 16 L36 0 M30 16 L34 34 L18 44 L0 38 M34 34 L52 30 L64 40 M52 30 L56 12 L64 10 M18 44 L22 56 M56 12 L44 0'));
    return (salt = c.createPattern(k, 'repeat'));
  }
  const ripples = list => list.forEach(([x, y, n, s]) => { let d = `M${x} ${y}`; for (let k = 0; k < n; k++) d += ` q${s / 2} -${s * .15} ${s} 0`; line(d, 'rgba(200,215,255,.16)', 1); });

  // ---------------------------------------------------------------- the four maps
  const MAPS = {
    // 6 · Dead Winds: a box the wind has pushed east. In from the bottom edge, four long switchbacks up to the still eye.
    deadwinds: {
      el: 'air', shape: 'M130 0 L1390 0 L1260 744 L0 744 Z',
      path: 'M300 744 C300 650 860 700 960 610 C1060 520 470 540 420 440 C370 340 980 380 1040 280 C1090 200 1040 150 1110 150',
      tint: ['rgba(143,211,238,A)', 200], end: 'THE STILL EYE', endAt: [1166, 296], enter: [318, 724],
      art(T) {
        ripples([[30, 720, 4, 40], [600, 724, 3, 40], [80, 520, 3, 36], [560, 470, 2, 36], [700, 260, 3, 36], [300, 120, 4, 36], [1180, 470, 2, 36], [900, 690, 3, 36], [1240, 60, 2, 32]]);
        const rock = 'rgba(150,165,215,.05)', edge = 'rgba(205,215,255,.38)';
        ['M40 700 L50 640 L76 632 L84 600 L130 596 L140 628 L166 634 L176 700 Z', 'M180 290 L190 236 L230 228 L240 200 L282 204 L292 290 Z', 'M1180 420 L1192 370 L1226 362 L1236 330 L1286 334 L1300 420 Z',
         'M1150 660 C1166 616 1222 610 1240 650 L1240 690 L1226 690 C1222 664 1180 662 1176 690 L1150 690 Z', 'M560 200 C576 168 624 164 640 196 L640 222 L628 222 C624 204 584 202 580 222 L560 222 Z'].forEach(d => fill(d, rock, edge));
        line('M50 664 L170 664 M190 262 L290 262', 'rgba(205,215,255,.18)', 1);
        line('M560 706 L576 660 L588 638 M576 660 L600 650 M584 646 L606 636 M80 470 L96 430 L108 412 M96 430 L120 420 M102 418 L124 408 M880 230 L894 196 L904 182 M894 196 L916 188 M760 140 L772 110 L782 98 M772 110 L792 104',
          alive ? 'rgba(150,215,150,.55)' : 'rgba(220,225,245,.42)', 1.3);
        if (alive) for (let i = 0; i < 9; i++) { const x = 60 + hs(i, 1) * 1250, y = 40 + hs(i, 2) * 660; glow(x, y, 46, 30, 'rgba(110,190,120,A)', .18); }
        glow(1110, 150, 150, 150, 'rgba(207,239,255,A)', .3);
        c.save(); c.translate(1110, 150); c.rotate(T * .2); c.strokeStyle = 'rgba(200,235,255,.35)'; c.lineWidth = Math.max(1, w);
        c.setLineDash([3, 11]); c.beginPath(); c.arc(0, 0, 138, 0, TAU); c.stroke(); c.rotate(-T * .5); c.setLineDash([16, 12]); c.beginPath(); c.arc(0, 0, 64, 0, TAU); c.stroke(); c.setLineDash([]); c.restore();
        for (let i = 0; i < 28; i++) {                             // gusts blow east across everything
          const y = 14 + hs(i, 3) * 716, len = 60 + hs(i, 4) * 160, dur = 3 + hs(i, 6) * 3, x = ((T / dur + hs(i, 7)) % 1) * 1840 - 220;
          const g = c.createLinearGradient(x, 0, x + len, 0); g.addColorStop(0, 'rgba(205,228,255,0)'); g.addColorStop(.5, `rgba(205,228,255,${(.2 + hs(i, 5) * .4).toFixed(2)})`); g.addColorStop(1, 'rgba(205,228,255,0)');
          c.fillStyle = g; c.fillRect(x, y, len, Math.max(1, w));
        }
      }
    },
    // 7 · Desolate Seas: bounded by the old shorelines. In from the right edge, weaving west to the last tide pool.
    desolateseas: {
      el: 'water', shape: 'M0 90 C200 40 420 120 700 70 S1180 40 1390 100 L1390 650 C1200 700 900 640 650 690 S200 660 0 700 Z',
      path: 'M1390 380 C1250 380 1240 210 1100 210 C950 210 980 560 820 560 C660 560 700 200 540 210 C380 220 430 540 300 540 C200 540 180 390 230 380',
      tint: ['rgba(63,160,255,A)', 90], end: 'THE LAST TIDE POOL', endAt: [160, 518], enter: [1340, 344],
      art(T) {
        c.fillStyle = saltPattern(); c.globalAlpha = alive ? .35 : 1; c.fillRect(0, 0, PW, PH); c.globalAlpha = 1;
        if (alive) {                                                // the sea has come back: water fills the low ground between the paths
          glow(700, 380, 520, 230, 'rgba(40,110,200,A)', .32); glow(1180, 560, 220, 90, 'rgba(40,110,200,A)', .3); glow(420, 160, 260, 70, 'rgba(40,110,200,A)', .25);
        }
        line('M0 140 C200 100 420 170 700 120 S1180 96 1390 150 M0 640 C220 620 420 650 650 630 S1180 610 1390 600 M0 260 C80 250 150 270 230 262 M1180 300 C1250 290 1320 310 1390 300', 'rgba(160,200,255,.14)', 1);
        if (!alive) { c.globalAlpha = .15 + .45 * (.5 + .5 * Math.sin(T * .5)); [[182, 110, 2], [192, 80, 1], [202, 130, 1], [212, 60, 1]].forEach(([y, l, h]) => { c.fillStyle = 'rgba(160,205,255,.12)'; c.fillRect(0, y, l, h * Math.max(1, w)); }); c.globalAlpha = 1; }
        const bone = 'rgba(220,226,245,.45)';
        line('M700 196 C760 206 860 206 930 186 M726 200 C718 168 730 136 748 120 M756 203 C752 172 762 146 778 134 M790 204 C788 176 798 154 814 144 M822 203 C822 178 830 160 846 152 M856 200 C858 182 868 168 882 162', bone, 1.3);
        line('M1000 640 C1060 620 1130 620 1210 630 M1026 634 C1020 614 1024 602 1036 596 M1054 628 C1050 610 1056 598 1068 592 M1084 626 C1082 608 1088 596 1100 592 M1114 626 C1114 610 1122 600 1134 598 M1146 628 C1148 616 1156 608 1166 606', bone, 1.3);
        line('M600 660 l0 -18 l-7 -9 M600 642 l8 -11 l2 -10 M600 652 l-10 -4 M480 130 l0 -16 l-6 -7 M480 116 l7 -9 M480 124 l-8 -2 M1320 200 l0 -16 l6 -8 M1320 190 l-7 -7 M90 600 l0 -16 l-6 -7 M90 588 l7 -8',
          alive ? 'rgba(120,220,200,.6)' : 'rgba(230,190,170,.32)', 1.1);
        label('WRECK', 780, 236, 'rgba(141,155,196,.9)'); label('WHALE BONES', 1060, 582, 'rgba(141,155,196,.9)');
        glow(230, 380, 150, 110, 'rgba(63,160,255,A)', .45);
        c.beginPath(); c.ellipse(230, 380, 62, 30, 0, 0, TAU); c.fillStyle = 'rgba(28,70,140,.4)'; c.fill(); c.strokeStyle = 'rgba(140,200,255,.55)'; c.lineWidth = Math.max(1, w); c.stroke();
        for (let k = 0; k < 2; k++) { const q = (T / 4 + k / 2) % 1; c.beginPath(); c.ellipse(230, 380, 34 * (.4 + 1.3 * q), 15 * (.4 + 1.3 * q), 0, 0, TAU); c.strokeStyle = `rgba(170,220,255,${.7 * (1 - q)})`; c.stroke(); }
      }
    },
    // 8 · Shattered Mountains: a broken, stepped map. In from the top edge, down the gorge, over the chasm on floating slabs.
    shatteredmountains: {
      el: 'earth', shape: 'M0 0 L520 0 L560 180 L1390 180 L1390 744 L860 744 L820 564 L0 564 Z',
      path: 'M260 0 C260 120 120 160 160 280 C200 400 420 380 440 440 L700 430 C820 425 820 300 960 300 C1120 300 1260 360 1210 470 C1170 560 1060 560 1090 610',
      tint: ['rgba(224,167,79,A)', 160], end: 'THE SPLIT GEODE', endAt: [1232, 606], enter: [276, 26],
      art(T) {
        line('M0 360 C70 330 90 280 50 230 C20 190 40 130 0 100 M0 440 C110 410 140 340 96 280 C60 230 90 150 50 70 C40 40 60 14 70 0 M880 744 C900 700 860 660 880 610 M1390 520 C1340 510 1330 460 1360 420 C1390 390 1360 340 1390 300 M900 180 C930 220 1010 230 1060 200 C1110 176 1180 200 1240 182 M300 560 C360 520 470 530 520 500', 'rgba(200,210,250,.13)', 1);
        const rock = alive ? 'rgba(110,150,100,.08)' : 'rgba(150,140,130,.06)', edge = 'rgba(225,215,200,.4)';
        ['M24 560 L56 470 L80 496 L114 410 L156 506 L180 486 L214 560 Z', 'M300 170 L338 96 L356 122 L388 56 L420 146 L444 170 Z', 'M1010 290 L1046 230 L1064 250 L1094 196 L1126 266 L1140 290 Z', 'M1260 744 L1290 660 L1316 690 L1340 610 L1376 700 L1376 744 Z', 'M760 400 L774 360 L792 376 L804 346 L826 404 Z'].forEach(d => fill(d, rock, edge));
        line('M56 470 L70 524 M114 410 L122 480 L140 520 M338 96 L348 156 M388 56 L396 132', 'rgba(225,215,200,.2)', 1);
        if (alive) {                                                 // the chasm has closed into a green valley; the slabs have settled into a bridge
          fill('M600 180 L690 180 L676 564 L596 564 Z', 'rgba(60,110,70,.25)');
          line('M570 440 L716 432', 'rgba(230,215,195,.6)', 3);
        } else {
          line('M586 564 L600 500 L590 452 L606 396 L596 340 L616 290 L606 230 L620 180', 'rgba(255,150,90,.28)', 1.4);
          line('M666 564 L678 500 L670 456 L686 404 L678 350 L692 300 L684 240 L696 180', 'rgba(255,150,90,.18)', 1.2);
          fill('M600 180 L690 180 L676 564 L596 564 Z', 'rgba(0,0,0,.6)');
          [[570, 428], [608, 426], [648, 424], [688, 424]].forEach(([x, y], i) => {
            const b = Math.sin(T * 1.25 + i * 1.4) * 4;
            c.save(); c.translate(x + 15, y + 12 + b); c.rotate(Math.sin(T + i) * .025);
            c.beginPath(); c.rect(-15, -11, 30, 22); c.fillStyle = 'rgba(170,155,135,.14)'; c.fill(); c.strokeStyle = 'rgba(230,215,195,.55)'; c.lineWidth = Math.max(1.1, w); c.stroke(); c.restore();
          });
          for (let i = 0; i < 5; i++) { const q = (T / 3.2 + hs(i, 3)) % 1; c.fillStyle = `rgba(230,215,195,${.8 * Math.sin(Math.PI * q)})`; c.beginPath(); c.arc(612 + hs(i, 4) * 60, 200 + q * 260, 1.5, 0, TAU); c.fill(); }
        }
        label('THE BROKEN SPAN', 576, 468, 'rgba(141,155,196,.9)');
        glow(1090, 610, 170, 140, 'rgba(255,211,138,A)', .3 + .25 * Math.sin(T * 1.05));
        fill('M1062 632 L1072 590 L1090 572 L1108 590 L1118 632 Z', 'rgba(224,167,79,.12)', 'rgba(255,215,150,.75)');
        line('M1072 590 L1090 610 L1108 590 M1090 572 L1090 610 M1062 632 L1090 610 L1118 632', 'rgba(255,215,150,.4)', 1.2);
      }
    },
    // 9 · Extinct Caldera: an oval crater. Over the rim at the top, spiralling down the terraces to the last ember.
    extinctcaldera: {
      el: 'fire', shape: 'M0 372 A695 372 0 0 1 1390 372 A695 372 0 0 1 0 372 Z',
      path: 'M695 0 L695 30 A640 340 0 0 1 695 710 A560 295 0 0 1 695 120 C520 160 520 400 695 420',     // (a lap and a half; the mock-up's 2.5 laps took over a minute)
      tint: ['rgba(255,110,50,A)', 0], end: 'THE LAST EMBER', endAt: [640, 540], enter: [712, 24],
      art(T) {
        glow(695, 420, 500, 300, alive ? 'rgba(255,170,80,A)' : 'rgba(255,110,50,A)', alive ? .16 : .1);
        c.strokeStyle = 'rgba(225,205,195,.15)'; c.lineWidth = Math.max(1, w);
        [[372, 672, 356], [378, 600, 318], [384, 520, 276], [390, 440, 234], [396, 360, 192], [404, 280, 150], [410, 200, 108]].forEach(([y, rx, ry]) => { c.beginPath(); c.ellipse(695, y, rx, ry, 0, 0, TAU); c.stroke(); });
        if (alive) for (let i = 0; i < 12; i++) { const a = hs(i, 1) * TAU, r = .45 + hs(i, 2) * .45; glow(695 + Math.cos(a) * 600 * r, 380 + Math.sin(a) * 320 * r, 50, 26, 'rgba(110,180,100,A)', .22); }
        const flow = alive ? 'rgba(70,60,50,.8)' : 'rgba(40,30,30,.8)', crack = alive ? 'rgba(255,170,90,.18)' : 'rgba(255,110,60,.3)';
        line('M240 170 C300 230 300 300 360 350 C410 390 470 404 540 414', flow, 20); line('M240 170 C300 230 300 300 360 350 C410 390 470 404 540 414', crack, 1.2, [6, 10]);
        line('M1180 600 C1110 600 1040 570 990 520 C950 482 900 456 850 440', flow, 18); line('M1180 600 C1110 600 1040 570 990 520 C950 482 900 456 850 440', crack, 1.2, [5, 9]);
        [[420, 214], [1010, 214], [320, 540], [1060, 520]].forEach(([x, y], i) => {
          c.beginPath(); c.ellipse(x, y, 8, 5, 0, 0, TAU); c.fillStyle = 'rgba(20,14,14,.9)'; c.fill(); c.strokeStyle = 'rgba(225,200,185,.4)'; c.stroke();
          if (!alive) for (let k = 0; k < 2; k++) { const q = (T / 4 + k / 2 + i * .27) % 1; c.beginPath(); c.arc(x, y - 10 - q * 40, 8 * (.5 + 1.2 * q), 0, TAU); c.fillStyle = `rgba(200,195,190,${.25 * (1 - q)})`; c.fill(); }
        });
        c.beginPath(); c.ellipse(695, 420, 150, 104, 0, 0, TAU); c.fillStyle = alive ? 'rgba(40,20,10,.5)' : 'rgba(6,4,6,.7)'; c.fill(); c.strokeStyle = 'rgba(225,200,185,.28)'; c.stroke();
        glow(695, 420, 70, 48, alive ? 'rgba(255,200,120,A)' : 'rgba(255,140,70,A)', .45 + .35 * Math.sin(T * 1.3));
        for (let i = 0; i < 30; i++) {                                // ash falls the whole way down (embers, once it lives again)
          const dur = 7 + hs(i, 4) * 6, q = (T / dur + hs(i, 5)) % 1, x = 80 + hs(i, 3) * 1220 + q * 60, y = -20 + q * 790;
          c.fillStyle = alive ? `rgba(255,190,110,${.7 * Math.sin(Math.PI * q)})` : `rgba(210,205,200,${.6 * Math.sin(Math.PI * q)})`; c.fillRect(x, y, 2, 2);
        }
      }
    }
  };

  // ---------------------------------------------------------------- what combat.js uses
  FE.CROSS = {};
  for (const id in MAPS) {
    const m = MAPS[id], p = sample(m.path);
    FE.CROSS[id] = { el: m.el, path: p, at: s => at(p, s), end: p.pts[p.pts.length - 1], width: PW * K, height: PH * K };
  }
  // draw a crossing's land (before the units): the shape, its art, the path, and the names on it. restored: the living version.
  FE.drawCross = function (ctx, id, T, px, restored) {
    const m = MAPS[id]; if (!m) return;
    c = ctx; w = px / K; alive = restored ? 1 : 0;
    ctx.save(); ctx.scale(K, K);
    ctx.save(); ctx.clip(P(m.shape));
    const [tc, ta] = m.tint, g = ctx.createLinearGradient(0, 0, PW * Math.cos(ta * Math.PI / 180), PH * Math.sin(ta * Math.PI / 180) + 1);
    g.addColorStop(0, tc.replace('A', restored ? .14 : .07)); g.addColorStop(.5, tc.replace('A', 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
    if (restored) { ctx.fillStyle = 'rgba(40,70,60,.12)'; ctx.fillRect(0, 0, PW, PH); }
    m.art(T);
    line(m.path, 'rgba(160,185,255,.07)', 40);                       // the way: a faint band with a dotted line down its middle
    line(m.path, 'rgba(205,220,255,.38)', 1.2, [2, 8]);
    label('ENTER', m.enter[0], m.enter[1]); label(m.end, m.endAt[0], m.endAt[1]);
    ctx.restore();
    line(m.shape, 'rgba(190,205,255,.3)', 1);
    ctx.restore();
  };
});
