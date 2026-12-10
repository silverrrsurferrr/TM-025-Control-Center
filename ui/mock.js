// Design-preview stand-in for the Python backend (only used outside the app).
(function () {
  const lin = n => Array.from({length: n}, (_, i) => 100 + 100 * i);
  const prof = name => Object.assign(JSON.parse("{\"name\": \"X\", \"polling_hz\": 1000, \"dpi\": {\"xy_independent\": false, \"current\": 2, \"stages\": [{\"x\": 400, \"y\": 400, \"enabled\": true, \"color\": \"#ff4d4d\"}, {\"x\": 800, \"y\": 800, \"enabled\": true, \"color\": \"#3ddc84\"}, {\"x\": 1600, \"y\": 1600, \"enabled\": true, \"color\": \"#4d8dff\"}, {\"x\": 2400, \"y\": 2400, \"enabled\": true, \"color\": \"#2fe0e0\"}, {\"x\": 3200, \"y\": 3200, \"enabled\": true, \"color\": \"#ffd84d\"}, {\"x\": 6400, \"y\": 6400, \"enabled\": true, \"color\": \"#ff4dff\"}, {\"x\": 8000, \"y\": 8000, \"enabled\": true, \"color\": \"#ffffff\"}]}, \"buttons\": [1048832, 1049088, 1049600, 1050624, 1052672, 6293504, 4194560, 6292992, 6293248], \"sensor\": {\"angle_snap\": false, \"motion_sync\": true, \"ripple\": false}, \"sleep_min\": 1, \"apps\": []}"), {name, apps: name === 'Valorant' ? ['valorant.exe'] : []});
  const profiles = {Default: prof('Default'), Valorant: prof('Valorant'), Work: prof('Work')};
  let active = 'Default';
  const macros = {m1: {id: 'm1', name: 'Build wall', steps: [{t: 'key', vk: 70, down: true}, {t: 'delay', ms: 32}, {t: 'key', vk: 70, down: false}, {t: 'delay', ms: 15}, {t: 'mouse', b: 'left', down: true}, {t: 'delay', ms: 20}, {t: 'mouse', b: 'left', down: false}]},
    m2: {id: 'm2', name: 'Email signature', steps: [{t: 'text', s: 'Thanks!'}]}};
  const settings = {close_to_tray: true, start_with_windows: false, osd: true, battery_alert: 15};
  const os = {pointer_speed: 10, enhance_precision: true, scroll_page: false, scroll_lines: 3, hscroll_chars: 3, double_click_ms: 500};
  const state = () => ({
    receiver: true, receiver_pid: '04F3:026F', online: true,
    status: {battery: 80, charging: false, full: false, polling_hz: 1000, max_polling_hz: 1000, dpi_stage: 2, sensor: 'PAW3220', age: 1.2},
    sensor: 'PAW3220', dpi_min: 100, dpi_max: 8000, dpi_list: lin(80),
    caps: {write: true}, profiles: Object.keys(profiles), active,
    summaries: Object.fromEntries(Object.entries(profiles).map(([n, q]) => [n, {polling_hz: q.polling_hz, dpi: q.dpi.stages[q.dpi.current].x, apps: q.apps}])), profile: profiles[active],
    auto_switch: false, default_profile: 'Default', os, log: [{t: Date.now() / 1000, text: 'Receiver connected'}],
    polling_options: [125, 250, 500, 1000], gesture_actions: [["none","Nothing"],["task_view","Task view"],["desktop","Show desktop"],["desk_left","Previous virtual desktop"],["desk_right","Next virtual desktop"],["maximize","Maximize window"],["minimize","Minimize window"],["play","Play / pause"]], gesture_default: {"click":"task_view","up":"maximize","down":"desktop","left":"desk_left","right":"desk_right"}, sleep_range: [1, 6], mods: {"Ctrl": 1, "Shift": 2, "Alt": 4, "Win": 8},
    button_funcs: {"Left click": 1048832, "Right click": 1049088, "Middle click": 1049600, "Back": 1050624, "Forward": 1052672, "Scroll up": 1056768, "Scroll down": 1064960, "Scroll left": 6292992, "Scroll right": 6293248, "DPI cycle": 4194560, "DPI up": 4194816, "DPI down": 4195072, "Triple click": 3158531, "Play / Pause": 8441088, "Next track": 8434944, "Previous track": 8435200, "Stop": 8435456, "Mute": 8446464, "Volume up": 8448256, "Volume down": 8448512, "Media player": 8422145, "Mail": 8423937, "Calculator": 8425985, "This PC": 8426497, "Show desktop": 6293504, "Close window": 7341117, "Minimize": 7342161, "Maximize": 7342162, "Run dialog": 7342101, "Copy": 7340294, "Paste": 7340313, "Cut": 7340315, "Select all": 7340292, "Undo": 7340317, "Save": 7340310, "New": 7340305, "Open": 7340306, "Print": 7340307, "Disabled": 0},
    button_groups: {"Mouse": ["Left click", "Right click", "Middle click", "Back", "Forward", "Triple click"], "Scroll": ["Scroll up", "Scroll down", "Scroll left", "Scroll right"], "Sensitivity": ["DPI cycle", "DPI up", "DPI down"], "Media": ["Play / Pause", "Next track", "Previous track", "Stop", "Mute", "Volume up", "Volume down", "Media player"], "Windows": ["Show desktop", "Close window", "Minimize", "Maximize", "Run dialog", "This PC", "Mail", "Calculator"], "Editing": ["Copy", "Paste", "Cut", "Select all", "Undo", "Save", "New", "Open", "Print"], "Other": ["Disabled"]},
    button_slots: [{"phys": "L", "slot": 0}, {"phys": "R", "slot": 1}, {"phys": "M", "slot": 2}, {"phys": "T1", "slot": 5}, {"phys": "T2", "slot": 6}, {"phys": "S1", "slot": 4}, {"phys": "S2", "slot": 3}, {"phys": "W1", "slot": 7}, {"phys": "W2", "slot": 8}],
    macros, settings, presses: [],
    default_buttons: [1048832, 1049088, 1049600, 1050624, 1052672, 6293504, 4194560, 6292992, 6293248],
  });
  let t = 0;
  window.pywebview = {api: {
    get_state: async () => state(), save_profile: async p => { profiles[active] = p; return true; },
    select_profile: async n => { active = n; return state(); },
    new_profile: async n => { profiles[n] = JSON.parse(JSON.stringify(profiles[active])); profiles[n].name = n; active = n; return state(); },
    rename_profile: async (o, n) => { profiles[n] = profiles[o]; delete profiles[o]; active = n; return state(); },
    delete_profile: async n => { delete profiles[n]; active = Object.keys(profiles)[0]; return state(); },
    set_auto_switch: async () => true, pick_exe: async () => 'game.exe', export_profile: async () => true, import_profile: async () => null,
    apply: async () => { await new Promise(r => setTimeout(r, 900)); return {ok: true, done: ['1000 Hz', 'DPI', 'lift-off']}; },
    set_os: async p => Object.assign(os, p), meter_start: async () => true, calib_start: async () => { window.__cal = {t0: performance.now(), sent: 0}; return true; }, calib_stop: async () => true,
    pair_start: async (ap) => { window.__pr = {t0: performance.now(), ap, cancel: false}; return {ok: true}; },
    pair_reset: async () => { window.__pr = null; return true; },
    pair_cancel: async () => { if (window.__pr) window.__pr.cancel = true; return true; },
    open_bt_settings: async () => true,
    pair_state: async () => { const r = window.__pr, T = 30; let run = {phase: 'idle'}, link = true;
      if (r) { const el = (performance.now() - r.t0) / 1000, ok = (window.__pairOk ?? 4.2);
        if (r.cancel) run = {phase: 'cancelled'};
        else if (ok > 0 && el >= ok) run = el < ok + 1.2 && r.ap ? {phase: 'applying', took: ok} : {phase: 'paired', took: ok, profile: 'Default', applied: r.ap ? {ok: true} : null};
        else if (el >= T) run = {phase: 'failed', reason: 'timeout'};
        else { run = {phase: 'waiting', elapsed: el, dropped: el > 0.6}; link = el < 0.6; }
        if (run.phase === 'cancelled') window.__pr = null; }
      return {receiver: window.__rx ?? true, receiver_pid: '04F3:026F', link, battery: 80, timeout: T, run}; },
    calib_read: async since => { const c = window.__cal; if (!c) return []; const out = []; const now = performance.now() - c.t0;
      for (let t = c.sent; t < now; t += 1) { const ph = t / 900, v = Math.sin(ph * 6.28) * 9; out.push([t, 0, Math.round(v + (Math.random() < .002 ? 60 : 0)), Math.round(Math.random() * 2 - 1), 0, 0]);
        if (Math.floor(t) % 700 === 0) out.push([t, 0, 0, 0, 0x1, 0]); if (Math.floor(t) % 700 === 450) out.push([t, 0, 0, 0, 0x2, 0]);
        if (Math.floor(t) % 90 === 0) out.push([t, 0, 0, 0, 0x400, t % 2000 < 1000 ? -120 : 120]); }
      c.sent = Math.ceil(now); return out; }, meter_stop: async () => true,
    meter_read: async () => { t++; const r = Math.round(960 + Math.random() * 40 - (t % 37 === 0 ? 300 : 0)); return {rate: r, peak: 1000, avg: 985}; },
    save_macro: async m => { const id = m.id || ('m' + Date.now()); macros[id] = Object.assign({}, m, {id}); return id; },
    delete_macro: async id => { delete macros[id]; return state(); },
    test_macro: async () => true, pick_file: async () => 'C:\Program Files\Discord\Discord.exe',
    set_setting: async (k, v) => { settings[k] = v; return true; }, osd_preview: async () => true,
    win_min: async () => {}, win_drag: async () => {}, win_max: async () => {}, win_is_max: async () => false, win_close: async () => {},
  }};
  window.dispatchEvent(new Event('pywebviewready'));
})();
