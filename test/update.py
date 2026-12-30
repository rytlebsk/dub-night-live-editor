"""用真的 exe 走一遍自動更新：python test/update.py。

編譯兩個只差版本號的測試版（公鑰是這裡產生的拋棄式測試金鑰，來源是本機的假伺服器），再走：
舊版 → 新版、新版開不起來 → 換回舊版、各種失敗和中途被強制關閉。只用 test/demo 的複製品，資料夾含中文和空格。"""
import _winapi, base64, hashlib, http.server, io, json, os, shutil, subprocess, sys, tarfile, threading, time
from pathlib import Path
import psutil
import sound, win
from shell import Page, btn, calm, check_free, family, free
from win import App, until

ROOT = Path(__file__).resolve().parent.parent
PORT, OLD, NEW, BAD = 5391, '1.5.0', '1.5.1', '1.5.2'
CACHE, T = ROOT / '.test/update', ROOT / '.e2e/更新 測試'
NAME, FIRST_NAME, ID = 'Dub Night Live Editor', 'Dub Night Live 編輯器', 'demo0001-0000-4000-8000-000000000001'
SYSTEM = Path(os.environ['WINDIR']) / 'System32'
bad = 0
def ok(name, cond, note=''):
    global bad
    bad += not cond
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{note}]' if note != '' else ''), flush=True)
def sha(f):
    try: return hashlib.sha256(Path(f).read_bytes()).hexdigest()
    except PermissionError: return ''  # 正在換檔的那一瞬間讀不到

check_free(); sound.check_quiet()

# 測試金鑰只留在不進 git 的 .test，和正式金鑰無關
CACHE.mkdir(parents=True, exist_ok=True)
key, pub, PASSWORD = CACHE / 'test.key', CACHE / 'test.pub', 'only-for-tests'
if not pub.exists():
    subprocess.run(['node', 'dev/key.mjs'], cwd=ROOT, env={**os.environ, 'DNL_SIGNING_KEY': str(Path(os.environ['TEMP']) / f'dnl-test-{os.getpid()}' / 'test.key'), 'DNL_PUBLIC_KEY': str(pub)}, input=f'{PASSWORD}\n{PASSWORD}\n'.encode(), check=True, stdout=subprocess.DEVNULL)
    made = Path(os.environ['TEMP']) / f'dnl-test-{os.getpid()}'
    shutil.copy(made / 'test.key', key); shutil.rmtree(made)

def build(version, root=ROOT, name=NAME, out=None):
    env = {**os.environ, 'DNL_VERSION': version, 'DNL_UPDATE_BASE': f'http://127.0.0.1:{PORT}/releases', 'DNL_UPDATE_KEY': pub.read_text().strip(), 'CARGO_TARGET_DIR': str(ROOT / 'src-tauri/target/update-test')}
    run = subprocess.run(['node', 'dev/build.mjs'], cwd=root, env=env, capture_output=True, text=True, encoding='utf8', errors='replace')
    if run.returncode: sys.exit(run.stdout[-2000:] + run.stderr[-3000:])
    shutil.copy(ROOT / 'src-tauri/target/update-test/release' / f'{name}.exe', out or CACHE / f'{version}.exe')
# 公開過的 1.4.0，用當時的原始碼編譯，只換掉來源和公鑰。確認已經裝好的人更新得到新版
FIRST, first_exe = '9a4d3ca', CACHE / '1.4.0 公開版.exe'
def build_first():
    source = CACHE / FIRST
    if not source.exists():
        source.mkdir(); packed = subprocess.run(['git', 'archive', FIRST], cwd=ROOT, check=True, capture_output=True).stdout
        with tarfile.open(fileobj=io.BytesIO(packed)) as t: t.extractall(source, filter='data')
        _winapi.CreateJunction(str(ROOT / 'node_modules'), str(source / 'node_modules'))
    build('1.4.0', source, FIRST_NAME, first_exe)
