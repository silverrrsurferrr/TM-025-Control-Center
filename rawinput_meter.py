"""Measures real mouse report rate with Windows Raw Input (read-only), and records
raw movement, button and wheel events for the Calibration tools."""
import collections
import ctypes
import threading
import time
from ctypes import wintypes as W

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
WM_INPUT, WM_CLOSE, WM_DESTROY = 0x00FF, 0x0010, 0x0002
RID_INPUT, RIM_TYPEMOUSE, RIDEV_INPUTSINK = 0x10000003, 0, 0x00000100
HWND_MESSAGE = W.HWND(-3)


class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [("cbSize", W.UINT), ("style", W.UINT), ("lpfnWndProc", WNDPROC),
                ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                ("hInstance", W.HINSTANCE), ("hIcon", W.HICON), ("hCursor", W.HANDLE),
                ("hbrBackground", W.HBRUSH), ("lpszMenuName", W.LPCWSTR),
                ("lpszClassName", W.LPCWSTR), ("hIconSm", W.HICON)]


class RAWINPUTDEVICE(ctypes.Structure):
    _fields_ = [("usUsagePage", W.USHORT), ("usUsage", W.USHORT),
                ("dwFlags", W.DWORD), ("hwndTarget", W.HWND)]


class RAWINPUTHEADER(ctypes.Structure):
    _fields_ = [("dwType", W.DWORD), ("dwSize", W.DWORD),
                ("hDevice", W.HANDLE), ("wParam", W.WPARAM)]


class RAWMOUSE(ctypes.Structure):
    # usButtonFlags/usButtonData sit in a ULONG-aligned union, hence the padding
    _fields_ = [("usFlags", W.USHORT), ("_pad", W.USHORT), ("usButtonFlags", W.USHORT),
                ("usButtonData", W.USHORT), ("ulRawButtons", W.ULONG),
                ("lLastX", W.LONG), ("lLastY", W.LONG), ("ulExtraInformation", W.ULONG)]


class RAWINPUT(ctypes.Structure):
    _fields_ = [("header", RAWINPUTHEADER), ("mouse", RAWMOUSE)]


user32.DefWindowProcW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
user32.DefWindowProcW.restype = LRESULT
user32.GetRawInputData.argtypes = [W.HANDLE, W.UINT, ctypes.c_void_p,
                                   ctypes.POINTER(W.UINT), W.UINT]
user32.CreateWindowExW.argtypes = [W.DWORD, W.LPCWSTR, W.LPCWSTR, W.DWORD, ctypes.c_int,
                                   ctypes.c_int, ctypes.c_int, ctypes.c_int, W.HWND,
                                   W.HMENU, W.HINSTANCE, W.LPVOID]
user32.CreateWindowExW.restype = W.HWND
user32.PostMessageW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
user32.GetMessageW.argtypes = [ctypes.POINTER(W.MSG), W.HWND, W.UINT, W.UINT]
user32.RegisterClassExW.argtypes = [ctypes.POINTER(WNDCLASSEXW)]
user32.RegisterRawInputDevices.argtypes = [ctypes.POINTER(RAWINPUTDEVICE), W.UINT, W.UINT]
kernel32.GetModuleHandleW.restype = W.HMODULE


class RateMeter:
    """Counts movement reports per device over a sliding 1 s window."""

    def __init__(self):
        self.events = collections.defaultdict(collections.deque)
        self.peak = 0
        self.lock = threading.Lock()
        self.rec = None                       # list of events while a calibration test runs
        self.devs = {}                        # device handle -> small id
        self.hwnd = None
        self.thread = None
        self._proc = WNDPROC(self._wndproc)  # keep a reference

    def _wndproc(self, hwnd, msg, wp, lp):
        if msg == WM_INPUT:
            ri = RAWINPUT()
            size = W.UINT(ctypes.sizeof(ri))
            if user32.GetRawInputData(lp, RID_INPUT, ctypes.byref(ri), ctypes.byref(size),
                                      ctypes.sizeof(RAWINPUTHEADER)) > 0:
                m = ri.mouse
                if ri.header.dwType == RIM_TYPEMOUSE:
                    now = time.perf_counter()
                    # absolute positions (pen tablets, remote desktop) aren't sensor counts
                    moved = (m.lLastX or m.lLastY) and not (m.usFlags & 0x01)
                    with self.lock:
                        if moved:
                            self.events[ri.header.hDevice].append(now)
                        if self.rec is not None and (moved or m.usButtonFlags) and len(self.rec) < 300000:
                            dev = self.devs.setdefault(ri.header.hDevice, len(self.devs))
                            data = ctypes.c_short(m.usButtonData).value if m.usButtonFlags & 0x0C00 else 0
                            self.rec.append((round(now * 1000, 3), dev, m.lLastX if moved else 0, m.lLastY if moved else 0,
                                             m.usButtonFlags, data))
        elif msg == WM_CLOSE:
            user32.DestroyWindow(hwnd)
            return 0
        elif msg == WM_DESTROY:
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wp, lp)

    def _run(self):
        hinst = kernel32.GetModuleHandleW(None)
        wc = WNDCLASSEXW()
        wc.cbSize = ctypes.sizeof(wc)
        wc.lpfnWndProc = self._proc
        wc.hInstance = hinst
        wc.lpszClassName = "TM025RateMeter"
        user32.RegisterClassExW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(0, wc.lpszClassName, "", 0, 0, 0, 0, 0,
                                           HWND_MESSAGE, None, hinst, None)
        rid = RAWINPUTDEVICE(1, 2, RIDEV_INPUTSINK, self.hwnd)
        user32.RegisterRawInputDevices(ctypes.byref(rid), 1, ctypes.sizeof(rid))
        msg = W.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
        self.hwnd = None

    def start(self):
        if self.thread and self.thread.is_alive():
            return
        self.peak = 0
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def stop(self):
        if self.hwnd:
            user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)

    def record(self, on: bool):
        with self.lock:
            self.rec = [] if on else None

    def recorded(self, since: int):
        """Events after index `since`: [ms, device, dx, dy, button flags, wheel delta]."""
        with self.lock:
            return self.rec[since:] if self.rec is not None else []

    def rate(self):
        """Current reports/second of the fastest-moving mouse."""
        now = time.perf_counter()
        best = 0
        with self.lock:
            for dq in self.events.values():
                while dq and now - dq[0] > 0.5:
                    dq.popleft()
                best = max(best, len(dq) * 2)
        self.peak = max(self.peak, best)
        return best
