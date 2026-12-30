// Dub Night Live 編輯器的外殼：一個視窗，畫面和 API 都從自訂協定 dnl:// 提供，不開任何連接埠。
// 畫面是 tauri.conf.json 的 frontendDist，編譯時包進執行檔；外殼不認得裡面的內容。
#![windows_subsystem = "windows"]

use dnl_core::{api::{Api, Request, WindowAction}, handover::{self, Waiting}, log::{outline, Log}, text, update::{Updater, RELEASES}};
use std::collections::{HashMap, HashSet};
use std::path::{absolute, Path, PathBuf};
use std::ptr::null;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::http::{Response, StatusCode};
use tauri::webview::{Color, NewWindowResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_window_state::StateFlags;
use windows_sys::Wdk::System::SystemServices::RtlGetVersion;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::SystemInformation::OSVERSIONINFOW;
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_DEFBUTTON2, MB_ICONERROR, MB_ICONQUESTION, MB_ICONWARNING, MB_YESNO, SW_SHOWNORMAL,
};

const GAME: &str = "Dub Night Live.exe";

/// 更新的來源和公鑰。測試版在編譯時換掉來源、金鑰或版本號，並在程式裡留下記號，dev/release.mjs 看到就不打包。
const UPDATE_BASE: &str = match option_env!("DNL_UPDATE_BASE") { Some(base) => base, None => RELEASES };
const UPDATE_KEY: &str = match option_env!("DNL_UPDATE_KEY") { Some(key) => key, None => include_str!("../update-key.pub") };
const BUILD: &str = if option_env!("DNL_UPDATE_BASE").is_some() || option_env!("DNL_UPDATE_KEY").is_some() || option_env!("DNL_VERSION").is_some() { "dnl-update-test-build" } else { "release" };

fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }

fn game_running() -> bool {
    static CACHE: Mutex<Option<(Instant, bool)>> = Mutex::new(None);
    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, value)) = *cache { if at.elapsed() < Duration::from_secs(2) { return value; } }
    let mut found = false;
    unsafe {
        let list = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if list != INVALID_HANDLE_VALUE {
            let mut e: PROCESSENTRY32W = std::mem::zeroed();
            e.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(list, &mut e);
            while more != 0 && !found {
                let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
                found = String::from_utf16_lossy(&e.szExeFile[..len]).eq_ignore_ascii_case(GAME);
                more = Process32NextW(list, &mut e);
            }
            CloseHandle(list);
        }
    }
    *cache = Some((Instant::now(), found));
    found
}

fn open_outside(url: &Url) {
    if !matches!(url.scheme(), "http" | "https" | "mailto") { return; }
    shell_open(url.as_str());
}
fn shell_open(target: &str) {
    unsafe { ShellExecuteW(std::ptr::null_mut(), wide("open").as_ptr(), wide(target).as_ptr(), null(), null(), SW_SHOWNORMAL); }
}

fn windows_version() -> String {
    let mut v: OSVERSIONINFOW = unsafe { std::mem::zeroed() };
    v.dwOSVersionInfoSize = size_of::<OSVERSIONINFOW>() as u32;
    unsafe { RtlGetVersion(&mut v) };
    format!("{}.{}.{}", v.dwMajorVersion, v.dwMinorVersion, v.dwBuildNumber)
}

fn arg(name: &str) -> Option<PathBuf> {
    let mut args = std::env::args_os().skip(1);
    args.find(|a| a == name)?;
    args.next().map(PathBuf::from)
}

/// 在畫面上執行，回傳 JSON 寫法的結果；兩秒沒回應就是 None。不能在主執行緒呼叫。
fn eval(window: &WebviewWindow, js: String) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    window.eval_with_callback(js, move |r| { let _ = tx.send(r); }).ok()?;
    rx.recv_timeout(Duration::from_secs(2)).ok()
}
/// 呼叫畫面上回答是或不是的函式。出錯當成是。
fn ask(window: &WebviewWindow, name: &str) -> Option<bool> {
    let answer = eval(window, format!("(() => {{ try {{ return !!window.{name}?.(); }} catch {{ return true; }} }})()"))?;
    match answer.as_str() { "false" => Some(false), "true" => Some(true), _ => None }
}
/// 畫面現在用的語言
fn language(window: &WebviewWindow) -> String {
    eval(window, "document.documentElement.lang".into()).unwrap_or_default().trim_matches('"').to_owned()
}

