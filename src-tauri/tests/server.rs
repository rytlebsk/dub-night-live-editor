//! 原版 test/server.test.js 的案例，直接呼叫 Api，不經過視窗也不開連接埠。
use dnl_core::{api::{Api, Request, Response}, json, log::{outline, Log}, rules::structure_errors};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::{env, fs, thread};

const ID: &str = "11111111-2222-3333-4444-555555555555";

fn original() -> Value {
    json!({
        "id": ID, "title": "舊標題", "language": "ja", "durationMs": 5000, "video": "video.webm", "futureField": { "keep": true },
        "characters": [{ "id": "c1", "name": "甲", "color": "#ffd76a" }],
        "lines": [{ "id": "l1", "start_ms": 0, "end_ms": 1000, "character": "c1", "text": "哈囉", "unknown": 7 }], "editedAt": 1,
        "workshopId": "999",
    })
}

struct Setup { root: PathBuf, file: PathBuf, backups: PathBuf, game: Arc<AtomicBool>, api: Api }
impl Drop for Setup { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.root); } }

fn setup() -> Setup {
    static N: AtomicUsize = AtomicUsize::new(0);
    let root = env::temp_dir().join(format!("dnl-test-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
    let (projects, backups) = (root.join("editor-projects"), root.join("backups"));
    fs::create_dir_all(projects.join(ID)).unwrap();
    let file = projects.join(ID).join("project.json");
    fs::write(&file, json::pretty(&original())).unwrap();
    fs::write(projects.join(ID).join("video.webm"), "0123456789").unwrap();
    fs::write(root.join("secret.json"), "secret").unwrap();
    let game = Arc::new(AtomicBool::new(false));
    let on = game.clone();
    let ui = |name: &str| (name == "index.html").then(|| b"<!doctype html>".to_vec());
    let api = Api::new(projects, backups.clone(), Arc::new(Log::new(root.join("logs"))), ui, move || on.load(Ordering::SeqCst));
    Setup { root, file, backups, game, api }
}

impl Setup {
    fn raw(&self, method: &str, host: &str, path: &str, headers: &[(&str, &str)], body: &[u8]) -> Response {
        self.api.handle(&Request {
            method: method.into(), host: host.into(), path: path.into(), body: body.into(),
            headers: headers.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        })
    }
    fn send(&self, method: &str, path: &str, body: &Value) -> (u16, Value) {
        let r = self.raw(method, "dnl.localhost", path, &[("x-dnl-editor", "1")], json::compact(body).as_bytes());
        (r.status, json::parse(&String::from_utf8(r.body).unwrap()).unwrap_or(Value::Null))
    }
    fn get(&self, path: &str) -> Value { self.send("GET", path, &Value::Null).1 }
    fn disk(&self) -> Value { json::parse(&fs::read_to_string(&self.file).unwrap()).unwrap() }
    fn project(&self) -> Value { self.get(&format!("/api/projects/{ID}")) }
    fn put(&self, base: &Value, project: &Value, force: bool) -> (u16, Value) {
        self.send("PUT", &format!("/api/projects/{ID}"), &json!({ "base": base, "project": project, "force": force }))
    }
}

fn with(mut v: Value, changes: Value) -> Value {
    for (k, x) in changes.as_object().unwrap() { v[k] = x.clone(); }
    v
}
fn header<'a>(r: &'a Response, name: &str) -> &'a str { r.headers.iter().find(|(k, _)| *k == name).map_or("", |(_, v)| v) }

#[test]
fn 存檔_改得到可編輯欄位_保留其他欄位_並留下備份() {
    let s = setup();
    let data = s.project();
    let mut project = with(data["project"].clone(), json!({ "title": "新標題", "video": "../../evil" }));
    project.as_object_mut().unwrap().shift_remove("workshopId");
    assert_eq!(s.put(&data["hash"], &project, false).0, 200);
    let disk = s.disk();
    assert_eq!(disk["title"], "新標題");
    assert_eq!(disk["video"], "video.webm");
    assert_eq!(disk["workshopId"], "999");
    assert_eq!(disk["futureField"], json!({ "keep": true }));
    assert_eq!(disk["lines"][0]["unknown"], 7);
    let names: Vec<_> = fs::read_dir(s.backups.join(ID)).unwrap().map(|e| e.unwrap().path()).collect();
    assert_eq!(names.len(), 1);
    assert_eq!(json::parse(&fs::read_to_string(&names[0]).unwrap()).unwrap(), original());
    assert!(!fs::read_dir(s.file.parent().unwrap()).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().ends_with(".tmp")));
}

