"""實際開 release exe 走一遍：python test/app.py [exe]。需要 Python 的 websockets、psutil，以及 node、ffmpeg。
只用 test/demo 的複製品；所有暫存放在 .e2e。"""
import atexit, base64, hashlib, json, os, shutil, socket, subprocess, sys, time, urllib.request
from pathlib import Path
import psutil
from websockets.sync.client import connect
import win
from win import App, until

ROOT = Path(__file__).resolve().parent.parent
busy = [p.pid for p in psutil.process_iter(['name']) if (p.info['name'] or '').lower() in ('dub night live 編輯器.exe', 'dnl-shell.exe')]
if busy: sys.exit(f'已經有編輯器開著（程序 {busy}），同時只能開一個，沒有測試')
exe = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'src-tauri/target/release/Dub Night Live 編輯器.exe').resolve()
T = ROOT / '.e2e'
shutil.rmtree(T, ignore_errors=True)
ID = 'demo0001-0000-4000-8000-000000000001'
for side in ('app', 'node'): shutil.copytree(ROOT / 'test/demo', T / side / 'editor-projects' / ID)
projects, backups, down, logs = T / 'app/editor-projects', T / 'backups', T / 'downloads', T / 'logs'
down.mkdir()
FILE = projects / ID / 'project.json'
bad = 0
def ok(name, cond, note=''):
    global bad
    bad += not cond
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{note}]' if note != '' else ''), flush=True)

def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
def family(pid):
    try: p = psutil.Process(pid); return [p, *p.children(recursive=True)]
    except psutil.NoSuchProcess: return []
def listening(pids): return sorted({c.laddr.port for c in psutil.net_connections('tcp') if c.pid in pids and c.status == 'LISTEN'})
def start(port=None):
    env = {'WEBVIEW2_USER_DATA_FOLDER': str(T / 'webview')}
    if port: env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = f'--remote-debugging-port={port} --remote-allow-origins=* --mute-audio'
    return App(str(exe), ['--projects', str(projects), '--backups', str(backups), '--logs', str(logs)], env)
def gone(app, pids):
    code = app.wait(12)
    left = until(lambda: not [p for p in pids if psutil.pid_exists(p)], 8)
    return code == 0 and bool(left)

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
    def shot(self, name): (T / name).write_bytes(base64.b64decode(self.cmd('Page.captureScreenshot')['data']))

btn = lambda text: f"[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith({json.dumps(text)}))"
state = "document.getElementById('save-state').textContent"

# 一支大影片，確認「只給一段」的分段讀取接得起來
big = projects / 'big-video'
shutil.copytree(projects / ID, big)
meta = big / 'project.json'  # 換個標題，免得和測試專案認錯
meta.write_text(meta.read_text('utf8').replace('測試專案', '大影片'), 'utf8')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=40,noise=alls=60:allf=t', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-threads', '6', '-b:v', '12M', str(big / 'video.webm')], check=True)

# exe 會改寫使用者記住的視窗位置，--projects 隔不開。先記下原本的內容，不管怎麼結束都還原
WINDOW = Path(os.environ['APPDATA']) / 'dev.rytlebsk.dnl-editor/.window-state.json'
remembered = WINDOW.read_bytes() if WINDOW.exists() else None
def restore_window():
    if remembered is not None: WINDOW.write_bytes(remembered)
    else: WINDOW.unlink(missing_ok=True)
atexit.register(restore_window)
WINDOW.unlink(missing_ok=True)  # 從預設大小開始；沿用最大化的視窗，下面的尺寸檢查會不準

port = free()
app = start(port)
ports, pids = set(), set()
def watch():
    now = {p.pid for p in family(app.pid)}; pids.update(now); ports.update(listening(now))
