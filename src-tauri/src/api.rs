//! 原版 server.js 的所有 route。輸入一個請求、回傳一個回應，由外殼的自訂協定呼叫。
use crate::json;
use crate::http;
use crate::log::{short_hash, Log};
use crate::rules::{is_id, is_word, overlay, structure_errors};
use crate::update::Updater;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const KEEP_BACKUPS: usize = 100;
/// 影片會要「從這裡到結尾」。回應得整份放進記憶體，所以一次只給這麼多，播放器會自己接著要。
const OPEN_RANGE_MAX: i64 = 8 << 20;
const JSON_TYPE: &str = "application/json; charset=utf-8";

pub struct Request {
    pub method: String,
    pub host: String,
    /// 路徑，可以帶查詢字串，還沒解碼
    pub path: String,
    pub headers: HashMap<String, String>, // 名稱一律小寫
    pub body: Vec<u8>,
}

#[derive(Debug, Default)]
pub struct Response {
    pub status: u16,
    pub headers: Vec<(&'static str, String)>,
    pub body: Vec<u8>,
}

#[derive(Debug)]
struct Fail { status: u16, code: String, message: String, os: Option<i32>, logged: bool }
type Result<T> = std::result::Result<T, Fail>;

fn fail<T>(status: u16, code: &str, message: impl Into<String>) -> Result<T> {
    Err(Fail { status, code: code.into(), message: message.into(), os: None, logged: false })
}

impl From<std::io::Error> for Fail {
    fn from(e: std::io::Error) -> Self {
        let code = match e.kind() {
            ErrorKind::NotFound => "ENOENT",
            ErrorKind::PermissionDenied => "EPERM",
            ErrorKind::AlreadyExists => "EEXIST",
            ErrorKind::StorageFull => "ENOSPC",
            _ => "server",
        };
        Fail { status: 500, code: code.into(), message: e.to_string(), os: e.raw_os_error(), logged: false }
    }
}

/// 每個專案最近一次備份的檔案、內容和時間，以及自動存檔最後寫入的版本
#[derive(Clone)]
struct Note { file: PathBuf, hash: String, at: Instant, written: Option<String> }

struct Project { text: String, data: Value, hash: String }

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum WindowAction { Look, Minimize, Maximize, Close }

pub struct Api {
    pub projects: PathBuf,
    pub backups: PathBuf,
    /// 畫面的靜態檔：給 `index.html` 這樣的相對路徑，沒有就回傳 None
    pub ui: Box<dyn Fn(&str) -> Option<Vec<u8>> + Send + Sync>,
    pub game_running: Box<dyn Fn() -> bool + Send + Sync>,
    /// 自動存檔覆蓋自己寫的版本時，隔這麼久才再備份一次
    pub auto_backup: Duration,
    pub log: Arc<Log>,
    /// 版本和系統資訊，回報問題時用
    pub about: Value,
    pub open_folder: Box<dyn Fn(&Path) + Send + Sync>,
    pub updater: Option<Arc<Updater>>,
    /// 視窗按鈕：做完動作，回傳視窗現在是不是最大化
    pub window: Box<dyn Fn(WindowAction) -> bool + Send + Sync>,
    /// 換檔並重開。成功後外殼會關掉這個視窗
    pub install: Box<dyn Fn() -> std::result::Result<(), http::Error> + Send + Sync>,
    /// 畫面第一次開好時呼叫。剛更新完會在這裡等舊版確認，確認後才能寫檔
    pub on_ready: Box<dyn Fn() + Send + Sync>,
    /// 剛更新完、舊版還沒確認時是 false，這時不寫專案和備份
    pub may_write: AtomicBool,
    notes: Mutex<HashMap<String, Note>>,
    queues: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    writing: AtomicUsize,
}

impl Api {
    pub fn new(
        projects: PathBuf,
        backups: PathBuf,
        log: Arc<Log>,
        ui: impl Fn(&str) -> Option<Vec<u8>> + Send + Sync + 'static,
        game_running: impl Fn() -> bool + Send + Sync + 'static,
    ) -> Self {
        Self { projects, backups, ui: Box::new(ui), game_running: Box::new(game_running), auto_backup: Duration::from_secs(600), log, about: json!({}), open_folder: Box::new(|_| {}), updater: None, window: Box::new(|_| false), install: Box::new(|| Err(http::error("not-ready", ""))), on_ready: Box::new(|| {}), may_write: AtomicBool::new(true), notes: Default::default(), queues: Default::default(), writing: Default::default() }
    }