#[test]
fn 存檔_外部改過_遊戲開著_資料壞掉都不會寫入() {
    let s = setup();
    let data = s.project();
    let (hash, project) = (&data["hash"], &data["project"]);
    assert_eq!(s.put(&json!("stale"), project, false).0, 409);
    assert_eq!(s.put(hash, &with(project.clone(), json!({ "characters": [] })), false).0, 400);
    assert_eq!(s.send("PUT", &format!("/api/projects/{ID}"), &json!({ "base": hash })).0, 400);
    s.game.store(true, Ordering::SeqCst);
    let blocked = s.put(hash, project, false);
    assert_eq!((blocked.0, &blocked.1["error"]), (423, &json!("game-running")));
    assert_eq!(s.disk(), original());
    assert_eq!(s.put(hash, project, true).0, 200);
}

impl Setup {
    /// 依硬碟上目前的版本存一次，回傳狀態
    fn save(&self, title: &str, options: Value) -> u16 {
        let now = self.project();
        self.send("PUT", &format!("/api/projects/{ID}"), &with(json!({ "base": now["hash"], "project": with(now["project"].clone(), json!({ "title": title })) }), options)).0
    }
    /// 備份的標題，由舊到新
    fn kept(&self) -> Vec<String> {
        let list = self.get(&format!("/api/projects/{ID}/backups"));
        list.as_array().unwrap().iter().rev().map(|b| b["title"].as_str().unwrap().to_owned()).collect()
    }
}

#[test]
fn 自動存檔_連續多次只備份一次_手動存的和外面改的版本一定有備份() {
    let s = setup();
    let auto = json!({ "auto": true });
    let old = s.project()["hash"].clone();
    for i in 1..=120 { assert_eq!(s.save(&format!("自動{i}"), auto.clone()), 200); }
    assert_eq!((s.kept(), &s.disk()["title"]), (vec!["舊標題".to_owned()], &json!("自動120")));
    s.save("手動", json!({}));
    assert_eq!(s.kept(), ["舊標題", "自動120"]);
    s.save("自動a", auto.clone());
    s.save("自動b", auto.clone());
    assert_eq!(s.kept(), ["舊標題", "自動120", "手動"]);
    fs::write(&s.file, json::pretty(&with(s.disk(), json!({ "title": "遊戲改的" })))).unwrap();
    assert_eq!(s.save("過期", with(auto.clone(), json!({ "base": old }))), 409);
    assert_eq!(s.disk()["title"], "遊戲改的");
    s.save("自動d", auto);
    assert_eq!(s.kept(), ["舊標題", "自動120", "手動", "遊戲改的"]);
}

#[test]
fn 自動存檔_隔一段時間會再備份_寫入失敗不會重複備份同一版() {
    let mut s = setup();
    s.api.auto_backup = std::time::Duration::from_millis(60);
    let auto = json!({ "auto": true });
    s.save("自動1", auto.clone());
    thread::sleep(std::time::Duration::from_millis(90));
    s.save("自動2", auto.clone());
    assert_eq!(s.kept(), ["舊標題", "自動1"]);
    s.save("手動", json!({}));
    let temp = s.file.with_file_name("project.json.dnl-editor.tmp");
    fs::create_dir(&temp).unwrap(); // 擋住寫入
    for _ in 0..5 { assert_eq!(s.save("寫不進去", auto.clone()), 500); }
    assert_eq!(s.kept(), ["舊標題", "自動1", "自動2", "手動"]);
    fs::remove_dir(&temp).unwrap();
    fs::remove_dir_all(s.backups.join(ID)).unwrap();
    s.save("自動3", auto);
    assert_eq!(s.kept(), ["手動"]); // 備份被刪掉就再留一份
}

#[test]
fn 自動存檔_遊戲開著時不寫入_帶_force_也不行() {
    let s = setup();
    s.game.store(true, Ordering::SeqCst);
    for options in [json!({ "auto": true }), json!({ "auto": true, "force": true })] { assert_eq!(s.save("自動", options), 423); }
    assert_eq!((s.disk(), s.kept().len()), (original(), 0));
}

#[test]
fn 兩邊同時存檔_只有一個成功() {
    let s = setup();
    let data = s.project();
    let mut all = thread::scope(|t| {
        let jobs = ["A", "B"].map(|title| { let (s, data) = (&s, &data); t.spawn(move || s.put(&data["hash"], &with(data["project"].clone(), json!({ "title": title })), false).0) });
        jobs.map(|j| j.join().unwrap())
    });
    all.sort();
    assert_eq!(all, [200, 409]);
}

