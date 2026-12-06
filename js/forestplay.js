/* forestplay.js - quests for layer 1. Load after forest.js.
 *
 * The quests open with the building map (buildings.js, to the left of the forest). Their button stays on layer 1, under the
 * goal line, because what they give is for layer 1. (There are no mini-games any more.)
 *
 * Quests: risky tasks with a reward shown up front, and a punishment if you fail.
 *
 * Rewards are things that happen, not a flat production bonus: wisps to catch, free builds (which feed fusion), an echo that makes
 * your next clicks count six times, a rich vein that fills the vessel, a warm spell, and now and then a crystal. The better
 * the quest, the stronger the reward. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest, M = FOR.mods;
  const rand = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const nice = n => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1)); return Math.round(n / p) * p; };
  const mmss = ms => FE.clock(Math.max(0, Math.ceil(ms / 1000)));

  // ---------------------------------------------------------------- state (saved with the game)
  const blank = () => ({ echo: 0, buff: null, curse: null, q: { done: 0, failed: 0, offers: [], active: null, readyAt: 0 } });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { fplay: blank() });
  if (!FE.state.fplay) FE.state.fplay = blank();
  const P = () => FE.state.fplay, F = () => FOR.state(), Q = () => P().q;
  const CFG = { questCd: 60, frostSec: 150, dampSec: 150 };
  const buffOn = () => !!P().buff && Date.now() < P().buff.end;
  const cursed = k => !!P().curse && P().curse.kind === k && Date.now() < P().curse.end;

  // what the rewards and punishments do to the numbers in forest.js
  M.prod = () => (buffOn() ? P().buff.mult : 1) * (cursed('frost') ? .4 : 1);
  M.click = () => (P().echo > 0 ? 6 : 1) * (cursed('damp') ? .25 : 1);                    // how much momentum one click builds
  M.onClick = () => { if (P().echo > 0) P().echo--; const q = Q().active; if (q && q.kind === 'frenzy') q.got++; };
  M.onGain = a => { const q = Q().active; if (q && q.kind === 'gen') q.got += a; };
  M.onBuy = () => { const q = Q().active; if (q && q.kind === 'nobuy') finishQuest(false); };
  M.onFuse = () => { const q = Q().active; if (q && q.kind === 'fuse') q.got++; };
  M.onGrow = () => { const q = Q().active; if (q && q.kind === 'grow') q.got++; };

  // ---------------------------------------------------------------- styles and page parts
  const css = document.createElement('style');
  css.textContent = `
.fp-hud{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px 10px;margin-top:8px;min-height:1.9em}
.fp-b{width:auto!important;padding:3px 14px!important;font-size:.9em;border-color:rgba(190,205,255,.55)!important;background:rgba(8,12,30,.6)!important;border-radius:6px}
.fp-b.ping{animation:readyglow 1.6s ease-in-out infinite;--c:#aebcff}
@keyframes readyglow{0%,100%{box-shadow:0 0 6px -2px var(--c)}50%{box-shadow:0 0 22px 2px var(--c)}}
.fp-wisp{position:absolute;z-index:8;width:46px;height:46px;margin:-23px 0 0 -23px;padding:0;border:0;border-radius:50%;cursor:pointer;transition:opacity .6s ease;
  background:radial-gradient(circle,#fff 0,var(--w) 22%,transparent 68%);box-shadow:0 0 26px 6px var(--w)}
.fp-pop{position:absolute;z-index:9;pointer-events:none;color:#fff;font:600 20px "Times New Roman",serif;text-shadow:0 0 8px #000;animation:fppop 1.1s ease-out forwards}
@keyframes fppop{from{opacity:1;transform:translate(-50%,0)}to{opacity:0;transform:translate(-50%,-60px)}}`;
  document.head.appendChild(css);

  const hud = document.createElement('div');
  hud.className = 'fp-hud';
  hud.innerHTML = '<button class="el fp-b" id="fp-qb" type="button" hidden>Quests</button><div class="chips" id="fp-chips"></div>';
  $('fz-goal').parentNode.appendChild(hud);

  // ---------------------------------------------------------------- rewards
  const wisps = [];
  const pageF = $('pageF');
  function pop(x, y, text) { const d = document.createElement('div'); d.className = 'fp-pop'; d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px'; pageF.appendChild(d); setTimeout(() => d.remove(), 1200); }
  function spawnWisps(n) {
    const W = pageF.clientWidth || 1000, H = pageF.clientHeight || 700;
    for (let i = 0; i < n; i++) {
      const el = pick(IDS), node = document.createElement('button');
      node.type = 'button'; node.className = 'fp-wisp'; node.setAttribute('aria-label', 'wisp'); node.style.setProperty('--w', FE.PAL[el].glow);
      const w = { el, node, x: rand(W * .2, W * .8), y: rand(H * .25, H * .75), a: rand(TAU), sp: rand(50, 100), ph: rand(TAU), life: 26 };
      node.addEventListener('click', () => catchWisp(w));
      pageF.appendChild(node); wisps.push(w);
    }
  }
  function dropWisp(w) { const i = wisps.indexOf(w); if (i >= 0) wisps.splice(i, 1); w.node.style.opacity = 0; setTimeout(() => w.node.remove(), 600); }
  function catchWisp(w) {
    if (wisps.indexOf(w) < 0 || FE.modalOpen) return;
    const e = F().els[w.el], cost = FOR.tierCost(e.tier) || 1500, gain = Math.max(40 * FOR.rate(w.el), .05 * cost);
    e.count += gain; pop(w.x, w.y - 20, `+${FE.fmt(gain)} ${w.el}`); dropWisp(w); FOR.burst(w.el, 10); FOR.render(); FE.save();
  }
  const gone = () => false;                                                                  // (layer 1 is never gone)
  const questsOpen = () => !!(FE.bld && FE.bld.open());                                       // the quests come with the building map (there is no quest building any more)
  const home = () => FOR.place();
  setInterval(() => {                                                                        // wisps drift, wander and fade
    if (gone()) { wisps.slice().forEach(dropWisp); return; }
    if (!wisps.length) return;
    const dt = .05, W = pageF.clientWidth, H = pageF.clientHeight, now = performance.now() / 1000;
    for (const w of wisps.slice()) {
      w.life -= dt; if (w.life <= 0) { dropWisp(w); continue; }
      w.a += Math.sin(now * 1.1 + w.ph) * 1.4 * dt; w.x += Math.cos(w.a) * w.sp * dt; w.y += Math.sin(w.a) * w.sp * dt * .7;
      if (w.x < 40 || w.x > W - 40) { w.a = Math.PI - w.a; w.x = clamp(w.x, 40, W - 40); }
      if (w.y < H * .18 || w.y > H * .86) { w.a = -w.a; w.y = clamp(w.y, H * .18, H * .86); }
      w.node.style.left = w.x + 'px'; w.node.style.top = w.y + 'px'; w.node.style.opacity = w.life < 3 ? (w.life / 3).toFixed(2) : 1;
    }
  }, 50);

  const REWARDS = ['wisps', 'gift', 'echo', 'warmth', 'vein'];
  function rollReward(p) {
    const pool = REWARDS.slice(); if (p >= 2) pool.push('crystal'); if (p >= 3) pool.push('crystal');
    let id = pick(pool);
    if (id === 'vein' && FOR.tierCost(F().els[F().cur].tier) == null) id = 'warmth';
    return { id, p, b: pick(FOR.BUILDS.filter(x => FOR.EVO[x])) };
  }
  const rewardText = r => ({
    wisps: `${3 + 2 * r.p} wisps drift out of the dark: catch them for bursts of production`,
    gift: `${2 + 2 * r.p} free units of a random build (they count toward fusion)`,
    echo: `your next ${15 + 10 * r.p} clicks fill the Tending ring six times as fast`,
    warmth: `a warm spell: all production ×${2 + .5 * r.p} for ${60 + 30 * r.p} s`,
    vein: `a rich vein: the vessel fills by ${15 + 10 * r.p}% of what its next tier costs`,
    crystal: 'a crystal of your current element'
  }[r.id]);
  function applyReward(r) {
    const f = F(), el = f.cur, e = f.els[el], p = r.p;
    let id = r.id;
    if (id === 'wisps' && FE.view !== 0) id = 'echo';
    if (id === 'wisps') { spawnWisps(3 + 2 * p); return `${3 + 2 * p} wisps drift out of the dark. Catch them.`; }
    if (id === 'gift') { const n = 2 + 2 * p, hi = FOR.gift(r.b, n); return `The ${home()} gives you ${n} ${FOR.nm(r.b, el, 0)}${hi ? `, and they evolved into a ${FOR.nm(r.b, el, hi)}` : ''}.`; }
    if (id === 'echo') { const n = 15 + 10 * p; P().echo += n; return `Your next ${n} clicks fill the Tending ring six times as fast.`; }
    if (id === 'vein') { const add = FOR.tierCost(e.tier) * (.15 + .1 * p); e.count += add; FOR.burst(el, 24); return `A rich vein: +${FE.fmt(add)} ${el}.`; }
    if (id === 'crystal') { FE.state.crystals[el]++; FE.state.layer2 = true; FOR.burst(el, 30); return `A crystal of ${el} glints in the dirt.`; }
    const mu = 2 + .5 * p, secs = 60 + 30 * p;                                               // warmth
    if (!buffOn() || P().buff.mult <= mu) P().buff = { mult: mu, end: Date.now() + secs * 1000 };
    return `A warm spell: all production ×${mu} for ${secs} s.`;
  }

  // ---------------------------------------------------------------- quests
  const taskText = q => q.kind === 'gen' ? `Gather <b>${FE.fmt(q.x)}</b> in <b>${FE.minutes(q.secs)}</b>`
    : q.kind === 'frenzy' ? `Click the vessel <b>${q.x} times</b> within <b>${FE.minutes(q.secs)}</b>`
    : q.kind === 'fuse' ? `<b>Evolve</b> a build within <b>${FE.minutes(q.secs)}</b>`
    : q.kind === 'grow' ? `Grow a <b>vessel</b> within <b>${FE.minutes(q.secs)}</b>`
    : `Buy <b>no builds</b> for the next <b>${FE.minutes(q.secs)}</b>`;
  const punishText = k => k === 'frost' ? `a frost: production ×0.4 for ${FE.minutes(CFG.frostSec)}` : k === 'damp' ? `damp wood: each click fills ×0.25 of the Tending ring for ${FE.minutes(CFG.dampSec)}` : `an ash fall: you lose 30% of your current element`;
  function makeOffers() {
    const f = F(), e = f.els[f.cur], rate = IDS.reduce((a, k) => a + FOR.rate(k), 0), kinds = ['gen', 'frenzy', 'nobuy'], cost = FOR.tierCost(e.tier);
    if (FOR.BUILDS.some(b => FOR.evoNear(b))) kinds.push('fuse');
    if (cost != null && e.count >= cost * .2) kinds.push('grow');
    return kinds.sort(() => Math.random() - .5).slice(0, 3).map(kind => {
      const q = { kind, punish: pick(['frost', 'damp', 'ash']) };
      if (kind === 'gen') { q.secs = pick([120, 240]); q.x = nice(Math.max(600, 2.2 * (rate + FOR.clickGain() * .3) * q.secs)); q.p = 1; }
      else if (kind === 'frenzy') { q.secs = 45; q.x = 250; q.p = 1; }
      else if (kind === 'nobuy') { q.secs = pick([180, 300]); q.p = 1; }
      else { q.secs = 300; q.p = 2; }
      q.reward = rollReward(q.p);
      return q;
    });
  }
  function acceptQuest(i) {
    const o = Q().offers[i]; if (!o || Q().active) return;
    Q().active = Object.assign({}, o, { end: Date.now() + o.secs * 1000, got: 0 }); Q().offers = [];
    FE.save(); FOR.render(); FE.renderPanel();
  }
  function finishQuest(won) {
    const q = Q().active; if (!q) return;
    Q().active = null; Q().offers = []; Q().readyAt = Date.now() + CFG.questCd * 1000;
    if (won) { Q().done++; FE.toast('Quest complete. ' + applyReward(q.reward), 6200); }
    else {
      Q().failed++;
      const el = F().cur, e = F().els[el];
      if (q.punish === 'frost') P().curse = { kind: 'frost', end: Date.now() + CFG.frostSec * 1000 };
      else if (q.punish === 'damp') P().curse = { kind: 'damp', end: Date.now() + CFG.dampSec * 1000 };
      else e.count *= .7;
      FE.toast(`Quest failed: ${punishText(q.punish)}.`, 5600);
    }
    FE.save(); FOR.render(); FE.renderPanel();
  }
  function showQuests() {
    FE.openPanel({
      kind: 'fquests',
      sig: () => JSON.stringify([Q().active ? 1 : 0, Q().offers, Q().offers.length ? 0 : Date.now() >= Q().readyAt ? 1 : 2]),
      build(box) {
        box.appendChild(FE.h('h3', '', 'Quests'));
        box.appendChild(FE.h('p', 'dim', 'Risky tasks for real rewards. Fail one and you pay the price shown. One at a time.'));
        const a = Q().active;
        if (a) {
          box.appendChild(FE.h('div', 'qcard act', `<div class="q-task">${taskText(a)}</div><div class="q-line" id="fq-prog"></div><div class="q-line good">Reward: ${rewardText(a.reward)}</div><div class="q-line bad">If you fail: ${punishText(a.punish)}</div>`));
          box.appendChild(FE.h('div', 'btns')).appendChild(FE.panelButton('Give up (you take the punishment)', () => finishQuest(false), 'danger'));
        } else if (Q().offers.length) {
          Q().offers.forEach((q, i) => {
            const c = FE.h('div', 'qcard', `<div class="q-task">${taskText(q)}</div><div class="q-line good">Reward: ${rewardText(q.reward)}</div><div class="q-line bad">If you fail: ${punishText(q.punish)}</div>`);
            c.appendChild(FE.panelButton('Accept', () => acceptQuest(i))); box.appendChild(c);
          });
          box.appendChild(FE.h('div', 'btns')).appendChild(FE.panelButton('Ask for other quests', () => { Q().offers = makeOffers(); FE.save(); }));
        } else if (!questsOpen()) box.appendChild(FE.h('p', '', 'Quests open with the building map, when a vessel grows for the first time.'));
        else box.appendChild(FE.h('p', '', 'New quests in <span id="fq-cd"></span>.'));
        box.appendChild(FE.h('div', 'btns')).appendChild(FE.panelButton('Close', FE.closePanel));
      },
      update() {
        const a = Q().active, now = Date.now(), pg = $('fq-prog');
        if (a && pg) {
          const t = a.kind === 'gen' ? `${FE.fmt(a.got)} / ${FE.fmt(a.x)} gathered` : a.kind === 'frenzy' ? `${a.got} / ${a.x} clicks` : a.kind === 'nobuy' ? 'nothing bought so far' : a.kind === 'fuse' ? 'nothing evolved yet' : 'no vessel grown yet';
          const s = `${t} · ${mmss(a.end - now)} left`; if (pg.textContent !== s) pg.textContent = s;
        }
        const cd = $('fq-cd'); if (cd) cd.textContent = mmss(Q().readyAt - now);
      }
    });
  }
  setInterval(() => {                                                                        // quest timers, buffs, new offers
    if (gone()) return;
    const p = P(), q = Q(), now = Date.now(), a = q.active;
    if (p.buff && now >= p.buff.end) p.buff = null;
    if (p.curse && now >= p.curse.end) p.curse = null;
    if (a) {
      if ((a.kind === 'gen' || a.kind === 'frenzy') && a.got >= a.x || (a.kind === 'fuse' || a.kind === 'grow') && a.got >= 1) finishQuest(true);
      else if (now >= a.end) finishQuest(a.kind === 'nobuy');
    } else if (!q.offers.length && questsOpen() && now >= q.readyAt) { q.offers = makeOffers(); FOR.render(); }
  }, 250);

  FOR.showQuests = showQuests; FOR.reward = applyReward; FOR.rollReward = rollReward;
  $('fp-qb').addEventListener('click', showQuests);

  // ---------------------------------------------------------------- the strip under the goal line
  let lastChips = '';
  function renderHud() {
    const p = P(), q = Q(), now = Date.now(), c = [], chip = (t, cls) => c.push(`<span class="chip ${cls || ''}">${t}</span>`);
    const qb = $('fp-qb');
    qb.hidden = !(questsOpen() || q.active);
    qb.classList.toggle('ping', !qb.hidden && !q.active && q.offers.length > 0);
    if (q.active) chip(`quest: ${q.active.kind === 'gen' ? `gather ${FE.fmt(q.active.x)}` : q.active.kind === 'frenzy' ? `click ×${q.active.x}` : q.active.kind === 'fuse' ? 'evolve a build' : q.active.kind === 'grow' ? 'grow a vessel' : 'buy nothing'} · ${mmss(q.active.end - now)}`, 'quest');
    if (buffOn()) chip(`warm spell ×${p.buff.mult} · ${mmss(p.buff.end - now)}`, 'good');
    if (p.echo > 0) chip(`echo: ${p.echo} clicks ×6 ring`, 'good');
    if (cursed('frost')) chip(`frost · ${mmss(p.curse.end - now)}`, 'bad');
    if (cursed('damp')) chip(`damp wood · ${mmss(p.curse.end - now)}`, 'bad');
    if (wisps.length) chip(`${wisps.length} wisp${wisps.length === 1 ? '' : 's'}`, 'good');
    const html = c.join(''); if (html !== lastChips) { lastChips = html; $('fp-chips').innerHTML = html; }
  }
  const oldRender = FE.render;
  FE.render = function () { oldRender(); renderHud(); };
});