/// 對話框的圖示，Windows 會照圖示播音效。測試時換成沒有音效的，才不會一直響
fn icon(normal: u32) -> u32 { if std::env::var_os("DNL_QUIET").is_some() { MB_ICONQUESTION } else { normal } }

/// 問畫面有沒有還沒存的修改，再決定關不關。在背景執行緒跑，畫面卡死也不會連外殼一起卡住。
fn close(window: WebviewWindow, api: Arc<Api>) {
    let question = match ask(&window, "__dnlDirty") {
        Some(false) => None,
        Some(true) => { let t = text::text(&language(&window)); Some((t.unsaved, t.app)) }
        None => Some((text::system().frozen, text::system().app)),
    };
    if let Some((question, title)) = question {
        let owner = window.hwnd().map_or(std::ptr::null_mut(), |h| h.0);
        let yes = unsafe { MessageBoxW(owner, wide(question).as_ptr(), wide(title).as_ptr(), MB_YESNO | icon(MB_ICONWARNING) | MB_DEFBUTTON2) } == IDYES;
        if !yes { return; }
    }
    api.finish_writes(Duration::from_secs(5));
    api.log.write("exit", &[]);
    let _ = window.destroy();
}

/// 畫面上的視窗按鈕。關閉會觸發 CloseRequested，和 Alt+F4、工作列走同一個流程。
fn press(app: &AppHandle, action: WindowAction) -> bool {
    let Some(w) = app.get_webview_window("main") else { return false };
    let maximized = w.is_maximized().unwrap_or(false);
    let _ = match action {
        WindowAction::Look => return maximized,
        WindowAction::Minimize => w.minimize(),
        WindowAction::Maximize => if maximized { w.unmaximize() } else { w.maximize() },
        WindowAction::Close => w.close(),
    };
    w.is_maximized().unwrap_or(false)
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 換檔的程式已經準備好，把視窗關掉讓它接手。先等這個請求回應完。
/// 關掉前再確認一次沒有使用者不知道的修改；有的話就取消，留在目前的版本。
fn hand_over(app: AppHandle, updater: Arc<Updater>, next: Waiting) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(200));
        let api = app.state::<Arc<Api>>().inner().clone();
        api.finish_writes(Duration::from_secs(5));
        let Some(window) = app.get_webview_window("main") else { return }; // 使用者自己先關掉了，一樣交給換檔的程式
        let why = match ask(&window, "__dnlChanged") { Some(false) => None, Some(true) => Some("unsaved"), None => Some("no-answer") };
        if let Some(why) = why {
            next.cancel();
            updater.abort(why);
            return;
        }
        api.log.write("exit", &[("why", "update".into())]);
        let _ = window.destroy();
    });
}

