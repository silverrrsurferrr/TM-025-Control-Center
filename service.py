"""
Background service: tray icon, button actions (macros etc.), per-app profile
switching, on-screen display and low-battery alerts.

Built to cost next to nothing while it waits:
  * no web engine: the control window is a separate process that only exists
    while it is open;
  * everything is event driven. One native thread sleeps in GetMessage, the
    status thread sleeps inside a blocking HID read, the message thread sleeps
    on a named pipe. Nothing polls on a timer while idle;
  * buttons are caught with RegisterHotKey (only F13..F21, only the slots that
    have an action), not a global keyboard hook, so normal typing never passes
    through this process;
  * Windows "efficiency mode" (EcoQoS) for the process, switched off for the
    threads that play macros so their timing stays exact;
  * memory is handed back to Windows after start-up and after each pop-up.
"""
import collections
import ctypes
import json
import os
import subprocess
import sys
import threading
import time
from ctypes import wintypes as W

import core
import macros as MX
import tm025_protocol as P
import updater as UP

JUST_UPDATED = False      # set by app.py when this start follows a self-update

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
shell32 = ctypes.WinDLL("shell32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
WINEVENTPROC = ctypes.WINFUNCTYPE(None, W.HANDLE, W.DWORD, W.HWND, W.LONG, W.LONG, W.DWORD, W.DWORD)

WM_DESTROY, WM_CLOSE, WM_NULL = 0x0002, 0x0010, 0x0000
WM_COMMAND, WM_TIMER, WM_HOTKEY = 0x0111, 0x0113, 0x0312
WM_LBUTTONUP, WM_RBUTTONUP, WM_CONTEXTMENU = 0x0202, 0x0205, 0x007B
WM_APP = 0x8000
WM_TRAY, WM_CALL = WM_APP + 1, WM_APP + 2
MOD_NOREPEAT = 0x4000
EVENT_SYSTEM_FOREGROUND = 0x0003
NIM_ADD, NIM_MODIFY, NIM_DELETE = 0, 1, 2
NIF_MESSAGE, NIF_ICON, NIF_TIP, NIF_INFO, NIF_SHOWTIP = 0x1, 0x2, 0x4, 0x10, 0x80
NIIF_INFO, NIIF_WARNING = 1, 2
MF_STRING, MF_POPUP, MF_SEPARATOR, MF_GRAYED, MF_BYCOMMAND = 0x0, 0x10, 0x800, 0x1, 0x0
TPM_RIGHTBUTTON, TPM_RETURNCMD, TPM_NONOTIFY = 0x2, 0x100, 0x80
WS_POPUP = 0x80000000
WS_EX_LAYERED, WS_EX_TOPMOST, WS_EX_TOOLWINDOW = 0x80000, 0x8, 0x80
WS_EX_TRANSPARENT, WS_EX_NOACTIVATE = 0x20, 0x8000000
SW_HIDE, SW_SHOWNOACTIVATE, SW_RESTORE = 0, 4, 9
ULW_ALPHA = 2
TIMER_KEYS, TIMER_TRIM, TIMER_OSD = 1, 2, 3
CMD_OPEN, CMD_QUIT, CMD_PROFILE = 1, 2, 100


class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [("cbSize", W.UINT), ("style", W.UINT), ("lpfnWndProc", WNDPROC),
                ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                ("hInstance", W.HINSTANCE), ("hIcon", W.HICON), ("hCursor", W.HANDLE),
                ("hbrBackground", W.HBRUSH), ("lpszMenuName", W.LPCWSTR),
                ("lpszClassName", W.LPCWSTR), ("hIconSm", W.HICON)]


class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [("cbSize", W.DWORD), ("hWnd", W.HWND), ("uID", W.UINT), ("uFlags", W.UINT),
                ("uCallbackMessage", W.UINT), ("hIcon", W.HICON), ("szTip", W.WCHAR * 128),
                ("dwState", W.DWORD), ("dwStateMask", W.DWORD), ("szInfo", W.WCHAR * 256),
                ("uVersion", W.UINT), ("szInfoTitle", W.WCHAR * 64), ("dwInfoFlags", W.DWORD),
                ("guidItem", ctypes.c_byte * 16), ("hBalloonIcon", W.HICON)]


class MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", W.DWORD), ("rcMonitor", W.RECT), ("rcWork", W.RECT), ("dwFlags", W.DWORD)]


class BLENDFUNCTION(ctypes.Structure):
    _fields_ = [("BlendOp", ctypes.c_ubyte), ("BlendFlags", ctypes.c_ubyte),
                ("SourceConstantAlpha", ctypes.c_ubyte), ("AlphaFormat", ctypes.c_ubyte)]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", W.DWORD), ("biWidth", W.LONG), ("biHeight", W.LONG), ("biPlanes", W.WORD),
                ("biBitCount", W.WORD), ("biCompression", W.DWORD), ("biSizeImage", W.DWORD),
                ("biXPelsPerMeter", W.LONG), ("biYPelsPerMeter", W.LONG), ("biClrUsed", W.DWORD),
                ("biClrImportant", W.DWORD)]


