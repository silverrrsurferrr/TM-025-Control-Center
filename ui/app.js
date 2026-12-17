'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let api = null, S = null, draft = null, saved = '', selStage = 0, selBtn = null, testing = false;
const hist = [];
const PAGES = {
  perf: ['Performance', 'Polling rate, DPI and tracking'],
  cust: ['Customize', 'Choose what each button does'],
  mac: ['Macros', 'Record and edit keystroke and click sequences'],
  ptr: ['Pointer & Scroll', 'Windows cursor and scrolling behaviour'],
  cal: ['Calibration', 'Measure and tune your sensor, surface, buttons and aim'],
  prof: ['Profiles', 'Save setups and switch per app'],
  pair: ['Pairing', 'Connect the mouse to its 2.4 GHz receiver'],
  test: ['Polling Test', 'Measure what the mouse really sends'],
  diag: ['Device Info', 'Receiver, sensor and battery details'],
  set: ['Settings', 'Background, startup and notifications'],
};

/* ------------------------------------------------------------- utils */
function toast(msg, kind = 'ok', ms = 3800) {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = `<span class="ti">${kind === 'ok' ? '✓' : kind === 'err' ? '⚠' : 'ℹ'}</span><span>${msg}</span>`;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = 0; setTimeout(() => t.remove(), 300); }, ms);
}
const clone = o => JSON.parse(JSON.stringify(o));
function setDirty() {
  const d = JSON.stringify(draft) !== saved;
  $('#dirty').classList.toggle('show', d);
  $('.applywrap') && $('.applywrap').classList.toggle('dirty-on', d);
  if (draft) api.save_profile(draft);   // autosave locally; Apply sends to mouse
}
function fillRange(el) {
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--p', p + '%');
}
function nearestIdx(list, v) {
  let b = 0;
  list.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(list[b] - v)) b = i; });
  return b;
}

/* ------------------------------------------------------------- segmented control */
function seg(el, items, value, onPick) {
  el.querySelectorAll('button').forEach(b => b.remove());
  items.forEach(it => {
    const b = document.createElement('button');
    b.innerHTML = it.label + (it.sub ? `<small>${it.sub}</small>` : '');
    b.disabled = !!it.disabled;
    if (it.title) b.title = it.title;
    b.onclick = () => { onPick(it.value); };
    b.dataset.v = it.value;
    el.appendChild(b);
  });
  segMark(el, value);
}
function segMark(el, value) {
  const th = el.querySelector('.thumb');
  let on = null;
  el.querySelectorAll('button').forEach(b => { const m = String(b.dataset.v) === String(value); b.classList.toggle('on', m); if (m) on = b; });
  if (on) { th.style.left = on.offsetLeft + 'px'; th.style.width = on.offsetWidth + 'px'; th.style.opacity = 1; }
  else th.style.opacity = 0;
}

/* ------------------------------------------------------------- nav */
function go(page) {
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + page));
  $('#ptitle').textContent = PAGES[page][0];
  $('#pdesc').textContent = PAGES[page][1];
  for (const el of [$('#ptitle'), $('#pdesc')]) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
  if (page === 'perf') requestAnimationFrame(() => { segMark($('#rateseg'), draft.polling_hz); });
  if (page === 'ptr') loadOs();
  if (page === 'mac' && window.Macros) Macros.render();
  if (page === 'set' && window.Macros) Macros.renderSettings();
  if (page !== 'test' && testing) toggleTest();
  if (window.Calib) { if (page === 'cal') Calib.show(); else Calib.hide(); }
  if (window.Pair) { if (page === 'pair') Pair.show(); else Pair.hide(); }
}

