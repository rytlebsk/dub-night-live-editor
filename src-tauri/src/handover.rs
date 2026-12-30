//! 換成新版的交接。更新前先留一份舊版，由它負責換檔、開新版，新版開不起來就換回去。
//!
//! 1. 目前的程式（P1）開啟保留的舊版（P2，帶 FINISH），等它就緒後結束自己。
//! 2. P2 不開視窗。等 P1 結束，用一次改名把新版蓋到原本的檔名，再開新版（P3，帶 UPDATED_BY）。
//! 3. P3 的畫面開好後通知 P2，P2 同意後 P3 才能寫檔。
//! 4. P3 提早結束或逾時：P2 確定它已經結束，把自己改名換回原位，再開一次（帶 FAILED）。
//!
//! 原本的檔名任何時刻都是完整的 exe：複製和下載都先寫在別的檔名，只用改名取代。
use crate::http::{error, Error};
use crate::log::Log;
use crate::update::Files;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::ptr::null;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0};
use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH};
use windows_sys::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow;
use windows_sys::Win32::System::Threading::{
    CreateEventW, CreateMutexW, OpenEventW, OpenMutexW, OpenProcess, SetEvent, WaitForMultipleObjects,
    CREATE_NO_WINDOW, EVENT_MODIFY_STATE, PROCESS_SYNCHRONIZE, SYNCHRONIZATION_SYNCHRONIZE,
};

const FINISH: &str = "--finish-update";
const TO: &str = "--update-to";
const UPDATED_BY: &str = "--updated-by";
const FAILED: &str = "--update-failed";
const BUSY: &str = "Local\\dev.rytlebsk.dnl-editor-updating";
const READY_LIMIT: Duration = Duration::from_secs(60);

fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> { std::os::windows::ffi::OsStrExt::encode_wide(s.as_ref()).chain([0]).collect() }

struct Handle(HANDLE);
unsafe impl Send for Handle {}
unsafe impl Sync for Handle {}
impl Handle {
    fn new(h: HANDLE) -> Option<Self> { (!h.is_null()).then_some(Self(h)) }
    fn event(name: &str) -> Option<Self> { Self::new(unsafe { CreateEventW(null(), 1, 0, wide(name).as_ptr()) }) }
    fn open_event(name: &str) -> Option<Self> { Self::new(unsafe { OpenEventW(EVENT_MODIFY_STATE | SYNCHRONIZATION_SYNCHRONIZE, 0, wide(name).as_ptr()) }) }
    fn process(pid: u32) -> Option<Self> { Self::new(unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, pid) }) }
    fn set(&self) { unsafe { SetEvent(self.0); } }
}
impl Drop for Handle { fn drop(&mut self) { unsafe { CloseHandle(self.0); } } }

/// 哪一個先發生就回傳它的位置，都沒有就是 None
fn wait(handles: &[HANDLE], limit: Duration) -> Option<usize> {
    let which = unsafe { WaitForMultipleObjects(handles.len() as u32, handles.as_ptr(), 0, limit.as_millis() as u32) };
    let n = which.wrapping_sub(WAIT_OBJECT_0) as usize;
    (n < handles.len()).then_some(n)
}

fn value(name: &str) -> Option<OsString> {
    let mut args = std::env::args_os().skip(1);
    args.find(|a| a == name)?;
    args.next()
}
fn number(name: &str) -> Option<u32> { value(name)?.to_str()?.parse().ok() }

/// 使用者原本的啟動參數，交接用的拿掉
fn own_args() -> Vec<OsString> {
    let (mut out, mut args) = (vec![], std::env::args_os().skip(1));
    while let Some(a) = args.next() {
        if [FINISH, TO, UPDATED_BY, FAILED].iter().any(|name| a == *name) { args.next(); } else { out.push(a); }
    }
    out
}

fn open(exe: &Path, extra: &[(&str, String)]) -> io::Result<Child> {
    let mut c = Command::new(exe);
    c.args(own_args()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(CREATE_NO_WINDOW);
    for (name, value) in extra { c.arg(name).arg(value); }
    let child = c.spawn()?;
    unsafe { AllowSetForegroundWindow(child.id()) }; // 新視窗才能出現在最前面
    Ok(child)
}

/// 已經準備好、正在等 P1 結束的 P2。P1 還沒結束前它什麼都不會動，所以可以放心取消。
pub struct Waiting(Child);
impl Waiting {
    pub fn cancel(mut self) { let _ = self.0.kill(); let _ = self.0.wait(); }
}

/// P1：開啟保留的舊版，等它準備好。回傳之後就該結束自己，或是取消。
pub fn begin(files: &Files, version: &str) -> Result<Waiting, Error> {
    let me = std::process::id();
    let started = Handle::event(&format!("Local\\dnl-update-{me}-started")).ok_or_else(|| error("handover", "event"))?;
    let child = open(&files.old, &[(FINISH, me.to_string()), (TO, version.into())]).map_err(|e| error("handover", e.raw_os_error().unwrap_or(0)))?;
    if wait(&[started.0, child.as_raw_handle() as HANDLE], Duration::from_secs(15)) == Some(0) { return Ok(Waiting(child)); }
    Waiting(child).cancel();
    Err(error("handover", "start"))
}

/// 正常開啟時，如果正在換檔就讓開：這時執行原本的 exe 會擋住換檔，而且新版馬上就會打開
pub fn must_yield() -> bool {
    if value(UPDATED_BY).is_some() || value(FAILED).is_some() { return false; }
    Handle::new(unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, 0, wide(BUSY).as_ptr()) }).is_some()
}

