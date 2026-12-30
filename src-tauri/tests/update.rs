//! 檢查、下載和驗證更新，對著本機的假伺服器。簽章樣本用拋棄式金鑰簽的，私鑰沒有留下。
use dnl_core::{log::Log, update::{version, Files, Updater}};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{atomic::{AtomicUsize, Ordering}, Arc, Mutex};
use std::time::{Duration, Instant};
use std::{env, fs, thread};

const APP: &[u8] = b"MZ this is a small file that stands in for a new version";
const KEY: &str = include_str!("update/key.pub");
const GOOD: &str = include_str!("update/good.sig");

#[derive(Clone, Default)]
struct Reply { status: u16, headers: String, body: Vec<u8>, length: Option<usize>, slow: bool }
fn reply(body: impl AsRef<[u8]>) -> Reply { Reply { status: 200, body: body.as_ref().to_vec(), ..Reply::default() } }

struct Setup { root: PathBuf, exe: PathBuf, updater: Arc<Updater>, replies: Arc<Mutex<HashMap<String, Reply>>>, requests: Arc<Mutex<Vec<String>>> }
impl Drop for Setup { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.root); } }

fn setup() -> Setup { setup_with(|_| {}) }
fn setup_with(change: impl FnOnce(&mut Updater)) -> Setup {
    static N: AtomicUsize = AtomicUsize::new(0);
    let root = env::temp_dir().join(format!("dnl 更新-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
    fs::create_dir_all(&root).unwrap();
    let exe = root.join("Dub Night Live 編輯器.exe");
    fs::write(&exe, "MZ old").unwrap();
    let (replies, requests) = (Arc::new(Mutex::new(HashMap::<String, Reply>::new())), Arc::new(Mutex::new(vec![])));
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://127.0.0.1:{}/releases", server.local_addr().unwrap().port());
    thread::spawn({ let (replies, requests) = (replies.clone(), requests.clone()); move || for stream in server.incoming().flatten() {
        let (replies, requests) = (replies.clone(), requests.clone());
        thread::spawn(move || {
            let (mut text, mut lines, mut out) = (String::new(), BufReader::new(stream.try_clone().unwrap()), stream);
            while lines.read_line(&mut text).is_ok_and(|n| n > 2) {}
            let path = text.split(' ').nth(1).unwrap_or("").to_owned();
            requests.lock().unwrap().push(text);
            let r = replies.lock().unwrap().get(path.trim_start_matches("/releases/")).cloned().unwrap_or(Reply { status: 404, ..Reply::default() });
            let _ = write!(out, "HTTP/1.1 {} X\r\nConnection: close\r\nContent-Length: {}\r\n{}\r\n", r.status, r.length.unwrap_or(r.body.len()), r.headers);
            for part in r.body.chunks(if r.slow { 4 } else { 4096 }) { if out.write_all(part).is_err() { return; } if r.slow { thread::sleep(Duration::from_millis(100)); } }
        });
    }});
    let log = Arc::new(Log::new(root.join("logs")));
    let mut updater = Updater::new(&base, KEY, "1.4.0", exe.clone(), root.join("update.json"), log);
    change(&mut updater);
    Setup { root, exe, updater: Arc::new(updater), replies, requests }
}

const EXE: &str = "download/v1.4.1/dub-night-live-editor-1.4.1-win-x64.exe";
impl Setup {
    fn put(&self, path: &str, r: Reply) { self.replies.lock().unwrap().insert(path.into(), r); }
    fn latest(&self, json: &str) { self.put("latest/download/latest.json", reply(json)); }
    fn release(&self, sig: &str, exe: Reply) { self.put(EXE, exe); self.put(&format!("{EXE}.sig"), reply(sig)); }
    /// 下載到結束，回傳 stage 和 error
    fn download(&self) -> (String, String) { self.updater.start("1.4.1").unwrap(); self.wait() }
    fn wait(&self) -> (String, String) {
        let until = Instant::now() + Duration::from_secs(20);
        loop {
            let p = self.updater.progress();
            let stage = p["stage"].as_str().unwrap().to_owned();
            if stage != "downloading" || Instant::now() > until { return (stage, p["error"].as_str().unwrap_or("").into()); }
            thread::sleep(Duration::from_millis(20));
        }
    }
    fn names(&self) -> Vec<String> {
        let mut all: Vec<_> = fs::read_dir(&self.root).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.contains("編輯器")).collect();
        all.sort();
        all
    }
    fn untouched(&self) { assert_eq!(self.names(), ["Dub Night Live 編輯器.exe"]); assert_eq!(fs::read(&self.exe).unwrap(), b"MZ old"); }
}

#[test]
fn 版本只接受三個數字() {
    assert_eq!(version("1.10.2"), Some((1, 10, 2)));
    for bad in ["", "1.4", "1.4.0.1", "v1.4.0", "1.4.0-beta", "1.4.x", "01.4.0", "1.4.1/../../x", "1.4.1?a", " 1.4.1", "1..1", "9999999.0.0"] { assert_eq!(version(bad), None, "{bad}"); }
}

#[test]
fn 檢查_只提比較新的版本_說明是純文字_其他欄位不理會() {
    let s = setup();
    s.latest(r#"{"version":"1.4.1","notes":"修正\n\u0000\u001b[31m<b>粗體</b>","url":"https://evil.example/x.exe"}"#);
    let found = s.updater.check(false).unwrap().unwrap();
    assert_eq!(found, serde_json::json!({ "version": "1.4.1", "notes": "修正\n[31m<b>粗體</b>", "notesByLanguage": {} }));
    s.latest(r#"{"version":"1.4.1","notes":"修正","notesByLanguage":{"en":" Fixes\u0000 ","ja":"","ko":5,"../x":"no","zh-TW":"修正"}}"#);
    assert_eq!(s.updater.check(false).unwrap().unwrap()["notesByLanguage"], serde_json::json!({ "en": "Fixes", "zh-TW": "修正" }));
    s.latest(r#"{"version":"1.4.1","notes":"修正","notesByLanguage":"x"}"#);
    assert_eq!(s.updater.check(false).unwrap().unwrap()["notesByLanguage"], serde_json::json!({}));
    for old in ["1.4.0", "1.3.9", "0.9.9"] { s.latest(&format!(r#"{{"version":"{old}"}}"#)); assert_eq!(s.updater.check(false).unwrap(), None, "{old}"); }
    for bad in ["", "[]", "{}", r#"{"version":141}"#, r#"{"version":"1.5.0-x"}"#, r#"{"version":"../1"}"#] { s.latest(bad); assert_eq!(s.updater.check(false).unwrap_err().code, "bad-response", "{bad}"); }
    s.latest(&format!(r#"{{"version":"1.4.1","notes":"{}"}}"#, "長".repeat(10_000)));
    assert_eq!(s.updater.check(false).unwrap().unwrap()["notes"].as_str().unwrap().chars().count(), 4000);
    s.latest(&format!(r#"{{"version":"1.4.1","notes":"{}"}}"#, "x".repeat(70_000)));
    assert_eq!(s.updater.check(false).unwrap_err().code, "too-large");
    s.untouched();
}

#[test]
fn 自動檢查一天最多一次_連不上也算_稍後就不再提() {
    let s = setup();
    let count = || s.requests.lock().unwrap().len();
    assert_eq!(s.updater.check(true).unwrap_err().code, "not-found");
    s.latest(r#"{"version":"1.4.1"}"#);
    assert_eq!((s.updater.check(true).unwrap(), count()), (None, 1));
    assert!(s.updater.check(false).unwrap().is_some());
    assert!(s.updater.check(true).unwrap().is_some(), "還沒處理的那一版會再提，但不用再連線");
    assert_eq!(count(), 2);
    s.updater.later();
    assert_eq!((s.updater.check(true).unwrap(), count()), (None, 2));
    fs::write(&s.updater.memory, r#"{"checked":1}"#).unwrap();
    assert!(s.updater.check(true).unwrap().is_some());
    fs::write(&s.updater.memory, "壞掉").unwrap();
    assert!(s.updater.check(true).unwrap().is_some());
    fs::write(&s.updater.memory, r#"{"checked":99999999999999}"#).unwrap(); // 時鐘調回過去
    s.updater.check(true).unwrap();
    assert_eq!(count(), 5);
    for r in s.requests.lock().unwrap().iter() {
        let r = r.to_lowercase();
        assert!(r.contains("user-agent: dub-night-live-editor\r\n") && !r.contains("cookie") && !r.contains("1.4.0"), "{r}");
        for name in ["USERNAME", "COMPUTERNAME"] { assert!(!r.contains(&env::var(name).unwrap().to_lowercase())); }
    }
}

#[test]
fn 沒有公鑰就完全不連線() {
    let s = setup_with(|u| u.key = String::new());
    s.latest(r#"{"version":"1.4.1"}"#);
    assert_eq!(s.updater.check(true).unwrap(), None);
    assert!(s.updater.start("1.4.1").is_err());
    assert!(s.requests.lock().unwrap().is_empty());
}

#[test]
fn 下載並驗證後才算準備好() {
    let s = setup();
    s.release(GOOD, reply(APP));
    assert_eq!(s.download(), ("ready".into(), "".into()));
    let files = s.updater.files();
    assert_eq!(fs::read(&files.new).unwrap(), APP);
    assert_eq!(fs::read(&s.exe).unwrap(), b"MZ old");
    let mut seen = String::new();
    s.updater.install(|f, v| { assert_eq!(fs::read(&f.old).unwrap(), b"MZ old"); seen = v.into(); Ok(()) }).unwrap();
    assert_eq!(seen, "1.4.1");
    assert!(s.updater.install(|_, _| -> Result<(), _> { panic!("不能裝第二次") }).is_err());
}

#[test]
fn 換檔前取消_留在舊版_看得到原因_可以再試() {
    let s = setup();
    s.release(GOOD, reply(APP));
    for code in ["unsaved", "no-answer"] {
        assert_eq!(s.download(), ("ready".into(), "".into()));
        s.updater.install(|_, _| Ok(())).unwrap();
        s.updater.abort(code);
        assert_eq!(s.wait(), ("failed".into(), code.into()));
        let files = s.updater.files();
        assert!(!files.old.exists() && !files.new.exists());
        assert_eq!(fs::read(&s.exe).unwrap(), b"MZ old");
    }
}

#[test]
fn 沒通過驗證就刪掉() {
    let s = setup();
    let mut broken = APP.to_vec();
    broken[20] ^= 1;
    let sig = |name: &str| fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/update").join(format!("{name}.sig"))).unwrap();
    let cases = [
        ("檔案損壞", GOOD.to_owned(), broken, "bad-signature"), ("別的金鑰", sig("other-key"), APP.to_vec(), "bad-signature"),
        ("空的簽章", String::new(), APP.to_vec(), "bad-signature"), ("簽章裡是舊版本", sig("older"), APP.to_vec(), "bad-version"),
        ("簽章裡沒有版本", sig("unversioned"), APP.to_vec(), "bad-version"), ("竄改簽章裡的版本", sig("older").replace("1.3.9", "1.4.1"), APP.to_vec(), "bad-signature"),
        ("不是 exe", sig("not-exe"), b"PK not an exe".to_vec(), "bad-signature"),
    ];
    for (name, sig, body, code) in cases {
        s.release(&sig, reply(body));
        assert_eq!(s.download(), ("failed".into(), code.into()), "{name}");
        s.untouched();
    }
    assert!(s.updater.start("1.4.0").is_err() && s.updater.start("1.3.0").is_err() && s.updater.start("../1").is_err());
}

#[test]
fn 下載失敗時什麼都不留() {
    let s = setup();
    s.release(GOOD, Reply { length: Some(APP.len() + 50), ..reply(APP) });
    assert_eq!(s.download(), ("failed".into(), "interrupted".into()));
    s.untouched();
    s.release(GOOD, Reply { length: Some(65 << 20), ..reply(APP) });
    assert_eq!(s.download().1, "too-large");
    s.put(&format!("{EXE}.sig"), Reply { status: 500, ..Reply::default() });
    assert_eq!(s.download().1, "bad-response");
    s.untouched();
    let full = setup_with(|u| u.free_space = Box::new(|_| Some(10)));
    full.release(GOOD, reply(APP));
    assert_eq!(full.download().1, "disk-full");
    full.untouched();
}

#[test]
fn 取消後可以馬上重來() {
    let s = setup();
    s.release(GOOD, Reply { slow: true, ..reply(APP) });
    s.updater.start("1.4.1").unwrap();
    thread::sleep(Duration::from_millis(400));
    s.updater.cancel();
    assert_eq!(s.updater.progress()["stage"], "idle");
    assert_eq!(s.download(), ("ready".into(), "".into()));
    s.updater.start("1.4.1").unwrap();
    s.updater.cancel();
    thread::sleep(Duration::from_millis(600));
    s.untouched();
}

#[test]
fn 只到允許的網域_轉址也一樣() {
    let s = setup();
    let port = s.updater.base.clone();
    let to = |url: String| Reply { status: 302, headers: format!("Location: {url}\r\n"), ..Reply::default() };
    s.latest(r#"{"version":"1.4.1"}"#);
    s.put("moved.json", reply(r#"{"version":"1.4.2"}"#));
    s.put("latest/download/latest.json", to(format!("{port}/moved.json")));
    assert_eq!(s.updater.check(false).unwrap().unwrap()["version"], "1.4.2");
    for bad in ["http://localhost:1/x", "https://example.com/x", "file:///C:/Windows/win.ini", "http://user@127.0.0.1:1/x"] {
        s.put("latest/download/latest.json", to(bad.into()));
        assert_eq!(s.updater.check(false).unwrap_err().code, "bad-host", "{bad}");
    }
    s.put("latest/download/latest.json", to(format!("{port}/latest/download/latest.json")));
    assert_eq!(s.updater.check(false).unwrap_err().code, "bad-response"); // 一直轉
    // 正式的來源只接受 GitHub 的 HTTPS
    for base in ["http://github.com/a", "https://github.com:444/a", "https://example.com/a", "https://github.com.example.com/a", "https://user:pw@github.com/a"] {
        let u = Updater::new(base, KEY, "1.4.0", s.exe.clone(), s.root.join("u2.json"), s.updater.log.clone());
        assert_eq!(u.check(false).unwrap_err().code, "bad-host", "{base}");
    }
}

#[test]
fn 舊版的檔名看得懂_直接開舊版時也能更新_收拾只碰自己的檔案() {
    let s = setup();
    let f = Files::of(&s.exe, "1.5.0");
    assert_eq!(f.old.file_name().unwrap(), "Dub Night Live 編輯器 (old 1.5.0).exe");
    f.keep_old(&s.exe).unwrap();
    assert_eq!(fs::read(&f.old).unwrap(), b"MZ old");
    let from_old = Files::of(&f.old, "1.5.0");
    assert_eq!((&from_old.exe, &from_old.old), (&s.exe, &f.old));
    from_old.keep_old(&f.old).unwrap();
    from_old.tidy(&f.old);
    assert!(f.old.exists(), "正在用的舊版不能刪");
    // 只有完全符合更新程式寫法的才刪，看起來很像的都留著
    let keep = ["別的編輯器（舊版 1.4.0）.exe", "別的編輯器 (old 1.4.0).exe", "Dub Night Live 編輯器（舊版）.exe", "Dub Night Live 編輯器 (old).exe", "Dub Night Live 編輯器 (old 1.4).exe", "Dub Night Live 編輯器 (old 1.4.0）.exe",
        "Dub Night Live 編輯器（舊版 1.4.0）.txt", "Dub Night Live 編輯器 (old 1.4.0).txt", "Dub Night Live 編輯器 (old 1.4.0) - 複製.exe", "Dub Night Live 編輯器 - 複製.exe", "Dub Night Live 編輯器（我的）.tmp"];
    for name in keep { fs::write(s.root.join(name), "x").unwrap(); }
    fs::write(&f.new, "x").unwrap();
    // 1.4.0 留下的檔名也要收拾
    for name in ["（舊版 1.4.0）.exe", "（舊版 1.3.9）.exe", " (old 1.4.9).exe", "（下載中的新版）.tmp", "（複製中的舊版）.tmp", " (copying).tmp"] { fs::write(s.root.join(format!("Dub Night Live 編輯器{name}")), "x").unwrap(); }
    f.tidy(&s.exe);
    let mut left: Vec<String> = keep.iter().map(|n| n.to_string()).chain(["Dub Night Live 編輯器.exe".into()]).collect();
    left.sort();
    assert_eq!(s.names(), left);
}
