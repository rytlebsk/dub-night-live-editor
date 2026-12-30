"""把 exe 開在另一個看不見的 Windows 桌面上：視窗是真的，但不會出現在使用者眼前，也不會搶焦點或出聲。"""
import ctypes as C, os, subprocess, threading, time
from ctypes import wintypes as W

u, k = C.WinDLL('user32', use_last_error=True), C.WinDLL('kernel32', use_last_error=True)
u.CreateDesktopW.restype = W.HANDLE
u.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
PROC = C.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
u.EnumDesktopWindows.argtypes = [W.HANDLE, PROC, W.LPARAM]
u.EnumChildWindows.argtypes = [W.HWND, PROC, W.LPARAM]
u.PostMessageW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
u.GetWindowRect.argtypes = [W.HWND, C.POINTER(W.RECT)]
u.SetWindowPos.argtypes = [W.HWND, W.HWND, C.c_int, C.c_int, C.c_int, C.c_int, W.UINT]
u.IsWindowVisible.argtypes = u.IsIconic.argtypes = u.IsZoomed.argtypes = [W.HWND]
u.GetClientRect.argtypes = [W.HWND, C.POINTER(W.RECT)]
u.ClientToScreen.argtypes = [W.HWND, C.POINTER(W.POINT)]
u.SystemParametersInfoW.argtypes = [W.UINT, W.UINT, C.c_void_p, W.UINT]
k.OpenProcess.restype = W.HANDLE
k.WaitForSingleObject.argtypes = [W.HANDLE, W.DWORD]
k.GetExitCodeProcess.argtypes = [W.HANDLE, C.POINTER(W.DWORD)]
k.TerminateProcess.argtypes = [W.HANDLE, W.UINT]

class STARTUPINFO(C.Structure):
    _fields_ = [('cb', W.DWORD), ('r', W.LPWSTR), ('desktop', W.LPWSTR), ('title', W.LPWSTR), ('n', W.DWORD * 8), ('show', W.WORD), ('cb2', W.WORD), ('r2', C.c_void_p), ('h', W.HANDLE * 3)]
class PROCESS(C.Structure):
    _fields_ = [('process', W.HANDLE), ('thread', W.HANDLE), ('pid', W.DWORD), ('tid', W.DWORD)]

NAME = f'dnl-e2e-{os.getpid()}'
desktop = u.CreateDesktopW(NAME, None, None, 0, 0x10000000, None)
assert desktop, C.get_last_error()
# 影片靜音，對話框用沒有音效的圖示（1.5.0 起，更早的 exe 不認得）
QUIET = {'DNL_QUIET': '1', 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS': '--mute-audio'}
boxes = []  # 對話框出現的時間，給 sound.py 對照

class App:
    def __init__(self, exe, args, env):
        si, pi = STARTUPINFO(), PROCESS()
        si.cb, si.desktop = C.sizeof(si), 'WinSta0\\' + NAME
        block = C.create_unicode_buffer(''.join(f'{a}={b}\0' for a, b in sorted({**os.environ, **QUIET, **env}.items())) + '\0')
        cmd = C.create_unicode_buffer(subprocess.list2cmdline([exe, *args]))
        if not k.CreateProcessW(None, cmd, None, None, False, 0x400, block, None, C.byref(si), C.byref(pi)): raise C.WinError(C.get_last_error())
        self.handle, self.pid = pi.process, pi.pid
    def wait(self, sec):
        if k.WaitForSingleObject(self.handle, int(sec * 1000)): return None
        code = W.DWORD(); k.GetExitCodeProcess(self.handle, C.byref(code)); return code.value
    def kill(self): k.TerminateProcess(self.handle, 9)
    def windows(self, cls=None):
        out = []
        def each(h, _):
            pid, c, t = W.DWORD(), C.create_unicode_buffer(256), C.create_unicode_buffer(256)
            u.GetWindowThreadProcessId(W.HWND(h), C.byref(pid)); u.GetClassNameW(W.HWND(h), c, 256)
            if pid.value == self.pid and u.IsWindowVisible(h) and (cls is None or c.value == cls):
                u.GetWindowTextW(W.HWND(h), t, 256); out.append((h, c.value, t.value))
            return True
        u.EnumDesktopWindows(desktop, PROC(each), 0)
        return out
    def main(self): return next((h for h, c, t in self.windows() if c not in ('#32770',) and rect(h)[2] > 300), None)
    def box(self, sec=6):
        """等訊息方塊出現，回傳 (hwnd, 內文)"""
        found = until(lambda: next(((h, texts(h)) for h, *_ in self.windows('#32770')), None), sec)
        if found: boxes.append(time.time())
        return found

def visible():
    """這個桌面上所有看得見的大視窗：(hwnd, 程序, 標題)"""
    out = []
    def each(h, _):
        pid, t = W.DWORD(), C.create_unicode_buffer(256)
        if u.IsWindowVisible(h) and rect(h)[2] > 300:
            u.GetWindowThreadProcessId(W.HWND(h), C.byref(pid)); u.GetWindowTextW(W.HWND(h), t, 256); out.append((h, pid.value, t.value))
        return True
    u.EnumDesktopWindows(desktop, PROC(each), 0)
    return out
def texts(h):
    out = []
    def each(c, _):
        t = C.create_unicode_buffer(512); u.GetWindowTextW(W.HWND(c), t, 512); out.append(t.value); return True
    u.EnumChildWindows(h, PROC(each), 0)
    return ' | '.join(out)
def rect(h): r = W.RECT(); u.GetWindowRect(h, C.byref(r)); return r.left, r.top, r.right - r.left, r.bottom - r.top
def client(h):
    r, p = W.RECT(), W.POINT(); u.GetClientRect(h, C.byref(r)); u.ClientToScreen(h, C.byref(p)); return p.x, p.y, r.right, r.bottom
def work_area(): r = W.RECT(); u.SystemParametersInfoW(0x30, 0, C.byref(r), 0); return r.left, r.top, r.right - r.left, r.bottom - r.top
def drag_areas(h):
    """WebView2 替每塊 app-region: drag 蓋一個原生小視窗，沒有蓋到的地方就不能拖"""
    out, tall = [], client(h)[3]
    def each(c, _):
        n = C.create_unicode_buffer(256); u.GetClassNameW(W.HWND(c), n, 256)
        if n.value == 'Chrome_WidgetWin_0' and rect(c)[3] < tall: out.append((c, rect(c)))
        return True
    u.EnumChildWindows(h, PROC(each), 0)
    return out
class GUI(C.Structure): _fields_ = [('cb', W.DWORD), ('flags', W.DWORD), ('h', W.HWND * 6), ('caret', W.RECT)]
def in_menu(h):
    g = GUI(); g.cb = C.sizeof(g)
    def ask(): u.SetThreadDesktop(W.HANDLE(desktop)); u.GetGUIThreadInfo(u.GetWindowThreadProcessId(W.HWND(h), None), C.byref(g))
    t = threading.Thread(target=ask); t.start(); t.join()  # 只能查同一個桌面的視窗
    return bool(g.flags & 0x1C)
def place(h, x, y, w, height):
    if u.IsZoomed(h): u.ShowWindow(W.HWND(h), 9)
    u.SetWindowPos(h, None, x, y, w, height, 0x14); time.sleep(0.3)
def press(box, button): u.PostMessageW(box, 0x111, button, 0)  # WM_COMMAND；IDYES=6、IDNO=7
def close(h): u.PostMessageW(h, 0x10, 0, 0)  # WM_CLOSE
def until(fn, sec=15):
    end = time.time() + sec
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.1)
    return None