/// P2：帶著 FINISH 開啟時，做完交接後回傳 true，呼叫的人就該結束程式。
pub fn finish(log: &Log, running: &Path, current: &str) -> bool {
    let (Some(before), Some(version)) = (number(FINISH), value(TO).map(|v| v.to_string_lossy().into_owned())) else { return false };
    let busy = Handle::new(unsafe { CreateMutexW(null(), 0, wide(BUSY).as_ptr()) });
    let taken = unsafe { GetLastError() } == ERROR_ALREADY_EXISTS;
    if busy.is_none() || taken { return true; }
    let (files, old) = (Files::of(running, current), Handle::process(before));
    let Some(started) = Handle::open_event(&format!("Local\\dnl-update-{before}-started")) else { return true };
    started.set();
    let note = |event: &str, result: &str| log.write(event, &[("version", version.clone()), ("result", result.into())]);

    if old.is_some_and(|p| wait(&[p.0], Duration::from_secs(30)).is_none()) {
        files.drop_temp();
        note("update-swap", "still-running"); // 原本的程式還在，什麼都不動
        return true;
    }
    if let Err(e) = replace(&files.new, &files.exe) {
        note("update-swap", &format!("failed/{}", e.raw_os_error().unwrap_or(0)));
        files.drop_temp();
        reopen(&files.exe, &version, log);
        return true;
    }
    note("update-swap", "ok");

    let why = match watch(&files.exe) {
        Ok(()) => { note("update-done", "ok"); return true; }
        Err(Failure::Alive) => { note("update-rollback", "new-version-still-running"); return true; } // 不能讓兩個版本同時寫檔
        Err(Failure::Gone(why)) => why,
    };
    let back = replace(running, &files.exe);
    note("update-rollback", &format!("{why}/{}", if back.is_ok() { "ok" } else { "failed" }));
    reopen(if back.is_ok() { &files.exe } else { running }, &version, log);
    true
}

fn reopen(exe: &Path, version: &str, log: &Log) {
    if let Err(e) = open(exe, &[(FAILED, version.into())]) { log.write("update-reopen", &[("result", format!("failed/{}", e.raw_os_error().unwrap_or(0)))]); }
}

enum Failure { Gone(String), Alive }

/// 開新版，等它說畫面好了
fn watch(exe: &Path) -> Result<(), Failure> {
    let me = std::process::id();
    let gone = |why: &str| Failure::Gone(why.into());
    let (Some(ready), Some(go)) = (Handle::event(&names(me).0), Handle::event(&names(me).1)) else { return Err(gone("event")) };
    let mut child = open(exe, &[(UPDATED_BY, me.to_string())]).map_err(|e| gone(&format!("cannot-start-{}", e.raw_os_error().unwrap_or(0))))?;
    let process = child.as_raw_handle() as HANDLE;
    let why = match wait(&[process, ready.0], READY_LIMIT) {
        Some(1) => { go.set(); return Ok(()); }
        Some(_) => format!("exited-{}", child.wait().ok().and_then(|s| s.code()).unwrap_or(-1)),
        None => "not-ready".into(),
    };
    let _ = child.kill();
    if wait(&[process], Duration::from_secs(10)).is_none() { return Err(Failure::Alive); }
    Err(Failure::Gone(why))
}
fn names(pid: u32) -> (String, String) { (format!("Local\\dnl-update-{pid}-ready"), format!("Local\\dnl-update-{pid}-go")) }

/// 用一次改名取代。程式剛結束時檔案可能還被佔住（例如防毒軟體），所以多試一會兒。
fn replace(from: &Path, to: &Path) -> io::Result<()> {
    let (a, b, until) = (wide(from), wide(to), Instant::now() + Duration::from_secs(15));
    loop {
        if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) } != 0 { return Ok(()); }
        let e = io::Error::last_os_error();
        if Instant::now() > until || fs::metadata(from).is_err() { return Err(e); }
        std::thread::sleep(Duration::from_millis(200));
    }
}

/// P3：剛更新完的新版
pub struct Fresh { ready: Handle, go: Handle, old: Handle }
impl Fresh {
    pub fn here() -> Option<Self> {
        let pid = number(UPDATED_BY)?;
        Some(Self { old: Handle::process(pid)?, ready: Handle::open_event(&names(pid).0)?, go: Handle::open_event(&names(pid).1)? })
    }
    /// 通知舊版，並等它同意。舊版自己結束了也算，因為不會再有人來換回舊版。
    pub fn confirm(&self) { self.ready.set(); wait(&[self.go.0, self.old.0], Duration::from_secs(120)); }
}

/// 這次開啟和更新的關係，給畫面顯示：Some("done")、Some("failed")，以及失敗的版本
pub fn outcome() -> Option<(&'static str, String)> {
    if let Some(v) = value(FAILED) { return Some(("failed", v.to_string_lossy().into_owned())); }
    value(UPDATED_BY).map(|_| ("done", String::new()))
}
