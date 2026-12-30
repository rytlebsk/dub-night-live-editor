//! 外殼自己跳出的 Windows 對話框用的文字。畫面上的文字不在這裡，在 src/i18n。
//! 只有畫面打不開或正要關閉時才會用到，所以只有這幾句。
use windows_sys::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};

pub struct Text {
    pub app: &'static str,
    /// 有修改還沒存檔時按了關閉
    pub unsaved: &'static str,
    /// 按了關閉，但畫面卡住、問不到有沒有修改
    pub frozen: &'static str,
    /// 完全開不起來。{reason} 會換成 Windows 給的錯誤說明
    pub cannot_start: &'static str,
}

const ZH_TW: Text = Text {
    app: "Dub Night Live 編輯器",
    unsaved: "有還沒存的修改，關閉後會消失。\n\n要關閉嗎？",
    frozen: "畫面沒有回應，還沒存的修改會消失。\n\n要關閉嗎？",
    cannot_start: "無法啟動。\n\n{reason}\n\n如果是第一次使用，請確認已安裝 Microsoft Edge WebView2 Runtime。",
};
const EN: Text = Text {
    app: "Dub Night Live Editor",
    unsaved: "You have unsaved changes. They will be lost if you close.\n\nClose anyway?",
    frozen: "The window isn't responding. Unsaved changes will be lost.\n\nClose anyway?",
    cannot_start: "Can't start.\n\n{reason}\n\nIf this is your first time using the editor, make sure Microsoft Edge WebView2 Runtime is installed.",
};
const JA: Text = Text {
    app: "Dub Night Live Editor",
    unsaved: "未保存の変更があります。閉じると失われます。\n\n閉じますか？",
    frozen: "画面が応答していません。未保存の変更は失われます。\n\n閉じますか？",
    cannot_start: "起動できません。\n\n{reason}\n\n初めて使う場合は、Microsoft Edge WebView2 Runtime がインストールされているか確認してください。",
};
const KO: Text = Text {
    app: "Dub Night Live Editor",
    unsaved: "저장하지 않은 변경 내용이 있습니다. 닫으면 사라집니다.\n\n닫을까요?",
    frozen: "화면이 응답하지 않습니다. 저장하지 않은 변경 내용은 사라집니다.\n\n닫을까요?",
    cannot_start: "시작할 수 없습니다.\n\n{reason}\n\n처음 사용하는 경우 Microsoft Edge WebView2 Runtime이 설치되어 있는지 확인하세요.",
};
const ZH_CN: Text = Text {
    app: "Dub Night Live Editor",
    unsaved: "有修改还没保存，关闭后会消失。\n\n要关闭吗？",
    frozen: "画面没有响应，还没保存的修改会消失。\n\n要关闭吗？",
    cannot_start: "无法启动。\n\n{reason}\n\n如果是第一次使用，请确认已安装 Microsoft Edge WebView2 Runtime。",
};
/// 加一種語言就加一項，代碼和 src/i18n 的檔名相同
static TEXTS: &[(&str, Text)] = &[("zh-TW", ZH_TW), ("en", EN), ("ja", JA), ("ko", KO), ("zh-CN", ZH_CN)];

/// 這種語言的文字。沒有就用英文，英文也沒有就用繁體中文
pub fn text(language: &str) -> &'static Text {
    let codes: Vec<&str> = TEXTS.iter().map(|t| t.0).collect();
    let code = closest(language, &codes);
    &TEXTS.iter().find(|t| t.0 == code).unwrap_or(&TEXTS[0]).1
}
/// 畫面打不開或沒有回應時，用 Windows 的顯示語言
pub fn system() -> &'static Text { text(&windows_language()) }

/// 和 src/i18n/index.ts 的 closest 相同，改的時候要一起改
fn closest<'a>(wanted: &str, codes: &[&'a str]) -> &'a str {
    let want = wanted.to_ascii_lowercase();
    let same = |code: &str| codes.iter().copied().find(|c| c.eq_ignore_ascii_case(code));
    let mut parts = want.split('-');
    let base = parts.next().unwrap_or("");
    let near = if base != "zh" { same(base) } else if parts.any(|p| matches!(p, "hant" | "tw" | "hk" | "mo")) { same("zh-TW") } else { same("zh-CN") };
    same(&want).or(near).or_else(|| same("en")).unwrap_or("zh-TW")
}

fn windows_language() -> String {
    let (mut count, mut names, mut len) = (0, [0u16; 512], 512);
    let found = unsafe { GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, names.as_mut_ptr(), &mut len) };
    if found == 0 { return String::new(); }
    String::from_utf16_lossy(names.split(|c| *c == 0).next().unwrap_or(&[])) // 依喜好排列，只看第一個
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 選最接近的語言() {
        let all = ["zh-TW", "en", "zh-CN", "ja"];
        for (wanted, code) in [("zh-Hant-TW", "zh-TW"), ("zh-HK", "zh-TW"), ("zh-Hans-CN", "zh-CN"), ("zh", "zh-CN"), ("ja-JP", "ja"), ("EN-gb", "en"), ("fr-FR", "en"), ("", "en")] {
            assert_eq!(closest(wanted, &all), code, "{wanted}");
        }
        assert_eq!(closest("fr", &["zh-TW"]), "zh-TW");
        assert!(!windows_language().is_empty());
    }
}