if '--no-build' not in sys.argv: build_first(); build(OLD); build(NEW)
# 一直不說「開好了」的新版
hang = CACHE / 'hang.exe'; (CACHE / 'hang.rs').write_text('fn main() { std::thread::sleep(std::time::Duration::from_secs(600)); }')
subprocess.run(['rustc', '-o', str(hang), str(CACHE / 'hang.rs')], check=True)
old_exe, new_exe = CACHE / f'{OLD}.exe', CACHE / f'{NEW}.exe'

# 假的發布頁
files, how = {}, {}
class Releases(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        body = files.get(self.path.removeprefix('/releases/'))
        self.send_response(200 if body is not None else 404)
        self.send_header('Content-Length', str(len(body or b''))); self.end_headers()
        cut = how.get('cut') if self.path.endswith('.exe') else None
        if how.get('slow') and self.path.endswith('.exe'):
            for i in range(0, len(body), 50000):
                try: self.wfile.write(body[i:i + 50000])
                except OSError: return
                time.sleep(0.1)
        else: self.wfile.write((body or b'')[:cut])
        self.close_connection = True
server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Releases); server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()

def publish(version, exe, signature=None, notes={'zh-TW': '- 測試更新', 'en': '- Test update'}):
    files.clear(); how.clear()
    work = CACHE / 'sign.exe'; shutil.copy(exe, work)
    code = "import {signer} from './dev/signing.mjs'; process.exit(signer(['sign','-f',process.argv[1],'--app-version',process.argv[2],process.argv[3]], process.argv[4]) ? 0 : 1)"
    subprocess.run(['node', '--input-type=module', '-e', code, str(key), signature or version, str(work), PASSWORD], cwd=ROOT, check=True)
    latest = subprocess.run(['node', '--input-type=module', '-e', "import {readFileSync} from 'node:fs'; import {latest} from './dev/notes.mjs'; process.stdout.write(latest(process.argv[1], JSON.parse(readFileSync(0, 'utf8'))))", version], input=json.dumps(notes).encode(), cwd=ROOT, check=True, capture_output=True).stdout
    path = f'download/v{version}/dub-night-live-editor-{version}-win-x64.exe'
    files.update({'latest/download/latest.json': latest, path: Path(exe).read_bytes(), path + '.sig': base64.b64decode((CACHE / 'sign.exe.sig').read_text())})

