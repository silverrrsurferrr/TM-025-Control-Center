'use strict';
// Macros page, software button actions, and app settings.
window.Macros = (function () {
  let selId = null, cur = null, recording = false, lastT = 0, saveTimer = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  const KEYNAME = {8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 19: 'Pause', 20: 'Caps Lock',
    27: 'Esc', 32: 'Space', 33: 'Page Up', 34: 'Page Down', 35: 'End', 36: 'Home', 37: '←', 38: '↑', 39: '→', 40: '↓',
    44: 'Print Screen', 45: 'Insert', 46: 'Delete', 91: 'Win', 92: 'Win', 93: 'Menu', 186: ';', 187: '=', 188: ',',
    189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'"};
  const kname = vk => KEYNAME[vk] || (vk >= 112 && vk <= 135 ? 'F' + (vk - 111) : vk >= 96 && vk <= 105 ? 'Num ' + (vk - 96)
    : vk >= 48 && vk <= 90 ? String.fromCharCode(vk) : 'Key ' + vk);
  const CODEVK = {Backspace: 8, Tab: 9, Enter: 13, NumpadEnter: 13, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17,
    AltLeft: 18, AltRight: 18, Pause: 19, CapsLock: 20, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PrintScreen: 44, Insert: 45, Delete: 46, MetaLeft: 91, MetaRight: 92,
    ContextMenu: 93, Semicolon: 186, Equal: 187, Comma: 188, Minus: 189, Period: 190, Slash: 191, Backquote: 192,
    BracketLeft: 219, Backslash: 220, BracketRight: 221, Quote: 222, NumpadMultiply: 106, NumpadAdd: 107, NumpadSubtract: 109,
    NumpadDecimal: 110, NumpadDivide: 111};
  function vkOf(e) {
    const c = e.code || '';
    if (CODEVK[c]) return CODEVK[c];
    let m;
    if ((m = c.match(/^Key([A-Z])$/))) return m[1].charCodeAt(0);
    if ((m = c.match(/^Digit(\d)$/))) return 48 + +m[1];
    if ((m = c.match(/^Numpad(\d)$/))) return 96 + +m[1];
    if ((m = c.match(/^F(\d+)$/))) return 111 + +m[1];
    return e.keyCode || 0;
  }
  const BTN = {0: 'left', 1: 'middle', 2: 'right', 3: 'back', 4: 'forward'};
  const BTNN = {left: 'Left', right: 'Right', middle: 'Middle', back: 'Back', forward: 'Forward'};

  function list() { return Object.values(S.macros || {}); }
  function duration(steps) { return steps.reduce((a, s) => a + (s.t === 'delay' ? +s.ms || 0 : 0), 0); }

  /* ---------------- list + editor ---------------- */
  function render() {
    const ms = list();
    if (selId && !S.macros[selId]) selId = null;
    if (!selId && ms.length) selId = ms[0].id;
    $('#mlist').innerHTML = ms.length ? ms.map(m => `
      <div class="mitem ${m.id === selId ? 'sel' : ''}" data-id="${m.id}">
        <div class="mi-name">${esc(m.name)}</div>
        <div class="mi-meta">${m.steps.length} steps · ${(duration(m.steps) / 1000).toFixed(2)} s · used by ${usedBy(m.id)}</div>
      </div>`).join('') : '<div class="noapps" style="padding:8px 2px">No macros yet.</div>';
    $$('#mlist .mitem').forEach(el => el.onclick = () => { stopRec(); selId = el.dataset.id; render(); });
    cur = selId ? JSON.parse(JSON.stringify(S.macros[selId])) : null;
    $('#mempty').hidden = !!cur; $('#medit').hidden = !cur;
    if (cur) { $('#mname').value = cur.name; renderSteps(); }
  }
  function usedBy(id) {
    const n = Object.values((draft && draft.actions) || {}).filter(a => a.type === 'macro' && a.macro === id).length;
    return n ? `${n} button${n > 1 ? 's' : ''}` : 'no buttons';
  }

  function stepHtml(s, i) {
    let ic = '•', label = '', extra = '';
    if (s.t === 'key') { ic = s.down ? '↓' : '↑'; label = `<b>${esc(kname(s.vk))}</b> ${s.down ? 'down' : 'up'}`; }
    else if (s.t === 'mouse') { ic = '🖱'; label = `<b>${BTNN[s.b] || s.b}</b> button ${s.down ? 'down' : 'up'}`; }
    else if (s.t === 'wheel') { ic = '⇕'; label = `Scroll <input class="num sm" type="number" data-f="n" value="${s.n}" min="-20" max="20"> notches`; }
    else if (s.t === 'text') { ic = 'T'; label = `Type <input class="txt" data-f="s" value="${esc(s.s)}" placeholder="text to type">`; }
    else if (s.t === 'delay') { ic = '⏱'; label = `Wait <input class="num sm" type="number" data-f="ms" value="${s.ms}" min="0" max="60000"> ms`; }
    return `<div class="step ${s.t}" data-i="${i}">
      <span class="sn">${i + 1}</span><span class="si">${ic}</span><span class="sl">${label}</span>${extra}
      <span class="sa"><button data-a="up" title="Move up">▲</button><button data-a="down" title="Move down">▼</button><button data-a="del" title="Remove">✕</button></span>
    </div>`;
  }
  function renderSteps() {
    const st = cur.steps;
    $('#msteps').innerHTML = st.length ? st.map(stepHtml).join('')
      : '<div class="stepsempty">Click <b>Record</b> and press keys, or add steps by hand.</div>';
    $('#mfoot').textContent = `${st.length} steps · total ${(duration(st) / 1000).toFixed(2)} s`;
    $$('#msteps .step').forEach(row => {
      const i = +row.dataset.i;
      row.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'del') st.splice(i, 1);
        if (a === 'up' && i > 0) [st[i - 1], st[i]] = [st[i], st[i - 1]];
        if (a === 'down' && i < st.length - 1) [st[i + 1], st[i]] = [st[i], st[i + 1]];
        renderSteps(); queueSave();
      });
      row.querySelectorAll('input[data-f]').forEach(inp => inp.onchange = () => {
        const f = inp.dataset.f;
        st[i][f] = f === 's' ? inp.value : Math.round(+inp.value || 0);
        renderSteps(); queueSave();
      });
    });
    if (recording) $('#msteps').scrollTop = 1e9;
  }
  function queueSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      cur.name = $('#mname').value.trim() || 'Macro';
      await api.save_macro(cur);
      S.macros[cur.id] = JSON.parse(JSON.stringify(cur));
      $$('#mlist .mitem').forEach(el => { if (el.dataset.id === cur.id) {
        el.querySelector('.mi-name').textContent = cur.name;
        el.querySelector('.mi-meta').textContent = `${cur.steps.length} steps · ${(duration(cur.steps) / 1000).toFixed(2)} s · used by ${usedBy(cur.id)}`; } });
    }, 250);
  }

  /* ---------------- recording ---------------- */
  function push(step) {
    const now = performance.now();
    if (cur.steps.length && $('#mrecdel').checked) {
      const ms = Math.round(now - lastT);
      if (ms > 0) cur.steps.push({t: 'delay', ms});
    }
    lastT = now; cur.steps.push(step); renderSteps();
  }
  const held = new Set();
  function onKey(e) {
    if (!recording || e.target.closest('input,select,textarea')) return;
    e.preventDefault(); e.stopPropagation();
    const down = e.type === 'keydown', vk = vkOf(e);
    if (!vk) return;
    if (down && held.has(vk)) return;                 // auto-repeat
    down ? held.add(vk) : held.delete(vk);
    push({t: 'key', vk, down});
  }
  function onMouse(e) {
    if (!recording || !e.target.closest('#recpad')) return;
    e.preventDefault();
    push({t: 'mouse', b: BTN[e.button] || 'left', down: e.type === 'mousedown'});
  }
  function onWheel(e) {
    if (!recording || !e.target.closest('#recpad')) return;
    e.preventDefault(); push({t: 'wheel', n: e.deltaY < 0 ? 1 : -1});
  }
  function startRec() {
    recording = true; held.clear(); lastT = performance.now();
    $('#mrec').classList.add('on'); $('#mrect').textContent = 'Stop';
    $('#recpad').hidden = false; $('#recpad').focus();
  }
  function stopRec() {
    if (!recording) return;
    recording = false;
    $('#mrec').classList.remove('on'); $('#mrect').textContent = 'Record';
    $('#recpad').hidden = true;
    // release anything still held so the macro never leaves keys stuck
    held.forEach(vk => cur.steps.push({t: 'key', vk, down: false})); held.clear();
    renderSteps(); queueSave();
  }

  /* ---------------- adding steps by hand ---------------- */
  function addStep(kind) {
    const st = cur.steps;
    if (kind === 'delay') st.push({t: 'delay', ms: 50});
    if (kind === 'text') st.push({t: 'text', s: ''});
    if (kind === 'wheel') st.push({t: 'wheel', n: 1});
    if (kind === 'click') st.push({t: 'mouse', b: 'left', down: true}, {t: 'delay', ms: 30}, {t: 'mouse', b: 'left', down: false});
    if (kind === 'key') {
      toast('Press the key to add…', 'info', 2500);
      const h = e => {
        e.preventDefault(); window.removeEventListener('keydown', h, true);
        const vk = vkOf(e); if (!vk) return;
        st.push({t: 'key', vk, down: true}, {t: 'delay', ms: 30}, {t: 'key', vk, down: false});
        renderSteps(); queueSave();
      };
      window.addEventListener('keydown', h, true);
      return;
    }
    renderSteps(); queueSave();
  }

  async function create() {
    const id = await api.save_macro({name: `Macro ${list().length + 1}`, steps: []});
    S = await api.get_state(); selId = id; render(); $('#mname').select();
  }

  function bind() {
    $('#mnew').onclick = $('#mnew2').onclick = create;
    $('#mname').oninput = queueSave;
    $('#mrec').onclick = () => recording ? stopRec() : startRec();
    $('#mclear').onclick = () => { if (cur.steps.length && confirm('Remove all steps?')) { cur.steps = []; renderSteps(); queueSave(); } };
    $('#mdel').onclick = async () => {
      if (!confirm(`Delete macro “${cur.name}”? Buttons using it go back to their normal function.`)) return;
      S = await api.delete_macro(cur.id);
      Object.keys(draft.actions || {}).forEach(k => { const a = draft.actions[k]; if (a.type === 'macro' && a.macro === cur.id) delete draft.actions[k]; });
      selId = null; render(); toast('Macro deleted.');
    };
    $('#mtest').onclick = async () => { stopRec(); await api.test_macro(cur.id); toast('Playing in 3 seconds. Click into the window you want to test in.', 'info'); };
    $('#madd').onclick = e => { e.stopPropagation(); $('#maddmenu').hidden = !$('#maddmenu').hidden; };
    $$('#maddmenu [data-add]').forEach(b => b.onclick = () => { $('#maddmenu').hidden = true; addStep(b.dataset.add); });
    document.addEventListener('click', () => { const m = $('#maddmenu'); if (m) m.hidden = true; });
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true);
    window.addEventListener('mousedown', onMouse, true); window.addEventListener('mouseup', onMouse, true);
    window.addEventListener('wheel', onWheel, {capture: true, passive: false});
    $('#recpad').addEventListener('contextmenu', e => e.preventDefault());
    // settings
    const set = async (k, v) => { const r = await api.set_setting(k, v); if (r && r.error) { toast(r.error, 'err'); renderSettings(); } else { S.settings[k] = v; toast('Saved.'); } };
    $('#st_tray').onchange = e => set('close_to_tray', e.target.checked);
    $('#st_boot').onchange = e => set('start_with_windows', e.target.checked);
    $('#st_osd').onchange = e => set('osd', e.target.checked);
    $('#st_upd').onchange = e => set('auto_update', e.target.checked);
    $('#st_batt').onchange = e => set('battery_alert', +e.target.value);
    $('#st_osdtry').onclick = () => api.osd_preview();
  }
  function renderSettings() {
    const s = S.settings || {};
    $('#st_tray').checked = !!s.close_to_tray; $('#st_boot').checked = !!s.start_with_windows;
    $('#st_osd').checked = !!s.osd; $('#st_upd').checked = s.auto_update !== false; $('#st_batt').value = String(s.battery_alert || 0);
  }

  /* ---------------- software actions in Customize ---------------- */
  const GDIRS = [['click', '●', 'Click'], ['up', '↑', 'Up'], ['down', '↓', 'Down'], ['left', '←', 'Left'], ['right', '→', 'Right']];
  const MODES = [['once', 'Play once'], ['repeat', 'Repeat N times'], ['while_held', 'Repeat while held'], ['toggle', 'Toggle on / off']];
  function actionLabel(a) {
    if (!a) return null;
    if (a.type === 'macro') { const m = (S.macros || {})[a.macro]; return 'Macro: ' + (m ? m.name : 'missing'); }
    if (a.type === 'text') return 'Type: ' + (a.text || '').slice(0, 18);
    if (a.type === 'launch') return 'Launch: ' + (a.path || '').split(/[\\/]/).pop();
    if (a.type === 'url') return 'Open: ' + (a.url || '').replace(/^https?:\/\//, '').slice(0, 22);
    if (a.type === 'gesture') return 'Gestures';
    return 'Action';
  }
  function actionsHtml(slot) {
    const a = (draft.actions || {})[slot];
    const t = a && a.type, ms = list();
    const row = (k, ic, name) => `<div class="func ${t === k ? 'on' : ''}" data-act="${k}"><span class="ic">${ic}</span><span>${name}</span>${t === k ? '<span class="chk">✓</span>' : ''}</div>`;
    let ed = '';
    if (t === 'macro') ed = `<div class="combo">
        <div class="numrow">Macro<select class="num" id="ac_macro">${ms.map(m => `<option value="${m.id}" ${m.id === a.macro ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
        <div class="numrow">When pressed<select class="num" id="ac_mode">${MODES.map(([v, n]) => `<option value="${v}" ${v === (a.mode || 'once') ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        ${a.mode === 'repeat' ? `<div class="numrow">Times<input class="num" type="number" id="ac_count" min="1" max="999" value="${a.count || 2}"></div>` : ''}
        <label class="toggle"><input type="checkbox" id="ac_del" ${a.delays !== false ? 'checked' : ''}><span class="sw"></span>Use recorded delays</label></div>`;
    if (t === 'text') ed = `<div class="combo"><textarea class="txt" id="ac_text" rows="3" placeholder="Text to type, e.g. your email or a chat line">${esc(a.text || '')}</textarea></div>`;
    if (t === 'launch') ed = `<div class="combo"><div class="keybox"><div class="key" id="ac_pick">${a.path ? esc(a.path.split(/[\\/]/).pop()) : 'Choose a program…'}</div></div></div>`;
    if (t === 'url') ed = `<div class="combo"><input class="txt" id="ac_url" placeholder="https://…" value="${esc(a.url || '')}"></div>`;
    if (t === 'gesture') {
      const opts = cur => (S.gesture_actions || []).map(([v, n]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`).join('')
        + (ms.length ? `<optgroup label="Macros">${ms.map(m => `<option value="macro:${m.id}" ${'macro:' + m.id === cur ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>` : '');
      ed = `<div class="combo gest"><p class="fnote">Hold the button and move the mouse, then let go. A press without moving counts as a click.</p>
        ${GDIRS.map(([d, ic, n]) => `<div class="numrow"><span class="glab"><span class="gdir">${ic}</span>${n}</span><select class="num" data-g="${d}">${opts(a[d] || (S.gesture_default || {})[d] || 'none')}</select></div>`).join('')}</div>`;
    }
    return `<div class="fgroup">Software actions <span class="fnote">· app must be running</span></div>
      ${row('macro', '⌨', 'Run macro')}${t === 'macro' ? ed : ''}
      ${row('text', 'T', 'Type text')}${t === 'text' ? ed : ''}
      ${row('launch', '▶', 'Launch program')}${t === 'launch' ? ed : ''}
      ${row('url', '🌐', 'Open website')}${t === 'url' ? ed : ''}
      ${row('gesture', '✥', 'Gestures')}${t === 'gesture' ? ed : ''}`;
  }
  function bindActions(box, slot) {
    draft.actions = draft.actions || {};
    const set = a => { if (a) draft.actions[slot] = a; else delete draft.actions[slot]; setDirty(); renderCustomize(); };
    box.querySelectorAll('[data-act]').forEach(el => el.onclick = () => {
      const k = el.dataset.act, a = draft.actions[slot];
      if (a && a.type === k) return;
      if (k === 'macro') {
        const ms = list();
        if (!ms.length) { toast('Create a macro on the Macros page first.', 'info'); go('mac'); return; }
        set({type: 'macro', macro: ms[0].id, mode: 'once', count: 2, delays: true});
      }
      if (k === 'text') set({type: 'text', text: ''});
      if (k === 'launch') set({type: 'launch', path: ''});
      if (k === 'url') set({type: 'url', url: 'https://'});
      if (k === 'gesture') set(Object.assign({type: 'gesture'}, S.gesture_default || {}));
    });
    const a = draft.actions[slot]; if (!a) return;
    const upd = patch => { Object.assign(a, patch); setDirty(); };
    const g = id => box.querySelector(id);
    if (g('#ac_macro')) g('#ac_macro').onchange = e => { upd({macro: e.target.value}); renderCustomize(); };
    if (g('#ac_mode')) g('#ac_mode').onchange = e => { upd({mode: e.target.value}); renderCustomize(); };
    if (g('#ac_count')) g('#ac_count').onchange = e => upd({count: Math.max(1, Math.min(999, +e.target.value || 1))});
    if (g('#ac_del')) g('#ac_del').onchange = e => upd({delays: e.target.checked});
    if (g('#ac_text')) g('#ac_text').oninput = e => upd({text: e.target.value});
    if (g('#ac_url')) g('#ac_url').onchange = e => {
      const v = e.target.value.trim();
      if (v && !/^https?:\/\//i.test(v)) { toast('Use a web address starting with https://', 'err'); return; }
      upd({url: v});
    };
    box.querySelectorAll('[data-g]').forEach(el => el.onchange = e => upd({[el.dataset.g]: e.target.value}));
    if (g('#ac_pick')) g('#ac_pick').onclick = async () => { const p = await api.pick_file(); if (p) { upd({path: p}); renderCustomize(); } };
  }

  setTimeout(bind, 0);
  return {render, renderSettings, actionLabel, actionsHtml, bindActions, isRecording: () => recording};
})();
