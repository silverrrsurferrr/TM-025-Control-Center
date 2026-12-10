"""TM-025 Control Center - the control window. Runs as its own process only
while it is open; the background service (service.py) does the always-on work."""
import copy
import json
import os
import sys
import threading
import time
import uuid
import winreg

import webview

import core
import macros as MX
import tm025_protocol as P
import winframe
import winmouse
from core import APP_NAME, BASE, DEFAULT_SETTINGS, default_profile, effective, normalize
from rawinput_meter import RateMeter

RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"


class Api:
    def __init__(self):
        self._mouse = P.TM025()
        self._store = core.Store()
        self._meter = RateMeter()
        self._window = None
        self._apply_lock = threading.Lock()
        self._rate_hist = []
        self._log = []
        self._rev = 0
        self._pending = None          # only used when the background service isn't running
        self._svc = {}
        self._reload_timer = None
        self._frame = winframe.Frame(APP_NAME)
        self._pair = {"phase": "idle"}
        self._pair_cancel = threading.Event()
        threading.Thread(target=self._bg, daemon=True).start()

    # ------------------------------------------------------------ helpers
    def _note(self, text):
        self._log.append({"t": time.time(), "text": text})
        self._log = self._log[-50:]

    def _save(self):
        """Save settings and tell the background service to pick them up (debounced,
        so dragging a slider doesn't flood the service)."""
        self._store.save()
        if self._reload_timer:
            self._reload_timer.cancel()
        self._reload_timer = threading.Timer(0.5, core.send, args=({"cmd": "reload"},))
        self._reload_timer.daemon = True
        self._reload_timer.start()

    def _connect(self):
        if self._mouse.connected:
            return True
        try:
            self._mouse.open()
            self._note("Receiver connected")
            return True
        except P.NotFound:
            return False

    def _bg(self):
        """Live status for the window. Sleeps inside the HID read between reports."""
        while True:
            try:
                if not self._mouse.connected:
                    if not self._connect():
                        time.sleep(2)
                        continue
                st = self._mouse.wait_status(1000)
                if st and self._pending is not None and st.awake:
                    p, self._pending = self._pending, None
                    threading.Thread(target=self._apply_profile, args=(p,), daemon=True).start()
            except OSError:
                self._mouse.close()
                time.sleep(1)
            except Exception as e:  # never let the loop die
                self._note(f"Background error: {e}")
                time.sleep(1)

    # ------------------------------------------------------------ state
    def get_state(self):
        if self._store.refresh():                 # e.g. the service switched profile for a game
            self._rev += 1
        self._svc = core.send({"cmd": "state"}, 0.4) or {}
        st = self._mouse.last_status
        fresh = bool(st and time.time() - st.when < 15 and st.awake)
        sensor_code = st.sensor_code if st and st.sensor_code in P.SENSORS else P.DEFAULT_SENSOR
        name, dpi_list = P.SENSORS[sensor_code]
        status = None
        if st:
            status = {
                "battery": st.raw[4] if len(st.raw) > 4 else None,
                "charging": st.raw[5] == 1 if len(st.raw) > 5 else False,
                "full": st.raw[5] == 2 if len(st.raw) > 5 else False,
                "polling_hz": st.polling_hz,
                "max_polling_hz": st.max_polling_hz,
                "dpi_stage": st.dpi_stage,
                "sensor": st.sensor_name,
                "age": round(time.time() - st.when, 1),
            }
        d = self._store.data
        return {
            "receiver": self._mouse.connected,
            "receiver_pid": f"04F3:{self._mouse.pid:04X}" if self._mouse.pid else None,
            "online": fresh,
            "status": status,
            "sensor": name,
            "dpi_min": dpi_list[0], "dpi_max": dpi_list[-1],
            "dpi_list": dpi_list,
            "caps": self.capabilities(),
            "profiles": list(d["profiles"].keys()),
            "summaries": {n: {"polling_hz": q.get("polling_hz"),
                              "dpi": q["dpi"]["stages"][q["dpi"]["current"]]["x"],
                              "apps": q.get("apps", [])} for n, q in d["profiles"].items()},
            "active": d["active"],
            "profile": d["profiles"][d["active"]],
            "auto_switch": d.get("auto_switch", False),
            "default_profile": d.get("default_profile", "Default"),
            "os": winmouse.get_params(),
            "log": sorted(self._log + self._svc.get("log", []), key=lambda x: x["t"])[-8:],
            "rev": self._rev,
            "service": bool(self._svc),
            "polling_options": [hz for hz in P.POLLING_CODES
                                if hz <= ((st and st.max_polling_hz) or P.TM025_MAX_HZ)],
            "sleep_range": list(P.SLEEP_RANGE),
            "mods": P.MODS,
            "button_funcs": P.BUTTON_FUNCS,
            "button_slots": P.BUTTON_SLOTS_FULL,
            "button_groups": P.BUTTON_GROUPS,
            "gesture_actions": [[k, v[0]] for k, v in MX.GESTURE_ACTIONS.items()],
            "gesture_default": MX.GESTURE_DEFAULT,
            "default_buttons": list(P.DEFAULT_BUTTONS),
            "macros": d.get("macros", {}),
            "settings": d["settings"],
            "pending": self._pending is not None or bool(self._svc.get("pending")),
        }

    def capabilities(self):
        return P.CAPS

    # ------------------------------------------------------------ profiles
    def save_profile(self, profile):
        name = self._store.data["active"]
        profile = normalize(profile)
        profile["name"] = name
        self._store.data["profiles"][name] = profile
        self._save()
        return True

    def select_profile(self, name):
        if name in self._store.data["profiles"]:
            self._store.data["active"] = name
            self._save()
        return self.get_state()

    def new_profile(self, name, copy_current=True):
        name = (name or "").strip()[:32]
        if not name or name in self._store.data["profiles"]:
            return {"error": "Choose a unique name."}
        src = self._store.data["profiles"][self._store.data["active"]]
        p = copy.deepcopy(src) if copy_current else default_profile(name)
        p["name"], p["apps"] = name, []
        self._store.data["profiles"][name] = p
        self._store.data["active"] = name
        self._save()
        return self.get_state()

    def rename_profile(self, old, new):
        new = (new or "").strip()[:32]
        prof = self._store.data["profiles"]
        if not new or new in prof or old not in prof:
            return {"error": "Choose a unique name."}
        self._store.data["profiles"] = {(new if k == old else k): v for k, v in prof.items()}
        self._store.data["profiles"][new]["name"] = new
        if self._store.data["active"] == old:
            self._store.data["active"] = new
        if self._store.data.get("default_profile") == old:
            self._store.data["default_profile"] = new
        self._save()
        return self.get_state()

    def delete_profile(self, name):
        prof = self._store.data["profiles"]
        if len(prof) <= 1 or name not in prof:
            return {"error": "You need at least one profile."}
        del prof[name]
        if self._store.data["active"] == name:
            self._store.data["active"] = next(iter(prof))
        self._save()
        return self.get_state()

    def set_auto_switch(self, on, default_profile=None):
        self._store.data["auto_switch"] = bool(on)
        if default_profile:
            self._store.data["default_profile"] = default_profile
        self._save()
        return True

    def pick_exe(self):
        r = self._window.create_file_dialog(webview.OPEN_DIALOG, file_types=("Programs (*.exe)",))
        return os.path.basename(r[0]).lower() if r else None

    def export_profile(self):
        p = self._store.data["profiles"][self._store.data["active"]]
        r = self._window.create_file_dialog(webview.SAVE_DIALOG,
                                           save_filename=f"{p['name']}.tm025.json")
        if not r:
            return False
        path = r if isinstance(r, str) else r[0]
        with open(path, "w", encoding="utf-8") as f:
            json.dump(p, f, indent=2)
        return True

    def import_profile(self):
        r = self._window.create_file_dialog(webview.OPEN_DIALOG,
                                           file_types=("TM-025 profile (*.json)",))
        if not r:
            return None
        try:
            with open(r[0], encoding="utf-8") as f:
                p = json.load(f)
            base = (p.get("name") or "Imported")[:28]
            name, i = base, 2
            while name in self._store.data["profiles"]:
                name, i = f"{base} {i}", i + 1
            p["name"] = name
            merged = normalize(p)
            self._store.data["profiles"][name] = merged
            self._store.data["active"] = name
            self._save()
            return self.get_state()
        except (OSError, ValueError, KeyError) as e:
            return {"error": f"Couldn't import: {e}"}

    # ------------------------------------------------------------ device
    def apply(self, profile=None):
        try:
            if profile:
                self.save_profile(profile)
            p = self._store.data["profiles"][self._store.data["active"]]
        except Exception as e:                    # always answer, so the button never hangs
            return {"ok": False, "error": f"Couldn't save settings: {type(e).__name__}: {e}"}
        return self._apply_profile(p)

    def _apply_profile(self, p):
        if not self._apply_lock.acquire(blocking=False):
            return {"ok": False, "error": "Already applying…"}
        try:
            if not self._connect():
                return {"ok": False, "error": "Receiver not found. Plug in the TM-025 receiver."}
            done = P.apply_profile(self._mouse, effective(p))
            self._note("Applied: " + ", ".join(done))
            return {"ok": True, "done": done}
        except P.NoReply:
            if core.send({"cmd": "pending", "profile": p}) is None:
                self._pending = p             # no service: this window sends it on wake
            self._note("Mouse asleep: settings will be sent when it wakes")
            return {"ok": False, "pending": True,
                    "error": "The mouse is asleep. Move it or click: your settings are sent "
                             "the moment it wakes."}
        except Exception as e:
            return {"ok": False, "error": f"{type(e).__name__}: {e}"}
        finally:
            self._apply_lock.release()

    # ------------------------------------------------------------ pairing
    PAIR_TIMEOUT = 30.0

    def pair_state(self):
        """Receiver and link status for the Pairing page, plus the pairing run's progress."""
        link = None
        if self._mouse.connected:
            try:
                link = self._mouse.link_online()
            except OSError:
                self._mouse.close()
        st = self._mouse.last_status
        p = dict(self._pair)
        if p.get("phase") == "waiting":
            p["elapsed"] = round(time.time() - p["t0"], 2)
        return {"receiver": self._mouse.connected,
                "receiver_pid": f"04F3:{self._mouse.pid:04X}" if self._mouse.connected and self._mouse.pid else None,
                "link": link,
                "battery": st.raw[4] if st and len(st.raw) > 4 and time.time() - st.when < 60 else None,
                "timeout": self.PAIR_TIMEOUT,
                "run": p}

    def pair_start(self, apply_after=True):
        if self._pair.get("phase") in ("starting", "waiting", "applying"):
            return {"ok": False, "error": "Pairing is already running."}
        if not self._connect():
            return {"ok": False, "error": "Receiver not found. Plug in the TM-025's 2.4 GHz USB receiver."}
        self._pair_cancel.clear()
        self._pair = {"phase": "starting", "t0": time.time()}
        threading.Thread(target=self._pair_run, args=(bool(apply_after),), daemon=True).start()
        return {"ok": True}

    def open_bt_settings(self):
        os.startfile("ms-settings:bluetooth")
        return True

    def pair_reset(self):
        """Back to the start screen after a finished, failed or cancelled run."""
        if self._pair.get("phase") not in ("starting", "waiting", "applying"):
            self._pair = {"phase": "idle"}
        return True

    def pair_cancel(self):
        self._pair_cancel.set()
        return True

    def _pair_run(self, apply_after):
        try:
            self._mouse.start_pairing()
        except Exception as e:
            self._pair = {"phase": "failed", "reason": "send", "error": f"{type(e).__name__}: {e}"}
            return
        self._note("Pairing: receiver listening")
        t0 = time.time()
        self._pair = {"phase": "waiting", "t0": t0, "dropped": False}
        dropped = False
        while time.time() - t0 < self.PAIR_TIMEOUT:
            if self._pair_cancel.wait(0.25):
                self._pair = {"phase": "cancelled"}
                self._note("Pairing cancelled")
                return
            try:
                on = self._mouse.link_online()
            except OSError:                          # receiver unplugged mid-way
                self._mouse.close()
                self._pair = {"phase": "failed", "reason": "unplugged"}
                return
            if on is False and not dropped:
                dropped = True
                self._pair["dropped"] = True
            # Give the receiver a moment to drop the old link so an already-linked mouse
            # doesn't count as a new pairing.
            if on and (dropped or time.time() - t0 >= 1.5):
                took = round(time.time() - t0, 1)
                self._note(f"Pairing: mouse connected in {took} s")
                res = None
                if apply_after:
                    self._pair = {"phase": "applying", "took": took}
                    time.sleep(0.6)
                    res = self._apply_profile(self._store.data["profiles"][self._store.data["active"]])
                self._pair = {"phase": "paired", "took": took, "applied": res,
                              "profile": self._store.data["active"]}
                return
        self._pair = {"phase": "failed", "reason": "timeout"}
        self._note("Pairing: no mouse found")

    # ------------------------------------------------------------ macros & actions
    def save_macro(self, macro):
        mid = macro.get("id") or uuid.uuid4().hex[:10]
        steps = [s for s in macro.get("steps", []) if isinstance(s, dict) and s.get("t") in
                 ("key", "mouse", "wheel", "text", "delay")][:2000]
        self._store.data["macros"][mid] = {"id": mid, "name": (macro.get("name") or "Macro")[:40],
                                           "steps": steps}
        self._save()
        return mid

    def delete_macro(self, mid):
        self._store.data["macros"].pop(mid, None)
        for p in self._store.data["profiles"].values():
            p["actions"] = {k: v for k, v in p.get("actions", {}).items()
                            if not (v.get("type") == "macro" and v.get("macro") == mid)}
        self._save()
        return self.get_state()

    def test_macro(self, mid, delay_s=3):
        m = self._store.data["macros"].get(mid)
        if not m:
            return False
        def run():
            time.sleep(delay_s)
            MX.play_steps(m["steps"])
        threading.Thread(target=run, daemon=True).start()
        return True

    def pick_file(self):
        r = self._window.create_file_dialog(webview.OPEN_DIALOG,
                                           file_types=("Programs (*.exe;*.lnk;*.bat)", "All files (*.*)"))
        return r[0] if r else None

    # ------------------------------------------------------------ app settings
    def set_setting(self, key, value):
        sets = self._store.data["settings"]
        if key not in DEFAULT_SETTINGS:
            return False
        if key == "start_with_windows":
            value = bool(value)
            try:
                self._set_startup(value)
            except OSError as e:
                return {"error": f"Couldn't change startup: {e}"}
        sets[key] = value
        self._save()
        return True

    def _set_startup(self, on):
        core.set_startup(on)

    # ------------------------------------------------------------ updates (done by the service)
    def update_state(self):
        return core.send({"cmd": "update_state"}) or {"status": "error", "current": core.VERSION,
                                                     "error": "The background service isn't running.", "can_install": False}

    def check_update(self):
        return bool(core.send({"cmd": "update_check"}))

    def install_update(self):
        r = core.send({"cmd": "update_install"})
        return bool(r and r.get("ok"))

    def open_release(self):
        core.send({"cmd": "update_page"})

    def osd_preview(self):
        p = self._store.profile
        stages = p["dpi"]["stages"]
        i = p["dpi"]["current"]
        seg = [(x["color"], x["enabled"], j == i) for j, x in enumerate(stages)]
        r = core.send({"cmd": "osd", "big": f"{stages[i]['x']} DPI", "small": f"Stage {i + 1}",
                       "color": stages[i]["color"], "seg": seg})
        return r is not None

    def set_os(self, params):
        return winmouse.set_params(params)

    # ------------------------------------------------------------ meter
    def meter_start(self):
        self._rate_hist = []
        self._meter.start()
        return True

    def meter_stop(self):
        self._meter.stop()
        return True

    def meter_read(self):
        r = self._meter.rate()
        self._rate_hist.append(r)
        self._rate_hist = self._rate_hist[-240:]
        moving = [x for x in self._rate_hist[-40:] if x > 50]
        avg = round(sum(moving) / len(moving)) if moving else 0
        return {"rate": r, "peak": self._meter.peak, "avg": avg}

    # ------------------------------------------------------------ calibration
    def calib_start(self):
        self._meter.start()
        self._meter.record(True)
        return True

    def calib_stop(self):
        self._meter.record(False)
        self._meter.stop()
        return True

    def calib_read(self, since=0):
        return self._meter.recorded(int(since))[:4000]

    # ------------------------------------------------------------ window
    def win_min(self):
        self._frame.minimize()

    def win_drag(self):
        # Run on the UI thread: Windows' own move loop then gives Snap, Snap Layouts, drag-to-restore.
        from System import Action
        self._window.native.BeginInvoke(Action(self._frame.drag_now))

    def win_max(self):
        self._frame.toggle_max()

    def win_is_max(self):
        return self._frame.is_max()

    def win_close(self):
        self._meter.stop()
        if self._store.data["settings"].get("close_to_tray"):
            if not self._store.data.get("tray_hint_shown"):
                self._store.data["tray_hint_shown"] = True
                self._store.save()
                core.send({"cmd": "notify", "title": APP_NAME,
                           "text": "Still running in the tray so your macros keep working."})
        else:
            core.send({"cmd": "quit"})
        self._window.destroy()

    def quit(self):
        core.send({"cmd": "quit"})
        self._window.destroy()


def main():
    api = Api()
    win = webview.create_window(
        APP_NAME, os.path.join(BASE, "ui", "index.html"), js_api=api,
        width=1240, height=800, min_size=(1080, 700), frameless=True, easy_drag=False,
        background_color="#07080a")
    api._window = win
    win.events.shown += lambda: api._frame.attach()
    webview.start(debug="--debug" in sys.argv)
    os._exit(0)