#[test]
fn 還原備份_內容回來_工作坊編號不會被舊備份蓋掉() {
    let s = setup();
    let first = s.project();
    s.put(&first["hash"], &with(first["project"].clone(), json!({ "title": "改壞了", "lines": [] })), false);
    fs::write(&s.file, json::pretty(&with(s.disk(), json!({ "workshopId": "12345" })))).unwrap();
    let now = s.project();
    let list = s.get(&format!("/api/projects/{ID}/backups"));
    assert_eq!(list.as_array().unwrap().len(), 1);
    let url = format!("/api/projects/{ID}/backups/{}/restore", list[0]["name"].as_str().unwrap());
    assert_eq!(s.send("POST", &url, &json!({ "base": now["hash"] })).0, 200);
    let disk = s.disk();
    assert_eq!((&disk["title"], disk["lines"].as_array().unwrap().len(), &disk["workshopId"]), (&json!("舊標題"), 1, &json!("12345")));
}

#[test]
fn 影音支援分段讀取() {
    let s = setup();
    let get = |range: &str| s.raw("GET", "dnl.localhost", &format!("/media/{ID}/video.webm"), &[("range", range)], b"");
    let part = get("bytes=2-4");
    assert_eq!((part.status, header(&part, "Content-Range"), part.body.as_slice()), (206, "bytes 2-4/10", &b"234"[..]));
    assert_eq!(get("bytes=-3").body, b"789");
    assert_eq!(get("bytes=7-").body, b"789");
    let bad = get("bytes=50-");
    assert_eq!((bad.status, header(&bad, "Content-Range")), (416, "bytes */10"));
    let whole = get("");
    assert_eq!((whole.status, header(&whole, "Content-Type"), whole.body.as_slice()), (200, "video/webm", &b"0123456789"[..]));
}

#[test]
fn 不能讀到專案以外的檔案_也不接受外站請求() {
    let s = setup();
    let urls = ["/media/..%2F..%2Fx/video.webm".into(), format!("/media/{ID}/..%2F..%2F..%2Fsecret.json"), format!("/media/{ID}/project.json"),
        format!("/api/projects/{ID}/backups/..%2Fx.json"), format!("/media/{ID}/..%5C..%5C..%5Csecret.png"), format!("/media/{ID}/%E0%A4%A"), "/../secret.json".into()];
    for url in urls { assert!(s.raw("GET", "dnl.localhost", &url, &[], b"").status >= 400, "{url}"); }
    assert_eq!(s.raw("PUT", "dnl.localhost", &format!("/api/projects/{ID}"), &[], b"{}").status, 403);
    assert_eq!(s.raw("GET", "evil.example", "/api/projects", &[], b"").status, 403);
    assert_eq!(s.raw("GET", "dnl.localhost", "/", &[], b"").body, b"<!doctype html>");
}

#[test]
fn 頭像只收_png() {
    let s = setup();
    let post = |body: &[u8]| s.raw("POST", "dnl.localhost", &format!("/api/projects/{ID}/portrait"), &[("x-dnl-editor", "1")], body);
    assert_eq!(post(b"<svg>").status, 400);
    let ok = post(b"\x89PNG\r\n\x1a\n\0");
    let file = json::parse(&String::from_utf8(ok.body).unwrap()).unwrap()["file"].as_str().unwrap().to_owned();
    let digits = file.strip_prefix("portraits/p-").and_then(|f| f.strip_suffix(".png")).unwrap();
    assert!(digits.bytes().all(|b| b.is_ascii_digit()));
    assert!(s.file.with_file_name("portraits").join(format!("p-{digits}.png")).exists());
}

/* ---------- 以下原版沒有：確認換成 Rust 後行為仍和 JavaScript 相同 ---------- */