class Place:
    """一個乾淨的資料夾，放舊版、專案、備份和紀錄"""
    def __init__(self, name, exe=None, file=NAME):
        self.dir = T / name; self.exe = self.dir / f'{file}.exe'; self.old = self.dir / f'{file} (old {OLD}).exe'
        shutil.copytree(ROOT / 'test/demo', self.dir / 'editor-projects' / ID); shutil.copy(exe or old_exe, self.exe)
        self.file = self.dir / 'editor-projects' / ID / 'project.json'
        self.port = free()
        self.env = {'WEBVIEW2_USER_DATA_FOLDER': str(self.dir / 'webview'), 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS': f'--remote-debugging-port={self.port} --remote-allow-origins=* --mute-audio'}
    def start(self, exe=None):  # 不給 --backups，確認備份還是放在 exe 旁邊
        return App(str(exe or self.exe), ['--projects', str(self.dir / 'editor-projects'), '--logs', str(self.dir / 'logs'), '--window-state', str(self.dir / 'window.json')], self.env)
    def page(self):
        page = Page(self.port); page.until("document.querySelectorAll('.card').length===1"); return page
    def exes(self): return sorted(f.name for f in self.dir.iterdir() if f.is_file() and f.suffix in ('.exe', '.tmp'))
    def running(self):
        out = []
        for p in psutil.process_iter(['exe']):
            if p.info['exe'] and Path(p.info['exe']).parent == self.dir: out.append(p)
        return out
    def log(self): f = self.dir / 'logs/editor.log'; return f.read_text('utf8') if f.exists() else ''
    def backups(self): return {str(f.relative_to(self.dir)): sha(f) for f in (self.dir / 'backups').rglob('*.json')}
    def close(self):
        if self.running() and not calm(self.port): [p.kill() for p in self.running()]
        for h, *_ in win.visible(): win.close(h)
        gone = until(lambda: not self.running(), 15)
        if not gone: [p.kill() for p in self.running()]
        return bool(gone)

ask = lambda page, v: page.until(f"document.querySelector('#dialog h2')?.textContent==='有新版 {v}'", 10)
def version_of(place, wanted, sec=30):
    """等到指定版本的畫面開好，回傳新的 Page"""
    def check():
        try: page = Page(place.port); return page if page.js("fetch('/api/about').then(r=>r.json()).then(a=>a.version)") == wanted and page.js("document.querySelectorAll('.card').length") == 1 else None
        except (AssertionError, OSError, TimeoutError): return None
        except Exception: return None  # 換手途中連線斷掉
    return until(check, sec)
update_now = lambda page: page.click(btn('更新並重開'))
dialog = "document.getElementById('dialog').textContent"

shutil.rmtree(T, ignore_errors=True); T.mkdir(parents=True)
place, listen = None, sound.Listen()
try:
    # 舊版 → 新版：有未存的修改、有備份、有改過的設定
    publish(NEW, new_exe); place = Place('舊版 到 新版'); before = place.start(); page = place.page()
    ok('開啟後找到新版', ask(page, NEW), page.js(dialog)); page.shot(T / '1-有新版.png')
    ok('沒按之前不下載', place.exes() == [place.exe.name])
    page.click(btn('稍後')); page.until("!document.getElementById('dialog').open")
    page.click("document.querySelector('.card')"); page.until("document.querySelectorAll('.row').length>0")
    choose = lambda id, v: page.js(f"(()=>{{const s=document.getElementById('{id}');s.value='{v}';s.dispatchEvent(new Event('change'))}})()")
    page.click("document.querySelector('.row input')"); page.cmd('Input.insertText', text='第一次'); page.key('s', 'KeyS', 83, ctrl=True); page.until("document.getElementById('save-state').textContent==='已存檔'")
    page.click("document.querySelector('.row input')"); page.cmd('Input.insertText', text='更新前')
    page.click("document.getElementById('settings')"); page.until("document.getElementById('autosave')"); choose('autosave', '10')
    page.click(btn('現在檢查更新')); page.click(btn('查看新版')); ask(page, NEW); update_now(page)
    ok('有未存的修改會先問', page.until(f"{dialog}.includes('要先存檔再更新嗎')", 5))
    page.click("[...document.querySelectorAll('#dialog button')].find(b=>b.textContent==='存檔')")
    most, stop = [0], threading.Event()
    def count():
        while not stop.is_set(): most[0] = max(most[0], len(win.visible())); time.sleep(0.03)
    threading.Thread(target=count, daemon=True).start(); from_ = time.time()
    page = version_of(place, NEW); took = time.time() - from_; stop.set()
    ok('換成新版並重新開啟', page, f'{took:.1f} 秒'); page.shot(T / '2-更新後.png')
    ok('舊版已經結束', before.wait(5) == 0); ok('過程中最多只有一個視窗', most[0] == 1, most[0])
    ok('原本的檔名是新版，舊版留著', sha(place.exe) == sha(new_exe) and sha(place.old) == sha(old_exe) and place.exes() == sorted([place.exe.name, place.old.name]), place.exes())
    ok('更新前的修改有存到', '更新前' in place.file.read_text('utf8'))
    kept = place.backups(); ok('備份還在 exe 旁邊', len(kept) == 2, len(kept))
    ok('設定不變', page.js("JSON.parse(localStorage['dnl-settings']).autosave") == 10)
    page.click("document.querySelector('.card')"); page.until("document.querySelectorAll('.row').length>0"); page.click("document.querySelector('.row input')"); page.cmd('Input.insertText', text='新版'); page.key('s', 'KeyS', 83, ctrl=True)
    ok('新版可以存檔', page.until("document.getElementById('save-state').textContent==='已存檔'") and '新版' in place.file.read_text('utf8'))
    ok('舊的備份都沒變', kept.items() <= place.backups().items())
    ok('只剩新版在執行', until(lambda: len([p for p in place.running()]) == 1, 5)); ok('關得掉', place.close())
    place.start(); page = place.page(); ok('下次開啟時刪掉舊版', until(lambda: place.exes() == [place.exe.name], 10), place.exes()); ok('已經是最新版就不再問', not until(lambda: page.js("document.getElementById('dialog').open"), 1.5)); place.close()
    log = place.log(); steps = [f'update-check how=auto result=found/{NEW}', f'update-download version={NEW} result=ok', f'update-install version={NEW} result=ok', 'exit why=update', f'update-swap version={NEW} result=ok', f'start version={NEW}', f'update-done version={NEW} result=ok']
    at = [log.find(s) for s in steps]; ok('紀錄依序寫下過程', -1 not in at and at == sorted(at), at)
    ok('紀錄沒有專案內容和使用者名稱', not [w for w in (os.environ['USERNAME'], os.environ['COMPUTERNAME'], '更新前', '測試專案', str(T)) if w.lower() in log.lower()])

    # 已經裝好的人：公開過的 1.4.0（中文檔名）→ 1.5.0 → 下一版，檔名一直不變。說明有很多語言、接近大小上限
    many = {'zh-TW': '- 給舊版看的說明', **{c: 'x' * 3900 for c in ('en', 'ja', 'ko', 'zh-CN', 'de', 'ru', 'es', 'fr', 'it', 'pt', 'pl')}}
    publish(OLD, old_exe, notes=many); size = len(files['latest/download/latest.json']); place = Place('公開過的 1.4.0', first_exe, FIRST_NAME); first_old = place.dir / f'{FIRST_NAME}（舊版 1.4.0）.exe'; mine = {place.exe.name}
    # 看起來很像、但不是更新程式留下的檔案，都不能動
    others = [place.dir / n for n in (f'{FIRST_NAME}（舊版）.exe', f'{NAME} (old 1.4.0).exe', f'{FIRST_NAME} (old 1.4.0) 備用.exe')]
    for f in others: f.write_text('x')
    exes = lambda: {n for n in place.exes()} - {f.name for f in others}
    place.start(); page = place.page()
    ok('1.4.0 讀得懂多語言的 latest.json', size > 40000 and ask(page, OLD) and '- 給舊版看的說明' in page.js("document.querySelector('#dialog .notes').textContent"), f'{size} 位元組')
    page.click(btn('稍後')); page.click("document.querySelector('.card')"); page.until("document.querySelectorAll('.row').length>0"); page.click("document.querySelector('.row input')"); page.cmd('Input.insertText', text='一'); page.key('s', 'KeyS', 83, ctrl=True); page.until("document.getElementById('save-state').textContent==='已存檔'")
    kept = place.backups(); page.click("document.getElementById('settings')"); page.click(btn('現在檢查更新')); page.click(btn('查看新版')); ask(page, OLD); update_now(page)
    ok('1.4.0 更新到 1.5.0，保留中文檔名', version_of(place, OLD) and sha(place.exe) == sha(old_exe) and sha(first_old) == sha(first_exe) and exes() == mine | {first_old.name}, place.exes()); ok('備份還在（1.4.0）', len(kept) == 1 and place.backups() == kept); place.close()
    for t in ('下載中的新版', '複製中的舊版'): (place.dir / f'{FIRST_NAME}（{t}）.tmp').write_text('x')
    place.start(); place.page(); ok('1.5.0 收拾 1.4.0 留下的檔案', until(lambda: exes() == mine, 10), place.exes()); place.close()
    publish(NEW, new_exe); (place.dir / 'update.json').unlink(missing_ok=True); place.start(); page = place.page(); ask(page, NEW); update_now(page)
    ok('中文檔名的 1.5.0 更新到下一版', version_of(place, NEW) and sha(place.exe) == sha(new_exe) and sha(place.old) == sha(old_exe) and exes() == mine | {place.old.name}, place.exes()); place.close()
    place.start(); place.page(); ok('下一版收拾 1.5.0 留下的檔案', until(lambda: exes() == mine, 10), place.exes()); ok('備份都還在，別的檔案沒動', place.backups() == kept and all(f.read_text() == 'x' for f in others)); place.close()
    # 1.4.0 換成開不起來的新版 → 換回 1.4.0
    publish(OLD, SYSTEM / 'PING.EXE'); place = Place('1.4.0 換回舊版', first_exe, FIRST_NAME); place.start(); page = place.page(); ask(page, OLD); update_now(page); time.sleep(2)
    page = version_of(place, '1.4.0'); ok('1.4.0 更新失敗時換回 1.4.0', page and page.until(f"{dialog}.includes('新版 {OLD} 沒有順利開啟')", 5) and sha(place.exe) == sha(first_exe) and place.exes() == [place.exe.name], place.exes()); place.close()

    # 新版一開就結束 → 換回舊版
    publish(BAD, SYSTEM / 'PING.EXE'); place = Place('新版 馬上結束'); place.start(); page = place.page(); ask(page, BAD); update_now(page); time.sleep(2)
    page = version_of(place, OLD); ok('新版馬上結束時換回舊版', page and page.until(f"{dialog}.includes('新版 {BAD} 沒有順利開啟')", 5), page and page.js(dialog)); page.shot(T / '3-換回舊版.png')
    ok('檔案回到原樣', sha(place.exe) == sha(old_exe) and place.exes() == [place.exe.name], place.exes()); ok('紀錄寫下原因', f'update-rollback version={BAD} result=exited-' in place.log())
    page.click(btn('關閉')); page.click("document.querySelector('.card')"); page.until("document.querySelectorAll('.row').length>0"); page.click("document.querySelector('.row input')"); page.cmd('Input.insertText', text='換回後'); page.key('s', 'KeyS', 83, ctrl=True)
    ok('換回後照常存檔', page.until("document.getElementById('save-state').textContent==='已存檔'") and '換回後' in place.file.read_text('utf8')); place.close()
    place.start(); page = place.page(); ok('不會每次都再提開不起來的版本', not until(lambda: page.js("document.getElementById('dialog').open"), 2)); place.close()

    # 新版卡住，一直沒說開好了；這段時間再開編輯器會讓開
    publish(BAD, hang); place = Place('新版 卡住'); place.start(); page = place.page(); ask(page, BAD); update_now(page)
    ok('換上卡住的新版', until(lambda: sha(place.exe) == sha(hang), 20)); from_ = time.time(); until(lambda: len(place.running()) == 2, 5); hung = [p for p in place.running() if p.exe() == str(place.exe)]
    ok('換檔時再開一次會讓開', place.start(place.old).wait(10) == 0 and len(place.running()) == 2)
    page = version_of(place, OLD, 90); ok('等 60 秒後關掉卡住的新版，換回舊版', page and 55 < time.time() - from_ < 85 and not any(p.is_running() for p in hung), f'{time.time() - from_:.0f} 秒')
    ok('檔案回到原樣（卡住）', sha(place.exe) == sha(old_exe) and place.exes() == [place.exe.name], place.exes()); place.close()

    # 等待途中負責換檔的程式被強制關閉：留下的舊版能直接開
    place = Place('換檔 被關掉'); place.start(); page = place.page(); ask(page, BAD); update_now(page); until(lambda: place.old.exists() and sha(place.exe) != sha(old_exe) and len(place.running()) == 2, 20)
    for p in place.running(): p.kill()
    ok('留下完整的舊版', sha(place.old) == sha(old_exe), place.exes()); time.sleep(1); place.start(place.old); page = version_of(place, OLD); ok('雙擊舊版就能用', page and ask(page, BAD))
    publish(NEW, new_exe); page.click(btn('稍後')); page.click("document.getElementById('settings')"); page.click(btn('現在檢查更新')); page.click(btn('查看新版')); ask(page, NEW); update_now(page)
    ok('從舊版更新，會換回原本的檔名', version_of(place, NEW) and sha(place.exe) == sha(new_exe), place.exes()); place.close()
    place.start(); place.page(); ok('之後收拾乾淨', until(lambda: place.exes() == [place.exe.name], 10), place.exes()); place.close()

    # 下載和寫入失敗：目前的版本照常使用
    def fails(name, message, change, undo=lambda p: None):
        global place
        publish(NEW, new_exe); place = Place(name); place.start(); page = place.page(); ask(page, NEW); change(place); update_now(page)
        shown = page.until(f"{dialog}.includes('{message}')", 20); left = place.exes(); undo(place)
        ok(f'{name}：說明原因，什麼都沒變', shown and left == [place.exe.name] and sha(place.exe) == sha(old_exe), page.js(dialog)); page.click(btn('關閉')); ok(f'{name}：還能繼續用', page.js('1+1') == 2 and place.close())
    exe_path = f'download/v{NEW}/dub-night-live-editor-{NEW}-win-x64.exe'
    fails('檔案損壞', '沒有通過驗證', lambda p: files.update({exe_path: files[exe_path][:-1] + b'x'}))
    fails('下載中斷', '下載中斷了', lambda p: how.update(cut=100000))
    who = os.environ['USERNAME']; acl = lambda p, *a: subprocess.run(['icacls', str(p.dir), *a], check=True, capture_output=True)
    fails('資料夾唯讀', '不能寫入', lambda p: acl(p, '/deny', f'{who}:(WD)'), lambda p: acl(p, '/remove:d', who))
    publish(NEW, new_exe, signature='1.3.9'); place = Place('簽章裡是舊版本'); place.start(); page = place.page(); ask(page, NEW); update_now(page); ok('簽章裡是舊版本：不接受', page.until(f"{dialog}.includes('沒有通過驗證')", 20) and place.exes() == [place.exe.name]); place.close()

    # 換檔程式準備好之後，專案又有沒問過的修改：取消，留在舊版，之後還能再更新
    publish(NEW, new_exe); place = Place('換檔前 又有修改'); first = place.start(); page = place.page(); ask(page, NEW)
    page.js("window.asked=0;window.realChanged=window.__dnlChanged;window.__dnlChanged=()=>{asked++;return true}"); update_now(page)
    ok('換檔前又有修改：說明原因', page.until(f"{dialog}.includes('更新前專案又有修改')", 20) and page.js('asked') == 1, page.js(dialog))
    ok('換檔前又有修改：留在舊版，只剩一個程式', first.wait(0) is None and until(lambda: len(place.running()) == 1, 5) and place.exes() == [place.exe.name] and sha(place.exe) == sha(old_exe), place.exes())
    ok('換檔前又有修改：紀錄寫下原因', 'update-abort result=unsaved' in place.log() and 'exit why=update' not in place.log())
    page.js("window.__dnlChanged=window.realChanged"); page.click(btn('關閉')); page.click("document.getElementById('settings')"); page.click(btn('現在檢查更新')); page.click(btn('查看新版')); ask(page, NEW); update_now(page)
    ok('換檔前又有修改：再更新一次就好', version_of(place, NEW) and sha(place.exe) == sha(new_exe)); place.close()

    # 下載途中關閉
    publish(NEW, new_exe); how['slow'] = True; place = Place('下載 途中關閉'); place.start(); page = place.page(); ask(page, NEW); update_now(page); page.until(f"{dialog}.includes('下載中，1')", 10); page.shot(T / '4-下載中.png')
    ok('下載途中關得掉', place.close()); ok('原本的 exe 沒變', sha(place.exe) == sha(old_exe), place.exes()); how.clear()
    place.start(); place.page(); ok('下次開啟時收拾暫存檔', until(lambda: place.exes() == [place.exe.name], 10), place.exes()); place.close()
finally:
    if place:
        for p in place.running():  # 只會是這支測試開的
            try: p.kill()
            except psutil.Error: pass
listen.report(ok, win.boxes)
print('全部通過' if not bad else f'{bad} 項失敗')
sys.exit(bool(bad))
