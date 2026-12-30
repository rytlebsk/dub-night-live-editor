//! 外殼自己跳出的 Windows 對話框用的文字。畫面上的文字不在這裡，在 src/i18n。
//! 只有畫面打不開或正要關閉時才會用到，所以只有這幾句。

pub struct Text {
    pub app: &'static str,
    /// 有修改還沒存檔時按了關閉
    pub unsaved: &'static str,
    /// 按了關閉，但畫面卡住、問不到有沒有修改
    pub frozen: &'static str,
    /// 完全開不起來。{reason} 會換成 Windows 給的錯誤說明
    pub cannot_start: &'static str,
}

pub static ZH_TW: Text = Text {
    app: "Dub Night Live 編輯器",
    unsaved: "有還沒存的修改，關閉後會消失。\n\n要關閉嗎？",
    frozen: "畫面沒有回應，還沒存的修改會消失。\n\n要關閉嗎？",
    cannot_start: "無法啟動。\n\n{reason}\n\n如果是第一次使用，請確認已安裝 Microsoft Edge WebView2 Runtime。",
};

pub fn text() -> &'static Text { &ZH_TW }