    /// 關閉前等手上的寫入做完，最多等 limit。
    pub fn finish_writes(&self, limit: Duration) {
        let until = Instant::now() + limit;
        while self.writing.load(Ordering::SeqCst) > 0 && Instant::now() < until { std::thread::sleep(Duration::from_millis(20)); }
    }

    pub fn handle(&self, req: &Request) -> Response {
        let writes = writes(req);
        if writes { self.writing.fetch_add(1, Ordering::SeqCst); }
        let result = catch_unwind(AssertUnwindSafe(|| self.guard(req, writes)));
        if writes { self.writing.fetch_sub(1, Ordering::SeqCst); }
        let mut res = result.unwrap_or_else(|_| fail(500, "server", "編輯器內部錯誤")).unwrap_or_else(|e| {
            if e.status >= 500 && !e.logged { self.log.write("request-failed", &[("route", route_name(&req.path)), ("result", reason(&e))]); }
            Response {
                status: e.status,
                headers: vec![("Content-Type", JSON_TYPE.into())],
                body: json::compact(&json!({ "error": e.code, "message": e.message })).into_bytes(),
            }
        });
        if req.method == "HEAD" { res.body.clear(); }
        res
    }

    /// 把結果寫進紀錄。只寫錯誤代碼，因為錯誤訊息裡可能有台詞。
    fn noted<T>(&self, event: &str, id: &str, more: &[(&str, String)], job: impl FnOnce() -> Result<T>) -> Result<T> {
        let from = Instant::now();
        let result = job().map_err(|e| Fail { logged: true, ..e });
        let mut fields = vec![("project", short_hash(id))];
        fields.extend_from_slice(more);
        fields.extend([("result", result.as_ref().map_or_else(reason, |_| "ok".into())), ("ms", from.elapsed().as_millis().to_string())]);
        self.log.write(event, &fields);
        result
    }

    /// 畫面送來的指令名稱和錯誤
    fn note_events(&self, events: &Value) {
        for e in events.as_array().into_iter().flatten().take(500) {
            let text = |key: &str| e.get(key).and_then(Value::as_str).unwrap_or("");
            let times = e.get("times").and_then(Value::as_u64).unwrap_or(1).to_string();
            match text("type") {
                "command" if is_id(text("name"), 40) => self.log.write("command", &[("name", text("name").into()), ("times", times)]),
                "error" => self.log.write("ui-error", &[("times", times), ("kind", error_kind(text("kind")).into()), ("at", error_places(text("at")))]),
                _ => {}
            }
        }
    }

    fn guard(&self, req: &Request, writes: bool) -> Result<Response> {
        if !matches!(req.host.as_str(), "localhost" | "dnl.localhost") { return fail(403, "host", "不接受這個主機名稱"); }
        if writes && req.headers.get("x-dnl-editor").map(String::as_str) != Some("1") { return fail(403, "origin", "不接受這個請求"); }
        self.route(req)
    }

