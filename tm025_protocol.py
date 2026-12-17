"""
TM-025 wireless mouse HID protocol (also sold as Saiggi, MiniLuxis and other brands).

Worked out by reading the maker's own driver (GamingMS.exe from
"TM-025 Mouse Driver V2.1.3", Shenzhen Torich / Chunqiu Electronics).
Only commands the official driver itself sends are used here. The
firmware-update commands (report 0xBF) are deliberately NOT implemented.

Receiver: VID 0x04F3, PID 0x026D / 0x026E / 0x026F.
Two vendor collections (usage page 0x000A):
  * status   - input report 0x04, 32 bytes, sent by the mouse
  * settings - feature report 0x06, 32 bytes, command + reply

Command frame (feature report 0x06, 32 bytes):
  [0] 0x06  report id
  [1] cmd
  [2] sequence counter (increments every command)
  [3] sub/length byte (1 for single-value commands, 0x02/0x12 for DPI X/Y)
  [4] checksum = sum of all 32 bytes (with [4] = 0) & 0xFF
  [5..] payload
The driver then waits, reads feature report 0x06 back, and treats a
non-zero byte [1] as "acknowledged". All zeros = mouse asleep/offline.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

import hid

VID = 0x04F3
PIDS = (0x026F, 0x026E, 0x026D)
VENDOR_PAGE = 0x000A

# Confirmed by recording the official driver (GamingMS.exe 2.1.3).
CMD_BUTTONS = 0x01     # 9 slots x 3 bytes [type, a, b]
CMD_DPI = 0x02         # sub 0x02 = X, 0x12 = Y
CMD_POLLING = 0x04     # [code]
CMD_LIGHTING = 0x06    # [0, mode, 0x42, 0x01]
CMD_SLEEP = 0x07       # [minutes, lights_off_while_moving]
CMD_SENSOR = 0x08      # [angle_snap, motion_sync, ripple]

# Receiver link and pairing, also from GamingMS.exe (its "Pairing Tool").
#   Feature report 0x05 (32 bytes): "05 '1' '0' '1' '0' <link> ...", link != 0 = mouse online.
#   Feature report 0xBC (8 bytes):  "BC 03 00 00 00 00 00 00" puts the receiver in pairing mode.
# The official tool sends 0xBC once, then checks report 0x05 every second for 25 s.
REPORT_LINK = 0x05
REPORT_PAIR = 0xBC
PAIR_START = bytes([REPORT_PAIR, 0x03, 0, 0, 0, 0, 0, 0])

POLLING_CODES = {125: 0x08, 250: 0x04, 500: 0x02, 1000: 0x01}
POLLING_FROM_CODE = {v: k for k, v in POLLING_CODES.items()}
POLLING_FROM_CODE.update({0x11: 2000, 0x12: 4000, 0x14: 8000})
MAX_RATE_FROM_CLASS = {0x01: 1000, 0x02: 2000, 0x04: 4000, 0x08: 8000}

LIGHTING_MODES = {"Off": 0, "Breathing": 2, "Steady": 3}
SLEEP_RANGE = (1, 6)   # minutes, as offered by the official driver

# Button function codes: 3 bytes [type, a, b] stored as one int, sent big-endian.
#   0x10 mouse button   0x30 fire key [interval, repeats]   0x40 DPI action
#   0x50 DPI lock [step]   0x60 special   0x70 key combo [modifiers, HID key]
#   0x80 media/consumer key [usage lo, usage hi]   0x000000 disabled
BUTTON_FUNCS = {
    "Left click": 0x100100, "Right click": 0x100200, "Middle click": 0x100400,
    "Back": 0x100800, "Forward": 0x101000,
    "Scroll up": 0x102000, "Scroll down": 0x104000,
    "Scroll left": 0x600600, "Scroll right": 0x600700,
    "DPI cycle": 0x400100, "DPI up": 0x400200, "DPI down": 0x400300,
    "Triple click": 0x303203,
    "Play / Pause": 0x80CD00, "Next track": 0x80B500, "Previous track": 0x80B600,
    "Stop": 0x80B700, "Mute": 0x80E200, "Volume up": 0x80E900, "Volume down": 0x80EA00,
    "Media player": 0x808301, "Mail": 0x808A01, "Calculator": 0x809201,
    "This PC": 0x809401,
    "Show desktop": 0x600800, "Close window": 0x70043D, "Minimize": 0x700851,
    "Maximize": 0x700852, "Run dialog": 0x700815,
    "Copy": 0x700106, "Paste": 0x700119, "Cut": 0x70011B, "Select all": 0x700104,
    "Undo": 0x70011D, "Save": 0x700116, "New": 0x700111, "Open": 0x700112,
    "Print": 0x700113,
    "Disabled": 0x000000,
}
BUTTON_GROUPS = {
    "Mouse": ["Left click", "Right click", "Middle click", "Back", "Forward", "Triple click"],
    "Scroll": ["Scroll up", "Scroll down", "Scroll left", "Scroll right"],
    "Sensitivity": ["DPI cycle", "DPI up", "DPI down"],
    "Media": ["Play / Pause", "Next track", "Previous track", "Stop", "Mute",
              "Volume up", "Volume down", "Media player"],
    "Windows": ["Show desktop", "Close window", "Minimize", "Maximize", "Run dialog",
                "This PC", "Mail", "Calculator"],
    "Editing": ["Copy", "Paste", "Cut", "Select all", "Undo", "Save", "New", "Open", "Print"],
    "Other": ["Disabled"],
}
LEFT_CLICK = 0x100100
# Slot order in the firmware's table -> physical buttons 1,2,3,7,6,4,5,9,8 (slot 8 = wheel rolled left, 7 = right)
DEFAULT_BUTTONS = [0x100100, 0x100200, 0x100400, 0x100800, 0x101000,
                   0x600800, 0x400100, 0x600700, 0x600600]
# The factory sends the thumb wheel's two directions backwards (rolling left scrolls right).
FACTORY_WHEEL = [0x600600, 0x600700]
NUM_SLOTS = 9
# Key-combo modifier bits (HID)
MODS = {"Ctrl": 0x01, "Shift": 0x02, "Alt": 0x04, "Win": 0x08}


def fire_code(interval: int, repeats: int) -> int:
    return (0x30 << 16) | (max(5, min(255, interval)) << 8) | max(0, min(255, repeats))


def combo_code(mods: int, key: int) -> int:
    return (0x70 << 16) | ((mods & 0x0F) << 8) | (key & 0xFF)


def dpilock_code(step: int) -> int:
    return (0x50 << 16) | ((step & 0xFF) << 8)


# Sensor code (status byte 9) -> (name, list of DPI values by step index).
# DPI step index is what goes on the wire; the list comes from the driver.
def _linear(n, start=100, step=100):
    return [start + step * i for i in range(n)]

SENSORS = {
    0x20: ("PAW3220", _linear(80)),            # 100-8000
    0x12: ("PAW3212", _linear(48)),            # 100-4800
    0x09: ("3809", _linear(60)),               # 100-6000
    0x06: ("PMW3205", _linear(128)),           # 100-12800
    0x11: ("PAW3311", _linear(240)),           # 100-24000
    0x04: ("3104", _linear(44) + [4500, 4800, 5500, 6000]),
}
DEFAULT_SENSOR = 0x20

MAX_STAGES = 7
TM025_MAX_HZ = 1000   # reported by the mouse (status byte 8 = 0x01)


@dataclass
class Status:
    raw: bytes = b""
    dpi_stage: int | None = None       # 0-based
    polling_hz: int | None = None
    max_polling_hz: int | None = None
    profile: int | None = None         # 1-based
    sensor_code: int | None = None
    awake: bool = True                 # byte 1: 1 = awake and listening, 0 = asleep
    when: float = 0.0

    @property
    def sensor_name(self):
        s = SENSORS.get(self.sensor_code)
        return s[0] if s else (f"unknown (0x{self.sensor_code:02X})"
                               if self.sensor_code is not None else "unknown")


def parse_status(r: bytes) -> Status | None:
    if len(r) < 10 or r[0] != 0x04:
        return None
    return Status(raw=bytes(r), dpi_stage=r[2],
                  polling_hz=POLLING_FROM_CODE.get(r[3]),
                  max_polling_hz=MAX_RATE_FROM_CLASS.get(r[8]),
                  profile=r[7] or None, sensor_code=r[9], awake=r[1] == 1, when=time.time())


class NotFound(Exception):
    pass


class NoReply(Exception):
    pass


class TM025:
    def __init__(self):
        self.status_dev = None
        self.cfg_dev = None
        self.pid = None
        self.seq = 0
        self.lock = threading.Lock()
        self.last_status: Status | None = None

    # ---------- connection ----------
    def open(self):
        self.close()
        for pid in PIDS:
            cols = [d for d in hid.enumerate(VID, pid) if d["usage_page"] == VENDOR_PAGE]
            if not cols:
                continue
            cfg = st = None
            for d in cols:
                h = hid.device()
                try:
                    h.open_path(d["path"])
                except OSError:
                    continue
                try:
                    h.get_feature_report(0x06, 32)
                    if cfg is None:
                        cfg = h
                        continue
                except OSError:
                    pass
                if st is None:
                    st = h
                else:
                    h.close()
            if cfg:
                self.cfg_dev, self.status_dev, self.pid = cfg, st, pid
                if st:
                    st.set_nonblocking(1)
                return pid
            for h in (cfg, st):
                if h:
                    h.close()
        raise NotFound("TM-025 receiver (04F3:026D/026E/026F) not found")

    def close(self):
        for h in (self.cfg_dev, self.status_dev):
            try:
                if h:
                    h.close()
            except Exception:
                pass
        self.cfg_dev = self.status_dev = None

    @property
    def connected(self):
        return self.cfg_dev is not None

    # ---------- receiver link / pairing ----------
    def link_online(self) -> bool | None:
        """True if the receiver has a mouse linked, False if not, None if unknown."""
        if not self.cfg_dev:
            return None
        with self.lock:
            r = bytes(self.cfg_dev.get_feature_report(REPORT_LINK, 32))
        if len(r) > 5 and r[0] == REPORT_LINK and r[1:5] == b"1010":
            return r[5] != 0
        return None

    def start_pairing(self):
        """Put the receiver in pairing mode (the mouse must be in pairing mode too)."""
        if not self.cfg_dev:
            raise NotFound("not connected")
        with self.lock:
            self.cfg_dev.send_feature_report(PAIR_START)

    # ---------- low level ----------
    def build(self, cmd: int, payload: bytes = b"", sub: int = 1) -> bytes:
        if len(payload) > 27:
            raise ValueError("payload too long")
        p = bytearray(32)
        p[0], p[1], p[2], p[3] = 0x06, cmd, self.seq & 0xFF, sub
        p[5:5 + len(payload)] = payload
        p[4] = sum(p) & 0xFF
        self.seq = (self.seq + 1) & 0xFF
        return bytes(p)

    def command(self, cmd: int, payload: bytes = b"", sub: int = 1,
                wait: float = 0.06, retries: int = 4) -> bytes:
        """Send a command the same way the official driver does and return
        its reply. Raises NoReply if the mouse never acknowledges."""
        if not self.connected:
            raise NotFound("not connected")
        with self.lock:
            for _ in range(retries):
                pkt = self.build(cmd, payload, sub)
                self.cfg_dev.send_feature_report(pkt)
                time.sleep(wait)
                r = bytes(self.cfg_dev.get_feature_report(0x06, 32))
                if len(r) > 1 and r[1] != 0:
                    return r
                time.sleep(0.06)
        raise NoReply("Mouse didn't answer. It is probably asleep: move it or "
                      "click a button, then try again.")

    def poll_status(self) -> Status | None:
        """Drain any status reports the mouse has sent (non-blocking)."""
        if not self.status_dev:
            return None
        latest = None
        try:
            for _ in range(50):
                r = self.status_dev.read(64)
                if not r:
                    break
                s = parse_status(bytes(r))
                if s:
                    latest = s
        except OSError:
            pass
        if latest:
            self.last_status = latest
        return latest

    def wait_status(self, timeout_ms: int) -> Status | None:
        """Sleep until the mouse sends a status report (or timeout). Uses no CPU while waiting."""
        if not self.status_dev:
            return None
        r = self.status_dev.read(64, timeout_ms)       # raises OSError if unplugged
        s = parse_status(bytes(r)) if r else None
        if s:
            self.last_status = s
        return s

    # ---------- features ----------
    def set_polling(self, hz: int) -> bytes:
        return self.command(CMD_POLLING, bytes([POLLING_CODES[hz]]))

    def set_dpi(self, x_steps: list[int], y_steps: list[int],
                enabled_mask: int, current: int):
        """x_steps / y_steps: up to 7 step indexes (see SENSORS)."""
        def pairs(steps):
            b = bytearray(14)
            for i, s in enumerate(steps[:MAX_STAGES]):
                b[2 * i] = s & 0xFF
                b[2 * i + 1] = (s >> 8) & 0xFF
            return bytes(b)
        head = bytes([current & 0xFF, enabled_mask & 0xFF])
        r1 = self.command(CMD_DPI, head + pairs(x_steps), sub=0x02)
        r2 = self.command(CMD_DPI, head + pairs(y_steps), sub=0x12)
        return r1, r2

    def set_buttons(self, codes: list[int]) -> bytes:
        if len(codes) != NUM_SLOTS:
            raise ValueError("need 9 button codes")
        if LEFT_CLICK not in codes:
            raise ValueError("At least one button must stay Left click.")
        b = b"".join(int(c).to_bytes(3, "big") for c in codes)
        return self.command(CMD_BUTTONS, b)

    def set_sensor(self, angle_snap: bool, motion_sync: bool, ripple: bool) -> bytes:
        return self.command(CMD_SENSOR, bytes([int(angle_snap), int(motion_sync), int(ripple)]))

    def set_lighting(self, mode: str) -> bytes:
        return self.command(CMD_LIGHTING, bytes([0, LIGHTING_MODES[mode], 0x42, 0x01]))

    def set_sleep(self, minutes: int, lights_off_while_moving: bool = False) -> bytes:
        # Second byte is the driver's "lighting off while mouse move" option. Leaving it on
        # keeps the side display dark during normal use, so it defaults to off.
        lo, hi = SLEEP_RANGE
        return self.command(CMD_SLEEP, bytes([max(lo, min(hi, int(minutes))), int(bool(lights_off_while_moving))]))


# ---------- high-level ----------
# Physical button (as numbered on the mouse) -> slot in the firmware table.
BUTTON_SLOTS_FULL = [
    {"phys": "L", "slot": 0}, {"phys": "R", "slot": 1}, {"phys": "M", "slot": 2},
    {"phys": "T1", "slot": 5}, {"phys": "T2", "slot": 6},
    {"phys": "S1", "slot": 4}, {"phys": "S2", "slot": 3},
    {"phys": "W1", "slot": 8}, {"phys": "W2", "slot": 7},
]
CAPS = {"write": True, "buttons": True, "note": ""}


def dpi_step(sensor_code, value):
    lst = SENSORS.get(sensor_code, SENSORS[DEFAULT_SENSOR])[1]
    return min(range(len(lst)), key=lambda k: abs(lst[k] - value))


def apply_profile(m: "TM025", p: dict) -> list:
    done = []
    sensor = (m.last_status.sensor_code if m.last_status and m.last_status.sensor_code in SENSORS
              else DEFAULT_SENSOR)
    m.set_polling(int(p["polling_hz"])); done.append(f"{p['polling_hz']} Hz")
    st = p["dpi"]["stages"]
    mask = sum(1 << i for i, s in enumerate(st) if s["enabled"]) or 1
    m.set_dpi([dpi_step(sensor, s["x"]) for s in st], [dpi_step(sensor, s["y"]) for s in st],
              mask, p["dpi"]["current"])
    done.append("DPI")
    btn = list(p.get("buttons") or DEFAULT_BUTTONS)
    if len(btn) == NUM_SLOTS and all(b is not None for b in btn):
        m.set_buttons(btn); done.append("buttons")
    sn = p.get("sensor", {})
    m.set_sensor(sn.get("angle_snap", False), sn.get("motion_sync", True), sn.get("ripple", False))
    done.append("sensor")
    m.set_sleep(p.get("sleep_min", 1)); done.append("sleep timer")
    # Side display (DPI / polling / battery screen by the thumb buttons): always enabled.
    m.set_lighting("Steady"); done.append("display")
    return done


# ---------- tiny CLI for testing ----------
if __name__ == "__main__":
    import sys
    m = TM025()
    print("receiver PID: %04X" % m.open())
    arg = sys.argv[1:] or ["status"]
    if arg[0] == "status":
        time.sleep(0.3)
        print(m.poll_status())
    elif arg[0] == "rate":
        print(m.set_polling(int(arg[1])).hex(" "))