/* ------------------------------------------------------------- header / device */
function renderDevice() {
  const st = S.status;
  const dot = $('#cdot');
  if (S.online) { dot.className = 'dot on'; $('#ctext').textContent = 'Connected'; }
  else if (S.receiver) { dot.className = 'dot warn'; $('#ctext').textContent = 'Mouse asleep'; }
  else { dot.className = 'dot bad'; $('#ctext').textContent = 'No receiver'; }
  const pill = dot.parentElement;                      // not connecting? one click to the pairing tool
  pill.classList.toggle('link', !S.online);
  pill.title = S.online ? '' : 'Mouse not connecting? Open the pairing tool';
  pill.onclick = S.online ? null : () => go('pair');
  $('#devsub').textContent = S.receiver ? `${S.sensor} sensor · 2.4 GHz` : 'Plug in the USB receiver';
  if (st && st.battery != null) {
    $('#battpill').style.display = '';
    $('#battbar').style.width = Math.max(4, Math.min(100, st.battery)) + '%';
    $('#battbar').style.background = st.battery < 20 ? 'var(--bad)' : st.battery < 40 ? 'var(--warn)' : 'var(--accent)';
    $('#batttext').textContent = st.charging ? `${st.battery}% · charging` : st.full ? 'Full' : `${st.battery}%`;
  }
  const b = $('#banner');
  if (!S.receiver) { b.innerHTML = '⚠ Receiver not found. Plug in the TM-025 USB receiver; it will be detected automatically.'; b.classList.add('show'); }
  else if (S.pending) { b.innerHTML = '⏳ Waiting for the mouse to wake up. Move it or click and your settings will be sent automatically.'; b.classList.add('show'); }
  else b.classList.remove('show');
  // live status
  const kv = [];
  if (st) {
    kv.push(['Polling rate', st.polling_hz ? st.polling_hz + ' Hz' : '–']);
    kv.push(['Max supported', st.max_polling_hz ? st.max_polling_hz + ' Hz' : '–']);
    kv.push(['Active DPI stage', st.dpi_stage != null ? 'Stage ' + (st.dpi_stage + 1) : '–']);
    kv.push(['Battery', st.battery != null ? st.battery + '%' + (st.charging ? ' (charging)' : '') : '–']);
    kv.push(['Sensor', st.sensor]);
  } else kv.push(['Status', 'Waiting for the mouse… move it to wake it up.']);
  $('#livekv').innerHTML = kv.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join('');
  $('#rset').textContent = st && st.polling_hz ? st.polling_hz : '–';
  // diag
  $('#diagkv').innerHTML = [
    ['Receiver', S.receiver ? `Connected (${S.receiver_pid})` : 'Not found'],
    ['Mouse', S.online ? 'Online' : 'Not responding'],
    ['Sensor', S.sensor],
    ['DPI range', `${S.dpi_min} – ${S.dpi_max}`],
    ['Polling rate', st && st.polling_hz ? st.polling_hz + ' Hz' : '–'],
    ['Max polling rate', st && st.max_polling_hz ? st.max_polling_hz + ' Hz' : '–'],
    ['Battery', st && st.battery != null ? st.battery + '%' : '–'],
    ['Last status', st ? st.age + ' s ago' : '–'],
  ].map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join('');
  $('#diaglog').innerHTML = (S.log || []).slice().reverse().map(l =>
    `<div class="logline">${new Date(l.t * 1000).toLocaleTimeString()}  ${l.text}</div>`).join('') || '<div class="empty">Nothing yet.</div>';
}

/* ------------------------------------------------------------- profiles menu */
function renderProfMenu() {
  $('#profname').textContent = S.active;
  const m = $('#profmenu');
  m.innerHTML = S.profiles.map(p => `<button data-p="${p}" class="${p === S.active ? 'cur' : ''}">${p === S.active ? '●' : '○'} ${p}</button>`).join('') +
    '<hr><button data-act="new">＋ New profile…</button><button data-act="manage">Manage profiles</button>';
  m.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { m.classList.remove('open'); await switchProfile(b.dataset.p); });
  m.querySelector('[data-act=new]').onclick = () => { m.classList.remove('open'); newProfile(); };
  m.querySelector('[data-act=manage]').onclick = () => { m.classList.remove('open'); go('prof'); };
}
async function switchProfile(name) {
  S = await api.select_profile(name);
  loadDraft(S.profile);
  renderAll();
  toast(`Loaded “${name}”. Press Apply to send it to the mouse.`, 'info');
}
async function newProfile() {
  const name = prompt('Name for the new profile (copies current settings):');
  if (!name) return;
  const r = await api.new_profile(name, true);
  if (r.error) return toast(r.error, 'err');
  S = r; loadDraft(S.profile); renderAll(); toast(`Created “${name}”.`);
}