    fn route(&self, req: &Request) -> Result<Response> {
        let Ok(url) = url::Url::parse(&format!("http://localhost{}", req.path)) else { return fail(400, "server", "網址不正確") };
        let parts = url.path().split('/').filter(|s| !s.is_empty()).map(decode).collect::<Result<Vec<_>>>()?;
        let parts: Vec<&str> = parts.iter().map(String::as_str).collect();
        let method = if req.method == "HEAD" { "GET" } else { req.method.as_str() };

        if writes(req) && parts.get(1) == Some(&"projects") && !self.may_write.load(Ordering::SeqCst) { return fail(503, "starting", "剛更新完，正在確認新版能正常使用，請稍候再試"); }

        match (method, parts.as_slice()) {
            ("GET", ["api", "status"]) => ok(json!({
                "projectsDir": self.projects.to_string_lossy(), "found": self.projects.exists(), "gameRunning": (self.game_running)(),
            })),
            ("GET", ["api", "about"]) => ok(self.about.clone()),
            ("GET", ["api", "log"]) => ok(json!({ "text": self.log.read() })),
            ("POST", ["api", "log"]) => { self.note_events(body(req, 1_000_000)?.get("events").unwrap_or(&Value::Null)); ok(json!({})) }
            ("DELETE", ["api", "log"]) => { self.log.clear()?; ok(json!({})) }
            ("POST", ["api", "log", "open"]) => { fs::create_dir_all(&self.log.dir)?; (self.open_folder)(&self.log.dir); ok(json!({})) }
            ("GET", ["api", "window"]) => ok(json!({ "maximized": (self.window)(WindowAction::Look) })),
            ("POST", ["api", "window", action]) => {
                let action = match *action { "minimize" => WindowAction::Minimize, "maximize" => WindowAction::Maximize, "close" => WindowAction::Close, _ => return fail(404, "not-found", "沒有這個位址") };
                ok(json!({ "maximized": (self.window)(action) }))
            }
            ("POST", ["api", "ready"]) => { (self.on_ready)(); ok(json!({})) }
            (_, ["api", "update", rest @ ..]) if rest.len() <= 1 => self.update(method, rest.first().copied().unwrap_or(""), req),
            ("GET", ["api", "projects"]) => ok(self.list()),
            ("GET", ["api", "projects", id]) => {
                let p = self.noted("open", id, &[], || self.load(id))?;
                ok(json!({ "project": p.data, "hash": p.hash }))
            }
            ("PUT", ["api", "projects", id]) => {
                let b = body(req, 5_000_000)?;
                let auto = b.get("auto") == Some(&Value::Bool(true));
                let how = if auto { "auto" } else if b.get("force") == Some(&Value::Bool(true)) { "forced" } else { "manual" };
                self.noted("save", id, &[("how", how.into())], || self.store(id, b.get("project").unwrap_or(&Value::Null), &b, auto))
            }
            ("GET", ["api", "projects", id, "thumb"]) => send_file(req, &self.thumb(id)?),
            ("POST", ["api", "projects", id, "portrait"]) => {
                self.load(id)?;
                let png = raw_body(req, 8_000_000)?;
                if !png.starts_with(b"\x89PNG\r\n\x1a\n") { return fail(400, "not-png", "頭像必須是 PNG"); }
                let dir = self.dir_of(id)?.join("portraits");
                fs::create_dir_all(&dir)?;
                let name = format!("p-{}.png", now_ms());
                fs::File::create_new(dir.join(&name))?.write_all(png)?;
                ok(json!({ "file": format!("portraits/{name}") }))
            }
            ("GET", ["api", "projects", id, "backups"]) => { self.dir_of(id)?; ok(self.list_backups(id)) }
            ("POST", ["api", "projects", id, "backups", name, "restore"]) => {
                self.dir_of(id)?;
                if !name.strip_suffix(".json").is_some_and(|n| is_id(n, usize::MAX)) { return fail(400, "bad-name", "備份名稱不正確"); }
                let Ok(bytes) = fs::read(self.backups.join(id).join(name)) else { return fail(404, "not-found", "找不到備份") };
                let b = body(req, 5_000_000)?;
                match json::parse(&String::from_utf8_lossy(&bytes)) {
                    Ok(project) => self.noted("restore", id, &[], || self.store(id, &project, &b, false)),
                    Err(_) => fail(500, "server", "這份備份不是有效的 JSON"),
                }
            }
            _ if req.method != "GET" && !(req.method == "HEAD" && parts.is_empty()) => fail(404, "not-found", "沒有這個位址"),
            (_, ["media", id, rest @ ..]) if rest.len() == 1 || (rest.len() == 2 && rest[0] == "portraits") => {
                if !is_media_name(rest[rest.len() - 1]) { return fail(404, "not-found", "找不到檔案"); }
                let mut file = self.dir_of(id)?;
                file.extend(rest);
                send_file(req, &file)
            }
            (_, rest) => {
                let name = if rest.is_empty() { "index.html".into() } else { rest.join("/") };
                let Some(bytes) = (self.ui)(&name) else {
                    let is_asset = name.rsplit_once('.').is_some_and(|(n, ext)| is_id(n, usize::MAX) && matches!(ext, "js" | "css" | "png"));
                    return fail(404, "not-found", if is_asset { "找不到檔案" } else { "沒有這個位址" });
                };
                let len = bytes.len();
                Ok(Response { status: 200, headers: file_headers(&name, len), body: bytes })
            }
        }
    }

