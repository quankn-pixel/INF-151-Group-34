/* tree.js - layer 2, the Echoes tab: the skill tree bought with echoes, in three layers from the bottom up (FE.SKILL_LAYERS):
 *   1  echoes       2x All Production, and Double Crystal Generation to its side
 *   2  golems       one skill per golem type (100 each, from 2x All Production), then Golem Slot (200, a second golem core)
 *   3  primordials  one skill per primordial type (1000 each, after Golem Slot)
 * A layer with `need` is locked (with every layer above it) until that map is cleared. Skills last for good. */
FE.module(function (FE) {
  const $ = FE.$, NS = 'http://www.w3.org/2000/svg';
  const by = id => FE.SKILLS.find(s => s.id === id);
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const mapName = id => (FE.MAPS.find(m => m.id === id) || {}).name || id;
  // a layer is open when its map, and the map of every layer under it, is cleared
  // TESTING ONLY: after the TESTING ONLY button is pressed (state.testing), every layer is open
  FE.layerOpen = n => !!FE.state.testing || FE.SKILL_LAYERS.every(L => L.n > n || !L.need || !!FE.state.cleared[L.need]);
  const reqMet = s => (!s.req || FE.has(s.req)) && (!s.reqAny || s.reqAny.some(FE.has));
  FE.skillAvail = s => !s.soon && !FE.has(s.id) && FE.layerOpen(s.layer || 1) && reqMet(s);

  FE.buySkill = function (id) {
    const s = by(id), st = FE.state;
    if (!s || !FE.skillAvail(s) || st.stardust < s.cost) return;
    st.stardust -= s.cost; st.skills[id] = true;
    if (id === 'gslot') { FE.addCore(); FE.toast('Golem Slot: a second golem core. Forge another golem in the Tier 2 tab.', 4600); }
    else if (s.golem) FE.toast(`The ${s.name} can be forged now, in the Tier 2 tab. It costs a golem core.`, 4200);
    else if (s.prim) FE.toast(`${s.name} can be awakened now, in the Tier 3 tab.`, 4200);
    FE.render(); FE.save();
  };

  const parents = s => s.reqAny ? s.reqAny : s.req ? [s.req] : [];
  FE.buildTree = function () {
    const box = $('tree'), svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    FE.SKILLS.forEach(s => parents(s).forEach(pid => {
      const p = by(pid), l = document.createElementNS(NS, 'line');
      l.id = `tl-${s.id}-${pid}`;
      l.setAttribute('x1', p.x); l.setAttribute('y1', p.y); l.setAttribute('x2', s.x); l.setAttribute('y2', s.y);
      svg.appendChild(l);
    }));
    // the layers: a label on the left, and a veil with the map that opens it while it is locked
    FE.SKILL_LAYERS.forEach(L => {
      const d = document.createElement('div');
      d.className = 'tlayer'; d.id = 'tlay-' + L.n; d.style.top = L.y0 + '%'; d.style.height = (L.y1 - L.y0) + '%';
      d.innerHTML = `<span class="tl-name">${L.name}</span>` + (L.need ? `<span class="tl-lock">Beat ${mapName(L.need)} to open</span>` : '');
      box.appendChild(d);
    });
    box.appendChild(svg);
    FE.SKILLS.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'node small'; b.id = 'node-' + s.id;   // every layer uses small nodes: layer 1 has the building branch too
      if (s.golem || s.prim) b.dataset.el = s.golem || s.prim;
      b.style.left = s.x + '%'; b.style.top = s.y + '%';
      b.innerHTML = `<span class="n-name">${s.name}</span><span class="n-desc">${s.desc}</span><span class="n-cost"></span>`;
      b.addEventListener('click', () => FE.buySkill(s.id));
      box.appendChild(b);
    });
  };

  FE.renderTree = function () {
    const st = FE.state;
    FE.SKILL_LAYERS.forEach(L => $('tlay-' + L.n).classList.toggle('locked', !FE.layerOpen(L.n)));
    FE.SKILLS.forEach(s => {
      const b = $('node-' + s.id), owned = FE.has(s.id), avail = FE.skillAvail(s), can = avail && st.stardust >= s.cost, open = FE.layerOpen(s.layer || 1);
      b.classList.toggle('owned', owned); b.classList.toggle('avail', avail); b.classList.toggle('can', can); b.classList.toggle('sealed', !open);
      b.disabled = !can;
      text(b.querySelector('.n-cost'), owned ? 'condensed' : !open ? 'locked' : `${s.cost} ${FE.echoWord(s.cost)}`);
      parents(s).forEach(pid => {
        const c = !open ? 'sealed' : owned && FE.has(pid) ? 'on' : FE.has(pid) && !owned ? 'next' : '';
        const l = $(`tl-${s.id}-${pid}`); if (l.getAttribute('class') !== c) l.setAttribute('class', c);
      });
    });
  };
});
