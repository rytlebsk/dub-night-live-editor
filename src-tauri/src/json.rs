//! 讀寫 JSON，輸出和 JavaScript 的 JSON.parse + JSON.stringify 逐位元組相同。
//! serde_json 負責解析；數字、鍵的順序、落單的代理對（表情符號被切一半）在這裡補齊。
use serde_json::{Map, Value};

// Rust 字串放不下落單的代理對，先換成「U+FDD0 + 四位十六進位 + U+FDD1」，寫出時再換回 \udXXX。
const OPEN: char = '\u{fdd0}';
const CLOSE: char = '\u{fdd1}';

pub fn parse(text: &str) -> Result<Value, serde_json::Error> {
    serde_json::from_str(&hide_lone_surrogates(text))
}

fn hide_lone_surrogates(text: &str) -> String {
    let bytes = text.as_bytes();
    let unit = |at: usize| -> Option<u16> {
        if bytes.get(at) != Some(&b'\\') || bytes.get(at + 1) != Some(&b'u') { return None; }
        let hex = bytes.get(at + 2..at + 6)?;
        if !hex.iter().all(u8::is_ascii_hexdigit) { return None; }
        u16::from_str_radix(std::str::from_utf8(hex).ok()?, 16).ok()
    };
    let (mut out, mut from, mut i) = (String::new(), 0, 0);
    while i < bytes.len() {
        if bytes[i] != b'\\' { i += 1; continue; }
        match unit(i) {
            Some(0xD800..=0xDBFF) if matches!(unit(i + 6), Some(0xDC00..=0xDFFF)) => i += 12,
            Some(u @ 0xD800..=0xDFFF) => {
                out.push_str(&text[from..i]);
                out.push_str(&format!("{OPEN}{u:04x}{CLOSE}"));
                i += 6;
                from = i;
            }
            _ => i += 2, // 其他跳脫字元，連同後面那個字一起略過
        }
    }
    out.push_str(&text[from..]);
    out
}

pub fn number(n: &serde_json::Number) -> String {
    let v = n.as_f64().unwrap_or(f64::NAN);
    if v.is_finite() { ryu_js::Buffer::new().format_finite(v).to_owned() } else { "null".into() }
}

/// `JSON.stringify(value)`
pub fn compact(value: &Value) -> String { write(value, None) }
/// `JSON.stringify(value, null, 2)`
pub fn pretty(value: &Value) -> String { write(value, Some(0)) }

fn write(value: &Value, depth: Option<usize>) -> String {
    let mut out = String::new();
    put(&mut out, value, depth);
    out
}

fn put(out: &mut String, value: &Value, depth: Option<usize>) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number(n)),
        Value::String(s) => put_string(out, s),
        Value::Array(items) => group(out, ['[', ']'], depth, items, |out, v, d| put(out, v, d)),
        Value::Object(map) => group(out, ['{', '}'], depth, &js_order(map), |out, (k, v), d| {
            put_string(out, k);
            out.push_str(if d.is_some() { ": " } else { ":" });
            put(out, v, d);
        }),
    }
}

fn group<T>(out: &mut String, ends: [char; 2], depth: Option<usize>, items: &[T], each: impl Fn(&mut String, &T, Option<usize>)) {
    let inner = depth.map(|d| d + 1);
    let newline = |out: &mut String, d: Option<usize>| if let Some(d) = d { out.push('\n'); out.push_str(&"  ".repeat(d)); };
    out.push(ends[0]);
    for (i, item) in items.iter().enumerate() {
        if i > 0 { out.push(','); }
        newline(out, inner);
        each(out, item, inner);
    }
    if !items.is_empty() { newline(out, depth); }
    out.push(ends[1]);
}

// JavaScript 物件會把「0」「12」這種整數鍵由小到大排在最前面，其餘照加入順序。
fn js_order(map: &Map<String, Value>) -> Vec<(&String, &Value)> {
    let index = |k: &str| k.parse::<u32>().ok().filter(|n| *n != u32::MAX && n.to_string() == k);
    let mut all: Vec<_> = map.iter().collect();
    all.sort_by_key(|(k, _)| index(k).map_or((1, 0), |n| (0, n)));
    all
}

fn put_string(out: &mut String, s: &str) {
    let quoted = Value::from(s).to_string();
    let mut rest = quoted.as_str();
    while let Some(at) = rest.find(OPEN) {
        let after = &rest[at + OPEN.len_utf8()..];
        out.push_str(&rest[..at]);
        match after.split_once(CLOSE) {
            Some((hex, tail)) if hex.len() == 4 && hex.bytes().all(|b| b.is_ascii_hexdigit()) => {
                out.push_str("\\u");
                out.push_str(hex);
                rest = tail;
            }
            _ => { out.push(OPEN); rest = after; }
        }
    }
    out.push_str(rest);
}
