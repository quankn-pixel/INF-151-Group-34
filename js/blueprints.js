/* blueprints.js - layer 2, the Echoes tab: a second section next to the skill tree. A blueprint is bought with echoes and lets
 * the building map (buildings.js) merge one formation of buildings into a tier 3 building. The player can only make the tier 3
 * buildings whose blueprints they own. A blueprint is a skill with the id 'bp-<recipe id>' (state.skills), so FE.has('bp-hyper')
 * says it is owned; it lasts for good. The recipes live in buildings.js (FE.bld.RECIPES). Load after buildings.js. */
FE.module(function (FE) {
  const $ = FE.$, B = () => FE.bld;
  const pane = $('pane-dust'), tree = $('tree');
  const css = document.createElement('style');
  css.textContent = `
.sk-switch{position:absolute;left:50%;top:6px;transform:translateX(-50%);z-index:3;display:flex;gap:6px}
.sk-switch button{font:inherit;font-size:.85em;letter-spacing:.06em;color:#9aa6cc;background:rgba(8,12,30,.8);border:1px solid rgba(190,205,255,.3);border-radius:8px;padding:4px 14px;cursor:pointer}
.sk-switch button.on{color:#fff;border-color:#aebcff;background:rgba(150,175,255,.16)}.sk-switch button:hover{color:#fff}
#bp-box{position:absolute;inset:44px 0 0;overflow-y:auto;padding:6px 10px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;align-content:start;scrollbar-width:thin}
#bp-box[hidden]{display:none}
.bp-msg{grid-column:1/-1;color:#8d9bc4;text-align:center;padding:10px;font-size:.92em}
.bp-card{display:flex;flex-direction:column;align-items:center;gap:5px;padding:10px 10px 9px;text-align:center;font:inherit;color:#aab4d8;background:#04060f;border:1px solid rgba(170,190,255,.22);border-radius:8px;cursor:default;line-height:1.3}
.bp-card h5{margin:0;font-weight:normal;font-size:1.02em;color:#e9eefc}.bp-card p{margin:0;font-size:.78em}.bp-card .fm{min-height:34px;display:grid;place-items:center}
.bp-card .bp-cost{font-size:.82em;font-variant-numeric:tabular-nums;color:#cdd7f5}
.bp-card.can{cursor:pointer;border-color:rgba(190,205,255,.6)}.bp-card.can:hover{box-shadow:0 0 18px -4px #aebcff}
.bp-card.owned{border-color:rgba(159,232,192,.55)}.bp-card.owned .bp-cost{color:#9fe8c0}
.bp-card.poor .bp-cost{color:#ff9f94}`;
  document.head.appendChild(css);
  const sw = document.createElement('div'); sw.className = 'sk-switch'; sw.innerHTML = '<button type="button" data-v="skills" class="on">Skills</button><button type="button" data-v="bp">Blueprints</button>';
  const box = document.createElement('div'); box.id = 'bp-box'; box.hidden = true;
  pane.appendChild(sw); pane.appendChild(box);
  let view = 'skills', sig = '';
  const unlocked = () => !!(B() && B().open());
  function show(v) {
    view = v; sw.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    tree.style.visibility = v === 'skills' ? '' : 'hidden'; tree.style.pointerEvents = v === 'skills' ? '' : 'none'; box.hidden = v !== 'bp'; sig = ''; render();
  }
  sw.addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });
  function buy(id) {
    const rc = B().RECIPES.find(r => r.id === id), st = FE.state;
    if (!rc || FE.has('bp-' + id) || st.stardust < rc.cost || !unlocked() || !B().tierOpen(B().TYPES[rc.result].tier)) return;
    st.stardust -= rc.cost; st.skills['bp-' + id] = true;
    FE.toast(`Blueprint: ${B().TYPES[rc.result].name}. ${rc.note} Build it on the building map and merge it.`, 6200);
    if (FE.sfx) FE.sfx('discover');
    FE.render(); FE.save();
  }
  box.addEventListener('click', e => { const c = e.target.closest('.bp-card'); if (c && c.classList.contains('can')) buy(c.dataset.id); });
  function render() {
    if (view !== 'bp' || !B()) return;
    const st = FE.state, h = !unlocked() ? '<div class="bp-msg">Blueprints open with the building map: let a vessel grow first.</div>'
      : '<div class="bp-msg">A blueprint lets you merge a formation of buildings on the building map into one tier 3 building. You can only merge the ones you have bought.</div>'
        + B().RECIPES.map(rc => {
          const T = B().TYPES[rc.result], own = FE.has('bp-' + rc.id), shut = !own && !B().tierOpen(T.tier), can = !own && !shut && st.stardust >= rc.cost;
          return `<div class="bp-card ${own ? 'owned' : can ? 'can' : 'poor'}" data-id="${rc.id}"><h5>${T.name}</h5><p>Tier ${T.tier}</p><div class="fm">${B().formation(rc)}</div><p>${rc.note}</p><p>${T.text}</p><span class="bp-cost">${own ? 'owned' : shut ? `needs restoration tier ${B().tierNeed(T.tier)}` : `${rc.cost} ${FE.echoWord(rc.cost)}`}</span></div>`;
        }).join('');
    if (h !== sig) { sig = h; box.innerHTML = h; }
  }
  const oldRender = FE.render;
  FE.render = function () { oldRender(); render(); };
});