function renderProfiles() {
  const pl = $('#plist');
  pl.innerHTML = '';
  S.profiles.forEach(name => {
    const isAct = name === S.active;
    const p = isAct ? draft : null;
    const c = document.createElement('div');
    c.className = 'pcard' + (isAct ? ' act' : '');
    const sm = (S.summaries || {})[name] || {};
    const meta = p ? `${p.polling_hz} Hz · ${p.dpi.stages[p.dpi.current].x} DPI`
                   : (sm.polling_hz ? `${sm.polling_hz} Hz · ${sm.dpi} DPI` : '');
    const apps = p ? (p.apps || []) : (sm.apps || []);
    c.innerHTML = `<h4>${name} ${isAct ? '<span class="badge">ACTIVE</span>' : ''}${S.default_profile === name ? '<span class="badge" style="background:#2b3038;color:var(--fg2)">DEFAULT</span>' : ''}</h4>
      <div class="meta">${meta}</div>
      <div class="apps">${apps.map(a => `<span class="app-chip">${a}${isAct ? `<button data-rm="${a}" title="Unlink">×</button>` : ''}</span>`).join('')}${isAct ? '<button class="chip" data-addapp>＋ Link app</button>' : (apps.length ? '' : '<span class="noapps">No linked apps · click to load</span>')}</div>
      <div class="acts">
        <button class="btn sm" data-a="rename">Rename</button>
        <button class="btn sm" data-a="dup">Duplicate</button>
        <button class="btn sm danger" data-a="del">Delete</button>
      </div>`;
    c.onclick = e => { if (!e.target.closest('button') && !isAct) switchProfile(name); };
    c.querySelector('[data-a=rename]').onclick = async () => {
      const n = prompt('New name:', name); if (!n || n === name) return;
      const r = await api.rename_profile(name, n); if (r.error) return toast(r.error, 'err');
      S = r; loadDraft(S.profile); renderAll();
    };
    c.querySelector('[data-a=dup]').onclick = async () => {
      if (!isAct) S = await api.select_profile(name);
      const r = await api.new_profile(name + ' copy', true); if (r.error) return toast(r.error, 'err');
      S = r; loadDraft(S.profile); renderAll();
    };
    c.querySelector('[data-a=del]').onclick = async () => {
      if (!confirm(`Delete profile “${name}”?`)) return;
      const r = await api.delete_profile(name); if (r.error) return toast(r.error, 'err');
      S = r; loadDraft(S.profile); renderAll();
    };
    if (isAct) {
      c.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { draft.apps = draft.apps.filter(a => a !== b.dataset.rm); setDirty(); renderProfiles(); });
      c.querySelector('[data-addapp]').onclick = async () => {
        const exe = await api.pick_exe(); if (!exe) return;
        draft.apps = [...new Set([...(draft.apps || []), exe])]; setDirty(); renderProfiles();
        toast(`Linked ${exe} to “${name}”.`);
      };
    }
    pl.appendChild(c);
  });
  $('#autosw').checked = S.auto_switch;
  $('#defprof').innerHTML = S.profiles.map(p => `<option ${p === S.default_profile ? 'selected' : ''}>${p}</option>`).join('');
}

/* ------------------------------------------------------------- performance */
function renderRate() {
  const max = (S.status && S.status.max_polling_hz) || null;
  const NOTE = {125: 'Max battery', 250: 'Battery saver', 500: 'Balanced', 1000: 'Lowest latency'};
  const items = S.polling_options.map(hz => ({value: hz, label: hz + ' Hz', sub: NOTE[hz] || ''}));
  seg($('#rateseg'), items, draft.polling_hz, v => { draft.polling_hz = v; segMark($('#rateseg'), v); setDirty(); });
  $('#ratetag').textContent = 'REPORTS / SECOND';
}
function renderLod() {   // sensor and sleep (the TM-025 has no lift-off setting)
  const sn = draft.sensor;
  for (const [id, k] of [['#sn_motion', 'motion_sync'], ['#sn_angle', 'angle_snap'], ['#sn_ripple', 'ripple']]) {
    $(id).checked = !!sn[k];
    $(id).onchange = e => { sn[k] = e.target.checked; setDirty(); };
  }
  const [lo, hi] = S.sleep_range, r = $('#sleep_r');
  r.min = lo; r.max = hi; r.step = 1; r.value = draft.sleep_min;
  const show = () => { $('#sleep_v').textContent = draft.sleep_min + (draft.sleep_min === 1 ? ' minute' : ' minutes'); fillRange(r); };
  $('#sleep_ticks').innerHTML = Array.from({length: hi - lo + 1}, (_, i) => `<span>${lo + i}</span>`).join('');
  r.oninput = () => { draft.sleep_min = +r.value; show(); setDirty(); };
  show();
}
function renderStages() {
  const d = draft.dpi;
  $('#stages').innerHTML = d.stages.map((s, i) => `
    <div class="stage ${i === selStage ? 'sel' : ''} ${s.enabled ? '' : 'off'} ${i === d.current ? 'active' : ''}" data-i="${i}" style="--c:${s.color}">
      <div class="lv"><i style="background:${s.color}"></i>STAGE ${i + 1}<span class="cur">ACTIVE</span></div>
      <div class="val">${d.xy_independent ? `${s.x}<small>/${s.y}</small>` : s.x}${d.xy_independent ? '' : '<small>DPI</small>'}</div>
    </div>`).join('');
  $$('#stages .stage').forEach(el => el.onclick = () => { selStage = +el.dataset.i; renderStages(); });
  const s = d.stages[selStage];
  const list = S.dpi_list;
  if (window.FX) FX.count($('#bigdpi'), s.x); else $('#bigdpi').innerHTML = `${s.x}<small>DPI</small>`;
  $('#stageinfo').textContent = `Stage ${selStage + 1}${selStage === d.current ? ' · active' : ''}${s.enabled ? '' : ' · off'}`;
  for (const [ax, rid, nid] of [['x', '#dpix', '#dpixn'], ['y', '#dpiy', '#dpiyn']]) {
    const r = $(rid), n = $(nid);
    r.min = 0; r.max = list.length - 1; r.value = nearestIdx(list, s[ax]); fillRange(r);
    n.value = s[ax]; n.min = list[0]; n.max = list[list.length - 1]; n.step = 50;
  }
  $('#xlab').textContent = d.xy_independent ? 'X' : 'DPI';
  $('#yrow').style.display = d.xy_independent ? '' : 'none';
  $('#xyind').checked = d.xy_independent;
  $('#togglestage').textContent = s.enabled ? 'Turn stage off' : 'Turn stage on';
  $('#setactive').disabled = selStage === d.current;
}
function setStageDpi(ax, v) {
  const list = S.dpi_list;
  v = list[nearestIdx(list, v)];
  const s = draft.dpi.stages[selStage];
  s[ax] = v;
  if (!draft.dpi.xy_independent) s.y = s.x;
  renderStages(); setDirty();
}
const PRESETS = {
  office: [800, 1200, 1600, 2400, 3200],
  fps: [400, 800, 1200, 1600, 3200],
  moba: [1000, 1600, 2400, 3200, 4800],
  design: [600, 1000, 1600, 2400, 4000],
};

