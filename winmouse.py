"""Windows pointer settings (pointer speed, precision, scroll, double-click)
and foreground-app detection. Pure Win32, no admin needed."""
import ctypes
from ctypes import wintypes as W

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
SPI_GETMOUSE, SPI_SETMOUSE = 0x0003, 0x0004
SPI_GETMOUSESPEED, SPI_SETMOUSESPEED = 0x0070, 0x0071
SPI_GETWHEELSCROLLLINES, SPI_SETWHEELSCROLLLINES = 0x0068, 0x0069
SPI_GETWHEELSCROLLCHARS, SPI_SETWHEELSCROLLCHARS = 0x006C, 0x006D
SPIF = 0x01 | 0x02
WHEEL_PAGESCROLL = 0xFFFFFFFF
SPI = user32.SystemParametersInfoW
SPI.argtypes = [W.UINT, W.UINT, ctypes.c_void_p, W.UINT]


def get_params():
    speed = W.UINT()
    SPI(SPI_GETMOUSESPEED, 0, ctypes.byref(speed), 0)
    acc = (ctypes.c_int * 3)()
    SPI(SPI_GETMOUSE, 0, acc, 0)
    lines = W.UINT()
    SPI(SPI_GETWHEELSCROLLLINES, 0, ctypes.byref(lines), 0)
    chars = W.UINT()
    SPI(SPI_GETWHEELSCROLLCHARS, 0, ctypes.byref(chars), 0)
    return {
        "pointer_speed": int(speed.value),            # 1..20
        "enhance_precision": bool(acc[2]),
        "scroll_page": lines.value == WHEEL_PAGESCROLL,
        "scroll_lines": 3 if lines.value == WHEEL_PAGESCROLL else int(lines.value),
        "hscroll_chars": int(chars.value),
        "double_click_ms": int(user32.GetDoubleClickTime()),
    }


def set_params(p):
    if "pointer_speed" in p:
        SPI(SPI_SETMOUSESPEED, 0, ctypes.c_void_p(max(1, min(20, int(p["pointer_speed"])))), SPIF)
    if "enhance_precision" in p:
        acc = (ctypes.c_int * 3)(*((6, 10, 1) if p["enhance_precision"] else (0, 0, 0)))
        SPI(SPI_SETMOUSE, 0, acc, SPIF)
    if "scroll_lines" in p or "scroll_page" in p:
        v = WHEEL_PAGESCROLL if p.get("scroll_page") else max(1, min(100, int(p.get("scroll_lines", 3))))
        SPI(SPI_SETWHEELSCROLLLINES, v, None, SPIF)
    if "hscroll_chars" in p:
        SPI(SPI_SETWHEELSCROLLCHARS, max(1, min(100, int(p["hscroll_chars"]))), None, SPIF)
    if "double_click_ms" in p:
        user32.SetDoubleClickTime(max(200, min(900, int(p["double_click_ms"]))))
    return get_params()


def foreground_exe():
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    pid = W.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    h = kernel32.OpenProcess(0x1000, False, pid.value)
    if not h:
        return None
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = W.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return buf.value.split("\\")[-1].lower()
    finally:
        kernel32.CloseHandle(h)
    return None
