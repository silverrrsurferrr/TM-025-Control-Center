"""
Software actions for TM-025 buttons: macros, launch program, open website,
type text.

How a button triggers one: the mouse is told to send F13+slot (F13..F21) for
that button. Keyboards don't have those keys, so nothing else uses them. A
background service registers them as hotkeys (which also hides them from
other programs), then this module plays the action with SendInput.
"""
from __future__ import annotations

import ctypes
import os
import subprocess
import threading
import time
import webbrowser
from ctypes import wintypes

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

TRIGGER_HID_BASE = 0x68      # HID usage of F13
TRIGGER_VK_BASE = 0x7C       # Windows VK_F13
NUM_TRIGGERS = 9

# ---------------------------------------------------------------- SendInput
ULONG_PTR = ctypes.c_size_t
INPUT_MOUSE, INPUT_KEYBOARD = 0, 1
KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, KEYEVENTF_SCANCODE = 1, 2, 4, 8
MOUSE_FLAGS = {  # button -> (down, up, xbutton data)
    "left": (0x0002, 0x0004, 0), "right": (0x0008, 0x0010, 0), "middle": (0x0020, 0x0040, 0),
    "back": (0x0080, 0x0100, 1), "forward": (0x0080, 0x0100, 2),
}
MOUSEEVENTF_WHEEL, MOUSEEVENTF_HWHEEL = 0x0800, 0x1000
EXTENDED_VKS = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E,
                0x5B, 0x5C, 0x5D, 0x6F, 0x90, 0xA3, 0xA5}


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]


class _U(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("pad", ctypes.c_byte * 32)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("u", _U)]


user32.SendInput.argtypes = (wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
MAGIC = 0x7E025  # dwExtraInfo tag on our own keystrokes


def _send(*inputs):
    arr = (INPUT * len(inputs))(*inputs)
    user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def key(vk: int, down: bool):
    scan = user32.MapVirtualKeyW(vk, 0)
    flags = KEYEVENTF_SCANCODE if scan else 0
    if vk in EXTENDED_VKS:
        flags |= KEYEVENTF_EXTENDEDKEY
    if not down:
        flags |= KEYEVENTF_KEYUP
    i = INPUT(type=INPUT_KEYBOARD)
    i.u.ki = KEYBDINPUT(vk, scan, flags, 0, MAGIC)
    _send(i)


def mouse(button: str, down: bool):
    d, u, x = MOUSE_FLAGS[button]
    i = INPUT(type=INPUT_MOUSE)
    i.u.mi = MOUSEINPUT(0, 0, x, d if down else u, 0, MAGIC)
    _send(i)


def wheel(notches: int, horizontal=False):
    i = INPUT(type=INPUT_MOUSE)
    i.u.mi = MOUSEINPUT(0, 0, ctypes.c_uint32(int(notches) * 120).value,
                        MOUSEEVENTF_HWHEEL if horizontal else MOUSEEVENTF_WHEEL, 0, MAGIC)
    _send(i)


def type_text(text: str, delay=0.004):
    for ch in text:
        if ch == "\n":
            key(0x0D, True); key(0x0D, False)
        else:
            for down in (True, False):
                i = INPUT(type=INPUT_KEYBOARD)
                i.u.ki = KEYBDINPUT(0, ord(ch), KEYEVENTF_UNICODE | (0 if down else KEYEVENTF_KEYUP), 0, MAGIC)
                _send(i)
        time.sleep(delay)


def _sleep(ms, stop: threading.Event | None):
    end = time.perf_counter() + ms / 1000.0
    while True:
        left = end - time.perf_counter()
        if left <= 0 or (stop and stop.is_set()):
            return
        time.sleep(min(left, 0.01))


def play_steps(steps: list, stop: threading.Event | None = None, use_delays=True):
    """Play macro steps. Releases anything still held at the end."""
    held_k, held_m = set(), set()
    try:
        for s in steps:
            if stop and stop.is_set():
                break
            t = s.get("t")
            if t == "key":
                key(int(s["vk"]), bool(s["down"]))
                (held_k.add if s["down"] else held_k.discard)(int(s["vk"]))
            elif t == "mouse":
                mouse(s["b"], bool(s["down"]))
                (held_m.add if s["down"] else held_m.discard)(s["b"])
            elif t == "wheel":
                wheel(int(s.get("n", 1)), s.get("h", False))
            elif t == "text":
                type_text(s.get("s", ""))
            elif t == "delay":
                if use_delays:
                    _sleep(int(s.get("ms", 0)), stop)
            if t != "delay" and not use_delays:
                time.sleep(0.01)
    finally:
        for vk in held_k:
            key(vk, False)
        for b in held_m:
            mouse(b, False)


def launch(path: str):
    if path:
        os.startfile(path)  # opens exactly what the user picked


def open_url(url: str):
    if url.startswith(("http://", "https://")):
        webbrowser.open(url)


# ---------------------------------------------------------------- runner
class ActionRunner:
    """Turns trigger presses into actions according to each action's mode."""

    def __init__(self, resolve):
        self.resolve = resolve            # slot -> (action dict, macros dict) or None
        self.running = {}                 # slot -> (thread, stop event)
        self.held = set()
        self.on_event = None              # callback(text) for the UI / notifications
        self.on_thread_start = None       # e.g. opt the playback thread out of efficiency mode

    def _loop(self, slot, act, macros, stop):
        try:
            if self.on_thread_start:
                self.on_thread_start()
            typ = act.get("type")
            if typ == "macro":
                m = macros.get(act.get("macro"))
                if not m:
                    return
                steps = m.get("steps", [])
                mode = act.get("mode", "once")
                count = max(1, int(act.get("count", 1)))
                if mode in ("while_held", "toggle"):
                    while not stop.is_set():
                        play_steps(steps, stop, act.get("delays", True))
                        if not steps:
                            break
                else:
                    for _ in range(count if mode == "repeat" else 1):
                        if stop.is_set():
                            break
                        play_steps(steps, stop, act.get("delays", True))
            elif typ == "text":
                type_text(act.get("text", ""))
            elif typ == "launch":
                launch(act.get("path", ""))
            elif typ == "url":
                open_url(act.get("url", ""))
        except Exception as e:
            if self.on_event:
                self.on_event(f"Action failed: {e}")
        finally:
            cur = self.running.get(slot)
            if cur and cur[1] is stop:
                self.running.pop(slot, None)

    def press(self, slot, down: bool):
        if down:
            if slot in self.held:          # key repeat from holding: ignore
                return
            self.held.add(slot)
        else:
            self.held.discard(slot)
        r = self.resolve(slot)
        if not r:
            return
        act, macros = r
        mode = act.get("mode", "once") if act.get("type") == "macro" else "once"
        cur = self.running.get(slot)
        if down:
            if mode == "toggle" and cur:
                cur[1].set()
                return
            if cur:                        # still running: don't stack copies
                return
            stop = threading.Event()
            th = threading.Thread(target=self._loop, args=(slot, act, macros, stop), daemon=True)
            self.running[slot] = (th, stop)
            th.start()
        elif mode == "while_held" and cur:
            cur[1].set()

    def stop_all(self):
        for _, stop in list(self.running.values()):
            stop.set()