fn main() {
    let log = Arc::new(Log::new(arg("--logs").unwrap_or_else(||
        PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("dev.rytlebsk.dnl-editor").join("logs"))));
    std::panic::set_hook(Box::new({
        let log = log.clone(); // 只記位置，訊息裡可能有專案內容
        move |info| log.write("panic", &[("at", info.location().map_or("?".into(), |l| format!("{}:{}", l.file(), l.line())))])
    }));
    let running = std::env::current_exe().unwrap_or_default();
    if handover::finish(&log, &running, env!("CARGO_PKG_VERSION")) || handover::must_yield() { return; }
    let starting = log.clone();
    let mut remember = tauri_plugin_window_state::Builder::new().with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);
    // 測試用自己的檔案，才不會改到使用者記住的視窗位置。完整路徑會取代預設的資料夾
    if let Some(file) = arg("--window-state").and_then(|f| absolute(f).ok()) { remember = remember.with_filename(file.to_string_lossy()); }
    let remember = remember.build();
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(remember)
        .register_asynchronous_uri_scheme_protocol("dnl", |ctx, req, responder| {
            let api = ctx.app_handle().state::<Arc<Api>>().inner().clone();
            tauri::async_runtime::spawn_blocking(move || {
                let (head, body) = req.into_parts();
                let headers: HashMap<_, _> = head.headers.iter()
                    .filter_map(|(k, v)| Some((k.as_str().to_owned(), v.to_str().ok()?.to_owned()))).collect();
                let res = api.handle(&Request {
                    method: head.method.as_str().into(), host: head.uri.host().unwrap_or("").into(),
                    path: head.uri.path_and_query().map_or("/", |p| p.as_str()).into(), headers, body,
                });
                let mut out = Response::builder().status(res.status);
                for (k, v) in res.headers { out = out.header(k, v); }
                responder.respond(out.body(res.body).unwrap_or_else(|_| {
                    let mut failed = Response::new(vec![]);
                    *failed.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
                    failed
                }));
            });
        })
        .setup(move |app| {
            let projects = match arg("--projects") {
                Some(dir) => dir,
                None => PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("dub-night-live").join("editor-projects"),
            };
            let backups = match arg("--backups") {
                Some(dir) => dir,
                None => std::env::current_exe()?.with_file_name("backups"),
            };
            let assets = app.asset_resolver();
            let names: HashSet<String> = assets.iter().map(|(k, _)| k.trim_start_matches('/').to_owned()).collect();
            // 解析器找不到檔案時會改給 index.html，所以先確認真的有這個檔
            let ui = move |name: &str| names.contains(name).then(|| assets.get(name.to_owned()).map(|a| a.bytes)).flatten();
            let version = app.package_info().version.to_string();
            let (windows, webview) = (windows_version(), tauri::webview_version().unwrap_or_else(|_| "?".into()));
            log.write("start", &[("version", version.clone()), ("windows", windows.clone()), ("webview2", webview.clone()), ("build", BUILD.into())]);
            let memory = log.dir.with_file_name("update.json");
            let updater = Arc::new(Updater::new(UPDATE_BASE, UPDATE_KEY, &version, running.clone(), memory, log.clone()));
            let mut api = Api::new(absolute(projects)?, absolute(backups)?, log, ui, game_running);
            api.about = serde_json::json!({ "version": version, "windows": windows, "webview2": webview });
            if let Some((outcome, version)) = handover::outcome() { api.about["update"] = serde_json::json!({ "outcome": outcome, "version": version }); }
            let fresh = handover::Fresh::here();
            api.may_write = AtomicBool::new(fresh.is_none());
            api.on_ready = Box::new({
                let (app, updater, fresh) = (app.handle().clone(), updater.clone(), Mutex::new(Some(fresh)));
                move || match fresh.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    Some(Some(fresh)) => { fresh.confirm(); app.state::<Arc<Api>>().may_write.store(true, Ordering::SeqCst); }
                    Some(None) => updater.files().tidy(&updater.running),
                    None => {}
                }
            });
            api.install = Box::new({
                let (app, updater) = (app.handle().clone(), updater.clone());
                move || updater.install(handover::begin).map(|next| hand_over(app.clone(), updater.clone(), next))
            });
            api.updater = Some(updater);
            api.window = Box::new({ let app = app.handle().clone(); move |action| press(&app, action) });
            api.open_folder = Box::new(|dir: &Path| shell_open(&dir.to_string_lossy()));
            let api = Arc::new(api);
            app.manage(api.clone());

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(Url::parse("dnl://localhost/")?))
                .title(text::system().app)
                .inner_size(1440.0, 900.0)
                .min_inner_size(640.0, 480.0)
                .decorations(false) // 標題列由畫面自己畫；陰影、四邊調整大小和貼齊仍由系統處理
                .prevent_overflow()
                .center()
                .visible(false) // 等位置還原好再出現
                .background_color(Color(0x16, 0x18, 0x1b, 0xff))
                .disable_drag_drop_handler()
                .on_document_title_changed(|w, t| { let _ = w.set_title(&t); })
                .on_navigation(|url| {
                    let ours = url.scheme() == "dnl" || url.host_str() == Some("dnl.localhost") || matches!(url.scheme(), "about" | "blob");
                    if !ours { open_outside(url); }
                    ours
                })
                .on_new_window(|url, _| { open_outside(&url); NewWindowResponse::Deny })
                .build()?;
            let closing = Arc::new(AtomicBool::new(false));
            window.on_window_event({
                let window = window.clone();
                move |event| {
                    let WindowEvent::CloseRequested { api: request, .. } = event else { return };
                    request.prevent_close();
                    if closing.swap(true, Ordering::SeqCst) { return; } // 已經在問了
                    let (window, api, closing) = (window.clone(), api.clone(), closing.clone());
                    std::thread::spawn(move || { close(window, api); closing.store(false, Ordering::SeqCst); });
                }
            });
            window.show()?;
            window.set_focus()?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(e) = result {
        starting.write("start-failed", &[("why", outline(&e))]);
        if handover::Fresh::here().is_some() { std::process::exit(1); } // 舊版會換回來，不用等使用者按確定
        let why = text::system().cannot_start.replace("{reason}", &e.to_string());
        unsafe { MessageBoxW(std::ptr::null_mut(), wide(&why).as_ptr(), wide(text::system().app).as_ptr(), icon(MB_ICONERROR)); }
        std::process::exit(1);
    }
}
