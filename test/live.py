"""公開後，真的從 GitHub 更新一次：npm run test:live。

編一個版本號是 1.3.9、更新來源和公鑰都是正式值的 exe，在看不見的桌面上按「更新並重開」，確認換成 GitHub 上的新版。
只用 test/demo 的複製品。exe 只放在不進 git 的 .test，裡面有測試版的記號，dev/release.mjs 不會打包；版本號只在編譯時傳入，不改任何檔案。
發布前可以先用測試 repo 走一遍：DNL_LIVE_REPO=擁有者/名稱、DNL_LIVE_KEY=測試公鑰的檔案、DNL_DIST=放那邊 Release 檔案的資料夾。
只想先編譯：python -X utf8 test/live.py --build；已經編過：--no-build。"""
import hashlib, json, os, shutil, subprocess, sys, time, urllib.request
from pathlib import Path
import psutil
import sound, win
from shell import Page, btn, calm, check_free, family, free
from win import App, until

ROOT, OLD, NAME = Path(__file__).resolve().parent.parent, '1.3.9', 'Dub Night Live Editor'
package = json.loads((ROOT / 'package.json').read_text('utf8')); NEW = package['version']
built, T = ROOT / '.test/live' / f'{OLD}.exe', ROOT / '.e2e/正式更新'
REPO = os.environ.get('DNL_LIVE_REPO'); BASE = f"https://github.com/{REPO or 'rytlebsk/dub-night-live-editor'}/releases"
if REPO and not (os.environ.get('DNL_LIVE_KEY') and os.environ.get('DNL_DIST')): sys.exit('用測試 repo 時，DNL_LIVE_KEY 和 DNL_DIST 都要給')
FILE = f"{package['name']}-{NEW}-win-x64.exe"; released = Path(os.environ.get('DNL_DIST', ROOT / 'dist')) / FILE
bad = 0
def ok(name, cond, note=''):
    global bad
    bad += not cond
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{note}]' if note != '' else ''), flush=True)
sha = lambda f: hashlib.sha256(Path(f).read_bytes()).hexdigest()

key = Path(os.environ['DNL_LIVE_KEY'] if REPO else ROOT / 'src-tauri/update-key.pub').read_text().strip()
if not key: sys.exit('還沒有正式公鑰')
if '--no-build' not in sys.argv:
    target = ROOT / 'src-tauri/target/live'  # 不放在 release 打包用的資料夾
    env = {k: v for k, v in os.environ.items() if k not in ('DNL_UPDATE_BASE', 'DNL_UPDATE_KEY')}
    run = subprocess.run(['node', 'dev/build.mjs'], cwd=ROOT, env={**env, **({'DNL_UPDATE_BASE': BASE, 'DNL_UPDATE_KEY': key} if REPO else {}), 'DNL_VERSION': OLD, 'CARGO_TARGET_DIR': str(target)}, capture_output=True, text=True, encoding='utf8', errors='replace')
    if run.returncode: sys.exit(run.stdout[-2000:] + run.stderr[-3000:])
    built.parent.mkdir(parents=True, exist_ok=True); shutil.copy(target / 'release' / f'{NAME}.exe', built)
data = built.read_bytes()
ok(f'公鑰和來源正確（{BASE}），有測試版的記號', key.encode() in data and BASE.encode() in data and b'127.0.0.1:5391' not in data and b'dnl-update-test-build' in data)
if '--build' in sys.argv: print(built); sys.exit(bool(bad))

