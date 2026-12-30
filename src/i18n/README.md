# 給翻譯的人

一種語言一個檔案，檔名是語言代碼，例如 `zh-TW.json`。用記事本就能改，一行是一句。

```json
"cast.selectLines": "選取這個角色的所有台詞",
"notices.replaced": "改了 {count} 句",
```

- 只改冒號右邊引號裡的文字。左邊是項目名稱，不要改。點前面的部分是它用在哪個畫面，見下面的表。
- `{count}`、`{name}` 這種大括號是程式會填進去的內容，要原樣保留，可以換位置。
- 文字裡要用 `"` 時寫成 `\"`，換行寫成 `\n`。每行結尾有逗號，最後一行沒有。
- 還沒翻的可以整行拿掉，畫面會顯示英文。
- 內容一律當成純文字，寫 HTML 不會有作用。
- `language.name` 是這種語言自己的名稱，會出現在語言選單。

## 數量

有些語言會因為數量換寫法。在項目名稱後面加上 `_one`、`_other` 等，一種寫法一行，程式會看 `{count}` 的數字選：

```json
"cast.lineCount_one": "{count} line",
"cast.lineCount_other": "{count} lines",
```

| 語言 | 需要的寫法 |
| --- | --- |
| 中文、日文、韓文 | 不用分，照一般的寫一行 |
| 英文、德文 | `_one`、`_other` |
| 西班牙文 | `_one`、`_many`（一百萬以上，可以和 `_other` 一樣）、`_other` |
| 俄文 | `_one`（1、21、31…）、`_few`（2–4、22–24…）、`_many`（0、5–20…）、`_other`（小數） |

## 項目用在哪裡

| 開頭 | 畫面 |
| --- | --- |
| `common` | 到處都會用到 |
| `window` | 視窗右上角的按鈕 |
| `shelf` | 專案清單，也就是剛打開時的畫面 |
| `header`、`saveStatus` | 編輯畫面最上面一列，標題旁邊的存檔狀態 |
| `panels` | 四個面板的名稱，拖曳面板時的提示 |
| `stage` | 影片面板 |
| `timeline` | 時間軸面板 |
| `tabs` | 清單面板的分頁 |
| `lines`、`translations`、`cast`、`info`、`check` | 「台詞」「翻譯」「角色」「專案資訊」「檢查」分頁 |
| `inspector`、`time`、`shift`、`effects` | 檢視欄：修改選取的台詞、一句的時間、好幾句一起調時間、聲音效果 |
| `notices` | 做完一件事後，畫面下方短暫出現的提示 |
| `chorusDialog`、`replaceDialog`、`cuesDialog`、`csv` | 複製給角色、取代文字、匯入字幕、CSV 的視窗 |
| `saving`、`backups` | 存檔遇到問題、離開前詢問、備份 |
| `settings`、`support`、`keys`、`commands` | 設定的「一般」「問題回報」「快捷鍵」，以及快捷鍵的指令名稱 |
| `update` | 更新編輯器 |
| `errors`、`invalid`、`updateErrors` | 出錯的原因，點後面是錯誤代碼 |
| `tags`、`languages` | 專案分類、語言名稱，照遊戲裡的說法 |

## 需要說明的項目

- 名稱結尾是 `Label` 的，以及 `time.*.input`、`time.*.earlier`、`shift.*.input` 這類，是給螢幕閱讀器唸的完整說法，畫面上看不到。
- `common.untitledWindow`、`common.windowTitle`：工作列上的視窗標題。前者用在專案沒有標題時，後者用在沒開專案時。
- `common.listSeparator`：列出好幾個角色名稱或按鍵時，中間的符號。英文通常是逗號加空格。
- `shelf.summary`：`{length}` 是片長，例如 0:40。`{count}` 是台詞數量。
- `stage.preparing`：變速播放前要先準備聲音，這時顯示在播放按鈕上。
- `stage.people`：影片上的字幕，很多角色一起說時只寫幾個人。
- `timeline.snap`：拖曳時自動對齊附近的時間點。
- `panels.dropWhole.*`、`panels.dropBeside.*`：拖曳面板時，說明放開後會放到哪裡。
- `tabs.checkCount`：`{count}` 是要修正的項目數。
- `translations.all`、`missing`、`changed`、`tooLong`：篩選按鈕，後面是句數。
- `cast.newName`：新角色一開始的名稱，會存進專案。
- `check.blocked`、`check.clear`：檢查清單下面的說明，只會出現其中一句，後面都接 `check.note`。
- `inspector.chorusTogether`：合唱時，改這一格會一起改到幾句。
- `effects.left`、`effects.right`：「左右位置」的數值，例如「左40」。格子很窄，盡量短。
- `csv.groupedFile`：選「合唱一列」時，匯出檔名的結尾。要保留 `.csv`，不能用 `\ / : * ? " < > |`。
- `csv.changedLines`、`changedTranslations`、`skippedRows`：匯入後有的才會出現，用 `csv.separator` 隔開，放進 `csv.done` 的 `{changes}`。
- `files.untitled`：專案沒有標題時，匯出檔案的名稱。
- `backups.lineCount`、`backups.characterCount`：接在一起顯示，用 `backups.separator` 隔開。
- `support.system`：也會填進 GitHub 的回報頁。
- `keys.mouse.*`、`keys.translating.*`：`.key` 是按鍵或滑鼠動作，`.text` 是效果。
- `settings.language`：後面保留英文的 Language，選錯語言的人才找得回來。英文只要寫 Language。
- `settings.aiTranslated`：介面不是繁體中文時，顯示在語言選單下面，旁邊是「問題回報」的按鈕。
- `errors.*`：常常接在別的句子後面，例如「自動存檔失敗：磁碟空間不夠」，所以句尾不加句號。
- `errors.unknown`、`update.rolledBackText`：裡面提到「設定」和「問題回報」，要和 `common.settings`、`settings.support` 的譯文一樣，使用者才找得到。別的句子用引號提到按鈕或分頁時也是。
- `errors.server`：`{detail}` 是 Windows 的錯誤編號。
- `invalid.*`：專案內容有問題，存下去遊戲會打不開，所以沒有存。`{text}` 是那句台詞的開頭。
