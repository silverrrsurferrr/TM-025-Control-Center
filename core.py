"""Shared by the background service and the control window: settings store,
profile helpers and the tiny message channel between the two processes."""
import copy
import getpass
import json
import os
import sys
import threading

import macros as MX
import tm025_protocol as P

APP_NAME = "TM-025 Control Center"
VERSION = "1.4.2"
REPO = "silverrrsurferrr/TM-025-Control-Center"
DEFAULT_SETTINGS = {"close_to_tray": True, "start_with_windows": False,
                    "osd": True, "battery_alert": 15, "auto_update": True}
BASE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "TM025Control")
DATA_FILE = os.path.join(DATA_DIR, "settings.json")
STAGE_COLORS = ["#ff4d4d", "#3ddc84", "#4d8dff", "#2fe0e0", "#ffd84d", "#ff4dff", "#ffffff"]
PIPE = "\\\\.\\pipe\\TM025Control-" +"".join(c for c in getpass.getuser() if c.isalnum())


def default_profile(name="Default"):
    # Matches the TM-025's factory setup, so the first Apply changes nothing unexpected.
    dpis = [400, 800, 1600, 2400, 3200, 6400, 8000]
    return {
        "name": name,
        "polling_hz": 1000,
        "dpi": {"xy_independent": False, "current": 2,
                "stages": [{"x": d, "y": d, "enabled": True, "color": STAGE_COLORS[i]}
                           for i, d in enumerate(dpis)]},
        "buttons": list(P.DEFAULT_BUTTONS),
        "sensor": {"angle_snap": False, "motion_sync": True, "ripple": False},
        "sleep_min": 1,
        "actions": {},          # slot (str) -> software action (macro, launch, url, text)
        "apps": [],
        "wheel_fix": True,      # thumb wheel already stored the right way round (see normalize)
    }


def normalize(p):
    """Bring a saved profile up to the current format."""
    d = default_profile(p.get("name", "Default"))
    for k in ("polling_hz", "dpi", "sensor", "sleep_min", "actions", "apps", "name"):
        if k in p:
            d[k] = p[k]
    b = p.get("buttons") or []
    if len(b) == P.NUM_SLOTS and all(x is not None for x in b):
        d["buttons"] = list(b)
        # Up to 1.4.1 the thumb wheel was stored backwards. Turn untouched wheels round, once.
        if not p.get("wheel_fix") and d["buttons"][7:9] == P.FACTORY_WHEEL:
            d["buttons"][7:9] = P.DEFAULT_BUTTONS[7:9]
    if d["polling_hz"] not in P.POLLING_CODES:
        d["polling_hz"] = 1000
    d["actions"] = {k: v for k, v in (d.get("actions") or {}).items()
                    if k.isdigit() and 0 <= int(k) < P.NUM_SLOTS and isinstance(v, dict)}
    return d


def effective(p):
    """Profile as sent to the mouse: buttons with a software action send F13+slot."""
    q = copy.deepcopy(p)
    for k in p.get("actions", {}):
        q["buttons"][int(k)] = P.combo_code(0, MX.TRIGGER_HID_BASE + int(k))
    if P.LEFT_CLICK not in q["buttons"]:
        q["buttons"] = list(p["buttons"])
    return q


class Store:
    """settings.json, shared by both processes. refresh() picks up the other one's edits."""

    def __init__(self):
        self.lock = threading.RLock()
        self._mtime = None
        self.wheel_fixed = False        # True when loading turned a backwards thumb wheel round
        self.data = self._load()

    def _stat(self):
        try:
            return os.stat(DATA_FILE).st_mtime_ns
        except OSError:
            return None

    def _load(self):
        self._mtime = self._stat()
        try:
            with open(DATA_FILE, encoding="utf-8") as f:
                d = json.load(f)
            if d.get("profiles"):
                old = d["profiles"]
                d["profiles"] = {n: normalize(q) for n, q in old.items()}
                a = d.get("active")
                if a in old and d["profiles"][a]["buttons"] != old[a].get("buttons"):
                    self.wheel_fixed = True
                d.setdefault("macros", {})
                d["settings"] = {**DEFAULT_SETTINGS, **d.get("settings", {})}
                if d.get("active") not in d["profiles"]:
                    d["active"] = next(iter(d["profiles"]))
                return d
        except (OSError, ValueError):
            pass
        return {"active": "Default", "profiles": {"Default": default_profile()},
                "auto_switch": False, "apply_on_switch": True,
                "macros": {}, "settings": dict(DEFAULT_SETTINGS)}

    def refresh(self):
        """Reload if the other process changed the file. Returns True if it did."""
        with self.lock:
            if self._stat() != self._mtime:
                self.data = self._load()
                return True
        return False

    def save(self):
        with self.lock:
            os.makedirs(DATA_DIR, exist_ok=True)
            tmp = DATA_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(self.data, f, indent=2)
            os.replace(tmp, DATA_FILE)
            self._mtime = self._stat()

    @property
    def profile(self):
        return self.data["profiles"][self.data["active"]]


def send(msg, timeout=1.5):
    """Send one request to the background service. Returns its reply, or None if it isn't running."""
    from multiprocessing.connection import Client
    try:
        c = Client(PIPE)
    except OSError:
        return None
    try:
        c.send_bytes(json.dumps(msg).encode())
        if c.poll(timeout):
            return json.loads(c.recv_bytes())
    except (OSError, EOFError, ValueError):
        pass
    finally:
        c.close()
    return None


# ---------------------------------------------------------------- start with Windows
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"


def set_startup(on):
    """Add or remove the startup entry. It always points at the exe that is running now."""
    import winreg
    exe = sys.executable if getattr(sys, "frozen", False) else None
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            if not exe:
                raise OSError("only available in the installed app (.exe)")
            winreg.SetValueEx(k, APP_NAME, 0, winreg.REG_SZ, f'"{exe}" --tray')
        else:
            try:
                winreg.DeleteValue(k, APP_NAME)
            except FileNotFoundError:
                pass
