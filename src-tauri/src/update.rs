//! 檢查、下載和驗證新版。換檔和重開在 handover.rs。
//! latest.json 沒有簽章，內容一律不可信：版本號只用來組固定的網址，真正的依據是 exe 的簽章和簽章裡的版本。
use crate::api::now_ms;
use crate::http::{self, error, Error};
use crate::log::Log;
use minisign_verify::{PublicKey, Signature};
use serde_json::{json, Map, Value};
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Instant;
use url::Url;

pub const RELEASES: &str = "https://github.com/rytlebsk/dub-night-live-editor/releases";
/// GitHub 會把下載轉到第二個網域
const HOSTS: [&str; 2] = ["github.com", "release-assets.githubusercontent.com"];
const DAY_MS: u64 = 86_400_000;
const INFO_MAX: u64 = 64 << 10;
const EXE_MAX: u64 = 64 << 20;
const NOTES_MAX: usize = 4000;

type Version = (u64, u64, u64);
/// 只接受 `1.4.0` 這種寫法，組進網址和檔名才安全
pub fn version(text: &str) -> Option<Version> {
    let parts: Vec<&str> = text.split('.').collect();
    let n = |s: &str| (s.len() <= 6 && !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) && (s.len() == 1 || !s.starts_with('0'))).then(|| s.parse().ok()).flatten();
    match parts.as_slice() { [a, b, c] => Some((n(a)?, n(b)?, n(c)?)), _ => None }
}

/// 換檔時用到的檔名，全部和 exe 放在同一個資料夾
pub struct Files { pub exe: PathBuf, pub old: PathBuf, pub new: PathBuf, copying: PathBuf, stem: String }
impl Files {
    /// running 是執行中的 exe。使用者也可能直接開保留的舊版，這時要換的仍然是原本那個檔名。
    pub fn of(running: &Path, current: &str) -> Self {
        let name = running.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let stem = old_name(&name).map_or(name.clone(), |(stem, _)| stem.to_owned());
        let at = |name: String| running.with_file_name(name);
        Self {
            exe: at(format!("{stem}.exe")), old: if stem == name { at(format!("{stem} (old {current}).exe")) } else { running.to_owned() },
            new: at(format!("{stem} (downloading).tmp")), copying: at(format!("{stem} (copying).tmp")), stem,
        }
    }
    /// 先複製到暫存檔再改名，舊版的檔名出現時一定是完整的
    pub fn keep_old(&self, running: &Path) -> std::io::Result<()> {
        if self.old == running { return Ok(()); }
        fs::copy(running, &self.copying)?;
        File::options().write(true).open(&self.copying)?.sync_all()?;
        fs::rename(&self.copying, &self.old)
    }
    pub fn drop_temp(&self) {
        for f in [&self.new, &self.copying] { let _ = fs::remove_file(f); }
        for old in ["（下載中的新版）", "（複製中的舊版）"] { let _ = fs::remove_file(self.exe.with_file_name(format!("{}{old}.tmp", self.stem))); } // 1.4.0 的檔名
    }
    /// 正常開啟、畫面也好了之後，收拾上次更新留下的檔案。正在用舊版時不刪舊版。
    pub fn tidy(&self, running: &Path) {
        self.drop_temp();
        if self.old == running { return; }
        for e in running.parent().and_then(|d| fs::read_dir(d).ok()).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.strip_suffix(".exe").and_then(old_name).is_some_and(|(stem, _)| stem == self.stem) { let _ = fs::remove_file(e.path()); }
        }
    }
}
/// `Editor (old 1.5.0)` → (`Editor`, `1.5.0`)。1.4.0 留下的是 `編輯器（舊版 1.4.0）`，也要認得
fn old_name(name: &str) -> Option<(&str, &str)> {
    [(" (old ", ")"), ("（舊版 ", "）")].into_iter().find_map(|(open, close)| {
        let (stem, v) = name.strip_suffix(close)?.rsplit_once(open)?;
        version(v).map(|_| (stem, v))
    })
}

#[derive(Default)]
struct Job { stage: &'static str, received: u64, total: u64, error: Option<Error>, version: Option<String>, signature: String }

pub struct Updater {
    /// 發布頁的網址，正式版固定是 RELEASES
    pub base: String,
    /// 公鑰。空的表示這一版不能自動更新
    pub key: String,
    pub current: String,
    pub running: PathBuf,
    /// 記住上次檢查的時間和找到的版本
    pub memory: PathBuf,
    pub log: Arc<Log>,
    pub free_space: Box<dyn Fn(&Path) -> Option<u64> + Send + Sync>,
    job: Mutex<Job>,
    busy: Mutex<()>,
    turn: AtomicU64, // 每次下載一個號碼，取消或重來時舊的那次就停下
}

impl Updater {
    pub fn new(base: &str, key: &str, current: &str, running: PathBuf, memory: PathBuf, log: Arc<Log>) -> Self {
        Self { base: base.into(), key: key.trim().into(), current: current.into(), running, memory, log, free_space: Box::new(free_space), job: Default::default(), busy: Default::default(), turn: Default::default() }
    }
    pub fn files(&self) -> Files { Files::of(&self.running, &self.current) }
    pub fn supported(&self) -> bool { !self.key.is_empty() }
    fn job(&self) -> MutexGuard<'_, Job> { self.job.lock().unwrap_or_else(PoisonError::into_inner) }