    fn update(&self, method: &str, what: &str, req: &Request) -> Result<Response> {
        let Some(updater) = self.updater.as_ref().filter(|u| u.supported()) else {
            return if method == "POST" && what == "check" { ok(json!({ "supported": false, "found": null })) } else { fail(404, "not-found", "這一版沒有自動更新") };
        };
        let failed = |e: http::Error| fail(502, e.code, update_message(e.code));
        match (method, what) {
            ("GET", "") => {
                let mut state = updater.progress();
                if let Some(code) = state["error"].as_str() { state["message"] = update_message(code).into(); }
                ok(state)
            }
            ("POST", "check") => match updater.check(body(req, 1000)?.get("auto") == Some(&Value::Bool(true))) {
                Ok(found) => ok(json!({ "supported": true, "found": found })),
                Err(e) => failed(e).map_err(|f: Fail| Fail { logged: true, ..f }),
            },
            ("POST", "later") => { updater.later(); ok(json!({})) }
            ("POST", "start") => match updater.start(body(req, 1000)?.get("version").and_then(Value::as_str).unwrap_or("")) { Ok(()) => ok(json!({})), Err(e) => failed(e) },
            ("POST", "cancel") => { updater.cancel(); ok(json!({})) }
            ("POST", "install") => match (self.install)() { Ok(()) => ok(json!({})), Err(e) => failed(e).map_err(|f: Fail| Fail { logged: true, ..f }) },
            _ => fail(404, "not-found", "沒有這個位址"),
        }
    }

    fn dir_of(&self, id: &str) -> Result<PathBuf> {
        if is_id(id, 64) { Ok(self.projects.join(id)) } else { fail(400, "bad-id", "專案編號不正確") }
    }

    fn load(&self, id: &str) -> Result<Project> {
        let bytes = match fs::read(self.dir_of(id)?.join("project.json")) {
            Err(e) if e.kind() == ErrorKind::NotFound => return fail(404, "not-found", "找不到這個專案"),
            other => other?,
        };
        let text = String::from_utf8_lossy(&bytes).into_owned();
        match json::parse(&text) {
            Ok(data) => Ok(Project { hash: hash_of(&text), text, data }),
            Err(_) => fail(422, "broken", "project.json 不是有效的 JSON"),
        }
    }

    fn backup(&self, id: &str, text: &str) -> Result<PathBuf> {
        let dir = self.backups.join(id);
        fs::create_dir_all(&dir)?;
        let file = dir.join(format!("{}.json", stamp(now_ms())));
        fs::write(&file, text)?;
        let all = json_names(&dir);
        for old in &all[..all.len().saturating_sub(KEEP_BACKUPS)] { fs::remove_file(dir.join(old))?; }
        Ok(file)
    }

    // 先備份再寫暫存檔、最後改名，寫到一半斷電也不會留下半個 project.json。
    // 同一個專案的寫入排隊進行，後到的會看到版本已變。
    fn store(&self, id: &str, edited: &Value, options: &Value, auto: bool) -> Result<Response> {
        let queue = self.queues.lock().unwrap_or_else(PoisonError::into_inner).entry(id.into()).or_default().clone();
        let _turn = queue.lock().unwrap_or_else(PoisonError::into_inner);
        let errors = structure_errors(edited);
        if !errors.is_empty() { return fail(400, "invalid", errors[..errors.len().min(3)].join("；")); }
        let disk = self.load(id)?;
        if options.get("base").and_then(Value::as_str) != Some(&disk.hash) { return fail(409, "changed", "這個專案在別的地方被改過了"); }
        let force = options.get("force") == Some(&Value::Bool(true)) && !auto; // 自動存檔不能強制寫入
        if !force && (self.game_running)() { return fail(423, "game-running", "遊戲正在執行"); }
        let mut project = overlay(disk.data.as_object().unwrap_or(&Map::new()), edited);
        project.insert("editedAt".into(), now_ms().into());
        let project = Value::Object(project);
        let text = json::pretty(&project);
        // 自動存檔很頻繁，每次都備份會把舊備份擠掉。要覆蓋的是自動存檔自己剛寫的、而且不久前備份過，
        // 或是同一個版本已經備份過（上次寫入失敗），才略過；手動存的和遊戲改的版本一定會備份。
        let known = self.notes().get(id).cloned().filter(|n| auto
            && ((n.written.as_ref() == Some(&disk.hash) && n.at.elapsed() < self.auto_backup) || (n.hash == disk.hash && n.file.exists())));
        let mut note = match known {
            Some(n) => n,
            None => Note { file: self.backup(id, &disk.text)?, hash: disk.hash, at: Instant::now(), written: None },
        };
        self.notes().insert(id.into(), note.clone());
        let file = self.dir_of(id)?.join("project.json");
        let temp = file.with_file_name("project.json.dnl-editor.tmp");
        fs::write(&temp, &text)?;
        fs::rename(&temp, &file)?;
        let hash = hash_of(&text);
        note.written = auto.then(|| hash.clone());
        self.notes().insert(id.into(), note);
        ok(json!({ "project": project, "hash": hash }))
    }

