//! src/core/core.js 裡伺服器用到的兩個規則：overlay 與 structureErrors。改 core.js 時這裡要一起改。
use crate::json;
use serde_json::{Map, Value};
use std::collections::HashSet;

/// 編輯器可以改的欄位，其他一律以硬碟上的為準。
pub const EDITABLE: [&str; 13] = [
    "title", "language", "languagePicked", "ageRating", "description", "credits", "thumbnailMs",
    "characters", "lines", "tags", "customTags", "roomFollow", "translations",
];

pub fn overlay(disk: &Map<String, Value>, edited: &Value) -> Map<String, Value> {
    let mut out = disk.clone();
    for key in EDITABLE {
        match edited.get(key) {
            None => { out.shift_remove(key); }
            Some(v) => { out.insert(key.into(), v.clone()); }
        }
    }
    out
}

/// 英數、底線、連字號，1 到 max 個字（`/^[\w-]{1,max}$/`）
pub fn is_id(s: &str, max: usize) -> bool {
    (1..=max).contains(&s.len()) && s.bytes().all(is_word)
}
pub fn is_word(b: u8) -> bool { b.is_ascii_alphanumeric() || b == b'_' || b == b'-' }

// JavaScript 的 regex.test(v ?? '') 會先把值轉成字串
fn text_of(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(v) => json::compact(v),
    }
}

/// 結構錯誤：存下去遊戲可能會打不開，所以拒絕。
pub fn structure_errors(p: &Value) -> Vec<String> {
    if !p.is_object() && !p.is_array() { return vec!["專案不是物件".into()]; }
    let list = |key: &str| p.get(key).and_then(Value::as_array);
    let mut errors: Vec<String> = vec![];
    if !p.get("title").is_some_and(Value::is_string) { errors.push("缺少標題".into()); }
    let characters = list("characters").filter(|c| !c.is_empty());
    if characters.is_none() { errors.push("至少要有一個角色".into()); }
    let lines = list("lines");
    if lines.is_none() { errors.push("缺少台詞清單".into()); }
    let (Some(characters), Some(lines), true) = (characters, lines, errors.is_empty()) else { return errors };

    // 用 JSON 寫法當鍵，數字 5 和字串 "5" 才不會混在一起
    let mut known = HashSet::new();
    for c in characters {
        let id = c.get("id");
        if !is_id(&text_of(id), 32) { errors.push("角色 id 格式不對".into()); }
        else if !known.insert(id.map(json::compact)) { errors.push(format!("角色 id 重複：{}", text_of(id))); }
        if !c.get("name").is_some_and(Value::is_string) { errors.push("角色缺少名稱".into()); }
        let color = text_of(c.get("color"));
        if !color.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit())) {
            errors.push("角色顏色格式不對".into());
        }
        if let Some(portrait) = c.get("portrait") {
            let ok = text_of(Some(portrait)).strip_prefix("portraits/")
                .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| is_word(b) || b == b'.'));
            if !ok { errors.push("角色頭像路徑不對".into()); }
        }
    }

    let mut ids = HashSet::new();
    let whole = |v: Option<&Value>| v.and_then(Value::as_f64).filter(|n| n.fract() == 0.0);
    for l in lines {
        let head: Vec<u16> = text_of(l.get("text")).encode_utf16().take(12).collect();
        let at = format!("台詞「{}」", String::from_utf16_lossy(&head));
        let Some(id) = l.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) else {
            errors.push(format!("{at}缺少 id"));
            continue;
        };
        if !ids.insert(id) { errors.push(format!("{at}的 id 重複")); }
        if !l.get("text").is_some_and(Value::is_string) { errors.push(format!("{at}缺少文字")); }
        let timed = matches!((whole(l.get("start_ms")), whole(l.get("end_ms"))), (Some(s), Some(e)) if s >= 0.0 && e > s);
        if !timed { errors.push(format!("{at}時間不正確")); }
        let who = l.get("character");
        if who.is_none() || !known.contains(&who.map(json::compact)) { errors.push(format!("{at}的角色不存在")); }
    }
    errors
}
