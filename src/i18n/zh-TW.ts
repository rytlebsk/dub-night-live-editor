// 繁體中文。所有語言都以這個檔案的項目為準。
//
// 怎麼翻譯：
// - 只改引號裡的文字。冒號左邊的名稱是給程式用的，不要改。
// - {count}、{name} 這種大括號是程式會填進去的內容，要原樣保留，可以換位置。
// - 數量會影響單字的語言（例如英文），把一句寫成兩種：
//     lineCount: { one: '{count} line', other: '{count} lines' },
//   程式會看 {count} 的數字選一種。中文只要寫一句。
// - // 後面是說明，不會顯示在畫面上。
export default {
  /* ========== 到處都會用到 ========== */
  common: {
    appName: 'Dub Night Live 編輯器', // 專案清單上方的標題
    windowTitle: 'Dub Night Live 專案編輯器', // 沒開專案時的視窗標題（工作列上看得到）
    untitledWindow: '專案', // 專案沒有標題時的視窗標題
    cancel: '取消',
    close: '關閉',
    settings: '設定', // 右上角的按鈕，也是設定視窗的標題
    save: '存檔',
    noTitle: '（沒有標題）', // 專案沒有標題時顯示
    noText: '（沒有文字）', // 台詞沒有文字時顯示
    listSeparator: '、', // 列出好幾個名稱或按鍵時，中間的符號
  },

  /* ========== 視窗右上角的按鈕 ========== */
  window: {
    group: '視窗', // 給螢幕閱讀器：這一組按鈕的名稱
    minimize: '最小化', minimizeLabel: '最小化視窗', // Label 結尾的是給螢幕閱讀器唸的完整說法
    maximize: '最大化', maximizeLabel: '最大化視窗',
    restore: '還原', restoreLabel: '還原視窗', // 從最大化變回原本大小
    close: '關閉', closeLabel: '關閉視窗',
  },

  /* ========== 專案清單（剛打開時的畫面） ========== */
  shelf: {
    title: '專案',
    folderMissing: '找不到專案資料夾：{path}',
    gameRunning: '遊戲正在執行。在這裡存檔前，請先在遊戲裡離開同一個專案，否則修改會被遊戲蓋掉。',
    empty: '還沒有專案。請先在遊戲裡用影片建立一個，再回到這裡編輯。',
    loadFailed: '無法讀取專案',
    retry: '再試一次',
    // 每張專案卡片
    cannotOpen: '無法開啟：{reason}',
    summary: '{length}，{count} 句', // length 是片長，例如 0:40；count 是台詞數量
    summaryPublished: '{length}，{count} 句，已發布',
    editedAt: '編輯於 {date}',
  },

  /* ========== 編輯畫面最上面一列 ========== */
  header: {
    back: '← 專案', // 回到專案清單
    undo: '復原',
    redo: '重做',
    layout: '版面',
    backups: '備份',
  },
  saveStatus: { // 標題旁邊的存檔狀態
    saving: '存檔中…',
    saved: '已存檔',
    autoSaved: '已自動存檔 {time}',
    unsaved: '有修改還沒存檔',
    changedElsewhere: '專案在別處被改過，已停止自動存檔',
    gameRunning: '遊戲執行中，暫停自動存檔',
    failed: '自動存檔失敗：{reason}',
  },

  /* ========== 面板和版面 ========== */
  panels: {
    stage: '影片', side: '清單', inspector: '檢視欄', timeline: '時間軸', // 四個面板的名稱
    resetLayout: '恢復預設版面', // 「版面」選單裡
    dragPanel: '拖曳可以移動面板',
    dragBar: '拖曳調整大小，點兩下恢復預設',
    barLabel: '調整面板大小',
    // 拖曳面板時，畫面上提示放開後會放到哪裡
    dropWhole: { left: '放到整個左側', right: '放到整個右側', top: '放到整個上方', bottom: '放到整個下方' },
    dropBeside: { left: '放到{panel}的左側', right: '放到{panel}的右側', top: '放到{panel}的上方', bottom: '放到{panel}的下方' },
    dropSwap: '和{panel}對調',
  },

  /* ========== 影片面板 ========== */
  stage: {
    play: '播放', pause: '暫停', preparing: '準備中…', // 播放按鈕；變速時要先準備
    sound: '聲音',
    mixBoth: '人聲＋伴奏', mixVocals: '只有人聲', mixBacking: '只有伴奏', mixOriginal: '影片原聲',
    speed: '速度',
    loop: '循環選取的台詞',
    people: '{count} 人', // 影片上的字幕：很多角色一起說時，只寫幾個人
    speedFailed: '這個速度的聲音沒有準備好，請再按一次播放',
    audioFailed: '聲音載入失敗：{reason}',
  },

  /* ========== 時間軸面板 ========== */
  timeline: {
    add: '新增台詞',
    split: '在播放點切開',
    snap: '吸附', // 拖曳時自動對齊附近的時間點
    zoom: '縮放',
    fit: '顯示全長',
    cues: '影片字幕', // 影片附的字幕那一列
    waveform: '人聲波形',
  },

  /* ========== 清單面板的分頁 ========== */
  tabs: {
    lines: '台詞 {count}', // 後面的數字是數量
    translations: '翻譯',
    cast: '角色 {count}',
    info: '專案資訊',
    check: '檢查',
    checkCount: '檢查（{count}）', // count 是要修正的項目數
  },

  /* ---------- 「台詞」分頁 ---------- */
  lines: {
    fromCues: '從字幕建立',
    fromCuesTitle: '從影片字幕建立台詞', // 按下後視窗的標題
    importSrt: '匯入 SRT', exportSrt: '匯出 SRT',
    importCsv: '匯入 CSV', exportCsv: '匯出 CSV',
    replace: '取代文字', // 按鈕，也是視窗的標題
    textLabel: '台詞文字', // 給螢幕閱讀器
    empty: '還沒有台詞。在時間軸的角色列上點兩下就能新增。',
    emptyWithCues: '還沒有台詞。可以從影片字幕建立，再逐句修改。',
  },

  /* ---------- 「翻譯」分頁 ---------- */
  translations: {
    noLines: '還沒有台詞。先新增台詞，再來翻譯。',
    none: '還沒有翻譯。選一種語言，就能對照{language}原文一句一句填。',
    choose: '翻譯語言', // 給螢幕閱讀器：選語言的選單
    add: '新增語言…', addLabel: '新增翻譯語言',
    remove: '移除這個語言',
    // 篩選按鈕，後面是句數
    all: '全部 {count}', missing: '未翻 {count}', changed: '原文已變更 {count}', tooLong: '過長 {count}',
    remaining: '還差 {count} 句。全部翻完才會隨片段發布。',
    complete: '全部翻完了，發布時會隨片段提供。',
    noMatch: '沒有符合的台詞。',
    textLabel: '譯文', // 給螢幕閱讀器
    placeholder: '（還沒翻譯）',
    // 每一句下面的提醒
    flagChanged: '原文已變更',
    flagChangedOld: '翻譯時的原文：{text}',
    flagOver: '超過 {max} 字，遊戲發布時會截掉後面',
    flagTooLong: '太長，可能來不及唸',
    keep: '保留目前翻譯', keepHint: '譯文仍然正確，不用改',
    // 移除語言的確認視窗
    removeTitle: '移除{language}翻譯',
    removeText: '會刪掉{language}的 {count} 句譯文。之後可以復原。',
    removeTextWithKey: '會刪掉{language}的 {count} 句譯文。之後可以按 {key} 復原。',
    removeConfirm: '移除',
  },

  /* ---------- 「角色」分頁 ---------- */
  cast: {
    noPortrait: '沒有頭像',
    colorLabel: '{name}的顏色', nameLabel: '角色名稱', upLabel: '{name}往上移', downLabel: '{name}往下移', // 給螢幕閱讀器
    lineCount: '{count} 句', selectLines: '選取這個角色的所有台詞',
    grab: '從畫面擷取頭像', upload: '上傳圖片',
    remove: '刪除',
    add: '新增角色', full: '最多 {max} 個角色',
    newName: '角色 {n}', // 新角色一開始的名稱
    // 刪除角色的視窗
    removeTitle: '刪除「{name}」',
    removeText: '這個角色有 {count} 句台詞。',
    moveTo: '台詞改給',
    removeWithLines: '連台詞一起刪除', moveAndRemove: '轉移台詞並刪除角色',
    // 選頭像範圍的視窗
    cropTitle: '{name}的頭像',
    cropText: '點一下或拖曳來選擇範圍。',
    cropSize: '範圍大小',
    cropUse: '使用這個範圍',
    portraitFailed: '頭像沒有存成功：{reason}',
    videoNotReady: '影片還沒載入完成',
    badImage: '讀不了這張圖片',
  },

  /* ---------- 「專案資訊」分頁 ---------- */
  info: {
    title: '標題', description: '說明', credits: '製作者',
    language: '台詞語言',
    rating: '年齡分級', ratingNone: '還沒選', ratingAll: '全年齡',
    tags: '分類',
    customTags: '自訂標籤', customTagHint: '輸入後按 Enter', customTagsFull: '已達上限',
    removeTagLabel: '移除標籤 {tag}', // 給螢幕閱讀器
    badTag: '標籤只能用文字、數字和連字號，至少兩個字',
    sameTag: '已經有這個標籤或分類了',
    cover: '封面時間', coverGo: '跳到 {time}', coverSet: '用目前畫面當封面',
  },

  /* ---------- 「檢查」分頁 ---------- */
  check: {
    fail: '要修正', warn: '提醒',
    select: '選取', // 選取有問題的台詞
    go: '前往', // 切換到要修改的分頁
    // 清單下面的說明：先是 blocked 或 clear 其中一句，後面都接 note
    blocked: '「要修正」的項目會擋住遊戲裡的匯出或發布，但不影響在這裡存檔。',
    clear: '沒有會擋住匯出或發布的問題。',
    note: '存檔只會更新專案。要更新收藏庫或工作坊，請在遊戲裡打開這個專案再按更新。',
    // 檢查結果
    noLines: '還沒有任何台詞',
    outside: '{count} 句超出影片長度',
    blank: '{count} 句沒有文字',
    long: '{count} 句超過 {max} 字',
    tooManyLines: '台詞共 {count} 句，上限是 {max} 句',
    idle: '沒有台詞的角色：{names}（發布前要移除或分配台詞）',
    faceless: '沒有頭像的角色：{names}（發布到工作坊需要）',
    unnamed: '有角色沒有名稱',
    noTitle: '標題是空的',
    longTitle: '標題超過 {max} 字',
    longDescription: '說明超過 {max} 字',
    noRating: '還沒選年齡分級',
    noTags: '還沒選分類，別人比較難找到',
    short: '{count} 句短於 0.4 秒，可能來不及唸',
    drafts: '{count} 句還是草稿',
    clash: '{count} 句和同角色的其他台詞重疊，一個人唸不完',
    translationMissing: '{language}翻譯還差 {count} 句，全部翻完才會隨片段發布',
    translationChanged: '{language}翻譯有 {count} 句的原文已變更',
    translationTooLong: '{language}翻譯有 {count} 句太長，可能來不及唸',
  },

  /* ========== 檢視欄面板（修改選取的台詞） ========== */
  inspector: {
    label: '選取的台詞', // 給螢幕閱讀器
    none: '沒有選取台詞',
    noneText: '點清單或時間軸上的台詞來編輯。按住 Ctrl 可以多選，按住 Shift 選一整段，按住 Alt 會跳到那一句的開頭。',
    count: '{count} 句台詞',
    play: '播放', chorus: '複製給角色…', copyDown: '往下複製', duplicate: '往後再製', merge: '合併', remove: '刪除',
    character: '角色', mixedCharacters: '（多個角色）',
    text: '文字',
    translation: '{language}翻譯',
    chorusTogether: '合唱 {count} 句一起改', // 改這一格，會一起改到幾句
    length: '長度 {seconds} 秒',
    emotion: '情緒提示', emotionHint: '例如：生氣、小聲', emotionMixed: '（各句不同）',
    draft: '草稿',
    sfx: '擬音，不是對白',
    keepVocals: '合唱，保留原本的人聲', keepVocalsHint: '播放時，原本的人聲會墊在配音下面',
    fadeIn: '淡入（秒）', fadeOut: '淡出（秒）', badSeconds: '請輸入秒數，例如 0.3',
  },
  time: { // 一句台詞的開始和結束時間
    start: { label: '開始', input: '開始時間', earlier: '開始提早 10 毫秒', later: '開始延後 10 毫秒' },
    end: { label: '結束', input: '結束時間', earlier: '結束提早 10 毫秒', later: '結束延後 10 毫秒' },
    toPlayhead: '播放點', toPlayheadHint: '設成目前播放點',
    bad: '時間格式像 0:12.345',
  },
  shift: { // 選取好幾句時，一起調整時間。後三項是給螢幕閱讀器
    all: { label: '整組平移（毫秒）', input: '平移毫秒數', earlier: '提早', later: '延後' },
    start: { label: '開頭（毫秒）', input: '開頭毫秒數', earlier: '開頭提早', later: '開頭延後' },
    end: { label: '結尾（毫秒）', input: '結尾毫秒數', earlier: '結尾提早', later: '結尾延後' },
    earlier: '提早', later: '延後', // 按鈕上的字
    bad: '請輸入毫秒數',
  },
  effects: { // 聲音效果
    title: '聲音效果',
    mixed: '選取的台詞效果不同。', applyFirst: '全部套用第一句的效果',
    add: '加入效果…', addLabel: '加入效果', remove: '移除',
    note: '這裡聽不到效果，請在遊戲裡試聽。',
    center: '中', left: '左{amount}', right: '右{amount}', // 「左右位置」的數值，例如 左40
    // 效果的名稱，照遊戲裡的說法
    names: {
      reverb: '殘響', echo: '回音', muffle: '悶聲', thinout: '削薄', narrowband: '電話音', grit: '粗糙失真', robot: '機器人',
      squeeze: '壓縮', volume: '音量', pan: '左右位置', pitch: '音高', bass: '低音', treble: '高音', nasal: '鼻音',
      wobble: '抖動', double: '疊聲', lofi: '低傳真',
    },
    // 效果的調整項目
    params: {
      level: '強度', size: '空間', delay: '間隔', repeats: '重複', tone: '音色', position: '位置',
      shift: '升降', boost: '增減', depth: '深度', speed: '速度', spread: '寬度',
    },
  },

  /* ========== 做完一件事後，畫面下方短暫出現的提示 ========== */
  notices: {
    selectFirst: '請先選取台詞',
    lineLimit: '台詞上限是 {max} 句',
    deleted: '已刪除 {count} 句',
    deletedWithKey: '已刪除 {count} 句，按 {key} 復原',
    oneCharacter: '只有一個角色，請先在「角色」分頁新增',
    copyOverLimit: '會超過 {max} 句的上限，沒有複製',
    allHaveIt: '所有角色都已經有這句了',
    added: '新增了 {count} 句',
    markedChorus: '沒有新增台詞，已標成同一組合唱',
    nothingToAdd: '沒有需要新增的台詞',
    notOnLine: '播放點不在台詞上',
    tooCloseToSplit: '太靠近頭尾，切不開',
    mergeNeedsTwo: '要選取同一個角色的兩句以上才能合併',
    mergeTooLong: '合併後會超過 {max} 字，沒有合併',
    mergeTranslationTooLong: '合併後有譯文會超過 {max} 字，沒有合併',
    alreadyTop: '已經在最上面的角色', alreadyBottom: '已經在最下面的角色',
    skippedShort: '略過 {count} 句，對齊播放點後會太短',
    replaced: '改了 {count} 句', notFound: '找不到這段文字',
    noCues: '沒有讀到任何字幕',
    cuesOverLimit: '會超過 {max} 句的上限，沒有加入',
    cuesAdded: '加入了 {count} 句',
    nothingToSave: '沒有需要存的修改',
    saved: '已存檔，存檔前的版本在「備份」裡',
    restored: '已還原',
    updated: '已經更新到新版',
  },

  /* ========== 複製、取代、匯入、匯出的視窗 ========== */
  chorusDialog: { // 按「複製給角色…」
    title: '把 {count} 句複製給其他角色',
    text: '複製的台詞時間、文字和效果都一樣，已經有相同台詞的角色會略過。',
    all: '所有角色', some: '複製給勾選的角色',
  },
  replaceDialog: { // 按「取代文字」
    find: '尋找', to: '換成', all: '全部取代',
    onlySelected: '只處理選取的 {count} 句',
  },
  cuesDialog: { // 從字幕建立，或匯入 SRT
    importTitle: '匯入 {file}',
    text: '共 {count} 條字幕。新台詞會標成草稿，方便逐句確認。',
    assignTo: '分配給',
    skipEvents: '略過 {count} 條聲音標記，例如 (SINGING)',
    replace: '取代現有台詞', add: '加入',
  },
  csv: {
    exportTitle: '匯出 CSV',
    exportText: '格式和遊戲的翻譯 CSV 相同。手動填歌詞時選「合唱一列」，填一次就會套用到整組；交給遊戲讀取時選「每句一列」。',
    eachLine: '每句一列', grouped: '合唱一列',
    groupedFile: '.歌詞對照.csv', // 選「合唱一列」時，檔名的結尾
    unreadable: '讀不了這個 CSV',
    notUtf8: '檔案不是 UTF-8 編碼，日文可能已經遺失。請在 Excel 用「另存新檔」選「CSV UTF-8（逗號分隔）」，確認日文還在，再匯入一次。',
    noId: '找不到 id 欄，這不是台詞 CSV',
    noLanguage: '找不到語言欄，欄名要是語言代碼，例如 ja 或 zh-tw',
    lineTooLong: '有台詞超過 {max} 字',
    translationTooLong: '{language}有 {count} 句譯文超過 {max} 字，第一句在 {time}。請縮短後再匯入一次，這次沒有匯入任何內容',
    // 匯入後的提示。前三項有的才會出現，用 separator 隔開，放進 done
    changedLines: '台詞改了 {count} 句', changedTranslations: '{code} 翻譯 {count} 句', skippedRows: '略過 {count} 列對不上的',
    separator: '，',
    done: '{changes}。記得存檔',
    nothingNew: '檔案裡沒有新的內容',
  },
  files: { untitled: '台詞' }, // 專案沒有標題時，匯出檔案的名稱

  /* ========== 存檔、備份和離開 ========== */
  saving: {
    gameTitle: '遊戲正在執行',
    gameText: '如果遊戲裡正開著這個專案，它自動存檔時會蓋掉你在這裡的修改。建議先在遊戲裡離開這個專案，或關閉遊戲。',
    saveAnyway: '仍要存檔',
    failedTitle: '沒有存成功',
    conflictTitle: '專案在別的地方被改過了',
    conflictText: '可能是遊戲或另一個分頁存了新版本。用你的版本覆蓋時，新版本會先放進備份。',
    loadTheirs: '載入新版本，放棄我的修改', useMine: '用我的版本覆蓋',
    unsavedTitle: '有修改還沒存檔',
    beforeLeaving: '要先存檔再回到專案清單嗎？',
    beforeUpdating: '要先存檔再更新嗎？更新時編輯器會重新開啟。',
    dontSave: '不存檔',
  },
  backups: {
    title: '備份',
    none: '還沒有備份。第一次存檔時會自動建立。',
    text: '每次存檔前會自動備份，最多保留 100 份。還原時，目前存檔的版本也會先備份。',
    lineCount: '{count} 句', characterCount: '{count} 個角色', // 兩項會接在一起，用 separator 隔開
    separator: '，',
    restore: '還原',
    discardTitle: '放棄還沒存檔的修改？',
    discardText: '還原後，目前還沒存檔的修改會消失。',
    discard: '放棄並還原',
    gameText: '如果遊戲裡正開著這個專案，還原的內容可能會被蓋掉。',
    restoreAnyway: '仍要還原',
  },

  /* ========== 設定視窗 ========== */
  settings: {
    pages: '設定分頁', // 給螢幕閱讀器
    general: '一般', keys: '快捷鍵', support: '問題回報', // 三個分頁
    // 「一般」
    autosave: '自動存檔', autosaveNote: '有修改時，每隔這段時間存一次。遊戲執行中會暫停。',
    off: '關閉', minutes: '{count} 分鐘',
    typeAfterAdd: '新增台詞後直接輸入文字',
    typeAfterAddNote: '新增後，游標會跳到檢視欄的文字框。關掉的話只會選取新台詞，可以連續新增或直接播放。',
    checkUpdates: '自動檢查更新',
    checkUpdatesNote: '每天最多連到 GitHub 一次，看有沒有新版。不會送出你的專案或個人資料，也不會自己下載。',
    checkNow: '現在檢查更新', checking: '檢查中…',
    found: '有新版 {version}', viewNew: '查看新版', upToDate: '已經是最新版',
    unsupported: '這一版沒有自動更新，新版請到下載頁下載',
    openDownloads: '開啟下載頁',
  },
  support: { // 設定的「問題回報」
    reportTitle: '回報問題',
    reportText: '會用瀏覽器打開 GitHub 的新問題頁，並填好版本和系統資訊。需要 GitHub 帳號，送出前都可以修改。',
    report: '回報問題', suggest: '建議功能',
    system: 'Windows {windows}，WebView2 {webview}', // 也會填進回報頁
    version: '目前版本 {version}（{system}）',
    logTitle: '紀錄',
    logText: '紀錄只存在這台電腦，不會自動上傳。裡面有版本、開啟和存檔的結果、用過的指令和錯誤，沒有台詞、翻譯、專案和角色名稱，也沒有你的使用者名稱。回報問題時附上，會比較容易找到原因。',
    exportLog: '匯出紀錄', openFolder: '開啟紀錄資料夾', clearLog: '清除紀錄',
    exported: '匯出了。附上之前，可以先用記事本打開看看',
    noLog: '還沒有紀錄', cleared: '紀錄清除了',
    failed: '沒有成功：{reason}',
  },

  /* ---------- 設定的「快捷鍵」 ---------- */
  keys: {
    intro: '點一下按鍵欄位，再直接按下想用的按鍵。按 Esc 取消。',
    resetAll: '全部恢復預設', resetDone: '全部恢復成預設的快捷鍵了',
    waiting: '請按下按鍵…',
    none: '未設定',
    change: '點一下，再按下新的按鍵', addMore: '再加一個按鍵',
    clear: '清除', reset: '預設',
    // 給螢幕閱讀器，command 是指令名稱
    keyLabel: '{command}：{key}', addLabel: '{command}：新增按鍵', clearLabel: '{command}：清除', resetLabel: '{command}：恢復預設',
    taken: '「{key}」目前是「{command}」在用。', takeOver: '改給這個',
    unreadable: '讀不到這個鍵。請換一個，或先把輸入法切換成英文',
    notAllowed: '這個鍵不能指定，請換一個',
    space: '空白鍵', // 按鍵的名稱
    // 下半部的說明，左邊是按鍵或動作，右邊是效果
    translatingTitle: '填翻譯時',
    translating: {
      next: { key: 'Enter', text: '到下一句' },
      newLine: { key: 'Shift+Enter', text: '換行' },
      arrows: { key: '↑、↓', text: '到上一句或下一句；譯文有好幾行時，先在裡面移動' },
      leave: { key: 'Esc', text: '離開輸入框，回到一般快捷鍵' },
    },
    mouseTitle: '滑鼠',
    mouse: {
      waveform: { key: '點波形', text: '移動播放點，可以拖曳' },
      line: { key: '點台詞', text: '只選取，播放點不動' },
      altLine: { key: 'Alt+點台詞', text: '選取並跳到台詞開頭，播放中也可以' },
      lane: { key: '點角色列空白處', text: '取消選取；點兩下新增台詞' },
      drag: { key: '拖曳台詞', text: '移動、換角色；拖兩端改長度。選取多句時一起調整' },
      noSnap: { key: '拖曳時按住 Alt', text: '暫時不吸附' },
      wheel: { key: '滾輪', text: '縮放時間軸；在左側角色名稱上是上下捲動' },
      shiftWheel: { key: 'Shift+滾輪', text: '左右捲動時間軸' },
      ctrlClick: { key: 'Ctrl+點選', text: '加選或取消一句' },
      shiftClick: { key: 'Shift+點選', text: '選一整段' },
      bar: { key: '拖面板之間的線', text: '調整大小，點兩下恢復預設；線在焦點時可以用方向鍵' },
      panel: { key: '拖面板標題', text: '移到別的面板旁邊，放在中間是對調，拖到視窗邊緣會占滿那一側；按 Esc 取消' },
    },
  },
  commands: { // 快捷鍵清單上的指令名稱
    play: '播放或暫停',
    playSelection: '播放選取的台詞',
    back: '播放點往前 0.1 秒', forward: '播放點往後 0.1 秒',
    backMore: '播放點往前 1 秒', forwardMore: '播放點往後 1 秒',
    previous: '選上一句', next: '選下一句',
    selectAll: '全選台詞', deselect: '取消選取',
    add: '在播放點新增台詞',
    split: '在播放點切開台詞',
    merge: '合併選取的台詞，每個角色各合成一句',
    remove: '刪除選取的台詞',
    copyDown: '同一句往下複製給下一個角色，可以連按',
    duplicate: '同一個角色往後再製一份',
    startHere: '開頭對齊播放點', endHere: '結尾對齊播放點',
    startEarlier: '開頭提早 10 毫秒', startLater: '開頭延後 10 毫秒',
    endEarlier: '結尾提早 10 毫秒', endLater: '結尾延後 10 毫秒',
    earlier: '平移，提早 10 毫秒', later: '平移，延後 10 毫秒',
    laneUp: '移到上一個角色', laneDown: '移到下一個角色',
    cast: '指定給第 {n} 個角色',
    undo: '復原', redo: '重做', save: '存檔',
    help: '快捷鍵', settings: '設定', // 打開設定視窗的那兩頁
  },

  /* ========== 更新編輯器 ========== */
  update: {
    title: '有新版 {version}',
    text: '按「更新並重開」才會開始下載。專案、備份和設定都不會變。',
    skip: '略過這一版', later: '稍後', now: '更新並重開',
    progressTitle: '更新到 {version}',
    downloading: '下載中，{percent}%',
    installing: '正在換成新版，編輯器會自動重新開啟。',
    progressLabel: '下載進度', // 給螢幕閱讀器
    notDone: '沒有更新',
    rolledBackTitle: '已換回原本的版本',
    rolledBackText: '新版 {version} 沒有順利開啟，所以換回原本的版本。你的專案、備份和設定都沒有變。可以在「設定」的「問題回報」告訴我們。',
  },

  /* ========== 出錯時的說明，左邊是錯誤代碼 ========== */
  // 常常接在別的句子後面，例如「自動存檔失敗：磁碟空間不夠」，所以句尾不加句號
  errors: {
    unknown: '錯誤 {code}', // 沒有列在這裡的代碼
    separator: '；', // 同時有好幾個問題時，中間的符號
    disconnected: '連不上編輯器的伺服器，請確認它的視窗還開著',
    internal: '編輯器內部錯誤',
    'bad-id': '專案編號不正確',
    'not-found': '找不到這個專案',
    broken: 'project.json 不是有效的 JSON',
    incomplete: '專案內容不完整',
    changed: '這個專案在別的地方被改過了',
    'game-running': '遊戲正在執行',
    starting: '剛更新完，正在確認新版能正常使用，請稍候再試',
    'no-backup': '找不到備份',
    'broken-backup': '這份備份不是有效的 JSON',
    'too-large': '資料太大',
    // 讀寫檔案時 Windows 給的錯誤
    ENOENT: '找不到檔案或資料夾',
    EPERM: '沒有權限讀寫這個檔案或資料夾',
    EEXIST: '已經有同名的檔案',
    ENOSPC: '磁碟空間不夠',
    EBUSY: '檔案正被其他程式使用',
    server: '讀寫檔案時出錯（Windows 錯誤 {detail}）', // detail 是錯誤編號
  },
  invalid: { // 專案內容有問題，存下去遊戲會打不開，所以沒有存。text 是那句台詞的開頭
    'not-object': '專案不是物件',
    'no-title': '缺少標題',
    'no-characters': '至少要有一個角色',
    'no-lines': '缺少台詞清單',
    'character-id': '角色 id 格式不對',
    'character-id-twice': '角色 id 重複：{id}',
    'character-name': '角色缺少名稱',
    'character-color': '角色顏色格式不對',
    'character-portrait': '角色頭像路徑不對',
    'line-id': '台詞「{text}」缺少 id',
    'line-id-twice': '台詞「{text}」的 id 重複',
    'line-text': '台詞「{text}」缺少文字',
    'line-time': '台詞「{text}」時間不正確',
    'line-character': '台詞「{text}」的角色不存在',
  },
  updateErrors: { // 檢查更新或更新失敗的原因
    unreadable: 'GitHub 上的更新資料讀不出來，請晚點再試。', // 沒有列在這裡的代碼
    offline: '連不上 GitHub，請確認網路後再試一次。',
    interrupted: '下載中斷了，請再試一次。',
    'read-only': '編輯器所在的資料夾不能寫入，沒辦法自動更新。請到下載頁下載新版。',
    'disk-full': '磁碟空間不夠，沒辦法更新。清出一些空間後再試一次。',
    disk: '寫入磁碟時出錯，沒有更新。',
    'bad-signature': '下載的檔案沒有通過驗證，已經刪掉，目前的版本沒有變。',
    'bad-version': '下載的檔案沒有通過驗證，已經刪掉，目前的版本沒有變。',
    unsaved: '更新前專案又有修改，還沒存檔，所以沒有更新。請先存檔，再更新一次。',
    'no-answer': '沒辦法確認修改都存好了，所以沒有更新，目前的版本沒有變。請先存檔，再更新一次。',
    handover: '沒辦法開始換成新版，目前的版本沒有變。',
  },

  /* ========== 分類（專案資訊），照遊戲裡的說法 ========== */
  tags: {
    'tv-shows': '電視節目', movies: '電影', cartoons: '卡通', anime: '動畫', youtubers: 'YouTuber',
    influencers: '網紅', memes: '迷因', gaming: '遊戲', music: '音樂', sports: '運動', news: '新聞',
    'ads-trailers': '廣告與預告', education: '教育', classics: '經典', foley: '擬音',
    'voice-lines': '角色語音', other: '其他',
  },

  /* ========== 語言的名稱（台詞語言、翻譯語言） ========== */
  languages: {
    'zh-TW': '繁體中文', 'zh-CN': '簡體中文', 'zh-HK': '粵語', ja: '日文', en: '英文', ko: '韓文',
    es: '西班牙文', 'es-MX': '西班牙文（拉丁美洲）', fr: '法文', de: '德文', it: '義大利文', pt: '葡萄牙文', 'pt-BR': '葡萄牙文（巴西）',
    ru: '俄文', uk: '烏克蘭文', pl: '波蘭文', cs: '捷克文', nl: '荷蘭文', sv: '瑞典文', no: '挪威文', da: '丹麥文', fi: '芬蘭文',
    hu: '匈牙利文', ro: '羅馬尼亞文', bg: '保加利亞文', el: '希臘文', lt: '立陶宛文', tr: '土耳其文', ar: '阿拉伯文',
    th: '泰文', vi: '越南文', id: '印尼文',
  },
} as const;