    fn notes(&self) -> std::sync::MutexGuard<'_, HashMap<String, Note>> { self.notes.lock().unwrap_or_else(PoisonError::into_inner) }

    fn list(&self) -> Value {
        let mut out = vec![];
        for e in fs::read_dir(&self.projects).into_iter().flatten().flatten() {
            let id = e.file_name().to_string_lossy().into_owned();
            if !e.file_type().is_ok_and(|t| t.is_dir()) || !is_id(&id, 64) { continue; }
            let error = match self.load(&id) {
                Ok(p) => match summary(&id, &p.data) { Some(s) => { out.push(s); continue } None => "專案內容不完整".to_owned() },
                Err(e) if e.code == "not-found" => continue,
                Err(e) => e.message,
            };
            out.push(json!({ "id": id, "title": id, "error": error }));
        }
        let when = |p: &Value| p.get("editedAt").and_then(Value::as_f64).unwrap_or(0.0);
        out.sort_by(|a, b| when(b).total_cmp(&when(a)));
        out.into()
    }

    fn list_backups(&self, id: &str) -> Value {
        let dir = self.backups.join(id);
        // 壞掉的備份不列出
        json_names(&dir).iter().rev().filter_map(|name| {
            let p = json::parse(&String::from_utf8_lossy(&fs::read(dir.join(name)).ok()?)).ok()?;
            let counts = [p.get("lines")?.as_array()?.len(), p.get("characters")?.as_array()?.len()];
            let mut out = Map::from_iter([("name".to_owned(), json!(name))]);
            copy(&p, &mut out, &["editedAt", "title"]);
            out.insert("lines".into(), counts[0].into());
            out.insert("characters".into(), counts[1].into());
            Some(Value::Object(out))
        }).collect()
    }

    fn thumb(&self, id: &str) -> Result<PathBuf> {
        let at = match self.load(id)?.data.get("thumbnailMs") { Some(Value::Number(n)) => json::number(n), _ => "undefined".into() };
        let thumbs = self.projects.join("..").join("thumbs");
        [thumbs.join(format!("edit-{id}-at-{at}.jpg")), self.dir_of(id)?.join("workshop-preview.jpg"), thumbs.join(format!("editor-test-{id}.jpg"))]
            .into_iter().find(|f| f.exists()).map_or_else(|| fail(404, "no-thumb", "沒有縮圖"), Ok)
    }
}

fn update_message(code: &str) -> &'static str {
    match code {
        "offline" => "連不上 GitHub，請確認網路後再試一次。",
        "interrupted" => "下載中斷了，請再試一次。",
        "read-only" => "編輯器所在的資料夾不能寫入，沒辦法自動更新。請到下載頁下載新版。",
        "disk-full" => "磁碟空間不夠，沒辦法更新。清出一些空間後再試一次。",
        "disk" => "寫入磁碟時出錯，沒有更新。",
        "bad-signature" | "bad-version" => "下載的檔案沒有通過驗證，已經刪掉，目前的版本沒有變。",
        "unsaved" => "更新前專案又有修改，還沒存檔，所以沒有更新。請先存檔，再更新一次。",
        "no-answer" => "沒辦法確認修改都存好了，所以沒有更新，目前的版本沒有變。請先存檔，再更新一次。",
        "handover" => "沒辦法開始換成新版，目前的版本沒有變。",
        _ => "GitHub 上的更新資料讀不出來，請晚點再試。",
    }
}

fn reason(e: &Fail) -> String { e.os.map_or_else(|| e.code.clone(), |n| format!("{}/{n}", e.code)) }

