"""聽測試有沒有出聲：讀 Windows 的音量表，不錄音，也不改任何音效或音量設定。

test/app.py、test/update.py 會自己用。也可以包住別的指令：python -X utf8 test/sound.py npm run test:ui"""
import ctypes as C, io, shutil, struct, subprocess, sys, threading, time, uuid, wave, winreg, winsound
from pathlib import Path
import psutil

ROOT, ole = str(Path(__file__).resolve().parent.parent), C.OleDLL('ole32')
def guid(text): return (C.c_ubyte * 16).from_buffer_copy(uuid.UUID(text).bytes_le)
ENUMERATOR, IENUMERATOR = guid('BCDE0395-E52F-467C-8E3D-C4579291692E'), guid('A95664D2-9614-4F35-A746-DE8DB63617E6')
MANAGER, CONTROL, METER = guid('77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F'), guid('BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D'), guid('C02216F6-8C67-4B5B-9D00-D008E73E0064')

class Com:
    """只用到幾個方法，直接照順序呼叫"""
    def __init__(self, p): self.p = p
    def raw(self, n, *args):
        table = C.cast(self.p, C.POINTER(C.POINTER(C.c_void_p))).contents
        return C.WINFUNCTYPE(C.c_long, C.c_void_p, *(type(a) if isinstance(a, C._SimpleCData) else C.c_void_p for a in args))(table[n])(self.p, *args)
    def get(self, n, *args, out=C.c_void_p):
        v = out(); code = self.raw(n, *args, C.byref(v))
        if code < 0: raise OSError(code & 0xffffffff)
        return Com(v) if out is C.c_void_p else v.value
    def ask(self, iid): return self.get(0, iid)
    def __del__(self):
        if self.p: self.raw(2)

def sessions():
    """所有播放裝置上的聲音來源：(音量表, 程序編號, 是不是系統音效)"""
    p = C.c_void_p(); ole.CoCreateInstance(ENUMERATOR, None, 23, IENUMERATOR, C.byref(p))
    devices, out = Com(p).get(3, C.c_int(0), C.c_uint(1)), []
    for d in range(devices.get(3, out=C.c_uint)):
        every = devices.get(4, C.c_uint(d)).get(3, MANAGER, C.c_uint(23), C.c_void_p()).get(5)
        for i in range(every.get(3, out=C.c_int)):
            s = every.get(4, C.c_int(i)); c = s.ask(CONTROL)
            system = c.raw(15) == 0
            out.append((s.ask(METER), 0 if system else c.get(14, out=C.c_uint), system))
    return out
def ours(pid):
    """測試開的程式：路徑或參數裡有這個專案的資料夾"""
    try: p = psutil.Process(pid); return ROOT.lower() in ' '.join([p.exe(), *p.cmdline()]).lower()
    except (psutil.Error, OSError): return False

class Listen:
    def __init__(self):
        self.heard, self.samples, self.error, self.on = [], 0, None, True
        self.thread = threading.Thread(target=self.run, daemon=True); self.thread.start()
        # 先確認真的聽得到：播一個小到人聽不見的系統音效（最大音量的 1/4000）
        if self.play(): self.heard.clear()
        else: self.error = self.error or '音量表沒有反應'
    def play(self):
        f = io.BytesIO()
        with wave.open(f, 'wb') as w: w.setparams((1, 2, 44100, 0, 'NONE', '')); w.writeframes(b''.join(struct.pack('<h', 8 if i // 400 % 2 else -8) for i in range(22050)))
        time.sleep(0.5); winsound.PlaySound(f.getvalue(), winsound.SND_MEMORY | 0x200000); time.sleep(0.3)  # SND_SYSTEM
        return any(who == '系統音效' for _, who, *_ in self.heard)
    def run(self):
        ole.CoInitializeEx(None, 0)
        try:
            while self.on:
                now = sessions()
                for _ in range(25):
                    for meter, pid, system in now:
                        try: peak = meter.get(3, out=C.c_float)
                        except OSError: continue
                        if peak > 0: self.note('系統音效' if system else pid, peak)
                    self.samples += 1; time.sleep(0.01)
        except Exception as e: self.error = repr(e)
    def note(self, who, peak):
        t = time.time(); last = next((h for h in reversed(self.heard) if h[1] == who), None)
        if last and t - last[3] < 0.3: last[2], last[3] = max(last[2], peak), t
        else: self.heard.append([t, who, peak, t, who != '系統音效' and ours(who)])  # 開始、來源、最大音量、最後、是不是測試開的
    def stop(self): self.on = False; self.thread.join(5); return self
    def report(self, ok, boxes=()):
        """系統音效分不出是誰觸發的：緊接在測試的對話框後面才算測試的，其他的列出來看"""
        self.stop(); near = lambda h: any(-1 < h[0] - b < 1.5 for b in boxes)
        def show(h):
            try: who = h[1] if h[1] == '系統音效' else psutil.Process(h[1]).name()
            except psutil.Error: who = f'程序 {h[1]}'
            return f'{time.strftime("%H:%M:%S", time.localtime(h[0]))} {who} {h[2]:.4f}'
        mine = [h for h in self.heard if (near(h) if h[1] == '系統音效' else h[4])]
        ok('音量表有在聽', not self.error and self.samples > 50, self.error or f'{self.samples} 次')
        ok('測試沒有出聲', not mine, [show(h) for h in mine] or f'{len(boxes)} 個對話框')
        for h in self.heard:
            if h not in mine and (near(h) or h[1] == '系統音效'): print(f'INFO 別的程式出聲，{"剛好在對話框前後" if near(h) else "時間和對話框對不上"}：{show(h)}')

def check_quiet():
    """測試時對話框改用「問題」圖示。這台電腦替它設了音效的話就先不測"""
    try: sound = winreg.QueryValue(winreg.HKEY_CURRENT_USER, r'AppEvents\Schemes\Apps\.Default\SystemQuestion\.Current')
    except OSError: sound = ''
    if sound: sys.exit('Windows 的「問題」音效有聲音，測試會吵到人，沒有測試')

if __name__ == '__main__':
    bad = []
    def ok(name, cond, note=''): bad.extend([] if cond else [name]); print(('PASS ' if cond else 'FAIL ') + name + f'  [{note}]', flush=True)
    listen = Listen(); code = subprocess.run([shutil.which(sys.argv[1]) or sys.argv[1], *sys.argv[2:]]).returncode if sys.argv[1:] else 0
    listen.report(ok); sys.exit(code or bool(bad))
