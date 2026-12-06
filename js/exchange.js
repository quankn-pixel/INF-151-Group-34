/* exchange.js - layer 2: turn crystals into echoes. A button with the symbol of conversion sits to the right of the Echoes count;
 * it opens a panel (panel.js) where you type how many crystals of each element to give up. Every 2 crystals make 1 echo, in any mix
 * of elements. An odd total keeps its last crystal. Load after ui.js and panel.js. */
FE.module(function (FE) {
  const $ = FE.$, IDS = FE.ELEMENTS.map(e => e.id), RATE = 2;
  const css = document.createElement('style');
  css.textContent = `
.echo-row{display:flex;align-items:center;justify-content:center;gap:12px;align-self:center;margin-top:18px}
.echo-row .echo-total{margin:0}
#ex-btn{display:inline-grid;place-items:center;width:2.6em;height:2.6em;font-size:1em;padding:0;border:1px solid rgba(190,205,255,.5);border-radius:8px;background:rgba(8,12,30,.6);color:#cdd7f5;cursor:pointer}
#ex-btn:hover{background:rgba(190,205,255,.18);color:#fff;box-shadow:0 0 14px -4px #aebcff}
#ex-btn svg{width:1.6em;height:1.6em}
.ex-rows{display:grid;gap:8px;margin:12px 0;text-align:left}
.ex-row{display:grid;grid-template-columns:1.2fr 1fr auto;align-items:center;gap:8px}
.ex-row .nm{text-transform:capitalize}.ex-row .nm small{color:#8d9bc4;margin-left:6px}
.ex-row input{width:100%;font:inherit;color:#e9eefc;background:rgba(255,255,255,.06);border:1px solid rgba(190,205,255,.45);border-radius:6px;padding:3px 8px;text-align:right}
.ex-row button{font:inherit;font-size:.85em;color:#e9eefc;background:rgba(255,255,255,.05);border:1px solid rgba(190,205,255,.4);border-radius:6px;padding:2px 8px;cursor:pointer}
.ex-sum{margin:8px 0 2px;font-size:1.1em}.ex-sum b{color:#fff}.ex-note{color:#8d9bc4;font-size:.9em;min-height:1.3em}`;
  document.head.appendChild(css);

  // the symbol of conversion: two arrows chasing each other round a circle
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4.4L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.5 4.4L20 16"/><path d="M20 20.5V16h-4.5"/></svg>';
  const tot = $('echo-total'), row = document.createElement('div');
  row.className = 'echo-row'; tot.parentNode.insertBefore(row, tot); row.appendChild(tot);
  const btn = document.createElement('button');
  btn.id = 'ex-btn'; btn.type = 'button'; btn.setAttribute('aria-label', 'turn crystals into echoes'); btn.innerHTML = ICON; row.appendChild(btn);
  if (FE.tip) FE.tip(btn, `<b>Exchange</b>Give crystals of any elements for echoes: ${RATE} crystals make 1 echo.`, 'bottom');

  const want = Object.fromEntries(IDS.map(k => [k, 0]));
  const have = k => Math.floor(FE.state.crystals[k] || 0);
  const total = () => IDS.reduce((a, k) => a + want[k], 0);
  // what the exchange would really take: an odd total gives back its last crystal
  function plan() {
    const take = Object.assign({}, want); let n = total();
    if (n % RATE) { for (let i = IDS.length - 1; i >= 0; i--) if (take[IDS[i]] > 0) { take[IDS[i]]--; n--; break; } }
    return { take, echoes: n / RATE };
  }
  function open() {
    IDS.forEach(k => { want[k] = 0; });
    const rows = {};
    FE.openPanel({
      kind: 'exchange', sig: () => 'exchange',
      build(box) {
        box.appendChild(FE.h('h3', '', 'Exchange'));
        box.appendChild(FE.h('p', 'dim', `Give crystals of any elements: every ${RATE} crystals make 1 echo.`));
        const list = FE.h('div', 'ex-rows');
        IDS.forEach(k => {
          const r = FE.h('div', 'ex-row', `<span class="nm">${k} <small id="exh-${k}"></small></span><input type="number" min="0" step="1" value="0" id="exi-${k}" aria-label="${k} crystals to give"><button type="button" id="exm-${k}">all</button>`);
          list.appendChild(r); rows[k] = r;
        });
        box.appendChild(list);
        box.appendChild(FE.h('div', 'ex-sum', ''));
        box.lastChild.id = 'ex-sum';
        box.appendChild(FE.h('div', 'ex-note', '')); box.lastChild.id = 'ex-note';
        const b = FE.h('div', 'btns'); box.appendChild(b);
        const go = FE.panelButton('Convert', convert); go.id = 'ex-go'; b.appendChild(go);
        b.appendChild(FE.panelButton('All crystals', () => { IDS.forEach(k => { want[k] = have(k); $('exi-' + k).value = want[k]; }); FE.renderPanel(); }));
        b.appendChild(FE.panelButton('Close', FE.closePanel));
        IDS.forEach(k => {
          $('exi-' + k).addEventListener('input', e => { const v = Math.max(0, Math.min(have(k), Math.floor(+e.target.value || 0))); want[k] = v; });
          $('exi-' + k).addEventListener('change', e => { e.target.value = want[k]; });
          $('exm-' + k).addEventListener('click', () => { want[k] = have(k); $('exi-' + k).value = want[k]; });
        });
      },
      update() {
        IDS.forEach(k => {
          if (want[k] > have(k)) { want[k] = have(k); $('exi-' + k).value = want[k]; }
          const h = $('exh-' + k), t = `${FE.fmt(have(k))} held`; if (h && h.textContent !== t) h.textContent = t;
        });
        const p = plan(), n = total(), s = $('ex-sum'), note = $('ex-note');
        const t = `${n} crystal${n === 1 ? '' : 's'} → <b>${p.echoes}</b> ${FE.echoWord(p.echoes)}`;
        if (s._h !== t) { s._h = t; s.innerHTML = t; }
        const nt = n % RATE ? 'An odd crystal is left over: it stays with you.' : n ? '' : 'Type how many crystals of each element to give.';
        if (note.textContent !== nt) note.textContent = nt;
        $('ex-go').disabled = p.echoes < 1;
      }
    });
  }
  function convert() {
    const p = plan(); if (p.echoes < 1) return;
    const s = FE.state;
    IDS.forEach(k => { s.crystals[k] -= p.take[k]; want[k] = 0; $('exi-' + k).value = 0; });
    s.stardust += p.echoes;
    FE.toast(`${p.echoes} ${FE.echoWord(p.echoes)} gained.`, 2600);
    if (FE.sfx) FE.sfx('discover');
    FE.save(); FE.render();
  }
  btn.addEventListener('click', open);
  FE.exchange = { open, RATE };
});