/* ------------------------------------------------------------- customize */
function renderCustomize() {
  const stage = $('#mousestage');
  if (!stage.dataset.built) {
    stage.innerHTML = MouseArt.html({hotspots: true, cls: 'big'});
    stage.dataset.built = 1;
    stage.addEventListener('click', e => { const h = e.target.closest('.mhot'); if (h) pickBtn(h.dataset.b); });
  }
  const slots = S.button_slots;
  const editable = id => { const sl = slots.find(x => x.phys === id); return sl && sl.slot != null; };
  stage.querySelectorAll('.mhot').forEach(h => {
    h.classList.toggle('locked', !editable(h.dataset.b));
    h.classList.toggle('sel', selBtn === h.dataset.b);
  });
  stage.querySelectorAll('.mdot').forEach(d => d.classList.toggle('sel', selBtn === d.dataset.dot));
  renderFuncs();
}
const HID = (() => {
  const m = {};
  'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c, i) => m['Key' + c.toUpperCase()] = [0x04 + i, c.toUpperCase()]);
  '1234567890'.split('').forEach((c, i) => m['Digit' + c] = [0x1E + i, c]);
  for (let i = 1; i <= 12; i++) m['F' + i] = [0x39 + i, 'F' + i];
  Object.assign(m, {Enter: [0x28, 'Enter'], Escape: [0x29, 'Esc'], Backspace: [0x2A, 'Backspace'], Tab: [0x2B, 'Tab'],
    Space: [0x2C, 'Space'], Minus: [0x2D, '-'], Equal: [0x2E, '='], BracketLeft: [0x2F, '['], BracketRight: [0x30, ']'],
    Backslash: [0x31, '\\'], Semicolon: [0x33, ';'], Quote: [0x34, "'"], Backquote: [0x35, '`'], Comma: [0x36, ','],
    Period: [0x37, '.'], Slash: [0x38, '/'], PrintScreen: [0x46, 'PrtSc'], Insert: [0x49, 'Insert'], Home: [0x4A, 'Home'],
    PageUp: [0x4B, 'PgUp'], Delete: [0x4C, 'Delete'], End: [0x4D, 'End'], PageDown: [0x4E, 'PgDn'],
    ArrowRight: [0x4F, '→'], ArrowLeft: [0x50, '←'], ArrowDown: [0x51, '↓'], ArrowUp: [0x52, '↑']});
  const byCode = {}; Object.values(m).forEach(([c, n]) => byCode[c] = n);
  return {fromEvent: e => m[e.code], name: c => byCode[c] || ('Key 0x' + c.toString(16))};
})();
const MODN = [[1, 'Ctrl'], [2, 'Shift'], [4, 'Alt'], [8, 'Win']];
function codeLabel(code) {
  const rev = Object.fromEntries(Object.entries(S.button_funcs).map(([k, v]) => [v, k]));
  if (rev[code] !== undefined) return rev[code];
  const t = code >> 16, a = (code >> 8) & 0xFF, b = code & 0xFF;
  if (t === 0x70) return 'Shortcut: ' + [...MODN.filter(([bit]) => a & bit).map(([, n]) => n), HID.name(b)].join('+');
  if (t === 0x30) return `Rapid fire${b ? ' ×' + b : ''}`;
  if (t === 0x50) return `DPI lock ${S.dpi_list[a] || '?'}`;
  return 'Custom';
}
function fnName(id) {
  const sl = S.button_slots.find(x => x.phys === id);
  if (!sl || sl.slot == null) return (sl && sl.fixed) || 'Fixed';
  const act = (draft.actions || {})[sl.slot];
  if (act && window.Macros) return Macros.actionLabel(act);
  return codeLabel(draft.buttons[sl.slot]);
}
function pickBtn(id) {
  const sl = S.button_slots.find(x => x.phys === id);
  if (!sl || sl.slot == null) { toast('This button has a fixed function and can’t be changed.', 'info'); return; }
  selBtn = selBtn === id ? null : id; renderCustomize();
}
function setBtnCode(code) {
  const sl = S.button_slots.find(x => x.phys === selBtn);
  const trial = draft.buttons.slice(); trial[sl.slot] = code;
  const acts = Object.assign({}, draft.actions || {}); delete acts[sl.slot];
  const effective = trial.map((c, i) => acts[i] ? -1 : c);
  if (!effective.includes(S.button_funcs['Left click'])) { toast('At least one button must stay Left click, or you couldn’t click anything.', 'err'); return false; }
  draft.buttons = trial; draft.actions = acts; setDirty(); renderCustomize(); return true;
}
function advancedHtml(cur) {
  const t = cur >> 16, a = (cur >> 8) & 0xFF, b = cur & 0xFF;
  const isC = t === 0x70, isF = t === 0x30 && cur !== S.button_funcs['Triple click'], isL = t === 0x50;
  const mods = isC ? a : 0, key = isC ? b : 0;
  const lockIdx = isL ? a : nearestIdx(S.dpi_list, 400);
  return `<div class="fgroup">Advanced</div>
    <div class="func ${isC ? 'on' : ''}" data-adv="combo"><span class="ic">⌨</span><span>Keyboard shortcut</span>${isC ? '<span class="chk">✓</span>' : ''}</div>
    ${isC ? `<div class="combo"><div class="mods">${MODN.map(([bit, n]) => `<label class="${mods & bit ? 'on' : ''}"><input type="checkbox" data-mod="${bit}" ${mods & bit ? 'checked' : ''}>${n}</label>`).join('')}</div>
      <div class="keybox"><div class="key" tabindex="0" id="keycap">${key ? HID.name(key) : 'Click, then press a key'}</div></div></div>` : ''}
    <div class="func ${isF ? 'on' : ''}" data-adv="fire"><span class="ic">⚡</span><span>Rapid fire</span>${isF ? '<span class="chk">✓</span>' : ''}</div>
    ${isF ? `<div class="combo"><div class="numrow">Delay between clicks (ms)<input class="num" type="number" min="5" max="255" id="fire_i" value="${a}"></div>
      <div class="numrow">Clicks per press (0 = while held)<input class="num" type="number" min="0" max="255" id="fire_n" value="${b}"></div></div>` : ''}
    <div class="func ${isL ? 'on' : ''}" data-adv="lock"><span class="ic">◎</span><span>DPI lock (hold for precision)</span>${isL ? '<span class="chk">✓</span>' : ''}</div>
    ${isL ? `<div class="combo"><div class="numrow">DPI while held<select class="num" id="lock_v">${S.dpi_list.map((d, i) => `<option value="${i}" ${i === lockIdx ? 'selected' : ''}>${d}</option>`).join('')}</select></div></div>` : ''}`;
}
function bindAdvanced(box) {
  const cur = () => { const sl = S.button_slots.find(x => x.phys === selBtn); return draft.buttons[sl.slot]; };
  box.querySelectorAll('[data-adv]').forEach(el => el.onclick = () => {
    const k = el.dataset.adv, c = cur(), t = c >> 16;
    if (k === 'combo' && t !== 0x70) setBtnCode(0x700106);              // Ctrl+C to start
    if (k === 'fire' && (t !== 0x30 || c === S.button_funcs['Triple click'])) setBtnCode(0x303200);
    if (k === 'lock' && t !== 0x50) setBtnCode(0x500000 | (nearestIdx(S.dpi_list, 400) << 8));
  });
  box.querySelectorAll('[data-mod]').forEach(i => i.onchange = () => {
    const c = cur(); let m = (c >> 8) & 0xFF; m = i.checked ? m | +i.dataset.mod : m & ~+i.dataset.mod;
    setBtnCode(0x700000 | (m << 8) | (c & 0xFF));
  });
  const kc = box.querySelector('#keycap');
  if (kc) kc.onkeydown = e => {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    e.preventDefault(); const h = HID.fromEvent(e);
    if (!h) { toast('That key isn’t supported by the mouse.', 'info'); return; }
    const c = cur(); setBtnCode((c & 0xFFFF00) | h[0]);
  };
  const fi = box.querySelector('#fire_i'), fn = box.querySelector('#fire_n');
  if (fi) fi.onchange = fn.onchange = () => {
    const i = Math.max(5, Math.min(255, +fi.value || 50)), n = Math.max(0, Math.min(255, +fn.value || 0));
    setBtnCode(0x300000 | (i << 8) | n);
  };
  const lv = box.querySelector('#lock_v');
  if (lv) lv.onchange = () => setBtnCode(0x500000 | (+lv.value << 8));
}
const FUNC_ICONS = {
  'Left click': 'L', 'Right click': 'R', 'Middle click': 'M', 'Back': '←', 'Forward': '→',
  'DPI cycle': '⟳', 'DPI up': '+', 'DPI down': '−', 'Disabled': '⦸', 'Triple click': '3×',
  'Scroll up': '↑', 'Scroll down': '↓', 'Scroll left': '⇠', 'Scroll right': '⇢',
  'Play / Pause': '⏯', 'Next track': '⏭', 'Previous track': '⏮', 'Stop': '⏹', 'Mute': '🔇',
  'Volume up': '🔊', 'Volume down': '🔉', 'Media player': '♫', 'Mail': '✉', 'Calculator': '#', 'This PC': '🖥',
  'Show desktop': '▭', 'Close window': '✕', 'Minimize': '_', 'Maximize': '□', 'Run dialog': '▶',
  'Copy': 'C', 'Paste': 'V', 'Cut': 'X', 'Select all': 'A', 'Undo': 'Z', 'Save': 'S', 'New': 'N', 'Open': 'O', 'Print': 'P',
};
function renderFuncs() {
  const box = $('#funcs');
  const groups = S.button_groups || {'Mouse': Object.keys(S.button_funcs)};
  box.innerHTML = MouseArt.buttons.map(b => {
    const sl = S.button_slots.find(x => x.phys === b.id);
    const ed = sl && sl.slot != null;
    const open = selBtn === b.id;
    let opts = '';
    if (open) {
      const hasAct = !!(draft.actions || {})[sl.slot];
      const cur = hasAct ? -1 : draft.buttons[sl.slot];
      opts = '<div class="bopts">' + Object.entries(groups).map(([g, names]) =>
        `<div class="fgroup">${g}</div>` + names.map(n =>
          `<div class="func ${S.button_funcs[n] === cur ? 'on' : ''}" data-f="${n}"><span class="ic">${FUNC_ICONS[n] || '•'}</span><span>${n}</span>${S.button_funcs[n] === cur ? '<span class="chk">✓</span>' : ''}</div>`).join('')).join('')
        + advancedHtml(cur) + (window.Macros ? Macros.actionsHtml(sl.slot) : '') + '</div>';
    }
    return `<div class="brow ${open ? 'open' : ''} ${ed ? '' : 'lk'}" data-b="${b.id}">
      <span class="bnum">${b.n}</span>
      <span class="bname">${b.label}</span>
      <span class="bfn">${fnName(b.id)}</span>
      <span class="bchev">${ed ? (open ? '▴' : '▾') : '🔒'}</span>
    </div>${opts}`;
  }).join('');
  box.querySelectorAll('.brow').forEach(r => r.onclick = () => pickBtn(r.dataset.b));
  bindAdvanced(box);
  if (selBtn && window.Macros) { const sl = S.button_slots.find(x => x.phys === selBtn); Macros.bindActions(box, sl.slot); }
  box.querySelectorAll('.func[data-f]').forEach(f => f.onclick = () => setBtnCode(S.button_funcs[f.dataset.f]));
}

