/* Calibration page: DPI accuracy, surface tracking, sensitivity matcher,
   button chatter, scroll wheel and straight-line tests.
   Raw mouse events come from Windows Raw Input (calib_* in control_ui.py):
   [ms, device, dx, dy, buttonFlags, wheelDelta]. All analysis happens here. */
'use strict';
window.Calib = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const BTN = [['Left', 0x1, 0x2], ['Right', 0x4, 0x8], ['Middle', 0x10, 0x20], ['Back', 0x40, 0x80], ['Forward', 0x100, 0x200]];
  const WHEEL = 0x400, HWHEEL = 0x800;
  const REFS = [['card', 'Bank / credit card (85.6 mm)', 85.6], ['r10', 'Ruler: 10 cm', 100], ['r20', 'Ruler: 20 cm', 200],
                ['a4', 'A4 paper, short edge (210 mm)', 210], ['letter', 'US Letter, short edge (8.5 in)', 215.9], ['custom', 'Custom distance (mm)', 0]];
  const GAMES = [['cs2', 'Counter-Strike 2 / CS:GO', 0.022], ['valorant', 'Valorant', 0.07], ['apex', 'Apex Legends', 0.022],
                 ['ow2', 'Overwatch 2', 0.0066], ['cod', 'Call of Duty (MW / Warzone)', 0.0066], ['tf2', 'Team Fortress 2', 0.022],
                 ['quake', 'Quake Champions', 0.022], ['custom', 'Other game (enter yaw)', 0]];
  const TOOLS = {
    dpi: {name: 'DPI accuracy', sub: 'Measure your real DPI', ic: '<path d="M3 17h18M6 17v-3M10 17v-5M14 17v-3M18 17v-5"/>'},
    surf: {name: 'Surface tracking', sub: 'Rate your mouse pad', ic: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 14l3-3 3 2 4-4"/>'},
    sens: {name: 'Sensitivity matcher', sub: 'cm/360 and game conversion', ic: '<circle cx="12" cy="12" r="8"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/>'},
    chat: {name: 'Button chatter', sub: 'Find double-clicking switches', ic: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v6M9 13l3 3 3-3"/>'},
    wheel: {name: 'Scroll wheel', sub: 'Catch skipped notches', ic: '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M12 7v4"/>'},
    line: {name: 'Straight lines', sub: 'Check drift and wobble', ic: '<path d="M4 16c4-1 6-6 16-8"/><path d="M4 12h16" stroke-dasharray="2 3"/>'},
  };
  let tool = 'dpi', running = false, ev = [], since = 0, pollT = 0, autoT = 0, startAt = 0, measured = null;
  const st = {};   // per-tool state

  /* ---------------- helpers ---------------- */
  const onMouse = () => { try { return JSON.parse(saved); } catch (e) { return draft; } };
  function setDpi() {          // DPI the mouse is using right now (stage on the mouse)
    const p = onMouse(), i = (S && S.status && S.status.dpi_stage != null) ? S.status.dpi_stage : p.dpi.current;
    const s = p.dpi.stages[Math.min(i, p.dpi.stages.length - 1)];
    return {x: s.x, y: s.y, stage: i};
  }
  const pollHz = () => (S && S.status && S.status.polling_hz) || onMouse().polling_hz || 1000;
  function mainDev(list) {    // the mouse that moved the most during the test
    const n = {};
    for (const e of list) if (e[2] || e[3]) n[e[1]] = (n[e[1]] || 0) + Math.abs(e[2]) + Math.abs(e[3]);
    let best = null, v = -1; for (const k in n) if (n[k] > v) { v = n[k]; best = +k; }
    return best;
  }
  const median = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString();
  function canvas(id) {
    const c = document.getElementById(id); if (!c) return null;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    return {g, w, h};
  }
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  function res(html) { $('#calres').innerHTML = html; }
  function verdict(kind, title, text) {
    return `<div class="cverdict ${kind}"><b>${title}</b><span>${text}</span></div>`;
  }
  const kv = (k, v, cls = '') => `<div class="ckv ${cls}"><span>${k}</span><b>${v}</b></div>`;

  /* ---------------- engine ---------------- */
  function call(name, ...args) {
    const T = TOOLS[tool];
    if (typeof T[name] !== 'function') return;
    try { T[name](...args); } catch (e) { console.error('Calibration', name, e); }
  }
  async function start(seconds) {
    if (running) return;
    running = true; ev = []; since = 0; startAt = performance.now();
    call('reset');
    await api.calib_start();
    setBtn(); poll();
    if (seconds) {
      const tick = () => {
        if (!running) return;
        const left = Math.max(0, seconds - (performance.now() - startAt) / 1000);
        const t = $('#caltimer'); if (t) t.textContent = left.toFixed(1) + ' s';
        if (left <= 0) stop(); else autoT = setTimeout(tick, 100);
      };
      tick();
    }
  }
  async function stop() {
    if (!running) return;
    running = false; clearTimeout(pollT); clearTimeout(autoT);
    await poll(true);
    await api.calib_stop();
    const t = $('#caltimer'); if (t) t.textContent = 'Done';
    setBtn();
    call('done');
  }
  async function poll(final) {
    const r = await api.calib_read(since);
    if (r && r.length) { since += r.length; for (const e of r) ev.push(e); }
    call('live', r || []);
    if (running && !final) pollT = setTimeout(poll, 60);
  }
  function setBtn() {
    const b = $('#calgo'); if (!b) return;
    b.textContent = running ? 'Stop' : (TOOLS[tool].btn || 'Start test');
    b.classList.toggle('primary', !running);
    $('#calstage').classList.toggle('calrun', running);
  }

  /* ---------------- 1. DPI accuracy ---------------- */
  Object.assign(TOOLS.dpi, {
    btn: 'Start measuring',
    html: () => `
      <p class="hint">Put a card or ruler on your desk. Line the <b>front edge of the mouse</b> up with one end, <b>hold the left button</b>, slide the mouse straight to the other end and let go. Do it 3 times. Windows pointer speed doesn't affect this.</p>
      <div class="crow"><span class="clab">Reference</span><select class="num cselect" id="dref">${REFS.map(([v, n]) => `<option value="${v}" ${v === (st.ref || 'card') ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input class="num" id="dmm" type="number" min="20" max="1000" step="0.1" placeholder="mm" value="${st.mm || ''}" style="display:${(st.ref || 'card') === 'custom' ? '' : 'none'}"></div>
      <div class="cdpi"><div class="cbig" id="dlive">–</div><div class="cunit">counts this slide</div></div>
      <div class="cruns" id="druns"></div>`,
    bind() {
      $('#dref').onchange = e => { st.ref = e.target.value; $('#dmm').style.display = st.ref === 'custom' ? '' : 'none'; this.done(); };
      $('#dmm').oninput = e => { st.mm = +e.target.value; this.done(); };
    },
    mm() { const r = REFS.find(x => x[0] === (st.ref || 'card')); return r[2] || st.mm || 0; },
    reset() { st.runs = []; st.cur = null; },
    live(batch) {
      const dev = mainDev(ev);
      for (const e of batch) {
        if (e[4] & 0x1) st.cur = {dx: 0, dy: 0};
        if (st.cur && (dev == null || e[1] === dev || !(e[2] || e[3]))) { st.cur.dx += e[2]; st.cur.dy += e[3]; }
        if ((e[4] & 0x2) && st.cur) {
          const c = Math.hypot(st.cur.dx, st.cur.dy);
          if (c > 40) st.runs.push(c);
          st.cur = null; this.done(); if (st.runs.length >= 3) stop();
        }
      }
      $('#dlive').textContent = st.cur ? Math.round(Math.hypot(st.cur.dx, st.cur.dy)).toLocaleString() : (st.runs.length ? 'Next slide' : 'Hold left button');
    },
    done() {
      const runs = st.runs || [], mm = this.mm(), set = setDpi();
      $('#druns').innerHTML = runs.map((c, i) => `<div class="crun"><span>Slide ${i + 1}</span><b>${Math.round(c / (mm / 25.4)).toLocaleString()} DPI</b></div>`).join('');
      if (!runs.length || !mm) { res(`<p class="hint">Set on the mouse now: <b>${set.x} DPI</b> (stage ${set.stage + 1}).</p><p class="hint">Results appear after your first slide.</p>`); return; }
      const real = runs.reduce((a, b) => a + b, 0) / runs.length / (mm / 25.4);
      const dev = (real - set.x) / set.x * 100, spread = runs.length > 1 ? (Math.max(...runs) - Math.min(...runs)) / Math.min(...runs) * 100 : 0;
      measured = {factor: real / set.x, real, set: set.x};
      const ok = Math.abs(dev) < 3;
      res(kv('Set on mouse', set.x.toLocaleString() + ' DPI') + kv('Measured', Math.round(real).toLocaleString() + ' DPI', 'hi')
        + kv('Difference', (dev > 0 ? '+' : '') + fmt(dev) + '%') + kv('Slides', runs.length + (runs.length > 1 ? ` (±${fmt(spread / 2)}%)` : ''))
        + (spread > 6 ? verdict('warn', 'Slides disagree', 'Your slides differ by more than 6%. Keep the mouse straight and stop exactly at the end, then measure again.')
          : ok ? verdict('ok', 'Accurate', 'Your sensor is within 3% of the set DPI. No correction needed.')
          : verdict('warn', `Sensor runs ${dev > 0 ? 'fast' : 'slow'}`, `Your mouse moves ${fmt(Math.abs(dev))}% ${dev > 0 ? 'more' : 'less'} than the DPI you chose. Correct your stages so the numbers mean what they say.`))
        + (!ok && spread <= 6 ? `<button class="btn primary cfull" id="dfix">Correct all DPI stages</button><p class="cnote">Scales every stage by ${fmt(1 / measured.factor, 3)}×, rounded to the mouse's 100 DPI steps. Then press Apply.</p>` : ''));
      const b = $('#dfix'); if (b) b.onclick = () => {
        const f = 1 / measured.factor, lo = S.dpi_min || 100, hi = S.dpi_max || 8000, q = v => Math.max(lo, Math.min(hi, Math.round(v * f / 100) * 100));
        draft.dpi.stages.forEach(s => { s.x = q(s.x); s.y = q(s.y); });
        setDirty(); if (typeof renderStages === 'function') renderStages();
        toast('DPI stages corrected. Press Apply to mouse to save them.', 'info', 5000);
      };
    },
  });

  /* ---------------- 2. Surface tracking ---------------- */
  Object.assign(TOOLS.surf, {
    btn: 'Start 8-second test',
    secs: 8,
    html: () => `
      <p class="hint">Press start, then <b>swipe the mouse left and right across your pad</b> for 8 seconds. Mix normal swipes with a few as fast as you can. The test looks for skipped, jumpy or reversed sensor reports.</p>
      <div class="crow"><span class="clab">Time left</span><b id="caltimer" class="ctimer">8.0 s</b></div>
      <canvas id="scv" class="ccanvas"></canvas>
      <div class="clegend"><span><i style="background:var(--accent2)"></i>Speed</span><span><i style="background:var(--bad)"></i>Tracking error</span></div>`,
    reset() { st.sres = null; },
    analyse() {
      const dev = mainDev(ev), dpi = setDpi().x, exp = 1000 / pollHz();
      const m = ev.filter(e => e[1] === dev && (e[2] || e[3]));
      if (m.length < 300) return {few: true, n: m.length};
      const mag = m.map(e => Math.hypot(e[2], e[3]));
      let drops = 0, spikes = 0, revs = 0; const errs = [], sErrs = [];   // all errors / jumps and reversals only
      const t0 = m[0][0], bucket = 25;   // speed in m/s per 25 ms bucket
      const speed = new Array(Math.floor((m[m.length - 1][0] - t0) / bucket) + 1).fill(0);
      for (let i = 0; i < m.length; i++) {
        const b = Math.floor((m[i][0] - t0) / bucket); speed[b] = (speed[b] || 0) + mag[i];
      }
      const ms = speed.map(c => c / dpi * 0.0254 / (bucket / 1000));
      const sorted = [...ms].sort((a, b) => a - b), typ = sorted[Math.floor(sorted.length * 0.95)] || 0;
      const around = (t, k = 3) => { const b = Math.floor((t - t0) / bucket); let v = 0; for (let j = b - k; j <= b + k; j++) if (j >= 0 && j < ms.length) v = Math.max(v, ms[j]); return v; };
      const fastAt = t => around(t) > Math.max(0.08, typ * 0.3);       // mouse clearly moving around this moment
      const speedAt = t => { const b = Math.floor((t - t0) / bucket); return Math.min(ms[b - 2] ?? 0, ms[b + 2] ?? 0); };  // ignores the error's own bucket
      for (let i = 5; i < m.length - 5; i++) {
        const gap = m[i][0] - m[i - 1][0];
        if (gap > Math.max(exp * 4, 10) && gap < 250 && fastAt(m[i - 1][0]) && fastAt(m[i][0])) { drops++; errs.push(m[i][0]); continue; }
        const nb = mag.slice(i - 5, i).concat(mag.slice(i + 1, i + 6)), med = median(nb);
        if (mag[i] > 20 && mag[i] > med * 5) { spikes++; errs.push(m[i][0]); sErrs.push(m[i][0]); continue; }
        const px = m[i - 1][2] + m[i - 2][2] + m[i + 1][2] + m[i + 2][2], py = m[i - 1][3] + m[i - 2][3] + m[i + 1][3] + m[i + 2][3];
        if (Math.hypot(px, py) > 40 && mag[i] > 4 && (m[i][2] * px + m[i][3] * py) < -0.5 * mag[i] * Math.hypot(px, py)) { revs++; errs.push(m[i][0]); sErrs.push(m[i][0]); }
      }
      const rate = (drops + 2 * spikes + 2 * revs) / m.length * 1000;
      const score = Math.round(100 * Math.exp(-rate / 15));
      const peak = typ;                     // 95th percentile: one glitchy bucket can't inflate it
      const errSpeeds = sErrs.map(speedAt);
      const onlyFast = errSpeeds.length > 0 && Math.min(...errSpeeds) > peak * 0.7;
      return {n: m.length, drops, spikes, revs, score, peak, ms, errs, t0, bucket, onlyFast};
    },
    live() {
      const r = this.analyse(); this.draw(r);
      if (!r.few) $('#calres').innerHTML = kv('Reports analysed', r.n.toLocaleString()) + kv('Top speed so far', fmt(r.peak, 2) + ' m/s');
    },
    draw(r) {
      const c = canvas('scv'); if (!c) return; const {g, w, h} = c;
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, h * i / 4); g.lineTo(w, h * i / 4); g.stroke(); }
      if (!r || r.few || !r.ms) return;
      const top = Math.max(1, r.peak * 1.15), n = Math.max(r.ms.length, (8000 / r.bucket));
      g.beginPath(); r.ms.forEach((v, i) => { const x = i / n * w, y = h - (v || 0) / top * (h - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.strokeStyle = css('--accent2'); g.lineWidth = 2; g.stroke();
      g.fillStyle = css('--bad');
      for (const t of r.errs) { const x = (t - r.t0) / r.bucket / n * w; g.fillRect(x - 1, 4, 2, h - 8); }
    },
    done() {
      const r = this.analyse(); st.sres = r; this.draw(r);
      if (r.few) { res(verdict('warn', 'Not enough movement', 'Keep swiping for the whole 8 seconds, then run the test again.')); return; }
      const grade = r.score >= 90 ? ['ok', 'Excellent'] : r.score >= 75 ? ['ok', 'Good'] : r.score >= 50 ? ['warn', 'Fair'] : ['bad', 'Poor'];
      const tips = [];
      if (r.drops > 2) tips.push('<b>Skipped reports</b> usually mean wireless interference. Move the receiver closer to the mouse (a USB extension cable helps), away from USB 3 ports and Wi-Fi routers.');
      if (r.spikes + r.revs > 2 && r.onlyFast) tips.push(`Errors only happened at your fastest swipes (about ${fmt(r.peak, 1)} m/s), so you're reaching the sensor's speed limit rather than a surface problem. Lowering DPI won't change this, but a smoother pad helps you swipe less hard.`);
      else if (r.spikes + r.revs > 2) tips.push('<b>Jumps and reversals</b> at normal speed point to the surface. Glossy, glass, reflective or busy-patterned surfaces confuse sensors. Clean the pad and the sensor window, or try a plain cloth pad.');
      if (!tips.length) tips.push('Your surface and connection track cleanly. Nothing to change.');
      res(`<div class="cscore ${grade[0]}"><b>${r.score}</b><span>${grade[1]}</span></div>`
        + kv('Skipped reports', r.drops) + kv('Jumps', r.spikes) + kv('Reversals', r.revs)
        + kv('Top speed', fmt(r.peak, 2) + ' m/s') + kv('Reports analysed', r.n.toLocaleString())
        + `<div class="ctips">${tips.map(t => `<p>${t}</p>`).join('')}</div>`);
    },
  });

  /* ---------------- 3. Sensitivity matcher ---------------- */
  Object.assign(TOOLS.sens, {
    nostart: true,
    html: () => {
      const set = setDpi(), real = measured ? Math.round(measured.factor * set.x) : null;
      const opt = cur => GAMES.map(([v, n]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${n}</option>`).join('');
      return `
      <p class="hint">See how far you move the mouse for a full 360° turn, and carry the same feel between games.${real ? ` Using your <b>measured ${real} DPI</b> from the DPI accuracy test.` : ' Run <b>DPI accuracy</b> first for the most exact numbers.'}</p>
      <div class="cform">
        <label>Mouse DPI<input class="num" id="sdpi" type="number" min="50" max="20000" value="${st.sdpi || real || set.x}"></label>
        <label>Game<select class="num cselect" id="sga">${opt(st.ga || 'cs2')}</select></label>
        <label id="syawa_l" style="display:${(st.ga || 'cs2') === 'custom' ? '' : 'none'}">Yaw (degrees per count)<input class="num" id="syawa" type="number" step="0.0001" value="${st.yawa || 0.022}"></label>
        <label>In-game sensitivity<input class="num" id="ssa" type="number" step="0.001" min="0" value="${st.sa || 1.5}"></label>
      </div>
      <div class="csep"><span>Convert to</span></div>
      <div class="cform">
        <label>Game<select class="num cselect" id="sgb">${opt(st.gb || 'valorant')}</select></label>
        <label id="syawb_l" style="display:${(st.gb || 'valorant') === 'custom' ? '' : 'none'}">Yaw (degrees per count)<input class="num" id="syawb" type="number" step="0.0001" value="${st.yawb || 0.022}"></label>
        <label>At DPI<input class="num" id="sdpib" type="number" min="50" max="20000" value="${st.sdpib || st.sdpi || real || set.x}"></label>
      </div>`;
    },
    bind() {
      const upd = () => {
        st.sdpi = +$('#sdpi').value; st.ga = $('#sga').value; st.sa = +$('#ssa').value; st.yawa = +$('#syawa').value;
        st.gb = $('#sgb').value; st.yawb = +$('#syawb').value; st.sdpib = +$('#sdpib').value;
        $('#syawa_l').style.display = st.ga === 'custom' ? '' : 'none'; $('#syawb_l').style.display = st.gb === 'custom' ? '' : 'none';
        this.done();
      };
      ['#sdpi', '#ssa', '#syawa', '#syawb', '#sdpib'].forEach(id => $(id).oninput = upd);
      ['#sga', '#sgb'].forEach(id => $(id).onchange = upd);
      upd();
    },
    done() {
      const yaw = (g, y) => g === 'custom' ? y : GAMES.find(x => x[0] === g)[2];
      const ya = yaw(st.ga, st.yawa), yb = yaw(st.gb, st.yawb), dpi = st.sdpi, sens = st.sa, dpib = st.sdpib || dpi;
      if (!(ya > 0 && yb > 0 && dpi > 0 && sens > 0 && dpib > 0)) { res('<p class="hint">Fill in every field to see results.</p>'); return; }
      const cm = 360 / (sens * ya) / dpi * 2.54, sb = sens * ya * dpi / (yb * dpib);
      const feel = cm < 20 ? 'High (fast flicks, less precision)' : cm < 35 ? 'Medium-high' : cm < 50 ? 'Medium (common for tactical shooters)' : 'Low (precise, big arm movements)';
      res(`<div class="cscore ok"><b>${fmt(cm, 1)}</b><span>cm per 360°</span></div>`
        + kv('Inches per 360°', fmt(cm / 2.54, 2)) + kv('eDPI', fmt(dpi * sens, 0)) + kv('Feel', feel)
        + `<div class="cconv"><span>${esc(GAMES.find(x => x[0] === st.gb)[1])}${dpib !== dpi ? ` at ${dpib} DPI` : ''}</span><b>${fmt(sb, sb < 1 ? 4 : 3)}</b></div>`
        + `<p class="cnote">Same cm/360 as your current setup. Values use each game's standard yaw, with default FOV settings for hip-fire.</p>`);
    },
  });

  /* ---------------- 4. Button chatter ---------------- */
  Object.assign(TOOLS.chat, {
    btn: 'Start 20-second test',
    secs: 20,
    html: () => `
      <p class="hint">Press start, then <b>click each mouse button normally</b> for 20 seconds: single clicks, fast double-clicks, whatever you usually do. A worn switch can register one click as two; the test catches that. Buttons remapped to keyboard actions or macros won't appear.</p>
      <div class="crow"><span class="clab">Time left</span><b id="caltimer" class="ctimer">20.0 s</b></div>
      <div class="cbtns" id="cbtns">${BTN.map(([n]) => `<div class="cbtn" data-b="${n}"><b>${n}</b><span class="cbn">0</span><small>presses</small><em></em></div>`).join('')}</div>`,
    bind() {
      const pad = $('#cbtns');      // keep clicks here from doing anything in the window
      ['mousedown', 'mouseup', 'auxclick', 'contextmenu'].forEach(t => pad.addEventListener(t, e => { e.preventDefault(); e.stopPropagation(); }));
    },
    reset() { st.cb = Object.fromEntries(BTN.map(([n]) => [n, {n: 0, chatter: 0, lastUp: -1e9, lastDown: -1e9, minGap: 1e9}])); },
    live(batch) {
      for (const e of batch) for (const [n, d, u] of BTN) {
        const s = st.cb[n];
        if (e[4] & d) {
          const gap = e[0] - s.lastUp;
          if (gap < 30) s.chatter++; else { s.n++; if (s.lastUp > 0) s.minGap = Math.min(s.minGap, e[0] - s.lastDown); }
          s.lastDown = e[0];
          const el = $(`.cbtn[data-b="${n}"]`); if (el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
        }
        if (e[4] & u) s.lastUp = e[0];
      }
      for (const [n] of BTN) {
        const el = $(`.cbtn[data-b="${n}"]`); if (!el) continue; const s = st.cb[n];
        el.querySelector('.cbn').textContent = s.n;
        el.querySelector('em').textContent = s.chatter ? `${s.chatter} chatter` : '';
        el.classList.toggle('bad', s.chatter > 0);
      }
    },
    done() {
      const rows = BTN.map(([n]) => [n, st.cb[n]]).filter(([, s]) => s.n || s.chatter);
      if (!rows.length) { res(verdict('warn', 'No clicks recorded', 'Click the mouse buttons during the test, then run it again.')); return; }
      const bad = rows.filter(([, s]) => s.chatter);
      res(rows.map(([n, s]) => kv(n, s.chatter ? `<span class="cbadtxt">${s.chatter} chatter / ${s.n} presses</span>` : `${s.n} presses, clean`)).join('')
        + (bad.length ? verdict('bad', 'Chatter found', `${bad.map(([n]) => n).join(' and ')} registered extra clicks less than 30 ms after letting go. That's a worn or dirty switch. Blowing compressed air into the button gap can help; otherwise the switch needs replacing (or use the mouse's warranty).`)
          : verdict('ok', 'No chatter', 'Every press registered exactly once. Your switches are healthy.')));
    },
  });

  /* ---------------- 5. Scroll wheel ---------------- */
  Object.assign(TOOLS.wheel, {
    btn: 'Start 15-second test',
    secs: 15,
    html: () => `
      <p class="hint">Press start, then <b>scroll the top wheel down steadily</b>, then up, then <b>roll the side wheel</b> both ways. Include some fast spins. The test finds notches that skip or briefly register in the wrong direction, a sign of a dirty or worn wheel encoder.</p>
      <div class="crow"><span class="clab">Time left</span><b id="caltimer" class="ctimer">15.0 s</b></div>
      <div class="cwheels"><div class="cwh"><b>Top wheel</b><canvas id="wv" class="cstrip"></canvas><span id="wvn">0 notches</span></div>
        <div class="cwh"><b>Side wheel</b><canvas id="wh" class="cstrip"></canvas><span id="whn">0 notches</span></div></div>`,
    bind() { $('.cwheels').addEventListener('wheel', e => e.preventDefault(), {passive: false}); },
    reset() { st.w = {v: [], h: []}; st.wone = false; },
    glitches(list) {   // a single notch against the direction of both neighbours, all within 120 ms
      const bad = new Set();
      for (let i = 1; i < list.length - 1; i++) {
        const [t0, a] = list[i - 1], [t1, b] = list[i], [t2, c] = list[i + 1];
        if (Math.sign(a) === Math.sign(c) && Math.sign(b) !== Math.sign(a) && t1 - t0 < 120 && t2 - t1 < 120) bad.add(i);
      }
      return bad;
    },
    live(batch) {
      for (const e of batch) {
        if (e[4] & WHEEL && e[5]) st.w.v.push([e[0], e[5]]);
        if (e[4] & HWHEEL && e[5]) st.w.h.push([e[0], e[5]]);
      }
      for (const [k, id] of [['v', 'wv'], ['h', 'wh']]) {
        const list = st.w[k], bad = this.glitches(list), c = canvas(id); if (!c) continue;
        const {g, w, h} = c, show = list.slice(-120), off = list.length - show.length;
        show.forEach(([, d], i) => {
          const x = w - (show.length - i) * (w / 120), up = d > 0;
          g.fillStyle = bad.has(i + off) ? css('--bad') : (up ? css('--accent') : css('--accent2'));
          g.fillRect(x, up ? 4 : h / 2 + 2, Math.max(2, w / 120 - 1), h / 2 - 6);
        });
        $('#' + id + 'n').textContent = `${list.length} notches${bad.size ? ` · ${bad.size} glitch${bad.size > 1 ? 'es' : ''}` : ''}`;
      }
    },
    done() {
      const out = [], verdicts = [];
      for (const [k, name] of [['v', 'Top wheel'], ['h', 'Side wheel']]) {
        const list = st.w[k]; if (!list.length) { out.push(kv(name, 'not used')); continue; }
        const bad = this.glitches(list).size, down = list.filter(x => x[1] < 0).length;
        let peak = 0; for (let i = 0, j = 0; i < list.length; i++) { while (list[i][0] - list[j][0] > 1000) j++; peak = Math.max(peak, i - j + 1); }
        out.push(kv(name, `${list.length} notches (${list.length - down} ${k === 'v' ? 'up' : 'right'}, ${down} ${k === 'v' ? 'down' : 'left'})`));
        out.push(kv('Glitches', bad ? `<span class="cbadtxt">${bad}</span>` : '0')); out.push(kv('Fastest', peak + ' notches/s'));
        if (bad > 1) verdicts.push(name); else if (bad === 1) st.wone = true;
      }
      if (!st.w.v.length && !st.w.h.length) { res(verdict('warn', 'No scrolling recorded', 'Scroll during the test, then run it again.')); return; }
      res(out.join('') + (verdicts.length
        ? verdict('bad', 'Skipping detected', `The ${verdicts.join(' and ').toLowerCase()} sometimes scrolled the wrong way for a notch. Spin the wheel quickly in both directions for a minute and blow compressed air around it; dust in the encoder is the usual cause.`)
        : st.wone ? verdict('ok', 'Wheels are fine', 'One stray notch is normal (it can happen when you change direction quickly). Run the test again if you want to be sure.')
        : verdict('ok', 'Wheels are clean', 'Every notch went the way you scrolled.')));
    },
  });

  /* ---------------- 6. Straight lines ---------------- */
  Object.assign(TOOLS.line, {
    btn: 'Start drawing',
    html: () => `
      <p class="hint">Press start. Then <b>hold the left button and swipe in one smooth, straight line</b>, as if underlining a word. Do 5 swipes in the direction below. You'll see how much your swipes tilt and wobble, and whether angle snapping would help.</p>
      <div class="crow"><span class="clab">Direction</span><div class="cseg" id="ldir"><button data-d="h" class="${(st.ldir || 'h') === 'h' ? 'on' : ''}">Left → right</button><button data-d="v" class="${st.ldir === 'v' ? 'on' : ''}">Top → bottom</button></div></div>
      <canvas id="lcv" class="ccanvas tall"></canvas>
      <div class="clegend"><span><i style="background:rgba(255,255,255,.4)"></i>Perfectly straight (faint lines: ±3°)</span><span><i style="background:var(--accent)"></i>Your swipes</span></div>`,
    bind() {
      $('#ldir').querySelectorAll('button').forEach(b => b.onclick = () => { st.ldir = b.dataset.d; render(); });
      $('#lcv').addEventListener('mousedown', e => e.preventDefault());
      this.draw();
    },
    reset() { st.strokes = []; st.cur = null; },
    live(batch) {
      const dev = mainDev(ev);
      for (const e of batch) {
        if (e[4] & 0x1) st.cur = [[0, 0]];
        if (st.cur && (e[2] || e[3]) && (dev == null || e[1] === dev)) { const p = st.cur[st.cur.length - 1]; st.cur.push([p[0] + e[2], p[1] + e[3]]); }
        if ((e[4] & 0x2) && st.cur) {
          const end = st.cur[st.cur.length - 1];
          if (Math.hypot(end[0], end[1]) > 150) st.strokes.push(st.cur);
          st.cur = null; if (st.strokes.length >= 5) stop(); else this.done(true);
        }
      }
      this.draw();
    },
    stats(s) {
      const v = st.ldir === 'v', [ex, ey] = s[s.length - 1], len = Math.hypot(ex, ey);
      // angle of the chord against the target direction; positive = upward drift (h) or rightward (v)
      const ang = v ? Math.atan2(ex, ey) * 180 / Math.PI : Math.atan2(-ey, ex) * 180 / Math.PI;
      let dev = 0; for (const [x, y] of s) dev = Math.max(dev, Math.abs(x * ey - y * ex) / len);
      return {ang, wob: dev / len * 100, back: v ? ey < 0 : ex < 0};
    },
    draw() {
      const c = canvas('lcv'); if (!c) return; const {g, w, h} = c, v = st.ldir === 'v';
      const all = (st.strokes || []).concat(st.cur ? [st.cur] : []);
      // every swipe starts from the same point, so tilt and consistency show at a glance
      const ox = v ? w / 2 : 20, oy = v ? 16 : h / 2;
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.setLineDash([4, 6]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(v ? ox : w - 20, v ? h - 16 : oy); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.05)';
      for (const d of [-3, 3]) { const r = d * Math.PI / 180, L = v ? h - 32 : w - 40; g.beginPath(); g.moveTo(ox, oy); g.lineTo(v ? ox + Math.sin(r) * L : ox + L, v ? oy + L : oy - Math.sin(r) * L); g.stroke(); }
      g.setLineDash([]);
      const maxLen = Math.max(1, ...all.map(s => { const e = s[s.length - 1]; return Math.hypot(e[0], e[1]); }));
      all.forEach((s, i) => {
        const k = (v ? h - 32 : w - 40) / maxLen;
        g.beginPath(); s.forEach(([x, y], j) => { const px = ox + x * k, py = oy + y * k; j ? g.lineTo(px, py) : g.moveTo(px, py); });
        g.globalAlpha = i === all.length - 1 ? 1 : 0.55;
        g.strokeStyle = i === all.length - 1 && st.cur ? css('--accent2') : css('--accent'); g.lineWidth = 2.5; g.lineCap = 'round'; g.stroke();
        g.globalAlpha = 1;
      });
      if (!all.length) { g.fillStyle = css('--muted'); g.font = '13px Segoe UI'; g.textAlign = 'center'; g.fillText(running ? 'Hold the left button and swipe' : 'Press Start drawing', w / 2, h / 2 + 4); }
    },
    done(partial) {
      const S2 = (st.strokes || []).map(s => this.stats(s));
      if (!S2.length) { res(partial ? '' : verdict('warn', 'No swipes recorded', 'Hold the left button while you swipe, then let go.')); return; }
      if (S2.some(s => s.back)) { res(verdict('warn', 'Wrong direction', `Swipe ${st.ldir === 'v' ? 'from top to bottom' : 'from left to right'}, then run the test again.`)); return; }
      const avg = S2.reduce((a, s) => a + s.ang, 0) / S2.length, sd = Math.sqrt(S2.reduce((a, s) => a + (s.ang - avg) ** 2, 0) / S2.length);
      const wob = S2.reduce((a, s) => a + s.wob, 0) / S2.length, v = st.ldir === 'v';
      const dirTxt = v ? (avg > 0 ? 'to the right' : 'to the left') : (avg > 0 ? 'upward' : 'downward');
      const snap = !!(onMouse().sensor || {}).angle_snap;
      const tips = [];
      if (Math.abs(avg) > 3 && sd < Math.abs(avg)) tips.push(`Your swipes consistently drift <b>${fmt(Math.abs(avg))}° ${dirTxt}</b>. That's your hand pivoting at the wrist, not the sensor. Rotating your mouse pad slightly, or moving from the elbow, straightens it. Many players just get used to it.`);
      else tips.push('Your swipes are well aligned. No consistent tilt.');
      if (wob > 3) tips.push(`Your lines wobble about ${fmt(wob)}%. <b>Angle snapping</b> (Performance → Sensor) straightens near-straight lines: great for drawing and design, but leave it off for gaming, where it fights small corrections.`);
      if (snap) tips.push('Angle snapping is currently <b>on</b>, so these lines are already being straightened by the mouse.');
      if (partial) { res(kv('Swipes', `${S2.length} of 5`) + kv('Average tilt', fmt(avg) + '°')); return; }
      res(kv('Swipes', S2.length) + kv('Average tilt', (avg > 0 ? '+' : '') + fmt(avg) + '°', 'hi') + kv('Consistency', '±' + fmt(sd) + '°') + kv('Wobble', fmt(wob) + '%')
        + `<div class="ctips">${tips.map(t => `<p>${t}</p>`).join('')}</div>`);
    },
  });

  /* ---------------- page ---------------- */
  function render() {
    const T = TOOLS[tool];
    $$('#caltabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tool));
    $('#caltitle').textContent = T.name;
    $('#calbody').innerHTML = T.html();
    $('#calgo').style.display = T.nostart ? 'none' : '';
    setBtn();
    res('<p class="hint">Results appear here when you run the test.</p>');
    if (T.bind) T.bind();
    if (T.done && (T.nostart || tool === 'dpi')) T.done();
  }
  function mount() {
    $('#caltabs').innerHTML = Object.entries(TOOLS).map(([k, t]) => `<button data-t="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${t.ic}</svg><span><b>${t.name}</b><small>${t.sub}</small></span></button>`).join('');
    $$('#caltabs button').forEach(b => b.onclick = async () => { if (running) await stop(); tool = b.dataset.t; render(); });
    $('#calgo').onclick = () => running ? stop() : start(TOOLS[tool].secs);
    render();
  }
  return {
    show() { if (!$('#caltabs').children.length) mount(); else if (!running) render(); },
    hide() { if (running) stop(); },
  };
})();
