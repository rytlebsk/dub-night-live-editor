# Dub Night Live 編輯器

給 Steam 遊戲 [Dub Night Live](https://store.steampowered.com/app/5099290/) 用的專案編輯器。它直接讀寫遊戲存在電腦上的專案，讓你在時間軸上配置角色和台詞，不必在遊戲裡一句一句調。

介紹網頁：<https://dnl.rytlebsk.dev>

這是玩家自製的非官方工具，與遊戲開發者無關。

*An unofficial Windows editor for Dub Night Live projects. The interface is in Traditional Chinese.*

## 下載

1. 到 [Releases](../../releases/latest) 下載 `dub-night-live-editor-1.0.0-win-x64.zip`。
2. 解壓縮整個資料夾。
3. 雙擊 `Dub Night Live 編輯器.exe`。

需要 Windows 10 或 11（64 位元）。不用安裝其他東西，視窗使用系統內建的 Edge，沒有的話用 Chrome。

程式沒有數位簽章，第一次開啟時 Windows 可能會跳出安全警告。不放心的話，可以照下面的方式自己從原始碼執行。

## 使用步驟

1. 在遊戲的製作頁面（MAKE）新增專案，拖進影片並裁切。編輯器不能建立新專案。
2. 在「分離音訊」按「自動分離」，等人聲和伴奏分開，然後離開這個專案。
3. 打開編輯器，選剛才的專案，排好角色和台詞後存檔。
4. 回遊戲重新打開專案，試玩、匯出、發布。

不用綁定資料夾，編輯器會自動讀 `%APPDATA%\dub-night-live\editor-projects`。如果你在遊戲設定裡把片段資料夾搬到別處，目前要先改回預設。

## 功能

- 多角色時間軸：拖曳、縮放、切開、合併、吸附，對照人聲波形
- 合唱：一鍵把同一句複製給下一個角色或多個角色，也能整組在角色間移動
- 匯入、匯出 SRT 字幕
- 匯入、匯出和遊戲相同格式的翻譯 CSV，合唱只要填一次
- 編輯角色、頭像、標籤和專案資訊
- 檢查重疊、過長、空白等發布前的問題

## 快捷鍵

| 按鍵 | 作用 |
|---|---|
| 空白鍵 | 播放或暫停 |
| `N` | 新增台詞 |
| `S` | 在播放點切開 |
| `M` | 合併選取的台詞，每個角色各合成一句 |
| `[` `]` | 把開頭或結尾對齊播放點 |
| `Ctrl+D` | 把同一句複製給下一個角色 |
| `Ctrl+↑` `Ctrl+↓` | 把台詞移到上一個或下一個角色 |
| `Ctrl+S` | 存檔 |

完整清單在編輯器右上角的「快捷鍵」。

## 你的專案安全嗎

- 每次存檔前，舊版本會先備份到程式資料夾裡的 `backups`，每個專案最多留 100 份，可以在編輯器裡還原。
- 遊戲開著時，存檔會先警告，避免兩邊互相覆蓋。
- 只在自己的電腦上執行，不會上傳任何資料。

遊戲改版後專案格式可能會變。更新遊戲後，建議先用不重要的專案試一次。

## 計畫

還沒做，先記在這裡：

- 多語言翻譯編輯介面。目前只能匯入、匯出 CSV，或在遊戲的 LANGUAGES 裡編輯。
- 發音編輯介面。目前要在遊戲的 WRITE PRONUNCIATION 裡寫。
- 自動找到搬到別處的片段資料夾，或讓人自己選。

## 從原始碼執行

需要 [Node.js](https://nodejs.org/) 24。沒有任何套件相依。

```
node server.js        # 用瀏覽器開啟
node --test           # 測試
npm run build         # 產生 dist 裡的獨立應用（只支援 Windows）
npm run release       # 再壓成 zip
```

## 授權

[MIT](LICENSE)。下載檔內附 Node.js，它的授權條款在 `app/node-LICENSE.txt`。