/// 畫面送來的錯誤種類，例如 `TypeError` 或 `ApiError/offline`。不是這種格式就不寫，免得記到專案內容
fn error_kind(s: &str) -> &str {
    let (kind, code) = s.split_once('/').unwrap_or((s, "unknown"));
    let good = kind.len() <= 30 && kind.ends_with("Error") && kind.bytes().all(|b| b.is_ascii_alphabetic())
        && (1..=30).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_lowercase() || b == b'-');
    if good { s } else { "?" }
}
/// 只留 `檔名.js:行:列`
fn error_places(s: &str) -> String {
    let good = |place: &&str| {
        let mut parts = place.rsplitn(3, ':');
        let number = |p: Option<&str>| p.is_some_and(|n| (1..=9).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit()));
        number(parts.next()) && number(parts.next())
            && parts.next().is_some_and(|f| f.len() <= 60 && [".js", ".ts", ".vue"].iter().any(|end| f.ends_with(end)) && f.bytes().all(|b| is_word(b) || b == b'.'))
    };
    s.split(" < ").filter(good).take(12).collect::<Vec<_>>().join(" < ")
}

/// 哪一種請求，不含專案編號和檔名
fn route_name(path: &str) -> String {
    let parts: Vec<&str> = path.split(['?', '#']).next().unwrap_or("").split('/').filter(|s| !s.is_empty()).collect();
    match parts.as_slice() {
        ["api", "projects", _, rest, ..] => format!("projects/{}", if matches!(*rest, "thumb" | "portrait" | "backups") { rest } else { "?" }),
        ["api", "projects", ..] => "projects".into(),
        ["api", "log", ..] => "log".into(),
        ["api", "update", ..] => "update".into(),
        ["media", ..] => "media".into(),
        _ => "other".into(),
    }
}

fn copy(from: &Value, to: &mut Map<String, Value>, keys: &[&str]) {
    for key in keys { if let Some(v) = from.get(*key) { to.insert((*key).into(), v.clone()); } }
}

fn summary(id: &str, p: &Value) -> Option<Value> {
    let mut out = Map::from_iter([("id".to_owned(), json!(id))]);
    copy(p, &mut out, &["title", "durationMs"]);
    out.insert("lines".into(), p.get("lines")?.as_array()?.len().into());
    copy(p, &mut out, &["editedAt"]);
    let characters = p.get("characters")?.as_array()?.iter().map(|c| {
        let mut one = Map::new();
        copy(c, &mut one, &["name", "color"]);
        Value::Object(one)
    }).collect();
    out.insert("characters".into(), characters);
    copy(p, &mut out, &["workshopId"]);
    Some(Value::Object(out))
}

fn ok(data: Value) -> Result<Response> {
    Ok(Response {
        status: 200,
        headers: vec![("Content-Type", JSON_TYPE.into()), ("Cache-Control", "no-store".into())],
        body: json::compact(&data).into_bytes(),
    })
}

fn writes(req: &Request) -> bool { !matches!(req.method.as_str(), "GET" | "HEAD") }

fn raw_body(req: &Request, limit: usize) -> Result<&[u8]> {
    if req.body.len() > limit { fail(413, "too-large", "資料太大") } else { Ok(&req.body) }
}

fn body(req: &Request, limit: usize) -> Result<Value> {
    json::parse(&String::from_utf8_lossy(raw_body(req, limit)?))
        .or_else(|_| fail(400, "bad-json", "內容不是有效的 JSON"))
}

/// decodeURIComponent：壞掉的 % 編碼視為錯誤
fn decode(part: &str) -> Result<String> {
    let (src, mut out, mut i) = (part.as_bytes(), vec![], 0);
    while i < src.len() {
        if src[i] != b'%' { out.push(src[i]); i += 1; continue; }
        let hex = src.get(i + 1..i + 3).filter(|h| h.iter().all(u8::is_ascii_hexdigit)).and_then(|h| std::str::from_utf8(h).ok());
        let Some(hex) = hex else { return fail(400, "server", "網址不正確") };
        out.push(u8::from_str_radix(hex, 16).unwrap_or(0));
        i += 3;
    }
    String::from_utf8(out).or_else(|_| fail(400, "server", "網址不正確"))
}

fn is_media_name(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else { return false };
    matches!(ext.to_ascii_lowercase().as_str(), "webm" | "mp4" | "ogg" | "opus" | "wav" | "png" | "jpg" | "jpeg" | "webp")
        && stem.bytes().next().is_some_and(is_word)
        && stem.bytes().all(|b| is_word(b) || b == b'.')
}