#[test]
fn json_輸出和_javascript_相同() {
    // 期望值由 node 的 JSON.stringify(JSON.parse(x), null, 2) 產生
    let cases = [
        (r#"{"b":1.0,"a":1e3,"n":-0,"f":0.1,"big":1e21,"small":1e-7,"long":12345678901234567890,"d":0.7083333333333334}"#,
            "{\n  \"b\": 1,\n  \"a\": 1000,\n  \"n\": 0,\n  \"f\": 0.1,\n  \"big\": 1e+21,\n  \"small\": 1e-7,\n  \"long\": 12345678901234567000,\n  \"d\": 0.7083333333333334\n}"),
        (r#"{"x":[],"y":{},"z":[1,[2]],"10":1,"9":2,"01":3}"#,
            "{\n  \"9\": 2,\n  \"10\": 1,\n  \"x\": [],\n  \"y\": {},\n  \"z\": [\n    1,\n    [\n      2\n    ]\n  ],\n  \"01\": 3\n}"),
        (r#"["\u0001\u007f\/\u2028é\t\"\\","\ud83d\ude00","a\ud83d","\ude00b","\\ud83d"]"#,
            "[\n  \"\\u0001\u{7f}/\u{2028}é\\t\\\"\\\\\",\n  \"😀\",\n  \"a\\ud83d\",\n  \"\\ude00b\",\n  \"\\\\ud83d\"\n]"),
    ];
    for (from, to) in cases { assert_eq!(json::pretty(&json::parse(from).unwrap()), to); }
}

#[test]
fn 備份最多留一百份() {
    let s = setup();
    let dir = s.backups.join(ID);
    fs::create_dir_all(&dir).unwrap();
    for i in 0..105 { fs::write(dir.join(format!("2020-01-01T00-00-00-{i:03}Z.json")), "{}").unwrap(); }
    let data = s.project();
    assert_eq!(s.put(&data["hash"], &data["project"], false).0, 200);
    let mut names: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    names.sort();
    assert_eq!((names.len(), names[0].as_str()), (100, "2020-01-01T00-00-00-006Z.json"));
}

#[test]
fn 結構檢查擋下壞資料() {
    let line = |id: &str, s: i64, e: i64, c: &str| json!({ "id": id, "start_ms": s, "end_ms": e, "character": c, "text": id });
    let errors = |lines: Vec<Value>| structure_errors(&with(original(), json!({ "lines": lines }))).len();
    assert_eq!(errors(vec![line("x", 0, 100, "c1")]), 0);
    assert_eq!(errors(vec![line("x", 100, 100, "c1")]), 1);
    assert_eq!(errors(vec![line("x", 0, 100, "nobody")]), 1);
    assert_eq!(errors(vec![line("x", 0, 100, "c1"), line("x", 0, 100, "c1")]), 1);
    assert!(!structure_errors(&Value::Null).is_empty());
    // 只有代碼和用來辨認的內容，說明在畫面的語言檔
    assert_eq!(structure_errors(&with(original(), json!({ "lines": [line("x", 100, 100, "nobody")] }))), [json!({ "code": "line-time", "text": "x" }), json!({ "code": "line-character", "text": "x" })]);
}

#[test]
fn 剛更新完還沒確認前_可以看但不能寫() {
    let s = setup();
    let (p, before) = (s.project(), fs::read(&s.file).unwrap());
    s.api.may_write.store(false, Ordering::SeqCst);
    assert_eq!(s.put(&p["hash"], &with(p["project"].clone(), json!({ "title": "新" })), true), (503, json!({ "error": "starting" })));
    for path in ["portrait", "backups/x.json/restore"] { assert_eq!(s.send("POST", &format!("/api/projects/{ID}/{path}"), &json!({})).0, 503); }
    assert!(fs::read(&s.file).unwrap() == before && !s.backups.exists());
    assert_eq!(s.send("GET", "/api/projects", &Value::Null).0, 200);
    s.api.may_write.store(true, Ordering::SeqCst);
    assert_eq!(s.put(&p["hash"], &p["project"], false).0, 200);
}

#[test]
fn 視窗按鈕_只接受三個動作_而且要有標頭() {
    use dnl_core::api::WindowAction::*;
    let mut s = setup();
    let seen = std::sync::Arc::new(std::sync::Mutex::new(vec![]));
    s.api.window = Box::new({ let seen = seen.clone(); move |a| { seen.lock().unwrap().push(a); a == Maximize } });
    assert_eq!(s.get("/api/window"), json!({ "maximized": false }));
    assert_eq!(s.send("POST", "/api/window/maximize", &json!({})).1, json!({ "maximized": true }));
    for a in ["minimize", "close"] { assert_eq!(s.send("POST", &format!("/api/window/{a}"), &json!({})).0, 200); }
    for a in ["destroy", "look", ""] { assert_eq!(s.send("POST", &format!("/api/window/{a}"), &json!({})).0, 404); }
    assert_eq!(s.raw("POST", "dnl.localhost", "/api/window/close", &[], b"").status, 403);
    assert_eq!(*seen.lock().unwrap(), [Look, Maximize, Minimize, Close]);
}