try:
    page = Page(port)
    ok('專案清單', page.until("document.querySelectorAll('.card').length===2"), f'{page.js("location.href")} {page.js("isSecureContext")}')
    watch()

    # 和 dev/server.js 逐一比對
    nport = free()
    node = subprocess.Popen(['node', str(ROOT / 'dev/server.js'), '--no-open', '--port', str(nport), '--projects', str(T / 'node/editor-projects'), '--backups', str(T / 'node-backups')], stdout=subprocess.PIPE)
    node.stdout.readline()
    P = f'/api/projects/{ID}'
    calls = [('GET', P, {}), ('HEAD', P, {}), ('GET', P + '/thumb', {}), ('GET', P + '/backups', {}), ('GET', '/api/projects/a.b', {}), ('GET', '/api/projects/none', {}), ('GET', '/api/nothing', {}),
        ('GET', f'/media/{ID}/video.webm', {'Range': 'bytes=5-20'}), ('GET', f'/media/{ID}/video.webm', {'Range': 'bytes=-9'}), ('GET', f'/media/{ID}/video.webm', {'Range': 'bytes=0-'}), ('GET', f'/media/{ID}/video.webm', {'Range': 'bytes=99999999-'}),
        ('GET', f'/media/{ID}/vocals.ogg', {}), ('GET', f'/media/{ID}/project.json', {}), ('GET', f'/media/{ID}/..%2Fx.png', {}), ('GET', f'/media/{ID}/no.png', {}), ('GET', '/icon.png', {}), ('GET', '/nope.js', {}),
        ('PUT', P, {}), ('DELETE', P, {'X-DNL-Editor': '1'}), ('POST', P + '/portrait', {'X-DNL-Editor': '1'}), ('POST', P + '/backups/x.json/restore', {'X-DNL-Editor': '1'}), ('POST', P + '/backups/..%2Fx/restore', {'X-DNL-Editor': '1'}), ('PUT', P, {'X-DNL-Editor': '1'}), ('GET', '/', {})]
    seen = ['content-type', 'content-range', 'cache-control', 'accept-ranges', 'x-content-type-options']
    differ = []
    for method, path, headers in calls:
        body = '{"base":1,"project":{"title":1}}' if method in ('PUT', 'POST') else None
        a = page.js(f"""fetch({json.dumps(path)},{{method:'{method}',headers:{json.dumps(headers)},body:{json.dumps(body)}??undefined}}).then(async r=>{{const d=new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer()));
            return [r.status,{json.dumps(seen)}.map(h=>r.headers.get(h)),[...d].map(x=>x.toString(16).padStart(2,'0')).join('')]}})""")
        req = urllib.request.Request(f'http://127.0.0.1:{nport}{path}', method=method, headers=headers, data=body and body.encode())
        try: r = urllib.request.urlopen(req)
        except urllib.error.HTTPError as e: r = e
        b = [r.status, [r.headers.get(h) for h in seen], hashlib.sha256(r.read()).hexdigest()]
        if a != b: differ.append((method, path, headers, a, b))
    ok(f'{len(calls)} 個請求和 dev/server.js 的狀態、標頭、內容相同', not differ, differ or '')
    node.kill()

    # 開專案、波形、播放
    page.click(f"[...document.querySelectorAll('.card')].find(c=>c.querySelector('img,.pic')&&c.textContent.includes('測試專案'))")
    ok('開啟專案', page.until("!!document.getElementById('editor') && document.querySelectorAll('.row').length>0"), page.js("document.querySelectorAll('.row').length+' 句 '+document.title+' '+location.hash"))
    first = page.js('location.hash')
    if first != '#' + ID: page.js(f"location.hash='{ID}'"); time.sleep(1); page.until("document.querySelectorAll('.row').length>0")
    wave = "(()=>{const c=document.querySelector('#tl-in canvas'),g=c.getContext('2d').getImageData(0,Math.round(24*devicePixelRatio),c.width,Math.round(34*devicePixelRatio)).data;let n=0;for(let i=3;i<g.length;i+=4)if(g[i]>200)n++;return n})()"
    ok('波形', page.until(wave + '>1500'), page.js(wave))
    ok('影片可用', page.until("document.getElementById('video').readyState>=2"), page.js("document.getElementById('video').videoWidth"))
    page.click("document.getElementById('play')"); time.sleep(2)
    now = page.js("[document.getElementById('clock').textContent,document.getElementById('video').currentTime,document.getElementById('play').textContent,document.getElementById('caption').textContent]")
    ok('播放', now[1] > 1 and now[2] == '暫停' and abs(float(now[0].split(':')[1]) - now[1]) < 0.3, now)
    watch(); page.shot('play.png')

    # 播放中調整面板，影片不能停
    share = "(r=>r.width/innerWidth)(document.querySelector('[data-panel=stage]').getBoundingClientRect())"
    x, y, was = page.js("(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('.dock-bar.row').getBoundingClientRect())") + [page.js(share)]
    page.js("window.stops=0;document.getElementById('video').addEventListener('pause',()=>window.stops++)")
    for kind, dx, held in (('mousePressed', 0, 1), ('mouseMoved', 60, 1), ('mouseMoved', 120, 1), ('mouseReleased', 120, 0)):
        page.cmd('Input.dispatchMouseEvent', type=kind, x=x + dx, y=y, button='left', buttons=held, clickCount=1)
    a = page.js("document.getElementById('video').currentTime"); time.sleep(1); b, stops = page.js("[document.getElementById('video').currentTime,window.stops]")
    ok('拖分隔線後影片繼續播', page.js(share) > was + 0.05 and stops == 0 and 0.5 < b - a < 1.6, [was, page.js(share), stops, b - a])
    page.click("document.getElementById('play')")

    # 變速在背景執行緒算好才播放；設定存在 localStorage
    choose = lambda id, v: page.js(f"(()=>{{const s=document.getElementById('{id}');s.value='{v}';s.dispatchEvent(new Event('change'))}})()")
    choose('rate', '0.5'); page.click("document.getElementById('play')")
    ok('0.5× 算好後開始播放', page.until("document.getElementById('play').textContent==='暫停'", 10), page.js("document.getElementById('play').textContent"))
    a = page.js("document.getElementById('video').currentTime"); time.sleep(2); b = page.js("document.getElementById('video').currentTime")
    ok('0.5× 的進度是一半', 0.7 < b - a < 1.3, f'2 秒走了 {b - a:.2f}')
    page.click("document.getElementById('play')"); choose('rate', '1')
    settings = lambda act: (page.click("document.getElementById('settings')"), page.until("document.getElementById('autosave')", 5), act(), page.click(btn('關閉')), page.until("!document.getElementById('dialog').open", 5))[2]
    settings(lambda: choose('autosave', '10'))

    # 編輯、存檔
    before = FILE.read_bytes()
    page.click("document.querySelector('.row input')")
    page.cmd('Input.insertText', text='改過😀')
    ok('編輯後是未存狀態', page.until(state + "==='有修改還沒存檔'") and page.js('window.__dnlDirty()') is True)
    ok('編輯不會先動到檔案', FILE.read_bytes() == before)
    # 翻譯頁：輸入法組字、確定、Enter 換列
    page.click(btn('翻譯')); page.until("document.querySelector('[aria-label=新增翻譯語言]')", 5)
    page.js("(()=>{const s=document.querySelector('[aria-label=新增翻譯語言]');s.value='ja';s.dispatchEvent(new Event('change'))})()")
    cell = lambda n: f"document.querySelectorAll('.row.translation textarea')[{n}]"
    page.click(cell(0)); page.cmd('Input.imeSetComposition', text='まって', selectionStart=3, selectionEnd=3)
    page.key('Process', 'Enter', 229)
    ok('組字途中的 Enter 不換列', page.js(f'document.activeElement==={cell(0)}'))
    page.cmd('Input.insertText', text='待って'); page.key('Enter', 'Enter', 13)
    ok('填好後 Enter 到下一列', page.until(f'document.activeElement==={cell(1)}') and page.js(f'{cell(0)}.value') == '待って', page.js(f'{cell(0)}.value'))
    page.shot('translations.png')
    # 遊戲偵測只看程序名稱，用改了名的 ping.exe 假裝遊戲開著
    fake = T / 'Dub Night Live.exe'
    shutil.copy(Path(os.environ['WINDIR']) / 'System32/ping.exe', fake)
    game = subprocess.Popen([str(fake), '-n', '60', '127.0.0.1'], stdout=subprocess.DEVNULL, creationflags=0x08000000)
    time.sleep(2.2)
    page.key('s', 'KeyS', 83, ctrl=True)
    dialog = page.until("document.getElementById('dialog').open", 3)
    ok('遊戲執行中會先擋下（423）', dialog); game.kill()
    if dialog:
        ok('423 時檔案沒有變', FILE.read_bytes() == before, page.js("document.querySelector('#dialog h2').textContent"))
        page.click(btn('仍要存檔'))
    ok('存檔完成', page.until(state + "==='已存檔'"))
    after = FILE.read_text('utf8')
    ok('檔案真的變了', '改過😀' in after and after.encode() != before)
    ok('翻譯存進檔案', [x['text'] for x in json.loads(after)['translations']['ja'].values()] == ['待って'])
    kept = list((backups / ID).iterdir())
    ok('備份是存檔前的內容', len(kept) == 1 and kept[0].read_bytes() == before, kept[0].name)
    node_same = subprocess.run(['node', '-e', "const t=require('fs').readFileSync(process.argv[1],'utf8');process.exit(JSON.stringify(JSON.parse(t),null,2)===t?0:1)", str(FILE)]).returncode
    ok('檔案和 JSON.stringify(…, null, 2) 逐字相同', node_same == 0)

    # 頭像（Blob 上傳）、下載
    page.click(btn('角色 '))
    page.click(btn('從畫面擷取頭像')); page.until("document.querySelector('#dialog .crop')", 5); page.click(btn('使用這個範圍'))
    ok('擷取頭像', page.until("document.querySelector('img.face')?.naturalWidth===512", 8), [f.stat().st_size for f in (projects / ID).glob('portraits/*.png')])
    page.shot('cast.png')
    page.cmd('Browser.setDownloadBehavior', behavior='allow', downloadPath=str(down))
    page.click(btn('台詞 ')); page.click(btn('匯出 SRT'))
    srt = until(lambda: next(down.glob('*.srt'), None), 8)
    ok('下載 SRT', srt and '改過😀' in srt.read_text('utf8'), srt and srt.name)
    page.click(btn('匯出 CSV')); page.until("document.getElementById('dialog').open", 3); page.click(btn('合唱一列'))
    ok('下載 CSV', until(lambda: next(down.glob('*.csv'), None), 8))

    # 離開自己的來源：擋下，頁面不動（不測 http，免得真的在使用者的瀏覽器開分頁）
    page.js("location.href='file:///C:/Windows/win.ini'"); time.sleep(0.5)
    ok('擋下離開本頁的導覽', page.js('location.host') == 'dnl.localhost')

    # 單一實例
    second = start()
    ok('再開一次會直接結束', second.wait(15) == 0)
    ok('仍只有一個視窗', len([w for w in app.windows() if win.rect(w[0])[2] > 300]) == 1)
    win.u.ShowWindow(win.W.HWND(app.main()), 6); time.sleep(0.5)
    mini = [h for h, *_ in app.windows() if win.u.IsIconic(h)]
    start().wait(15); time.sleep(0.5)
    ok('縮小時再開一次會還原視窗', bool(mini) and not win.u.IsIconic(mini[0]))

    # 未存時關閉
    h = app.main()
    win.close(h); box = app.box()
    ok('未存（頭像）時關閉會問', box and '有還沒存的修改' in box[1], box and box[1])
    win.press(box[0], 7); time.sleep(1)
    ok('按「否」就不關', app.wait(0) is None and page.js('1+1') == 2)
    page.key('s', 'KeyS', 83, ctrl=True)
    if page.until("document.getElementById('dialog').open", 3): page.click(btn('仍要存檔'))
    page.until(state + "==='已存檔'")
    win.u.SetWindowPos(h, None, 120, 90, 1111, 777, 0x14); time.sleep(0.5)
    size = win.rect(h)
    watch(); win.close(h)
    ok('存好後直接關，程序全部結束', gone(app, pids), f'{len(pids)} 個程序')
    ok('除了除錯埠沒有監聽任何 TCP 埠', ports <= {port}, sorted(ports))

    # 位置記得、大影片、畫面卡死
    port = free(); app = start(port); page = Page(port); pids = {p.pid for p in family(app.pid)}
    page.until("document.querySelectorAll('.card').length===2")
    ok('記得視窗位置大小', win.rect(app.main()) == size, f'{size} {win.rect(app.main())}')
    page.js("location.hash='big-video'"); time.sleep(1)
    page.until("document.getElementById('video')?.readyState>=1", 20)
    ok('重開後記得設定', settings(lambda: page.js("document.getElementById('autosave').value")) == '10')
    ok('重開後記得版面', page.js(share) > was + 0.05, page.js(share))
    page.js("document.getElementById('video').currentTime=36")
    ok(f'大影片跳到尾端（{(big / "video.webm").stat().st_size >> 20} MB）', page.until("(v=>v.readyState>=2&&!v.seeking&&v.currentTime===36)(document.getElementById('video'))", 20), page.js("document.getElementById('video').error?.message"))
    page.js("document.getElementById('video').currentTime=3")
    ok('再跳回前面', page.until("(v=>v.readyState>=2&&!v.seeking&&v.currentTime===3)(document.getElementById('video'))", 20))
    pids |= {p.pid for p in family(app.pid)}
    page.js('while(true);', wait=False); time.sleep(0.5)
    win.close(app.main()); box = app.box(8)
    ok('畫面卡死時會問', box and '畫面沒有回應' in box[1], box and box[1])
    win.press(box[0], 6)
    ok('選「是」關得掉，程序全部結束', gone(app, pids))

    # 紀錄：有版本、存檔和指令，沒有專案內容和使用者名稱
    log = (logs / 'editor.log').read_text('utf8'); print('\n'.join('INFO ' + l for l in log.splitlines()[:8]))
    version = json.loads((ROOT / 'package.json').read_text('utf8'))['version']
    ok('紀錄有版本、開啟、存檔、指令和關閉', all(w in log for w in (f' start version={version} windows=10.0.', ' open project=', ' save project=', 'result=game-running', 'how=forced result=ok', ' command name=settings', ' exit')))
    p = json.loads(FILE.read_text('utf8'))
    private = [ID, p['title'], *(c['name'] for c in p['characters']), *(l['text'] for l in p['lines']), '待って', os.environ['USERNAME'], os.environ['COMPUTERNAME'], str(T)]
    ok('紀錄沒有專案內容和使用者名稱', not [w for w in private if w and w.lower() in log.lower()])

    # 不帶除錯埠：直接開一個專案網址做不到，所以停在清單，持續看有沒有監聽
    app = start(); ports, pids = set(), set()
    until(app.main); end = time.time() + 6
    while time.time() < end: watch(); time.sleep(0.2)
    ok('不帶除錯埠時完全沒有監聽 TCP 埠', len(pids) > 3 and not ports, f'{len(pids)} 個程序，視窗標題：{[t for *_, t in app.windows()][:1]}')
    mem = sum(p.memory_info().private for p in family(app.pid)) >> 20
    print(f'INFO 停在清單時私有記憶體共 {mem} MB')
    win.close(app.main())
    ok('關閉後程序全部結束', gone(app, pids))
finally:
    for p in family(app.pid):  # 只會是這支測試開的
        try: p.kill()
        except psutil.Error: pass
print('全部通過' if not bad else f'{bad} 項失敗')
sys.exit(bool(bad))
