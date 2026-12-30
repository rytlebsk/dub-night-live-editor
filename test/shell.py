"""test/app.py 和 test/update.py 共用：確認沒有別的編輯器開著、用除錯埠操作畫面。"""
import base64, json, socket, sys, time, urllib.request
from pathlib import Path
import psutil
from websockets.sync.client import connect
from win import until

def check_free():
    names = [((p.info['name'] or '').lower(), p.pid) for p in psutil.process_iter(['name'])]
    if any(name == 'dub night live.exe' for name, _ in names): sys.exit('遊戲正在執行，編輯器會擋下存檔，沒有測試')
    busy = [pid for name, pid in names if name.startswith(('dub night live 編輯器', 'dub night live editor', 'dnl-shell'))]
    if busy: sys.exit(f'已經有編輯器開著（程序 {busy}），同時只能開一個，沒有測試')

def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
def family(pid):
    try: p = psutil.Process(pid); return [p, *p.children(recursive=True)]
    except psutil.NoSuchProcess: return []
def listening(pids): return sorted({c.laddr.port for c in psutil.net_connections('tcp') if c.pid in pids and c.status == 'LISTEN'})

btn = lambda text: f"[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith({json.dumps(text)}))"

class Page:
    def __init__(self, port, sec=20):
        def find():
            try: return next((t for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1)) if t['type'] == 'page'), None)
            except OSError: return None
        t = until(find, sec)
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

def calm(port):
    """關閉前先讓畫面回答沒有修改，舊版 exe 才不會跳出會響的對話框。畫面沒回應就回傳 False，這時要直接結束程序"""
    try: return Page(port, 2).js('window.__dnlDirty=()=>false;1') == 1
    except (AssertionError, OSError, TimeoutError): return False
