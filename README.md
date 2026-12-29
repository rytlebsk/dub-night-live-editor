# Dub Night Live 編輯器

給 Steam 遊戲 [Dub Night Live](https://store.steampowered.com/app/5099290/) 用的專案編輯器。它直接讀寫遊戲存在電腦上的專案，讓你在時間軸上配置角色和台詞，不必在遊戲裡一句一句調。

介紹網頁：<https://dnl.rytlebsk.dev>

這是玩家自製的非官方工具，與遊戲開發者無關。

*An unofficial Windows editor for Dub Night Live projects. The interface is in Traditional Chinese.*

## 下載

1. 到 [Releases](../../releases/latest) 下載最新的 `dub-night-live-editor-…-win-x64.zip`。
2. 解壓縮整個資料夾。
3. 雙擊 `Dub Night Live 編輯器.exe`。

需要 Windows 10 或 11（64 位元）。不用安裝其他東西，視窗使用系統的 WebView2，Windows 11 內建，Windows 10 通常也有。

從舊版更新時，把新的 exe 放進原本的資料夾，之前的備份就會繼續沿用。

程式沒有數位簽章，第一次開啟時 Windows 可能會跳出安全警告。不放心的話，可以照下面的方式自己從原始碼執行。

## 使用步驟

1. 在遊戲的製作頁面（MAKE）新增專案，拖進影片並裁切。編輯器不能建立新專案。
2. 在「分離音訊」按「自動分離」，等人聲和伴奏分開，然後離開這個專案。
3. 打開編輯器，選剛才的專案，排好角色和台詞後存檔。
4. 回遊戲重新打開專案，試玩、匯出、發布。

不用綁定資料夾，編輯器會自動讀 `%APPDATA%\dub-night-live\editor-projects`。如果你在遊戲設定裡把片段資料夾搬到別處，目前要先改回預設。

## 功能

- 多角色時間軸：拖曳、滾輪縮放、切開、合併、吸附，對照人聲波形
- 選取多句一起移動、改長度、換角色
- 用 0.75× 或 0.5× 慢慢聽，聲調不變
- 自動存檔，可以在「設定」選間隔或關閉
- 快捷鍵都可以自己改
- 面板可以調整大小、移動、隱藏，下次開啟會沿用
- 合唱：一鍵把同一句複製給下一個角色或多個角色，也能整組在角色間移動
- 匯入、匯出 SRT 字幕
- 匯入、匯出和遊戲相同格式的翻譯 CSV，合唱只要填一次
- 編輯角色、頭像、標籤和專案資訊
- 檢查重疊、過長、空白等發布前的問題

## 快捷鍵

| 按鍵 | 作用 |
|---|---|
| 空白鍵 | 播放或暫停 |
| `N` | 新增台詞，新增後要不要直接輸入文字可以在「設定」選 |
| `S` | 在播放點切開 |
| `M` | 合併選取的台詞，每個角色各合成一句 |
| `[` `]` | 把開頭或結尾對齊播放點 |
| `,` `.` | 結尾提早或延後 10 毫秒，加 `Shift` 調整開頭 |
| `Ctrl+D` | 把同一句複製給下一個角色 |
| `Ctrl+↑` `Ctrl+↓` | 把台詞移到上一個或下一個角色 |
| `Ctrl+S` | 存檔 |
| `Ctrl+,` | 開啟設定 |
| 點波形 | 移動播放點 |
| `Alt`+點台詞 | 選取並跳到台詞開頭；直接點只會選取 |
| 滾輪 | 縮放時間軸，加 `Shift` 左右捲動，在角色名稱上是上下捲動 |
| 拖面板標題或面板之間的線 | 移動面板或調整大小，在「版面」恢復預設 |

這些是預設值。完整清單在右上角的「設定」→「快捷鍵」，也在那裡修改。

## 你的專案安全嗎

- 每次手動存檔前，舊版本會先備份到 exe 旁邊的 `backups`，每個專案最多留 100 份，可以在編輯器裡還原。
- 自動存檔預設每 3 分鐘一次。連續自動存檔時約 10 分鐘才備份一份，舊備份不會很快被擠掉；你手動存的和遊戲改過的版本，被覆蓋前一定會先備份。
- 遊戲開著時，自動存檔會暫停，手動存檔會先警告，避免兩邊互相覆蓋。
- 只在自己的電腦上執行，不會上傳任何資料。

遊戲改版後專案格式可能會變。更新遊戲後，建議先用不重要的專案試一次。

## 計畫

還沒做，先記在這裡：

- 多語言翻譯編輯介面。目前只能匯入、匯出 CSV，或在遊戲的 LANGUAGES 裡編輯。
- 發音編輯介面。目前要在遊戲的 WRITE PRONUNCIATION 裡寫。
- 自動找到搬到別處的片段資料夾，或讓人自己選。

## 從原始碼執行

單一應用，外殼是 [Tauri](https://tauri.app/)（Rust），畫面是 Vue 3。畫面和程式內部直接溝通，不開任何連接埠。

需要 [Node.js](https://nodejs.org/) 24 和 [Rust](https://rustup.rs/)（MSVC）。

```
npm install
npm run build         # 產生 src-tauri/target/release 裡的 exe（只支援 Windows）
npm run release       # 再壓成 dist 裡的 zip
npm test              # 規則和後端的測試
npm run test:ui       # 用 headless Edge 操作畫面，分成 4 份同時跑
npm run test:app      # 實際操作 exe，需要 Python 的 websockets、psutil，以及 ffmpeg
```

`test:ui` 和 `test:app` 不要同時跑。後者會開一個假的遊戲程序，前者的自動存檔測試會因此被跳過。

只改畫面時，先執行 `npm run backend`，再執行 `npm run dev`，用瀏覽器開 <http://127.0.0.1:5321>。這裡用的是假專案，不會動到真的。

| 位置 | 內容 |
|---|---|
| `src/` | 畫面。`src/core/core.js` 是台詞和專案的規則 |
| `src-tauri/src/` | 外殼和讀寫專案的後端 |
| `dev/server.js` | 只給開發和測試用的後端，行為和 Rust 版相同 |

`src-tauri/src/rules.rs` 和 `core.js` 的 `overlay`、`structureErrors` 是同一套規則，要一起改。

## 授權

[MIT](LICENSE)