/* ------------------------------------------------------------- pointer */
async function loadOs() {
  const o = await api.set_os({});
  const bind = (id, val, fmt) => { const el = $(id); el.value = val; fillRange(el); $(id + '_v').textContent = fmt(val); };
  bind('#os_speed', o.pointer_speed, v => v);
  bind('#os_lines', o.scroll_lines, v => v);
  bind('#os_hs', o.hscroll_chars, v => v);
  bind('#os_dbl', o.double_click_ms, v => v + ' ms');
  $('#os_acc').checked = o.enhance_precision; $('#os_acc_t').textContent = o.enhance_precision ? 'On' : 'Off';
  $('#os_page').checked = o.scroll_page; $('#os_lines').disabled = o.scroll_page;
}
function osBind(id, key, fmt) {
  const el = $(id);
  el.oninput = () => { fillRange(el); $(id + '_v').textContent = fmt(+el.value); };
  el.onchange = async () => { await api.set_os({[key]: +el.value}); toast('Windows setting updated.'); };
}

/* ------------------------------------------------------------- test */
async function toggleTest() {
  testing = !testing;
  $('#rstart').textContent = testing ? 'Stop test' : 'Start test';
  if (testing) { hist.length = 0; await api.meter_start(); loopTest(); }
  else await api.meter_stop();
}
async function loopTest() {
  if (!testing) return;
  const r = await api.meter_read();
  $('#rnow').textContent = r.rate; $('#ravg').textContent = r.avg; $('#rpeak').textContent = r.peak;
  hist.push(r.rate); if (hist.length > 200) hist.shift();
  drawGraph();
  setTimeout(loopTest, 100);
}
function drawGraph() {
  const c = $('#graph'), dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const top = Math.max(1100, ...hist) * 1.08;
  g.font = '11px Segoe UI'; g.fillStyle = '#5c636e'; g.strokeStyle = '#1e2228'; g.lineWidth = 1;
  [125, 250, 500, 1000].forEach(v => { const y = h - (v / top) * h; g.beginPath(); g.moveTo(40, y); g.lineTo(w, y); g.stroke(); g.fillText(v, 4, y + 4); });
  if (hist.length < 2) return;
  const step = (w - 40) / 199;
  const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(61,242,163,.35)'); grad.addColorStop(1, 'rgba(61,242,163,0)');
  g.beginPath();
  hist.forEach((v, i) => { const x = 40 + i * step, y = h - (v / top) * h; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.strokeStyle = '#3df2a3'; g.lineWidth = 2; g.shadowColor = 'rgba(61,242,163,.6)'; g.shadowBlur = 10; g.stroke(); g.shadowBlur = 0;
  g.lineTo(40 + (hist.length - 1) * step, h); g.lineTo(40, h); g.closePath(); g.fillStyle = grad; g.fill();
}

/* ------------------------------------------------------------- apply */
async function apply() {
  const btn = $('#apply');
  if (btn.disabled) return;
  btn.disabled = true; btn.classList.add('busy'); $('#applytxt').textContent = 'Applying…';
  let r;
  try { r = await api.apply(draft); }
  catch (e) { r = {ok: false, error: 'Could not apply: ' + ((e && e.message) || e)}; }
  r = r || {ok: false};
  btn.disabled = false; btn.classList.remove('busy'); $('#applytxt').textContent = 'Apply to mouse';
  if (r.ok) { saved = JSON.stringify(draft); setDirty(); btn.classList.remove('done'); void btn.offsetWidth; btn.classList.add('done'); toast('Saved to mouse: ' + r.done.join(', ') + '.'); }
  else if (r.pending) { saved = JSON.stringify(draft); setDirty(); toast(r.error, 'info', 6000); }
  else toast(r.error || 'Something went wrong.', 'err', 6000);
}

/* ------------------------------------------------------------- boot */
function loadDraft(p) {
  draft = clone(p);
  draft.actions = draft.actions || {};
  saved = JSON.stringify(draft);
  selStage = draft.dpi.current;
  $('#dirty').classList.remove('show');
}
function renderAll() {
  renderDevice(); renderProfMenu(); renderRate(); renderLod(); renderStages(); renderProfiles(); renderCustomize();
}
async function refresh() {
  try {
    const n = await api.get_state();
    const maxChanged = !S || JSON.stringify(S.status && S.status.max_polling_hz) !== JSON.stringify(n.status && n.status.max_polling_hz)
      || JSON.stringify(S.dpi_list) !== JSON.stringify(n.dpi_list);
    const switched = S && (n.rev !== S.rev || n.active !== S.active);
    S = n;
    if (switched) {                       // changed outside this window (tray menu, game profile)
      if (JSON.stringify(draft) === saved) { loadDraft(S.profile); renderAll(); if (window.Macros) Macros.render(); }
      else renderProfMenu();
    } else {
      renderDevice();
      if (maxChanged) { renderRate(); renderStages(); }
    }
  } catch (e) { /* ignore */ }
  // Only poll while the window is visible; minimized costs nothing.
  if (document.hidden) document.addEventListener('visibilitychange', refresh, {once: true});
  else setTimeout(refresh, 1200);
}
function wire() {
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.page));
  $$('#nav button').forEach(b => { b.title = b.textContent.trim(); });   // names for the icon-only menu in narrow windows
  $('#wmin').onclick = () => api.win_min();
  $('#wclose').onclick = () => api.win_close();
  // Title bar: hand the drag to Windows so Snap, Snap Layouts and drag-to-restore work.
  $$('[data-drag]').forEach(el => {
    el.addEventListener('mousedown', e => { if (e.button === 0 && e.detail === 1) api.win_drag(); });
    el.addEventListener('dblclick', () => api.win_max());
  });
  $('#wmax').onclick = () => api.win_max();
  const syncMax = async () => document.body.classList.toggle('maxed', !!(api.win_is_max && await api.win_is_max()));
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(syncMax, 120); });
  $('#apply').onclick = apply;
  document.addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); apply(); } });
  $('#profbtn').onclick = e => { e.stopPropagation(); $('#profmenu').classList.toggle('open'); };
  document.addEventListener('click', e => { if (!e.target.closest('.profsel')) $('#profmenu').classList.remove('open'); });
  // dpi
  $('#dpix').oninput = e => { fillRange(e.target); setStageDpi('x', S.dpi_list[+e.target.value]); };
  $('#dpiy').oninput = e => { fillRange(e.target); setStageDpi('y', S.dpi_list[+e.target.value]); };
  $('#dpixn').onchange = e => setStageDpi('x', +e.target.value);
  $('#dpiyn').onchange = e => setStageDpi('y', +e.target.value);
  $('#xyind').onchange = e => { draft.dpi.xy_independent = e.target.checked; if (!e.target.checked) draft.dpi.stages.forEach(s => s.y = s.x); renderStages(); setDirty(); };
  $('#setactive').onclick = () => { const s = draft.dpi.stages[selStage]; s.enabled = true; draft.dpi.current = selStage; renderStages(); setDirty(); };
  $('#togglestage').onclick = () => {
    const s = draft.dpi.stages[selStage];
    if (s.enabled && draft.dpi.stages.filter(x => x.enabled).length === 1) return toast('At least one stage must stay on.', 'err');
    if (s.enabled && selStage === draft.dpi.current) return toast('Pick another active stage before turning this one off.', 'err');
    s.enabled = !s.enabled; renderStages(); setDirty();
  };
  $$('[data-preset]').forEach(c => c.onclick = () => {
    const v = PRESETS[c.dataset.preset];
    draft.dpi.stages.forEach((s, i) => { if (i < v.length) { s.x = s.y = v[i]; s.enabled = true; } else s.enabled = false; });
    if (!draft.dpi.stages[draft.dpi.current].enabled) draft.dpi.current = 0;
    renderStages(); setDirty(); toast(`${c.textContent} preset loaded. Press Apply to send it.`, 'info');
  });
  $('#resetbtns').onclick = () => { draft.buttons = clone(S.default_buttons); setDirty(); renderCustomize(); };
  // pointer
  osBind('#os_speed', 'pointer_speed', v => v);
  osBind('#os_lines', 'scroll_lines', v => v);
  osBind('#os_hs', 'hscroll_chars', v => v);
  osBind('#os_dbl', 'double_click_ms', v => v + ' ms');
  $('#os_acc').onchange = async e => { await api.set_os({enhance_precision: e.target.checked}); $('#os_acc_t').textContent = e.target.checked ? 'On' : 'Off'; toast('Windows setting updated.'); };
  $('#os_page').onchange = async e => { await api.set_os({scroll_page: e.target.checked, scroll_lines: +$('#os_lines').value}); $('#os_lines').disabled = e.target.checked; toast('Windows setting updated.'); };
  $('#os_reset').onclick = async () => { await api.set_os({pointer_speed: 10, enhance_precision: true, scroll_lines: 3, scroll_page: false, hscroll_chars: 3, double_click_ms: 500}); loadOs(); toast('Windows defaults restored.'); };
  $('#dbltest').ondblclick = e => { const el = e.currentTarget; el.classList.add('hit'); el.textContent = 'Double-click detected ✓'; setTimeout(() => { el.classList.remove('hit'); el.textContent = 'Double-click here'; }, 900); };
  // profiles
  $('#pnew').onclick = newProfile;
  $('#pexport').onclick = async () => { if (await api.export_profile()) toast('Profile exported.'); };
  $('#pimport').onclick = async () => { const r = await api.import_profile(); if (!r) return; if (r.error) return toast(r.error, 'err'); S = r; loadDraft(S.profile); renderAll(); toast('Profile imported.'); };
  $('#autosw').onchange = e => { api.set_auto_switch(e.target.checked, $('#defprof').value); toast(e.target.checked ? 'Automatic switching on.' : 'Automatic switching off.', 'info'); };
  $('#defprof').onchange = e => { api.set_auto_switch($('#autosw').checked, e.target.value); S.default_profile = e.target.value; renderProfiles(); };
  // test
  $('#rstart').onclick = toggleTest;
  window.addEventListener('resize', () => { segMark($('#rateseg'), draft.polling_hz); });
}
async function boot() {
  api = window.pywebview.api;
  $('#thumb').innerHTML = MouseArt.html({cls: 'small', clean: true});
  S = await api.get_state();
  loadDraft(S.profile);
  wire();
  renderAll();
  go('perf');
  refresh();
  // Re-measure once the intro has faded (layout settles after the entrance animation).
  setTimeout(() => segMark($('#rateseg'), draft.polling_hz), 1000);
  document.querySelector('.intro')?.addEventListener('animationend', e => e.target.remove(), {once: true});
}
window.addEventListener('pywebviewready', boot);
// Outside the desktop app (design preview), load simulated data.
setTimeout(() => { if (!window.pywebview) { const s = document.createElement('script'); s.src = 'mock.js'; document.body.appendChild(s); } }, 600);