check_free(); sound.check_quiet(); listen = sound.Listen()
shutil.rmtree(T, ignore_errors=True); shutil.copytree(ROOT / 'test/demo', T / 'editor-projects/demo0001-0000-4000-8000-000000000001')
exe = T / f'{NAME}.exe'; shutil.copy(built, exe); port = free()
(T / 'backups/demo0001-0000-4000-8000-000000000001').mkdir(parents=True); shutil.copy(ROOT / 'test/demo/project.json', T / 'backups/demo0001-0000-4000-8000-000000000001/2026-01-01T00-00-00.000Z.json')
kept = lambda: {str(f.relative_to(T)): sha(f) for d in ('editor-projects', 'backups') for f in (T / d).rglob('*') if f.is_file()}
before = kept()
args = ['--projects', str(T / 'editor-projects'), '--logs', str(T / 'logs'), '--window-state', str(T / 'window.json')]
env = {'WEBVIEW2_USER_DATA_FOLDER': str(T / 'webview'), 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS': f'--remote-debugging-port={port} --remote-allow-origins=* --mute-audio'}
mine = lambda: [p for p in psutil.process_iter(['exe']) if p.info['exe'] and Path(p.info['exe']).parent == T]
def updated():
    try: page = Page(port); return page if page.js("fetch('/api/about').then(r=>r.json()).then(a=>a.version)") == NEW and page.js("document.querySelectorAll('.card').length") == 1 else None
    except Exception: return None  # 換手途中連線斷掉
log = lambda: (T / 'logs/editor.log').read_text('utf8')
try:
    App(str(exe), args, env); page = Page(port)
    found = page.until(f"document.querySelector('#dialog h2')?.textContent==='有新版 {NEW}'", 25)
    ok(f'從 GitHub 找到 {NEW}', found, '' if found else [l for l in log().splitlines() if 'update' in l])
    if found:
        page.shot(T / '有新版.png')
        # 下載到一半取消，什麼都不留下，再從設定更新一次
        page.js("window.cancelled='';(()=>{const from=Date.now(),t=setInterval(()=>{const text=document.querySelector('#dialog [role=status]')?.textContent??'',b=[...document.querySelectorAll('#dialog button')].find(b=>b.textContent==='取消'&&!b.disabled);if(b&&text.startsWith('下載中')&&(!text.includes('，0%')||Date.now()-from>1500)){cancelled=text;clearInterval(t);b.click()}},5)})()")
        page.click(btn('更新並重開')); stopped = page.until("cancelled&&!document.getElementById('dialog').open", 30)
        ok('下載中可以取消', stopped, page.js('cancelled'))
        ok('取消後不留檔案，exe 沒變', until(lambda: not list(T.glob('*.tmp')), 10) and sha(exe) == sha(built))
        page.click("document.getElementById('settings')"); page.click(btn('現在檢查更新')); page.click(btn('查看新版')); page.until(f"document.querySelector('#dialog h2')?.textContent==='有新版 {NEW}'", 10)
        from_ = time.time(); page.click(btn('更新並重開')); page = until(updated, 180); took = time.time() - from_
        ok(f'下載、通過簽章驗證並換成 {NEW}', page, f'{took:.1f} 秒'); print('\n'.join('INFO ' + l for l in log().splitlines() if 'update' in l or 'start ' in l or 'exit' in l))
        if page and released.exists(): ok('和本機準備發布的 exe 完全相同', sha(exe) == sha(released), sha(exe))
        if page: ok('和 Release 上的 exe 完全相同', sha(exe) == hashlib.sha256(urllib.request.urlopen(f'{BASE}/download/v{NEW}/{FILE}', timeout=120).read()).hexdigest())
        ok('專案和備份都沒變', len(before) > 1 and kept() == before, f'{len(before)} 個檔案')
        if page: ok('舊版留在旁邊', sha(T / f'{NAME} (old {OLD}).exe') == sha(built)); page.shot(T / '更新後.png')
finally:
    if mine() and calm(port):
        for h, *_ in win.visible(): win.close(h)
    if not until(lambda: not mine(), 15):
        for p in mine():
            for q in family(p.pid):
                try: q.kill()
                except psutil.Error: pass
listen.report(ok, win.boxes)
print('全部通過' if not bad else f'{bad} 項失敗')
sys.exit(bool(bad))