fn mime(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "webm" => "video/webm",
        "mp4" => "video/mp4",
        "ogg" | "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        // 以下原版沒有，給 Vue、Angular 的產物用
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "json" | "map" | "webmanifest" => "application/json; charset=utf-8",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "wasm" => "application/wasm",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn file_headers(name: &str, len: usize) -> Vec<(&'static str, String)> {
    vec![
        ("Content-Type", mime(name).into()), ("Accept-Ranges", "bytes".into()), ("Cache-Control", "no-cache".into()),
        ("X-Content-Type-Options", "nosniff".into()), ("Content-Length", len.to_string()),
    ]
}

/// `bytes=a-b`、`bytes=a-`、`bytes=-n`；看不懂就當作沒有
fn parse_range(header: Option<&String>) -> Option<(Option<i64>, Option<i64>)> {
    let (a, b) = header?.strip_prefix("bytes=")?.split_once('-')?;
    let digits = |s: &str| s.bytes().all(|c| c.is_ascii_digit());
    let num = |s: &str| (!s.is_empty()).then(|| s.parse().unwrap_or(i64::MAX));
    (digits(a) && digits(b) && !(a.is_empty() && b.is_empty())).then(|| (num(a), num(b)))
}

fn send_file(req: &Request, path: &Path) -> Result<Response> {
    let Some(size) = fs::metadata(path).ok().filter(|m| m.is_file()).map(|m| m.len() as i64) else { return fail(404, "not-found", "找不到檔案") };
    let (mut start, mut end, mut status) = (0, size - 1, 200);
    if let Some(range) = parse_range(req.headers.get("range")) {
        match range {
            (Some(a), Some(b)) => { start = a; end = end.min(b); }
            (Some(a), None) => { start = a; end = end.min(a.saturating_add(OPEN_RANGE_MAX - 1)); }
            (None, n) => start = (size - n.unwrap_or(0)).max(0),
        }
        if start > end { return Ok(Response { status: 416, headers: vec![("Content-Range", format!("bytes */{size}"))], body: vec![] }); }
        status = 206;
    }
    let len = (end - start + 1).max(0) as usize;
    let mut headers = file_headers(&path.to_string_lossy(), len);
    if status == 206 { headers.push(("Content-Range", format!("bytes {start}-{end}/{size}"))); }
    let mut data = vec![];
    if req.method != "HEAD" {
        data.resize(len, 0);
        let mut file = fs::File::open(path)?;
        file.seek(SeekFrom::Start(start as u64))?;
        file.read_exact(&mut data)?;
    }
    Ok(Response { status, headers, body: data })
}

fn json_names(dir: &Path) -> Vec<String> {
    let mut all: Vec<String> = fs::read_dir(dir).into_iter().flatten().flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.ends_with(".json")).collect();
    all.sort();
    all
}

fn hash_of(text: &str) -> String { Sha256::digest(text).iter().map(|b| format!("{b:02x}")).collect() }

pub(crate) fn now_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64) }

/// 和 `new Date(ms).toISOString().replace(/[:.]/g, '-')` 相同，備份檔名才能和原版一起排序
pub(crate) fn stamp(ms: u64) -> String {
    let (days, rest) = (ms / 86_400_000, ms % 86_400_000);
    // 格里曆換算（Howard Hinnant 的 civil_from_days）
    let z = days + 719_468;
    let (era, doe) = (z / 146_097, z % 146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + u64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}-{:02}-{:02}-{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 備份檔名和原版相同() {
        assert_eq!(stamp(0), "1970-01-01T00-00-00-000Z");
        assert_eq!(stamp(1_709_210_096_007), "2024-02-29T12-34-56-007Z");
        assert_eq!(stamp(1_798_761_599_999), "2026-12-31T23-59-59-999Z");
    }

    #[test]
    fn 影音檔名() {
        for ok in ["video.webm", "p-1.PNG", "a.b.ogg"] { assert!(is_media_name(ok), "{ok}"); }
        for bad in ["project.json", ".webm", "..webm", "a/b.webm", "a b.webm", "webm", "a.webm:x.png"] { assert!(!is_media_name(bad), "{bad}"); }
    }
}