    fn allowed(&self, url: &Url) -> bool {
        let plain = url.username().is_empty() && url.password().is_none();
        let local = self.base.starts_with("http://127.0.0.1:"); // 只有測試版會這樣設定
        plain && if local { url.host_str() == Some("127.0.0.1") } else { url.scheme() == "https" && url.port().is_none() && url.host_str().is_some_and(|h| HOSTS.contains(&h)) }
    }
    fn get(&self, path: &str, limit: u64, take: impl FnMut(&[u8], Option<u64>) -> Result<(), Error>) -> Result<(), Error> {
        let url = Url::parse(&format!("{}/{path}", self.base)).map_err(|e| error("bad-response", e))?;
        http::get(&url, |u| self.allowed(u), limit, take)
    }
    fn small(&self, path: &str) -> Result<Vec<u8>, Error> {
        let mut out = vec![];
        self.get(path, INFO_MAX, |part, _| { out.extend_from_slice(part); Ok(()) })?;
        Ok(out)
    }
    fn newer(&self, v: &str) -> bool { matches!((version(v), version(&self.current)), (Some(a), Some(b)) if a > b) }

    /// 有新版就回傳版本和說明。auto 一天最多連一次，其他時候給上次找到、還沒處理的那一版。
    pub fn check(&self, auto: bool) -> Result<Option<Value>, Error> {
        if !self.supported() { return Ok(None); }
        let seen: Value = fs::read(&self.memory).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
        let (last, now) = (seen.get("checked").and_then(Value::as_u64).unwrap_or(0), now_ms());
        if auto && last <= now && now - last < DAY_MS { return Ok(self.clean(seen.get("found").unwrap_or(&Value::Null))); }
        self.remember(now, &Value::Null); // 先記時間，連不上也算一次
        let result = self.small("latest/download/latest.json")
            .and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|_| error("bad-response", "json")))
            .and_then(|v| if v.get("version").and_then(Value::as_str).and_then(version).is_some() { Ok(self.clean(&v)) } else { Err(error("bad-response", "version")) });
        let text = match &result { Ok(Some(v)) => format!("found/{}", v["version"].as_str().unwrap_or("")), Ok(None) => "none".into(), Err(e) => reason(e) };
        self.log.write("update-check", &[("how", if auto { "auto" } else { "manual" }.into()), ("result", text)]);
        if let Ok(Some(found)) = &result { self.remember(now, found); }
        result
    }
    fn remember(&self, checked: u64, found: &Value) {
        if let Some(dir) = self.memory.parent() { let _ = fs::create_dir_all(dir); }
        let _ = fs::write(&self.memory, json!({ "checked": checked, "found": found }).to_string());
    }
    /// 按了「稍後」：明天檢查之前不再提
    pub fn later(&self) { self.remember(now_ms(), &Value::Null); }

    /// 只留比目前新的版本，和純文字的說明。notesByLanguage 是各種語言的說明，畫面依介面語言選
    fn clean(&self, info: &Value) -> Option<Value> {
        let v = info.get("version")?.as_str().filter(|v| self.newer(v))?;
        let languages: Map<String, Value> = info.get("notesByLanguage").and_then(Value::as_object).into_iter().flatten()
            .filter(|(code, _)| code.len() <= 20 && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
            .map(|(code, text)| (code.clone(), plain(text))).filter(|(_, text)| !text.is_empty()).map(|(code, text)| (code, text.into())).collect();
        Some(json!({ "version": v, "notes": info.get("notes").map(plain).unwrap_or_default(), "notesByLanguage": languages }))
    }

    pub fn progress(&self) -> Value {
        let j = self.job();
        json!({ "stage": if j.stage.is_empty() { "idle" } else { j.stage }, "received": j.received, "total": j.total, "error": j.error.as_ref().map(|e| e.code) })
    }
    pub fn cancel(&self) {
        self.turn.fetch_add(1, Ordering::SeqCst);
        let mut j = self.job();
        if j.stage != "installing" { *j = Job::default(); }
    }

    /// 在背景下載。畫面用 progress 看進度。
    pub fn start(self: &Arc<Self>, v: &str) -> Result<(), Error> {
        if !self.supported() || !self.newer(v) { return Err(error("bad-version", "")); }
        let turn = self.turn.fetch_add(1, Ordering::SeqCst) + 1;
        *self.job() = Job { stage: "downloading", version: Some(v.into()), ..Job::default() };
        let (me, v) = (self.clone(), v.to_owned());
        std::thread::spawn(move || {
            let from = Instant::now();
            let result = me.download(&v, turn);
            me.log.write("update-download", &[("version", v), ("result", result.as_ref().map_or_else(reason, |_| "ok".into())), ("ms", from.elapsed().as_millis().to_string())]);
            if me.turn.load(Ordering::SeqCst) != turn { return; }
            let mut j = me.job();
            match result { Ok(()) => j.stage = "ready", Err(e) => { j.stage = "failed"; j.error = Some(e); } }
        });
        Ok(())
    }

    fn download(&self, v: &str, turn: u64) -> Result<(), Error> {
        let _one = self.busy.lock().unwrap_or_else(PoisonError::into_inner); // 取消後馬上重來時，等前一次停下，才不會搶同一個檔案
        let files = self.files();
        self.fetch(v, turn, &files).inspect_err(|_| files.drop_temp())
    }
    fn fetch(&self, v: &str, turn: u64, files: &Files) -> Result<(), Error> {
        let cancelled = || if self.turn.load(Ordering::SeqCst) == turn { Ok(()) } else { Err(error("cancelled", "")) };
        cancelled()?;
        let mut file = File::create(&files.new).map_err(disk)?; // 先確定資料夾能寫，再開始下載
        let name = format!("download/v{v}/dub-night-live-editor-{v}-win-x64.exe");
        let signature = String::from_utf8(self.small(&format!("{name}.sig"))?).map_err(|_| error("bad-signature", "text"))?;
        let mut checked = false;
        self.get(&name, EXE_MAX, |part, total| {
            cancelled()?;
            if !checked {
                checked = true;
                // 還要再留一份舊版，所以要有兩份的空間
                let need = total.unwrap_or(0) + fs::metadata(&self.running).map_or(0, |m| m.len());
                if (self.free_space)(&files.new).is_some_and(|free| free < need) { return Err(error("disk-full", "")); }
            }
            file.write_all(part).map_err(disk)?;
            let mut j = self.job();
            if self.turn.load(Ordering::SeqCst) == turn { j.received += part.len() as u64; j.total = total.unwrap_or(0); }
            Ok(())
        })?;
        file.sync_all().map_err(disk)?;
        drop(file);
        cancelled()?;
        self.verify(v, files, &signature)?;
        self.job().signature = signature;
        Ok(())
    }

    /// 檢查磁碟上的檔案：簽章是我們的，簽章裡的版本和宣告的相同，而且比目前新
    fn verify(&self, v: &str, files: &Files, signature: &str) -> Result<(), Error> {
        let bad = |why: &str| error("bad-signature", why);
        let key = PublicKey::from_base64(&self.key).map_err(|_| bad("key"))?;
        let signature = Signature::decode(signature).map_err(|_| bad("format"))?;
        let bytes = fs::read(&files.new).map_err(disk)?;
        key.verify(&bytes, &signature, false).map_err(|_| bad("mismatch"))?;
        let signed = signature.trusted_comment().split('\t').find_map(|part| part.strip_prefix("version:")).unwrap_or("");
        if signed != v || !self.newer(signed) { return Err(error("bad-version", if version(signed).is_some() { signed } else { "?" })); }
        if !bytes.starts_with(b"MZ") { return Err(bad("not-exe")); }
        Ok(())
    }

    /// 下載好之後：再驗證一次，留下舊版，交給 handover 換檔。hand_over 收到檔名和新版本。
    pub fn install<T>(&self, hand_over: impl FnOnce(&Files, &str) -> Result<T, Error>) -> Result<T, Error> {
        let (v, signature) = {
            let mut j = self.job();
            if j.stage != "ready" { return Err(error("not-ready", j.stage)); }
            j.stage = "installing";
            (j.version.clone().unwrap_or_default(), j.signature.clone())
        };
        let files = self.files();
        let result = self.verify(&v, &files, &signature).and_then(|_| files.keep_old(&self.running).map_err(disk)).and_then(|_| hand_over(&files, &v));
        self.log.write("update-install", &[("version", v), ("result", result.as_ref().map_or_else(reason, |_| "ok".into()))]);
        if let Err(e) = &result { self.fail(e.clone()); }
        result
    }
    /// 換檔前的最後確認沒過：留在目前的版本，畫面會看到原因。要先停掉換檔的程式，舊版才刪得掉。
    pub fn abort(&self, code: &'static str) {
        self.log.write("update-abort", &[("result", code.into())]);
        self.fail(error(code, ""));
    }
    fn fail(&self, e: Error) {
        self.files().tidy(&self.running);
        *self.job() = Job { stage: "failed", error: Some(e), ..Job::default() };
    }
}

fn plain(text: &Value) -> String {
    let text: String = text.as_str().unwrap_or("").chars().filter(|c| *c == '\n' || !c.is_control()).take(NOTES_MAX).collect();
    text.trim().into()
}

fn reason(e: &Error) -> String { if e.detail.is_empty() { e.code.into() } else { format!("{}/{}", e.code, e.detail) } }

fn disk(e: std::io::Error) -> Error {
    let code = match e.kind() {
        ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => "read-only",
        ErrorKind::StorageFull => "disk-full",
        _ => "disk",
    };
    error(code, e.raw_os_error().unwrap_or(0))
}

fn free_space(file: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    let dir: Vec<u16> = file.parent()?.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0;
    let done = unsafe { windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(dir.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
    (done != 0).then_some(free)
}
