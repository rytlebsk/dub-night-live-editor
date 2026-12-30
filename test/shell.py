"""test/app.py 和 test/update.py 共用：確認沒有別的編輯器開著、用除錯埠操作畫面、還原使用者的視窗位置。"""
import atexit, base64, json, os, socket, sys, time, urllib.request
from pathlib import Path
import psutil
from websockets.sync.client import connect
from win import until

def check_free():
    busy = [p.pid for p in psutil.process_iter(['name']) if (p.info['name'] or '').lower().startswith(('dub night live 編輯器', 'dnl-shell'))]
    if busy: sys.exit(f'已經有編輯器開著（程序 {busy}），同時只能開一個，沒有測試')

def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
def family(pid):
    try: p = psutil.Process(pid); return [p, *p.children(recursive=True)]
    except psutil.NoSuchProcess: return []
def listening(pids): return sorted({c.laddr.port for c in psutil.net_connections('tcp') if c.pid in pids and c.status == 'LISTEN'})

btn = lambda text: f"[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith({json.dumps(text)}))"

class Page:
    def __init__(self, port):
        def find():
            try: return next((t for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1)) if t['type'] == 'page'), None)
            except OSError: return None
        t = until(find, 20)
        assert t, '連不上除錯埠'
        self.ws, self.n = connect(t['webSocketDebuggerUrl'], max_size=None), 0
    def cmd(self, method, wait=True, **params):
        self.n += 1
        self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        while wait:
            m = json.loads(self.ws.recv(timeout=30))
            if m.get('id') == self.n: return m.get('result', m)
    def js(self, code, wait=True):
        r = self.cmd('Runtime.evaluate', wait, expression=code, awaitPromise=True, returnByValue=True, userGesture=True)
        if wait: return r['result'].get('value') if 'exceptionDetails' not in r else f"!{r['exceptionDetails']}"
    def until(self, code, sec=15):
        """等到運算式成立。丟例外算還沒成立，逾時後印出最後的例外"""
        error = None
        def check():
            nonlocal error
            r = self.cmd('Runtime.evaluate', expression=code, awaitPromise=True, returnByValue=True, userGesture=True)
            if 'result' in r and 'exceptionDetails' not in r: return r['result'].get('value')
            d = r.get('exceptionDetails', r)
            error = d.get('exception', {}).get('description') or d.get('text') or d
        v = until(check, sec)
        if not v and error: print(f'     等不到 {code}\n     最後的例外：{error}', flush=True)
        return v
    def click(self, sel):
        self.until(f'!!({sel})', 5)
        x, y = self.js(f"(()=>{{const r=({sel}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")
        for kind in ('mousePressed', 'mouseReleased'): self.cmd('Input.dispatchMouseEvent', type=kind, x=x, y=y, button='left', clickCount=1)
    def key(self, key, code, vk, ctrl=False):
        for kind in ('rawKeyDown', 'keyUp'): self.cmd('Input.dispatchKeyEvent', type=kind, key=key, code=code, windowsVirtualKeyCode=vk, modifiers=2 if ctrl else 0)
    def shot(self, file): Path(file).write_bytes(base64.b64decode(self.cmd('Page.captureScreenshot')['data']))

# exe 會改寫使用者記住的視窗位置，--projects 隔不開。先記下原本的內容，不管怎麼結束都還原
def keep_window_state():
    WINDOW = Path(os.environ['APPDATA']) / 'dev.rytlebsk.dnl-editor/.window-state.json'
    remembered = WINDOW.read_bytes() if WINDOW.exists() else None
    def restore_window():
        if remembered is not None: WINDOW.write_bytes(remembered)
        else: WINDOW.unlink(missing_ok=True)
    atexit.register(restore_window)
    WINDOW.unlink(missing_ok=True)  # 從預設大小開始；沿用最大化的視窗，下面的尺寸檢查會不準
