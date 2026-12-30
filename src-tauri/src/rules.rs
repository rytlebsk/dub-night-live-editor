//! src/core/core.js 裡伺服器用到的兩個規則：overlay 與 structureErrors。改 core.js 時這裡要一起改。
use crate::json;
use serde_json::{json, Map, Value};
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

/// 結構錯誤：存下去遊戲可能會打不開，所以拒絕。每一項是代碼，加上用來辨認的角色 id 或台詞開頭。
pub fn structure_errors(p: &Value) -> Vec<Value> {
    if !p.is_object() && !p.is_array() { return vec![json!({ "code": "not-object" })]; }
    let list = |key: &str| p.get(key).and_then(Value::as_array);
    let mut errors = vec![];
    let only = |code: &str| json!({ "code": code });
    if !p.get("title").is_some_and(Value::is_string) { errors.push(only("no-title")); }
    let characters = list("characters").filter(|c| !c.is_empty());
    if characters.is_none() { errors.push(only("no-characters")); }
    let lines = list("lines");
    if lines.is_none() { errors.push(only("no-lines")); }
    let (Some(characters), Some(lines), true) = (characters, lines, errors.is_empty()) else { return errors };

    // 用 JSON 寫法當鍵，數字 5 和字串 "5" 才不會混在一起
    let mut known = HashSet::new();
    for c in characters {
        let id = c.get("id");
        if !is_id(&text_of(id), 32) { errors.push(only("character-id")); }
        else if !known.insert(id.map(json::compact)) { errors.push(json!({ "code": "character-id-twice", "id": text_of(id) })); }
        if !c.get("name").is_some_and(Value::is_string) { errors.push(only("character-name")); }
        let color = text_of(c.get("color"));
        if !color.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit())) {
            errors.push(only("character-color"));
        }
        if let Some(portrait) = c.get("portrait") {
            let ok = text_of(Some(portrait)).strip_prefix("portraits/")
                .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| is_word(b) || b == b'.'));
            if !ok { errors.push(only("character-portrait")); }
        }
    }

    let mut ids = HashSet::new();
    let whole = |v: Option<&Value>| v.and_then(Value::as_f64).filter(|n| n.fract() == 0.0);
    for l in lines {
        let head: Vec<u16> = text_of(l.get("text")).encode_utf16().take(12).collect();
        let at = |code: &str| json!({ "code": code, "text": String::from_utf16_lossy(&head) });
        let Some(id) = l.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) else {
            errors.push(at("line-id"));
            continue;
        };
        if !ids.insert(id) { errors.push(at("line-id-twice")); }
        if !l.get("text").is_some_and(Value::is_string) { errors.push(at("line-text")); }
        let timed = matches!((whole(l.get("start_ms")), whole(l.get("end_ms"))), (Some(s), Some(e)) if s >= 0.0 && e > s);
        if !timed { errors.push(at("line-time")); }
        let who = l.get("character");
        if who.is_none() || !known.contains(&who.map(json::compact)) { errors.push(at("line-character")); }
    }
    errors
}