class POWER_THROTTLING(ctypes.Structure):
    _fields_ = [("Version", W.ULONG), ("ControlMask", W.ULONG), ("StateMask", W.ULONG)]


def _sig(fn, res, *args):
    fn.restype, fn.argtypes = res, args


_sig(user32.DefWindowProcW, LRESULT, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
_sig(user32.CreateWindowExW, W.HWND, W.DWORD, W.LPCWSTR, W.LPCWSTR, W.DWORD, ctypes.c_int,
     ctypes.c_int, ctypes.c_int, ctypes.c_int, W.HWND, W.HMENU, W.HINSTANCE, W.LPVOID)
_sig(user32.RegisterClassExW, W.ATOM, ctypes.POINTER(WNDCLASSEXW))
_sig(user32.PostMessageW, W.BOOL, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
_sig(user32.SetTimer, ctypes.c_size_t, W.HWND, ctypes.c_size_t, W.UINT, W.LPVOID)
_sig(user32.KillTimer, W.BOOL, W.HWND, ctypes.c_size_t)
_sig(user32.RegisterHotKey, W.BOOL, W.HWND, ctypes.c_int, W.UINT, W.UINT)
_sig(user32.UnregisterHotKey, W.BOOL, W.HWND, ctypes.c_int)
_sig(user32.CreatePopupMenu, W.HMENU)
_sig(user32.AppendMenuW, W.BOOL, W.HMENU, W.UINT, ctypes.c_size_t, W.LPCWSTR)
_sig(user32.CheckMenuRadioItem, W.BOOL, W.HMENU, W.UINT, W.UINT, W.UINT, W.UINT)
_sig(user32.SetMenuDefaultItem, W.BOOL, W.HMENU, W.UINT, W.UINT)
_sig(user32.TrackPopupMenu, W.BOOL, W.HMENU, W.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int,
     W.HWND, W.LPVOID)
_sig(user32.DestroyMenu, W.BOOL, W.HMENU)
_sig(user32.LoadImageW, W.HANDLE, W.HINSTANCE, W.LPCWSTR, W.UINT, ctypes.c_int, ctypes.c_int, W.UINT)
_sig(user32.SetWinEventHook, W.HANDLE, W.DWORD, W.DWORD, W.HMODULE, WINEVENTPROC, W.DWORD, W.DWORD, W.DWORD)
_sig(user32.UnhookWinEvent, W.BOOL, W.HANDLE)
_sig(user32.FindWindowW, W.HWND, W.LPCWSTR, W.LPCWSTR)
_sig(user32.ShowWindow, W.BOOL, W.HWND, ctypes.c_int)
_sig(user32.SetForegroundWindow, W.BOOL, W.HWND)
_sig(user32.DestroyWindow, W.BOOL, W.HWND)
_sig(user32.MonitorFromPoint, W.HANDLE, W.POINT, W.DWORD)
_sig(user32.GetMonitorInfoW, W.BOOL, W.HANDLE, ctypes.POINTER(MONITORINFO))
_sig(user32.GetDC, W.HDC, W.HWND)
_sig(user32.ReleaseDC, ctypes.c_int, W.HWND, W.HDC)
_sig(user32.UpdateLayeredWindow, W.BOOL, W.HWND, W.HDC, ctypes.POINTER(W.POINT), ctypes.POINTER(W.SIZE),
     W.HDC, ctypes.POINTER(W.POINT), W.DWORD, ctypes.POINTER(BLENDFUNCTION), W.DWORD)
_sig(user32.GetAsyncKeyState, ctypes.c_short, ctypes.c_int)
_sig(user32.GetWindowThreadProcessId, W.DWORD, W.HWND, ctypes.POINTER(W.DWORD))
_sig(shell32.Shell_NotifyIconW, W.BOOL, W.DWORD, ctypes.POINTER(NOTIFYICONDATAW))
_sig(gdi32.CreateCompatibleDC, W.HDC, W.HDC)
_sig(gdi32.CreateDIBSection, W.HBITMAP, W.HDC, ctypes.c_void_p, W.UINT, ctypes.POINTER(ctypes.c_void_p),
     W.HANDLE, W.DWORD)
_sig(gdi32.SelectObject, W.HGDIOBJ, W.HDC, W.HGDIOBJ)
_sig(gdi32.DeleteObject, W.BOOL, W.HGDIOBJ)
_sig(gdi32.DeleteDC, W.BOOL, W.HDC)
_sig(kernel32.GetModuleHandleW, W.HMODULE, W.LPCWSTR)
_sig(kernel32.OpenProcess, W.HANDLE, W.DWORD, W.BOOL, W.DWORD)
_sig(kernel32.CloseHandle, W.BOOL, W.HANDLE)
_sig(kernel32.QueryFullProcessImageNameW, W.BOOL, W.HANDLE, W.DWORD, W.LPWSTR, ctypes.POINTER(W.DWORD))
_sig(kernel32.CreateMutexW, W.HANDLE, W.LPVOID, W.BOOL, W.LPCWSTR)
_sig(psapi.EmptyWorkingSet, W.BOOL, W.HANDLE)

HINST = kernel32.GetModuleHandleW(None)
MX_SLOT_NAMES = ["1", "2", "3", "7", "6", "4", "5", "9", "8"]   # slot -> number on the mouse picture


# ---------------------------------------------------------------- small helpers
def trim_memory():
    """Give unused memory back to Windows (it comes back on demand, from RAM)."""
    try:
        psapi.EmptyWorkingSet(kernel32.GetCurrentProcess())
    except Exception:
        pass


def efficiency_mode():
    """EcoQoS for the whole process: Windows runs it on efficient cores at low clocks."""
    try:
        st = POWER_THROTTLING(1, 1, 1)
        kernel32.SetProcessInformation(kernel32.GetCurrentProcess(), 4, ctypes.byref(st), ctypes.sizeof(st))
    except Exception:
        pass


def full_speed_thread():
    """Opt the calling thread out of EcoQoS (used while a macro plays)."""
    try:
        st = POWER_THROTTLING(1, 1, 0)
        kernel32.SetThreadInformation(kernel32.GetCurrentThread(), 3, ctypes.byref(st), ctypes.sizeof(st))
    except Exception:
        pass


def exe_of(hwnd):
    pid = W.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    h = kernel32.OpenProcess(0x1000, False, pid.value)
    if not h:
        return None, pid.value
    try:
        buf = ctypes.create_unicode_buffer(1024)
        n = W.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
            return buf.value.rsplit("\\", 1)[-1].lower(), pid.value
    finally:
        kernel32.CloseHandle(h)
    return None, pid.value


def _hex(c, default=(61, 242, 163)):
    try:
        c = c.lstrip("#")
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    except Exception:
        return default


# ---------------------------------------------------------------- on-screen display
class Osd:
    """Glass pop-up drawn once with PIL into a per-pixel-alpha layered window.
    Animates with a short timer only while visible."""

    W, H, PAD = 340, 100, 24       # logical size and shadow margin

    def __init__(self, svc):
        self.svc = svc
        self.hwnd = None
        self._proc = WNDPROC(self._wndproc)
        self._bits = None
        self._t0 = 0.0
        self._hold = 1.5
        self._pos = (0, 0)
        self._size = (0, 0)
        self._fonts = {}

    def create(self):
        wc = WNDCLASSEXW(cbSize=ctypes.sizeof(WNDCLASSEXW), lpfnWndProc=self._proc,
                         hInstance=HINST, lpszClassName="TM025.OSD")
        user32.RegisterClassExW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE,
            "TM025.OSD", "TM-025 OSD", WS_POPUP, 0, 0, 1, 1, None, None, HINST, None)

    def _wndproc(self, hwnd, msg, wp, lp):
        if msg == WM_TIMER and wp == TIMER_OSD:
            self._tick()
            return 0
        return user32.DefWindowProcW(hwnd, msg, wp, lp)

    def _font(self, name, px):
        key = (name, px)
        if key not in self._fonts:
            from PIL import ImageFont
            for f in name:
                try:
                    self._fonts[key] = ImageFont.truetype(os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", f), px)
                    break
                except OSError:
                    continue
            else:
                self._fonts[key] = ImageFont.load_default()
        return self._fonts[key]

    def _monitor(self):
        pt = W.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        mon = user32.MonitorFromPoint(pt, 2)
        mi = MONITORINFO(cbSize=ctypes.sizeof(MONITORINFO))
        user32.GetMonitorInfoW(mon, ctypes.byref(mi))
        dpi = W.UINT(96)
        try:
            ctypes.windll.shcore.GetDpiForMonitor(mon, 0, ctypes.byref(dpi), ctypes.byref(W.UINT()))
        except Exception:
            pass
        return mi.rcWork, dpi.value / 96.0

    def _render(self, big, small, color, seg, s):
        from PIL import Image, ImageChops, ImageDraw, ImageFilter
        w, h, pad = int(self.W * s), int(self.H * s), int(self.PAD * s)
        r = int(20 * s)
        acc = _hex(color)
        img = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
        # soft drop shadow + accent bloom underneath the card
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(sh)
        d.rounded_rectangle([pad, pad + int(6 * s), pad + w, pad + h + int(6 * s)], r, fill=(0, 0, 0, 170))
        d.ellipse([pad + int(10 * s), pad + h - int(14 * s), pad + int(120 * s), pad + h + int(14 * s)],
                  fill=acc + (90,))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(int(12 * s))))
        # glass body: vertical gradient, accent wash from the left, hairline border, top sheen
        body = Image.linear_gradient("L").resize((w, h)).point(lambda v: v)
        top, bot = (30, 34, 42), (11, 13, 16)
        card = Image.merge("RGB", [body.point(lambda v, a=a, b=b: a + (b - a) * v // 255)
                                   for a, b in zip(top, bot)]).convert("RGBA")
        wash = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(wash).ellipse([-int(60 * s), -int(50 * s), int(150 * s), h + int(50 * s)],
                                     fill=acc + (60,))
        card.alpha_composite(wash.filter(ImageFilter.GaussianBlur(int(26 * s))))
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], r, fill=244)
        card.putalpha(mask)
        img.alpha_composite(card, (pad, pad))
        d = ImageDraw.Draw(img)
        d.rounded_rectangle([pad, pad, pad + w - 1, pad + h - 1], r, outline=(255, 255, 255, 30), width=max(1, int(s)))
        d.line([pad + r, pad + 1, pad + w - r, pad + 1], fill=(255, 255, 255, 46), width=max(1, int(s)))
        # glowing indicator
        cx, cy = pad + int(36 * s), pad + int(42 * s)
        glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(glow).ellipse([cx - int(16 * s), cy - int(16 * s), cx + int(16 * s), cy + int(16 * s)],
                                     fill=acc + (150,))
        img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(int(9 * s))))
        d = ImageDraw.Draw(img)
        d.ellipse([cx - int(11 * s), cy - int(11 * s), cx + int(11 * s), cy + int(11 * s)],
                  outline=acc + (255,), width=max(2, int(2.2 * s)))
        d.ellipse([cx - int(5 * s), cy - int(5 * s), cx + int(5 * s), cy + int(5 * s)], fill=acc + (255,))
        # text
        x = pad + int(64 * s)
        d.text((x, pad + int(17 * s)), big, font=self._font(("seguisb.ttf", "segoeuib.ttf"), int(26 * s)),
               fill=(245, 247, 250, 255))
        d.text((x, pad + int(52 * s)), small, font=self._font(("segoeui.ttf",), int(13 * s)),
               fill=(150, 158, 170, 255))
        # stage bar
        if seg:
            n = len(seg)
            x0, x1, y = x, pad + w - int(22 * s), pad + h - int(17 * s)
            gap = int(5 * s)
            sw = (x1 - x0 - gap * (n - 1)) / n
            for i, (col, on, cur) in enumerate(seg):
                a, b = int(x0 + i * (sw + gap)), int(x0 + i * (sw + gap) + sw)
                c = _hex(col)
                fill = c + (255,) if cur else (c + (95,) if on else (255, 255, 255, 22))
                d.rounded_rectangle([a, y, b, y + max(3, int(4 * s))], int(2 * s), fill=fill)
        # premultiply for UpdateLayeredWindow, BGRA order
        rr, gg, bb, aa = img.split()
        rr, gg, bb = (ImageChops.multiply(ch, aa) for ch in (rr, gg, bb))
        return Image.merge("RGBA", (bb, gg, rr, aa)).tobytes(), img.size

    def show(self, big, small="", color="#3df2a3", seg=None):
        if not self.hwnd:
            return
        work, s = self._monitor()
        data, (w, h) = self._render(big, small, color, seg, s)
        self._free()
        bmi = BITMAPINFOHEADER(biSize=ctypes.sizeof(BITMAPINFOHEADER), biWidth=w, biHeight=-h,
                               biPlanes=1, biBitCount=32)
        bits = ctypes.c_void_p()
        screen = user32.GetDC(None)
        mdc = gdi32.CreateCompatibleDC(screen)
        bmp = gdi32.CreateDIBSection(screen, ctypes.byref(bmi), 0, ctypes.byref(bits), None, 0)
        ctypes.memmove(bits, data, len(data))
        old = gdi32.SelectObject(mdc, bmp)
        user32.ReleaseDC(None, screen)
        self._bits = (mdc, bmp, old)
        self._size = (w, h)
        self._pos = ((work.left + work.right - w) // 2, work.bottom - h - int(56 * s))
        self._t0 = time.perf_counter()
        self._frame(0.0, 0)
        user32.ShowWindow(self.hwnd, SW_SHOWNOACTIVATE)
        user32.SetTimer(self.hwnd, TIMER_OSD, 15, None)

    def _frame(self, alpha, dy):
        if not self._bits:
            return
        screen = user32.GetDC(None)
        pt = W.POINT(self._pos[0], self._pos[1] + int(dy))
        size = W.SIZE(*self._size)
        src = W.POINT(0, 0)
        blend = BLENDFUNCTION(0, 0, max(0, min(255, int(alpha * 255))), 1)
        user32.UpdateLayeredWindow(self.hwnd, screen, ctypes.byref(pt), ctypes.byref(size), self._bits[0],
                                   ctypes.byref(src), 0, ctypes.byref(blend), ULW_ALPHA)
        user32.ReleaseDC(None, screen)

    def _tick(self):
        t = time.perf_counter() - self._t0
        fin, out = 0.18, 0.28
        if t < fin:                                   # rise and fade in (ease-out cubic)
            k = 1 - (1 - t / fin) ** 3
            self._frame(k, (1 - k) * 14)
        elif t < fin + self._hold:
            if t - fin < 0.02:
                self._frame(1, 0)
        elif t < fin + self._hold + out:              # fade out, drifting down a little
            k = (t - fin - self._hold) / out
            self._frame(1 - k * k, k * 6)
        else:
            user32.KillTimer(self.hwnd, TIMER_OSD)
            user32.ShowWindow(self.hwnd, SW_HIDE)
            self._free()
            self.svc.schedule_trim()

    def _free(self):
        if self._bits:
            mdc, bmp, old = self._bits
            gdi32.SelectObject(mdc, old)
            gdi32.DeleteObject(bmp)
            gdi32.DeleteDC(mdc)
            self._bits = None


# ---------------------------------------------------------------- service
class Service:
    def __init__(self):
        self.store = core.Store()
        if getattr(sys, "frozen", False) and self.store.data["settings"].get("start_with_windows"):
            try:
                core.set_startup(True)          # keep the startup entry pointing at this exe, even if it was moved
            except OSError:
                pass
        self.mouse = P.TM025()
        self.runner = MX.ActionRunner(self._resolve)
        self.runner.on_event = self._note
        self.runner.on_thread_start = full_speed_thread
        self.log = []
        self.pending = None
        self.ui = None
        self.hwnd = None
        self.osd = Osd(self)
        self._proc = WNDPROC(self._wndproc)
        self._winproc = WINEVENTPROC(self._on_foreground)
        self._winevent = None
        self._calls = collections.deque()
        self._hotkeys = set()
        self._held = set()
        self._last_stage = None
        self._last_fg = None
        self._batt_warned = False
        self._tip = None
        self._nid = None
        self._apply_lock = threading.Lock()
        self._taskbar_msg = user32.RegisterWindowMessageW("TaskbarCreated")

    # -------- plumbing
    def _note(self, text):
        self.log.append({"t": time.time(), "text": text})
        del self.log[:-30]

    def call(self, fn, *args):
        """Run fn on the native thread (safe from any thread)."""
        self._calls.append((fn, args))
        if self.hwnd:
            user32.PostMessageW(self.hwnd, WM_CALL, 0, 0)

    def schedule_trim(self, ms=4000):
        if self.hwnd:
            user32.SetTimer(self.hwnd, TIMER_TRIM, ms, None)

    def _resolve(self, slot):
        p = self.store.profile
        act = p.get("actions", {}).get(str(slot))
        return (act, self.store.data.get("macros", {})) if act else None

    # -------- window / message loop
    def run(self, open_ui):
        try:
            user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        except Exception:
            pass
        efficiency_mode()
        wc = WNDCLASSEXW(cbSize=ctypes.sizeof(WNDCLASSEXW), lpfnWndProc=self._proc,
                         hInstance=HINST, lpszClassName="TM025.Service")
        user32.RegisterClassExW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(WS_EX_TOOLWINDOW, "TM025.Service", "TM-025 Service",
                                           WS_POPUP, 0, 0, 0, 0, None, None, HINST, None)
        self.osd.create()
        self._tray_add()
        self._sync()
        threading.Thread(target=self._status_loop, daemon=True, name="status").start()
        threading.Thread(target=self._pipe_loop, daemon=True, name="pipe").start()
        if self.store.wheel_fixed:
            self.store.save()
            threading.Thread(target=self._send_wheel_fix, daemon=True).start()
        self.upd = UP.Updater(core.REPO, "TM-025-Control-Center.exe", core.VERSION)
        UP.auto_loop(self.upd,
                     wanted=lambda: self.store.data["settings"].get("auto_update", True),
                     can_install_now=lambda: not (self.ui and self.ui.poll() is None),
                     do_install=lambda: self._install_update(False),
                     on_available=lambda v: self.notify(core.APP_NAME, f"Version {v} is ready. Open Settings → Updates to install it."))
        if JUST_UPDATED:
            self.notify(core.APP_NAME, f"Updated to version {core.VERSION}. Your profiles and settings are kept.")
        if open_ui:
            self.open_ui()
        self.schedule_trim(8000)
        msg = W.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

    def _wndproc(self, hwnd, msg, wp, lp):
        try:
            if msg == WM_CALL:
                while self._calls:
                    fn, args = self._calls.popleft()
                    try:
                        fn(*args)
                    except Exception as e:
                        self._note(f"Error: {e}")
                return 0
            if msg == WM_HOTKEY:
                self._hotkey(int(wp) - 1)
                return 0
            if msg == WM_TIMER:
                if wp == TIMER_KEYS:
                    self._check_release()
                elif wp == TIMER_TRIM:
                    user32.KillTimer(hwnd, TIMER_TRIM)
                    trim_memory()
                return 0
            if msg == WM_TRAY:
                ev = lp & 0xFFFF
                if ev == WM_LBUTTONUP:
                    self.open_ui()
                elif ev in (WM_RBUTTONUP, WM_CONTEXTMENU):
                    self._menu()
                return 0
            if msg == self._taskbar_msg:            # Explorer restarted: put the icon back
                self._tray_add()
                return 0
            if msg == WM_DESTROY:
                user32.PostQuitMessage(0)
                return 0
        except Exception as e:
            self._note(f"Error: {e}")
        return user32.DefWindowProcW(hwnd, msg, wp, lp)

    # -------- buttons (F13..F21 hotkeys)
    def _sync(self):
        """Match hotkeys, foreground watching and tray text to the current settings."""
        want = {int(k) for k in self.store.profile.get("actions", {})}
        for slot in self._hotkeys - want:
            user32.UnregisterHotKey(self.hwnd, slot + 1)
        self._hotkeys &= want
        for slot in want - self._hotkeys:
            if user32.RegisterHotKey(self.hwnd, slot + 1, MOD_NOREPEAT, MX.TRIGGER_VK_BASE + slot):
                self._hotkeys.add(slot)
            else:
                self._note(f"F{13 + slot} is taken by another program")
        on = bool(self.store.data.get("auto_switch"))
        if on and not self._winevent:
            self._winevent = user32.SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND,
                                                    None, self._winproc, 0, 0, 0x0002)
            self._last_fg = None
        elif not on and self._winevent:
            user32.UnhookWinEvent(self._winevent)
            self._winevent = None
        self._update_tip()

    def _hotkey(self, slot):
        if slot in self._held:
            return
        self._held.add(slot)
        act = self._resolve(slot)
        self._note(f"Button {MX_SLOT_NAMES[slot]}: {(act[0] or {}).get('type', 'action') if act else 'no action'}")
        self.runner.press(slot, True)
        user32.SetTimer(self.hwnd, TIMER_KEYS, 12, None)   # watch for release only while held

    def _check_release(self):
        for slot in list(self._held):
            if not user32.GetAsyncKeyState(MX.TRIGGER_VK_BASE + slot) & 0x8000:
                self._held.discard(slot)
                self.runner.press(slot, False)
        if not self._held:
            user32.KillTimer(self.hwnd, TIMER_KEYS)

    # -------- per-app profiles (event driven)
    def _on_foreground(self, hook, event, hwnd, obj, child, thread, ms):
        try:
            exe, pid = exe_of(hwnd)
            if not exe or exe == self._last_fg or (self.ui and self.ui.pid == pid):
                return
            self._last_fg = exe
            d = self.store.data
            target = next((n for n, p in d["profiles"].items()
                           if exe in [a.lower() for a in p.get("apps", [])]), None)
            if target is None:
                target = d.get("default_profile") or "Default"
                if target not in d["profiles"]:
                    return
            if target != d["active"]:
                self._switch(target, f"For {exe}")
        except Exception as e:
            self._note(f"Auto-switch error: {e}")

    def _switch(self, name, why="Profile"):
        self.store.refresh()
        if name not in self.store.data["profiles"]:
            return
        self.store.data["active"] = name
        self.store.save()
        self._note(f"Switched to “{name}” ({why})")
        self._sync()
        self.show_osd(name, why)
        p = self.store.profile
        threading.Thread(target=self._apply, args=(p,), daemon=True).start()

    # -------- device
    def _apply(self, p, from_queue=False):
        with self._apply_lock:
            try:
                if not self.mouse.connected:
                    self.mouse.open()
                done = P.apply_profile(self.mouse, core.effective(p))
                self._note("Applied: " + ", ".join(done))
                if from_queue:
                    self.call(self.show_osd, "Settings applied", p.get("name", ""))
            except P.NoReply:
                self.pending = p
                self._note("Mouse asleep: settings will be sent when it wakes")
            except Exception as e:
                self._note(f"Apply failed: {e}")

    def _send_wheel_fix(self):
        """Once after updating: put the corrected thumb wheel direction on the mouse."""
        p = self.store.profile
        try:
            if not self.mouse.connected:
                self.mouse.open()
        except Exception:
            self.pending = p                  # sent as soon as the mouse is back
            return
        self._apply(p)

    def _status_loop(self):
        while True:
            try:
                if not self.mouse.connected:
                    try:
                        self.mouse.open()
                        self._note("Receiver connected")
                    except P.NotFound:
                        time.sleep(5)
                        continue
                st = self.mouse.wait_status(60000)    # sleeps until the mouse reports
                if st:
                    self.call(self._on_status, st)
            except OSError:
                self.mouse.close()
                time.sleep(2)
            except Exception as e:
                self._note(f"Status error: {e}")
                time.sleep(2)

    def _on_status(self, st):
        if self.pending is not None and st.awake:
            p, self.pending = self.pending, None
            threading.Thread(target=self._apply, args=(p, True), daemon=True).start()
        if st.dpi_stage is not None:
            if self._last_stage is not None and st.dpi_stage != self._last_stage:
                stages = self.store.profile["dpi"]["stages"]
                if st.dpi_stage < len(stages):
                    s = stages[st.dpi_stage]
                    seg = [(x["color"], x["enabled"], i == st.dpi_stage) for i, x in enumerate(stages)]
                    self.show_osd(f"{s['x']} DPI", f"Stage {st.dpi_stage + 1}", s["color"], seg)
            self._last_stage = st.dpi_stage
        batt = st.raw[4] if len(st.raw) > 4 else None
        charging = len(st.raw) > 5 and st.raw[5] in (1, 2)
        limit = int(self.store.data["settings"].get("battery_alert") or 0)
        if batt is not None and limit:
            if batt <= limit and not charging and not self._batt_warned:
                self._batt_warned = True
                self.notify("Mouse battery low", f"TM-025 is at {batt}%. Plug it in soon.", NIIF_WARNING)
            elif batt > limit + 10 or charging:
                self._batt_warned = False
        self._update_tip()

    # -------- tray
    def _tray_add(self):
        n = NOTIFYICONDATAW(cbSize=ctypes.sizeof(NOTIFYICONDATAW), hWnd=self.hwnd, uID=1,
                            uFlags=NIF_MESSAGE | NIF_ICON | NIF_TIP, uCallbackMessage=WM_TRAY)
        cx = user32.GetSystemMetrics(49)
        for path in (os.path.join(core.BASE, "icon.ico"), os.path.join(core.BASE, "ui", "assets", "icon.ico")):
            if os.path.exists(path):
                n.hIcon = user32.LoadImageW(None, path, 1, cx, cx, 0x10)
                break
        n.szTip = core.APP_NAME
        self._nid = n
        self._tip = None
        shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(n))

    def _update_tip(self):
        if not self._nid:
            return
        st = self.mouse.last_status
        parts = [self.store.data["active"]]
        if st and len(st.raw) > 4:
            parts.append(f"{st.raw[4]}% battery")
        tip = f"{core.APP_NAME}\n" + " · ".join(parts)
        if tip != self._tip:
            self._tip = tip
            self._nid.uFlags = NIF_TIP
            self._nid.szTip = tip[:127]
            shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(self._nid))

    def notify(self, title, text, kind=NIIF_INFO):
        self._note(f"{title}: {text}")
        if not self._nid:
            return
        self._nid.uFlags = NIF_INFO
        self._nid.szInfoTitle = title[:63]
        self._nid.szInfo = text[:255]
        self._nid.dwInfoFlags = kind
        shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(self._nid))

    def _menu(self):
        self.store.refresh()
        d = self.store.data
        names = list(d["profiles"])
        m, sub = user32.CreatePopupMenu(), user32.CreatePopupMenu()
        for i, nme in enumerate(names):
            user32.AppendMenuW(sub, MF_STRING, CMD_PROFILE + i, nme)
        if d["active"] in names:
            i = names.index(d["active"])
            user32.CheckMenuRadioItem(sub, CMD_PROFILE, CMD_PROFILE + len(names) - 1, CMD_PROFILE + i, MF_BYCOMMAND)
        st = self.mouse.last_status
        if st and len(st.raw) > 4:
            stage = st.dpi_stage
            stages = self.store.profile["dpi"]["stages"]
            dpi = f" · {stages[stage]['x']} DPI" if stage is not None and stage < len(stages) else ""
            user32.AppendMenuW(m, MF_STRING | MF_GRAYED, 0, f"TM-025 · {st.raw[4]}% battery{dpi}")
            user32.AppendMenuW(m, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(m, MF_STRING, CMD_OPEN, "Open TM-025 Control Center")
        user32.SetMenuDefaultItem(m, CMD_OPEN, 0)
        user32.AppendMenuW(m, MF_POPUP, sub, "Profile")
        user32.AppendMenuW(m, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(m, MF_STRING, CMD_QUIT, "Quit")
        pt = W.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        user32.SetForegroundWindow(self.hwnd)
        cmd = user32.TrackPopupMenu(m, TPM_RIGHTBUTTON | TPM_RETURNCMD | TPM_NONOTIFY, pt.x, pt.y, 0, self.hwnd, None)
        user32.PostMessageW(self.hwnd, WM_NULL, 0, 0)
        user32.DestroyMenu(m)
        if cmd == CMD_OPEN:
            self.open_ui()
        elif cmd == CMD_QUIT:
            self.quit()
        elif cmd >= CMD_PROFILE and cmd - CMD_PROFILE < len(names):
            self._switch(names[cmd - CMD_PROFILE], "Profile")

    # -------- OSD
    def show_osd(self, big, small="", color="#3df2a3", seg=None):
        if self.store.data["settings"].get("osd"):
            try:
                self.osd.show(big, small, color, seg)
            except Exception as e:
                self._note(f"OSD error: {e}")

    # -------- control window (separate process, only while open)
    def open_ui(self):
        if self.ui and self.ui.poll() is None:
            hwnd = user32.FindWindowW(None, core.APP_NAME)
            if hwnd:
                user32.ShowWindow(hwnd, SW_RESTORE)
                user32.SetForegroundWindow(hwnd)
            return
        if getattr(sys, "frozen", False):
            cmd = [sys.executable, "--ui"]
        else:
            cmd = [sys.executable, os.path.join(core.BASE, "app.py"), "--ui"]
        user32.AllowSetForegroundWindow(-1)
        self.ui = subprocess.Popen(cmd, creationflags=0x08000000, close_fds=True)
        threading.Thread(target=self._wait_ui, args=(self.ui,), daemon=True).start()

    def _wait_ui(self, proc):
        proc.wait()                       # blocks without using CPU
        self.call(self._reload)
        self.call(self.schedule_trim, 1500)

    def _reload(self):
        self.store.refresh()
        self._sync()

    def quit(self):
        self.runner.stop_all()
        if self.ui and self.ui.poll() is None:
            try:
                self.ui.terminate()
            except Exception:
                pass
        if self._nid:
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(self._nid))
            self._nid = None
        user32.DestroyWindow(self.osd.hwnd)
        user32.DestroyWindow(self.hwnd)

    # -------- updates
    def _install_update(self, reopen):
        """Runs off the UI thread. On success the new version starts and this one quits."""
        if self.upd.install([] if reopen else ["--tray"]):
            self.call(self.quit)

    # -------- requests from the control window
    def _pipe_loop(self):
        from multiprocessing.connection import Listener
        lst = Listener(core.PIPE)
        while True:
            try:
                c = lst.accept()
            except Exception:
                time.sleep(0.2)
                continue
            try:
                if c.poll(2):
                    reply = self._handle(json.loads(c.recv_bytes()))
                    c.send_bytes(json.dumps(reply).encode())
            except Exception:
                pass
            finally:
                c.close()

    def _handle(self, m):
        cmd = m.get("cmd")
        if cmd == "state":
            return {"pending": self.pending is not None, "log": self.log[-8:],
                    "hotkeys": sorted(self._hotkeys)}
        if cmd == "open":
            self.call(self.open_ui)
        elif cmd == "reload":
            self.call(self._reload)
        elif cmd == "pending":
            self.pending = core.normalize(m["profile"])
            self._note("Mouse asleep: settings will be sent when it wakes")
        elif cmd == "osd":
            self.call(self.show_osd, m.get("big", ""), m.get("small", ""), m.get("color", "#3df2a3"), m.get("seg"))
        elif cmd == "notify":
            self.call(self.notify, m.get("title", core.APP_NAME), m.get("text", ""))
        elif cmd == "quit":
            self.call(self.quit)
        elif cmd == "update_state":
            return self.upd.state()
        elif cmd == "update_check":
            threading.Thread(target=self.upd.check, daemon=True).start()
        elif cmd == "update_install":
            if self.upd.status in ("downloading", "installing"):
                return {"ok": False}
            threading.Thread(target=self._install_update, args=(True,), daemon=True).start()
        elif cmd == "update_page":
            os.startfile(self.upd.page)
        else:
            return {"ok": False}
        return {"ok": True}


def main(open_ui=True):
    kernel32.CreateMutexW(None, False, "Local\\TM025Control.Service")
    if ctypes.get_last_error() == 183 or kernel32.GetLastError() == 183:   # already running
        for _ in range(20):
            if core.send({"cmd": "open"} if open_ui else {"cmd": "state"}) is not None:
                return
            time.sleep(0.25)
        return
    Service().run(open_ui)
    os._exit(0)
