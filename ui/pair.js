/* Pairing page: pairs the TM-025 with its 2.4 GHz receiver.
   The receiver side is pair_* in control_ui.py: it sends the receiver's pairing
   command (feature report 0xBC) and watches the link flag in report 0x05.
   While pairing, the mouse doesn't move the pointer, so everything here also
   works from the keyboard: Enter starts or retries, Esc cancels. */
'use strict';
window.Pair = (() => {
  let visible = false, timer = 0, P = null, applyAfter = true, lastPhase = 'idle', lastHtml = '';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  // The real TM-025 picture (labels removed: assets/mouse_top.png, 1030 x 1605 crop of the
  // Customize picture) with the three pairing buttons lit up on top. Shapes are in that crop's pixels.
  const MOUSE = `
    <div class="pmouse">
      <img src="assets/mouse_top.png" alt="TM-025: hold left, wheel and right" draggable="false">
      <svg viewBox="0 0 1030 1605" aria-hidden="true">
        <defs><filter id="pglow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter></defs>
        <g class="pzones">
          <g filter="url(#pglow)">
            <path class="pz" d="M290 122 C 330 92 420 62 512 46 L 514 708 L 252 708 C 250 520 256 300 290 122 Z"/>
            <path class="pz" d="M698 30 C 800 36 900 62 938 116 C 950 300 952 520 952 708 L 698 708 Z"/>
            <rect class="pz pzw" x="552" y="196" width="110" height="270" rx="34"/>
          </g>
          <path class="pe" d="M290 122 C 330 92 420 62 512 46 L 514 708 L 252 708 C 250 520 256 300 290 122 Z"/>
          <path class="pe" d="M698 30 C 800 36 900 62 938 116 C 950 300 952 520 952 708 L 698 708 Z"/>
          <rect class="pe" x="552" y="196" width="110" height="270" rx="34"/>
        </g>
      </svg>
      <span class="ptag" style="left:37.5%;top:24%">L</span>
      <span class="ptag" style="left:59%;top:34%">M</span>
      <span class="ptag" style="left:80%;top:24%">R</span>
    </div>`;

  function html() {
    return `
      <div class="grid">
        <div class="card s8" id="pcard">
          <div class="row between"><h2>Pair your mouse <span class="tag">2.4 GHz</span></h2></div>
          <div class="psteps" id="psteps">
            <div data-s="1"><b>1</b><span>Receiver</span></div><i></i>
            <div data-s="2"><b>2</b><span>Pairing mode</span></div><i></i>
            <div data-s="3"><b>3</b><span>Connect</span></div>
          </div>
          <div id="pbody"></div>
        </div>
        <div class="card s4">
          <h2>Connection</h2>
          <div class="plink" id="plink"></div>
          <div class="pnote" id="pbt">
            <b>Using Bluetooth instead?</b>
            Switch the mouse to Bluetooth mode, then add it in Windows.
            <button class="btn sm ghost" id="pbtgo">Open Bluetooth settings</button>
            <small>Changing settings in this app needs the 2.4 GHz receiver.</small>
          </div>
        </div>
      </div>`;
  }

  function setSteps(active, done) {
    document.querySelectorAll('#psteps > div').forEach(d => {
      const n = +d.dataset.s;
      d.classList.toggle('on', n === active && !(done && n <= done));
      d.classList.toggle('done', !!(n < active || (done && n <= done)));
    });
  }

  function renderLink() {
    const box = document.getElementById('plink'); if (!box || !P) return;
    const row = (k, v, cls = '') => `<div class="ckv"><span>${k}</span><b class="${cls}">${v}</b></div>`;
    const link = P.link === true ? ['Linked', 'good'] : P.link === false ? ['Not linked', 'bad'] : ['–', ''];
    box.innerHTML =
      row('Receiver', P.receiver ? `Plugged in <small>${esc(P.receiver_pid || '')}</small>` : 'Not found', P.receiver ? 'good' : 'bad') +
      row('Mouse link', P.receiver ? link[0] : '–', P.receiver ? link[1] : '') +
      row('Battery', P.battery != null ? P.battery + '%' : '–') +
      row('Mode', '2.4 GHz wireless');
  }

  function ring(frac, label, sub) {
    const r = 54, c = 2 * Math.PI * r;
    return `<div class="pring"><svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="${r}" class="bg"/>
      <circle cx="64" cy="64" r="${r}" class="fg" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - Math.max(0, Math.min(1, frac)))}"/></svg>
      <div><b>${label}</b><small>${sub}</small></div></div>`;
  }

  function idleBody() {
    const okRx = P && P.receiver;
    setSteps(okRx ? 2 : 1);
    const prof = (S && S.active) || 'Default';
    return `
      <div class="pflow">
        <div class="pmouse-wrap ${okRx ? '' : 'dim'}">${MOUSE}<div class="phold"><i></i><span>Hold all three for 3 s</span></div></div>
        <ol class="pslist">
          <li class="${okRx ? 'ok' : 'now'}"><strong>Plug in the receiver</strong>
            ${okRx ? `<span class="pgood">Receiver found</span>` : `Put the 2.4 GHz USB receiver in a port near the mouse. This page notices it as soon as you plug it in.`}</li>
          <li class="${okRx ? 'now' : ''}"><strong>Put the mouse in pairing mode</strong>
            Switch the mouse on, then hold <kbd>Left</kbd> + <kbd>Middle</kbd> (wheel) + <kbd>Right</kbd> together for <b>3 seconds</b>, until the pairing light flashes.</li>
          <li><strong>Start pairing</strong>
            Press the button or <kbd>Enter</kbd>. The pointer won't move while the mouse pairs, so the keyboard works here too.</li>
        </ol>
      </div>
      <label class="pcheck"><input type="checkbox" id="papply" ${applyAfter ? 'checked' : ''}> Send my <b>${esc(prof)}</b> profile to the mouse after pairing</label>
      <div class="pactions">
        <button class="btn primary big" id="pgo" ${okRx ? '' : 'disabled'}>Start pairing</button>
        <span class="pkey"><kbd>Enter</kbd> to start</span>
      </div>`;
  }

  function body() {
    const r = (P && P.run) || {phase: 'idle'};
    const T = (P && P.timeout) || 30;
    if (r.phase === 'starting' || r.phase === 'waiting') {
      setSteps(3);
      const left = Math.max(0, T - (r.elapsed || 0));
      return `<div class="pwait">
          ${ring(left / T, Math.ceil(left) + ' s', 'listening')}
          <div><h3>Looking for your mouse…</h3>
            <p>If you haven't already, hold <kbd>Left</kbd> + <kbd>Middle</kbd> + <kbd>Right</kbd> for 3 seconds now. Keep the mouse close to the receiver.</p>
            <div class="plive"><span class="${r.dropped ? 'ok' : ''}">${r.dropped ? '✓' : '•'} Receiver listening</span>
              <span>${P && P.link ? '✓ Mouse found' : '• Waiting for the mouse'}</span></div>
            <button class="btn ghost" id="pcancel">Cancel</button> <span class="pkey"><kbd>Esc</kbd></span></div></div>`;
    }
    if (r.phase === 'applying') {
      setSteps(3);
      return `<div class="pwait">${ring(1, '✓', 'linked')}<div><h3>Connected. Sending your settings…</h3><p>Polling rate, DPI and buttons are going to the mouse.</p></div></div>`;
    }
    if (r.phase === 'paired') {
      setSteps(4, 3);
      const a = r.applied;
      const sent = a ? (a.ok ? `Your <b>${esc(r.profile)}</b> profile is on the mouse.` :
        a.pending ? `Your settings will be sent as soon as the mouse wakes.` : `Couldn't send your settings: ${esc(a.error || '')}. Press Apply to try again.`) : '';
      return `<div class="pdone">
          <div class="pbig good">✓</div>
          <div><h3>Paired in ${r.took} s</h3>
            <p>Your mouse is connected to this receiver. ${sent}</p>
            ${P && P.battery != null ? `<p class="pmuted">Battery ${P.battery}%</p>` : ''}
            <div class="pactions"><button class="btn primary" id="pagain">Pair again</button></div></div></div>`;
    }
    if (r.phase === 'failed') {
      setSteps(3);
      const why = r.reason === 'unplugged' ? 'The receiver was unplugged during pairing.'
        : r.reason === 'send' ? `The receiver didn't accept the pairing command (${esc(r.error || '')}).`
        : `No mouse answered within ${T} seconds.`;
      return `<div class="pdone">
          <div class="pbig bad">!</div>
          <div><h3>Pairing didn't finish</h3><p>${why}</p>
            <ul class="ptips">
              <li>Charge the mouse for a few minutes and make sure it's switched on, in 2.4 GHz mode.</li>
              <li>Hold <kbd>Left</kbd> + <kbd>Middle</kbd> + <kbd>Right</kbd> for the full 3 seconds: the pairing light should flash quickly.</li>
              <li>Start pairing within a few seconds of the light flashing, with the mouse near the receiver.</li>
              <li>Use a USB 2 port or a USB extension cable: USB 3 ports and Wi-Fi routers can drown out the signal.</li>
              <li>Close the official GamingMS driver if it's running.</li>
            </ul>
            <div class="pactions"><button class="btn primary" id="pagain">Try again</button><span class="pkey"><kbd>Enter</kbd></span></div></div></div>`;
    }
    return idleBody();
  }

  function render(force) {
    renderLink();
    const phase = ((P && P.run) || {}).phase || 'idle';
    const b = document.getElementById('pbody'); if (!b) return;
    const h = body();
    if (force || h !== lastHtml) {               // only touch the DOM when something changed
      const focused = document.activeElement && document.activeElement.id;
      b.innerHTML = lastHtml = h;
      bind();
      if (focused && document.getElementById(focused)) document.getElementById(focused).focus();
    }
    if (phase !== lastPhase) {
      if (phase === 'paired') toast(`Mouse paired in ${P.run.took} s`);
      if (phase === 'failed' && lastPhase !== 'idle') toast('Pairing didn\'t finish', 'warn');
      if (phase === 'paired' || phase === 'failed') document.getElementById('pagain')?.focus();
    }
    lastPhase = phase;
    document.getElementById('pcard')?.classList.toggle('calrun', phase === 'waiting' || phase === 'starting' || phase === 'applying');
  }

  function bind() {
    const g = id => document.getElementById(id);
    g('papply') && (g('papply').onchange = e => { applyAfter = e.target.checked; });
    g('pgo') && (g('pgo').onclick = start);
    g('pagain') && (g('pagain').onclick = () => (P.run.phase === 'failed' ? start() : reset()));
    g('pcancel') && (g('pcancel').onclick = cancel);
  }

  async function start() {
    const r = await api.pair_start(applyAfter);
    if (!r || !r.ok) { toast((r && r.error) || 'Couldn\'t start pairing', 'bad'); return; }
    await tick();
  }
  async function cancel() { await api.pair_cancel(); await tick(); }
  async function reset() { await api.pair_reset(); await tick(); }

  async function tick() {
    try { P = await api.pair_state(); render(); } catch (e) { /* window closing */ }
  }
  function loop() {
    if (!visible) return;
    tick().finally(() => { if (visible) timer = setTimeout(loop, (P && P.run && /starting|waiting|applying/.test(P.run.phase)) ? 250 : 700); });
  }

  function onKey(e) {
    if (!visible || e.ctrlKey || e.altKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag) && document.activeElement.type !== 'checkbox') return;
    const phase = (P && P.run && P.run.phase) || 'idle';
    if (e.key === 'Enter') {
      if (phase === 'idle' && P && P.receiver) { e.preventDefault(); start(); }
      else if (phase === 'failed') { e.preventDefault(); start(); }
      else if (phase === 'paired') { e.preventDefault(); reset(); }
    } else if (e.key === 'Escape' && /starting|waiting/.test(phase)) { e.preventDefault(); cancel(); }
  }

  function show() {
    const page = document.getElementById('page-pair');
    if (!page.dataset.built) {
      page.innerHTML = html(); page.dataset.built = '1';
      document.getElementById('pbtgo').onclick = () => api.open_bt_settings();
      document.addEventListener('keydown', onKey);
    }
    visible = true; lastPhase = ''; lastHtml = '';
    clearTimeout(timer); loop();
  }
  function hide() { visible = false; clearTimeout(timer); }

  return {show, hide};
})();