#[test]
fn 紀錄_只有代碼和短雜湊_沒有專案內容() {
    let s = setup();
    let p = s.project();
    assert_eq!(s.put(&p["hash"], &with(p["project"].clone(), json!({ "title": "秘密標題" })), false).0, 200);
    let bad = with(p["project"].clone(), json!({ "lines": [{ "id": "l1", "text": "秘密台詞" }] }));
    assert_eq!(s.put(&p["hash"], &bad, false).0, 400); // 錯誤訊息裡有台詞
    s.game.store(true, Ordering::SeqCst);
    assert_eq!(s.put(&s.project()["hash"], &p["project"], false).0, 423);
    let events = json!({ "events": [
        { "type": "command", "name": "split", "times": 3 }, { "type": "command", "name": "壞\n名稱" }, { "type": "other", "name": "x" },
        { "type": "error", "kind": "ApiError/offline", "at": "index-a1.js:1:2 < Secret Show < App.vue:3:4 < Secret:1:2" },
        { "type": "error", "kind": "TypeError: My Secret Show\nfake line", "at": "Secret Show.js:1:2" }, { "type": "error", "kind": "MySecretShow", "message": "Secret" },
    ] });
    assert_eq!(s.send("POST", "/api/log", &events).0, 200);
    let text = s.get("/api/log")["text"].as_str().unwrap().to_owned();
    for want in [" open project=", " save project=", "how=manual result=ok", "result=invalid", "result=game-running", "command name=split times=3", "ui-error times=1 kind=ApiError/offline at=index-a1.js:1:2 < App.vue:3:4\n", "ui-error times=1 kind=? at=\n"] { assert!(text.contains(want), "{want}\n{text}"); }
    for no in ["秘", "哈囉", "舊標題", "甲", "Secret", "fake", ID] { assert!(!text.contains(no), "{no}\n{text}"); }
    assert_eq!(text.lines().count(), 9, "{text}"); // 2 次開啟、3 次存檔、指令、3 個錯誤
    assert_eq!(s.raw("POST", "dnl.localhost", "/api/log", &[], b"{}").status, 403);
    assert_eq!(s.send("DELETE", "/api/log", &Value::Null).0, 200);
    assert_eq!(s.get("/api/log")["text"], "");
}

#[test]
fn 紀錄_使用者資料夾和名稱換掉() {
    let log = Log::with(env::temp_dir().join(format!("dnl-log-{}", std::process::id())), 1000, r"C:\Users\王小明", "王小明", "MY-PC");
    let _ = log.clear();
    log.write("test", &[("at", r"open C:\users\王小明\a.txt on my-pc, c:/users/王小明/b, 王小明".into())]);
    assert!(log.read().ends_with("test at=open %USERPROFILE%\\a.txt on %COMPUTERNAME%, %USERPROFILE%/b, %USERNAME%\n"), "{}", log.read());
}

#[test]
fn 紀錄_開不起來時只留種類和代碼() {
    #[derive(Debug)] #[allow(dead_code)] struct SetupError(std::io::Error);
    #[derive(Debug)] #[allow(dead_code)] enum Failed { Setup(SetupError), Text(String), Hidden { text: String } }
    assert_eq!(outline(&Failed::Setup(SetupError(std::io::Error::from_raw_os_error(2)))), "Setup/SetupError/Os 2");
    assert_eq!(outline(&Failed::Text("My Secret Show".into())), "Text");
    assert_eq!(outline(&Failed::Hidden { text: "Secret(Show)".into() }), "Hidden");
}

#[test]
fn 紀錄_有總大小上限_寫不進去也沒事() {
    let s = setup();
    let log = Log::with(s.root.join("small"), 1000, "", "", "");
    for n in 0..500 { log.write("test", &[("n", n.to_string())]); }
    let total: u64 = fs::read_dir(&log.dir).unwrap().map(|f| f.unwrap().metadata().unwrap().len()).sum();
    assert!(total <= 5000 && fs::read_dir(&log.dir).unwrap().count() == 5, "{total}");
    let text = log.read();
    assert!(text.ends_with("n=499\n") && !text.contains("n=0\n"));
    let numbers: Vec<u32> = text.lines().map(|l| l.rsplit('=').next().unwrap().parse().unwrap()).collect();
    assert!(numbers.windows(2).all(|w| w[1] == w[0] + 1)); // 依時間排好，中間沒有漏
    let blocked = Log::with(s.file.clone(), 1000, "", "", ""); // 資料夾的位置是一個檔案
    blocked.write("test", &[]);
    assert_eq!(blocked.read(), "");
}
