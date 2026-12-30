//! 用 Windows 內建的 WinHTTP 下載。沿用系統的代理設定和憑證，不帶 cookie，也不送任何使用者資訊。
//! 轉址自己處理，才能逐一檢查每個網址。
use std::ffi::c_void;
use std::ptr::null;
use url::Url;
use windows_sys::Win32::Networking::WinHttp::*;

const MAX_REDIRECTS: usize = 5;

/// 出錯的代碼，寫進紀錄也給畫面用
#[derive(Debug, Clone, PartialEq)]
pub struct Error { pub code: &'static str, pub detail: String }
pub fn error(code: &'static str, detail: impl ToString) -> Error { Error { code, detail: detail.to_string() } }
fn system() -> Error { error("offline", std::io::Error::last_os_error().raw_os_error().unwrap_or(0)) }

struct Handle(*mut c_void);
impl Handle { fn new(h: *mut c_void) -> Result<Self, Error> { if h.is_null() { Err(system()) } else { Ok(Self(h)) } } }
impl Drop for Handle { fn drop(&mut self) { unsafe { WinHttpCloseHandle(self.0); } } }

fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
fn check(done: i32) -> Result<(), Error> { if done == 0 { Err(system()) } else { Ok(()) } }

fn header(request: &Handle, which: u32) -> Option<String> {
    let mut text = [0u16; 4096];
    let mut bytes = size_of_val(&text) as u32;
    let found = unsafe { WinHttpQueryHeaders(request.0, which, null(), text.as_mut_ptr().cast(), &mut bytes, std::ptr::null_mut()) };
    (found != 0).then(|| String::from_utf16_lossy(&text[..bytes as usize / 2]))
}

/// 下載 url，每收到一段就交給 take（內容、總長度）。每個網址都要通過 allowed，總長度不能超過 limit。
pub fn get(url: &Url, allowed: impl Fn(&Url) -> bool, limit: u64, mut take: impl FnMut(&[u8], Option<u64>) -> Result<(), Error>) -> Result<(), Error> {
    let session = Handle::new(unsafe { WinHttpOpen(wide("dub-night-live-editor").as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0) })?;
    check(unsafe { WinHttpSetTimeouts(session.0, 10_000, 10_000, 15_000, 30_000) })?;
    let mut url = url.clone();
    for _ in 0..=MAX_REDIRECTS {
        if !allowed(&url) { return Err(error("bad-host", url.host_str().unwrap_or("?"))); }
        let (host, port) = (wide(url.host_str().unwrap_or("")), url.port_or_known_default().unwrap_or(443));
        let path = wide(&url[url::Position::BeforePath..url::Position::AfterQuery]);
        let connection = Handle::new(unsafe { WinHttpConnect(session.0, host.as_ptr(), port, 0) })?;
        let secure = if url.scheme() == "https" { WINHTTP_FLAG_SECURE } else { 0 };
        let request = Handle::new(unsafe { WinHttpOpenRequest(connection.0, wide("GET").as_ptr(), path.as_ptr(), null(), null(), null(), secure) })?;
        let off = WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_AUTHENTICATION;
        check(unsafe { WinHttpSetOption(request.0, WINHTTP_OPTION_DISABLE_FEATURE, (&off as *const u32).cast(), 4) })?;
        check(unsafe { WinHttpSendRequest(request.0, null(), 0, null(), 0, 0, 0) })?;
        check(unsafe { WinHttpReceiveResponse(request.0, std::ptr::null_mut()) })?;

        let status: u32 = header(&request, WINHTTP_QUERY_STATUS_CODE).and_then(|s| s.parse().ok()).unwrap_or(0);
        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let to = header(&request, WINHTTP_QUERY_LOCATION).ok_or_else(|| error("bad-response", status))?;
            url = url.join(&to).map_err(|_| error("bad-response", status))?;
            continue;
        }
        if status != 200 { return Err(error(if status == 404 { "not-found" } else { "bad-response" }, status)); }
        let total: Option<u64> = header(&request, WINHTTP_QUERY_CONTENT_LENGTH).and_then(|s| s.parse().ok());
        if total.is_some_and(|n| n > limit) { return Err(error("too-large", total.unwrap_or(0))); }
        let (mut part, mut received) = (vec![0u8; 64 << 10], 0u64);
        loop {
            let mut got = 0;
            check(unsafe { WinHttpReadData(request.0, part.as_mut_ptr().cast(), part.len() as u32, &mut got) }).map_err(|e| error("interrupted", e.detail))?;
            if got == 0 { break; }
            received += u64::from(got);
            if received > limit { return Err(error("too-large", received)); }
            take(&part[..got as usize], total)?;
        }
        return if total.is_some_and(|n| n != received) { Err(error("interrupted", received)) } else { Ok(()) };
    }
    Err(error("bad-response", "redirects"))
}
