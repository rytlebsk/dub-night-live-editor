//! 本機紀錄。只寫程式自己的狀態：不記台詞、翻譯、專案和角色名稱，也不記使用者名稱。
//! 寫不進去就算了，不能影響編輯。
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, PoisonError};

/// 最多 5 個檔案，每個約 1 MB，寫滿就刪掉最舊的
const KEEP_FILES: usize = 5;
const FILE_MAX: u64 = 1 << 20;

pub struct Log {
    pub dir: PathBuf,
    file_max: u64,
    names: Vec<(String, &'static str)>, // 要換掉的使用者資料夾、使用者名稱、電腦名稱
    turn: Mutex<()>,
}

impl Log {
    pub fn new(dir: PathBuf) -> Self {
        let env = |name: &str| std::env::var(name).unwrap_or_default();
        Self::with(dir, FILE_MAX, &env("USERPROFILE"), &env("USERNAME"), &env("COMPUTERNAME"))
    }

    pub fn with(dir: PathBuf, file_max: u64, home: &str, user: &str, computer: &str) -> Self {
        let mut names = vec![(home.to_owned(), "%USERPROFILE%"), (home.replace('\\', "/"), "%USERPROFILE%")];
        names.extend([(user.to_owned(), "%USERNAME%"), (computer.to_owned(), "%COMPUTERNAME%")]);
        names.retain(|(from, _)| from.chars().count() >= 2);
        Self { dir, file_max, names, turn: Mutex::new(()) }
    }

    /// 寫一行：時間、事件、`名稱=值`
    pub fn write(&self, event: &str, fields: &[(&str, String)]) {
        let mut line = format!("{} {event}", time());
        for (name, value) in fields { line.push_str(&format!(" {name}={}", self.redact(value).replace(char::is_control, " "))); }
        line.push('\n');
        let _turn = self.lock();
        let _ = self.append(&line);
    }

    fn append(&self, line: &str) -> std::io::Result<()> {
        fs::create_dir_all(&self.dir)?;
        if fs::metadata(self.file(0)).is_ok_and(|m| m.len() + line.len() as u64 > self.file_max) {
            let _ = fs::remove_file(self.file(KEEP_FILES - 1));
            for n in (0..KEEP_FILES - 1).rev() { let _ = fs::rename(self.file(n), self.file(n + 1)); }
        }
        let mut file: File = OpenOptions::new().create(true).append(true).open(self.file(0))?;
        file.write_all(line.as_bytes())
    }

    fn file(&self, n: usize) -> PathBuf { self.dir.join(if n == 0 { "editor.log".into() } else { format!("editor.{n}.log") }) }
    fn lock(&self) -> MutexGuard<'_, ()> { self.turn.lock().unwrap_or_else(PoisonError::into_inner) }

    /// 全部的紀錄，舊的在前
    pub fn read(&self) -> String {
        let _turn = self.lock();
        (0..KEEP_FILES).rev().filter_map(|n| fs::read(self.file(n)).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).collect()
    }

    pub fn clear(&self) -> std::io::Result<()> {
        let _turn = self.lock();
        for n in 0..KEEP_FILES {
            match fs::remove_file(self.file(n)) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e), _ => {} }
        }
        Ok(())
    }

    fn redact(&self, text: &str) -> String {
        self.names.iter().fold(text.to_owned(), |text, (from, to)| replace(&text, from, to))
    }
}

/// 開不起來的原因。訊息裡可能有路徑等文字，所以只留錯誤的種類和代碼，例如 `Setup/SetupError/Os 2`
pub fn outline(e: &impl std::fmt::Debug) -> String {
    let text = format!("{e:?}");
    let mut kinds: Vec<&str> = vec![];
    for part in text.split('(') {
        let name = &part[..part.find(|c: char| !c.is_ascii_alphanumeric()).unwrap_or(part.len())];
        if name.is_empty() { break; }
        kinds.push(name);
        if name.len() < part.len() { break; }
    }
    let code = ["HRESULT(", "code: "].iter().find_map(|before| {
        let rest = text.split_once(before)?.1;
        let n = &rest[..rest.find(|c: char| !c.is_ascii_hexdigit() && c != 'x').unwrap_or(rest.len())];
        (!n.is_empty()).then_some(n)
    });
    kinds.join("/") + &code.map_or(String::new(), |c| format!(" {c}"))
}

/// 不分大小寫的取代
fn replace(text: &str, from: &str, to: &str) -> String {
    let same = |a: char, b: char| a == b || a.to_lowercase().eq(b.to_lowercase());
    let (src, from): (Vec<char>, Vec<char>) = (text.chars().collect(), from.chars().collect());
    let (mut out, mut i) = (String::with_capacity(text.len()), 0);
    while i < src.len() {
        if src.len() - i >= from.len() && src[i..].iter().zip(&from).all(|(a, b)| same(*a, *b)) { out.push_str(to); i += from.len(); }
        else { out.push(src[i]); i += 1; }
    }
    out
}

/// 專案只留短雜湊，看得出是不是同一個，看不出是哪一個
pub fn short_hash(id: &str) -> String { Sha256::digest(id).iter().take(4).map(|b| format!("{b:02x}")).collect() }

fn time() -> String {
    let mut s = crate::api::stamp(crate::api::now_ms()).into_bytes();
    (s[13], s[16], s[19]) = (b':', b':', b'.');
    String::from_utf8(s).unwrap_or_default()
}
