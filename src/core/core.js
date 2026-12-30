// 專案格式的規則與純資料操作。瀏覽器、伺服器和測試共用，不碰 DOM 也不碰檔案。

export const LIMITS = {
  title: 120, description: 500, characterName: 60, lineText: 300, translation: 500,
  characters: 16, lines: 200, tags: 5, customTags: 5, fx: 6, minLineMs: 100, shortLineMs: 400,
};

export const CAST_COLORS = [
  '#ffd76a', '#ff4fa3', '#35e0ff', '#b98cff', '#4ade80', '#ff9f43', '#f87171', '#94a3b8',
  '#5b8cff', '#d4f05a', '#ffc2e2', '#2fb39a', '#b98a5e', '#f5f0e1', '#e26bf2', '#8aa83a'];

export const TAGS = {
  'tv-shows': '電視節目', movies: '電影', cartoons: '卡通', anime: '動畫', youtubers: 'YouTuber',
  influencers: '網紅', memes: '迷因', gaming: '遊戲', music: '音樂', sports: '運動', news: '新聞',
  'ads-trailers': '廣告與預告', education: '教育', classics: '經典', foley: '擬音',
  'voice-lines': '角色語音', other: '其他',
};

// 遊戲支援的台詞語言。介面上的語言名稱都從這裡來。
export const LANGUAGES = {
  'zh-TW': '繁體中文', 'zh-CN': '簡體中文', 'zh-HK': '粵語', ja: '日文', en: '英文', ko: '韓文',
  es: '西班牙文', 'es-MX': '西班牙文（拉丁美洲）', fr: '法文', de: '德文', it: '義大利文', pt: '葡萄牙文', 'pt-BR': '葡萄牙文（巴西）',
  ru: '俄文', uk: '烏克蘭文', pl: '波蘭文', cs: '捷克文', nl: '荷蘭文', sv: '瑞典文', no: '挪威文', da: '丹麥文', fi: '芬蘭文',
  hu: '匈牙利文', ro: '羅馬尼亞文', bg: '保加利亞文', el: '希臘文', lt: '立陶宛文', tr: '土耳其文', ar: '阿拉伯文',
  th: '泰文', vi: '越南文', id: '印尼文',
};
export const languageName = (code) => LANGUAGES[code] ?? code;
// 同一種語言的其他寫法，遊戲會當成同一個
const LANGUAGE_ALIASES = {
  zh: 'zh-CN', 'zh-hans': 'zh-CN', 'zh-hant': 'zh-TW', yue: 'zh-HK', 'zh-yue': 'zh-HK', 'es-419': 'es-MX', 'es-la': 'es-MX', 'es-latam': 'es-MX',
  nb: 'no', nn: 'no', jp: 'ja', kr: 'ko', cz: 'cs', gr: 'el', ua: 'uk', se: 'sv', dk: 'da',
};
const LANGUAGE_BY_CODE = new Map([...Object.keys(LANGUAGES).map((c) => [c.toLowerCase(), c]), ...Object.entries(LANGUAGE_ALIASES)]);
function knownLanguage(raw) {
  const code = raw.trim().replace(/_/g, '-').toLowerCase();
  if (code.length > 12 || !/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code)) return null;
  return LANGUAGE_BY_CODE.get(code) ?? LANGUAGE_BY_CODE.get(code.split('-')[0]) ?? null;
}
export function sameLanguage(a, b) {
  const known = knownLanguage(a);
  return a === b || (known !== null && known === knownLanguage(b));
}

export const FX = {
  reverb: { name: '殘響', params: ['level', 'size'] },
  echo: { name: '回音', params: ['level', 'delay', 'repeats'] },
  muffle: { name: '悶聲', params: ['level'] },
  thinout: { name: '削薄', params: ['level'] },
  narrowband: { name: '電話音', params: ['level'] },
  grit: { name: '粗糙失真', params: ['level'] },
  robot: { name: '機器人', params: ['level', 'tone'] },
  squeeze: { name: '壓縮', params: ['level'] },
  volume: { name: '音量', params: ['level'] },
  pan: { name: '左右位置', params: ['position'] },
  pitch: { name: '音高', params: ['shift'] },
  bass: { name: '低音', params: ['boost'] },
  treble: { name: '高音', params: ['boost'] },
  nasal: { name: '鼻音', params: ['level'] },
  wobble: { name: '抖動', params: ['depth', 'speed'] },
  double: { name: '疊聲', params: ['level', 'spread'] },
  lofi: { name: '低傳真', params: ['level'] },
};
export const FX_PARAMS = {
  level: '強度', size: '空間', delay: '間隔', repeats: '重複', tone: '音色', position: '位置',
  shift: '升降', boost: '增減', depth: '深度', speed: '速度', spread: '寬度',
};
export const FX_DEFAULTS = {
  level: 0.5, size: 0.3, delay: 0.35, repeats: 0.4, tone: 0.3, position: 0.5,
  shift: 17 / 24, boost: 0.75, depth: 0.4, speed: 0.4, spread: 0.4,
};
export const newFx = (tool) => ({
  tool, params: Object.fromEntries(FX[tool].params.map((p) => [p, FX_DEFAULTS[p]])),
});

// 編輯器可以改的欄位。其他（影音檔名、workshopId、publishedFp…）一律以硬碟上的為準，
// 免得還原舊備份時弄丟工作坊編號，下次發布變成另一個新項目。
export const EDITABLE = [
  'title', 'language', 'languagePicked', 'ageRating', 'description', 'credits', 'thumbnailMs',
  'characters', 'lines', 'tags', 'customTags', 'roomFollow', 'translations',
];

export function overlay(disk, edited) {
  const out = { ...disk };
  for (const key of EDITABLE) {
    if (edited[key] === undefined) delete out[key];
    else out[key] = edited[key];
  }
  return out;
}

export const uid = () => globalThis.crypto.randomUUID();
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const sortLines = (lines) => [...lines].sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);

export function fmt(ms) {
  const t = Math.max(0, Math.round(ms));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(t % 1000).padStart(3, '0')}`;
}

// 接受 1:02.345、62.345、1:02 這幾種寫法，看不懂就回傳 null。
export function parseTime(text) {
  const m = /^\s*(?:(\d+):)?(\d+)(?:[.,](\d{1,3}))?\s*$/.exec(text);
  if (!m) return null;
  return Number(m[1] ?? 0) * 60000 + Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0'));
}

// 結構錯誤：存下去遊戲可能會打不開，伺服器會拒絕。
export function structureErrors(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return ['專案不是物件'];
  if (typeof p.title !== 'string') errors.push('缺少標題');
  if (!Array.isArray(p.characters) || p.characters.length === 0) errors.push('至少要有一個角色');
  if (!Array.isArray(p.lines)) errors.push('缺少台詞清單');
  if (errors.length) return errors;
  const chars = new Set();
  for (const c of p.characters) {
    if (!c || !/^[\w-]{1,32}$/.test(c.id ?? '')) errors.push('角色 id 格式不對');
    else if (chars.has(c.id)) errors.push(`角色 id 重複：${c.id}`);
    else chars.add(c.id);
    if (typeof c?.name !== 'string') errors.push('角色缺少名稱');
    if (!/^#[0-9a-f]{6}$/i.test(c?.color ?? '')) errors.push('角色顏色格式不對');
    if (c?.portrait !== undefined && !/^portraits\/[\w.-]+$/.test(c.portrait)) errors.push('角色頭像路徑不對');
  }
  const ids = new Set();
  for (const l of p.lines) {
    const at = `台詞「${String(l?.text ?? '').slice(0, 12)}」`;
    if (!l || typeof l.id !== 'string' || !l.id) { errors.push(`${at}缺少 id`); continue; }
    if (ids.has(l.id)) errors.push(`${at}的 id 重複`);
    ids.add(l.id);
    if (typeof l.text !== 'string') errors.push(`${at}缺少文字`);
    if (!Number.isInteger(l.start_ms) || !Number.isInteger(l.end_ms) || l.start_ms < 0 || l.end_ms <= l.start_ms) errors.push(`${at}時間不正確`);
    if (!chars.has(l.character)) errors.push(`${at}的角色不存在`);
  }
  return errors;
}

// 內容檢查：比照遊戲打包頁的規則。fail 會擋住匯出或發布，warn 只是提醒。
export function check(p) {
  const out = [];
  const add = (level, text, extra = {}) => out.push({ level, text, ...extra });
  const lines = sortLines(p.lines);
  const names = (list) => list.map((c) => c.name || c.id).join('、');

  if (!lines.length) add('fail', '還沒有任何台詞', { tab: 'lines' });
  const outside = lines.filter((l) => l.end_ms > p.durationMs);
  if (outside.length) add('fail', `${outside.length} 句超出影片長度`, { ids: outside.map((l) => l.id) });
  const blank = lines.filter((l) => !l.text.trim());
  if (blank.length) add('fail', `${blank.length} 句沒有文字`, { ids: blank.map((l) => l.id) });
  const long = lines.filter((l) => l.text.length > LIMITS.lineText);
  if (long.length) add('fail', `${long.length} 句超過 ${LIMITS.lineText} 字`, { ids: long.map((l) => l.id) });
  if (lines.length > LIMITS.lines) add('fail', `台詞共 ${lines.length} 句，上限是 ${LIMITS.lines} 句`, { tab: 'lines' });

  const idle = p.characters.filter((c) => !lines.some((l) => l.character === c.id));
  if (idle.length && lines.length) add('fail', `沒有台詞的角色：${names(idle)}（發布前要移除或分配台詞）`, { tab: 'cast' });
  const faceless = p.characters.filter((c) => !c.portrait);
  if (faceless.length) add('fail', `沒有頭像的角色：${names(faceless)}（發布到工作坊需要）`, { tab: 'cast' });
  if (p.characters.some((c) => !c.name.trim())) add('warn', '有角色沒有名稱', { tab: 'cast' });

  if (!p.title.trim()) add('fail', '標題是空的', { tab: 'info' });
  else if (p.title.trim().length > LIMITS.title) add('fail', `標題超過 ${LIMITS.title} 字`, { tab: 'info' });
  if ((p.description ?? '').length > LIMITS.description) add('fail', `說明超過 ${LIMITS.description} 字`, { tab: 'info' });
  if (!p.ageRating) add('fail', '還沒選年齡分級', { tab: 'info' });
  if (!p.tags?.length) add('warn', '還沒選分類，別人比較難找到', { tab: 'info' });

  const short = lines.filter((l) => l.end_ms - l.start_ms < LIMITS.shortLineMs);
  if (short.length) add('warn', `${short.length} 句短於 0.4 秒，可能來不及唸`, { ids: short.map((l) => l.id) });
  const drafts = lines.filter((l) => l.draft);
  if (drafts.length) add('warn', `${drafts.length} 句還是草稿`, { ids: drafts.map((l) => l.id) });
  const clash = new Set();
  for (const c of p.characters) {
    let last = null;
    for (const l of lines) {
      if (l.character !== c.id) continue;
      if (last && l.start_ms < last.end_ms) { clash.add(last.id); clash.add(l.id); }
      if (!last || l.end_ms > last.end_ms) last = l;
    }
  }
  if (clash.size) add('warn', `${clash.size} 句和同角色的其他台詞重疊，一個人唸不完`, { ids: [...clash] });

  const languages = translationCodes(p).map((code) => ({ code, name: languageName(code), status: translationStatus(p, code) }));
  if (languages.some(({ status }) => status.done)) {
    for (const { code, name, status: { missing, tooLong, changed } } of languages) {
      const go = (issue) => ({ tab: 'translations', translation: { code, issue } });
      if (missing.length) add('warn', `${name}翻譯還差 ${missing.length} 句，全部翻完才會隨片段發布`, go('missing'));
      if (changed.length) add('warn', `${name}翻譯有 ${changed.length} 句的原文已變更`, go('changed'));
      if (tooLong.length) add('warn', `${name}翻譯有 ${tooLong.length} 句太長，可能來不及唸`, go('tooLong'));
    }
  }
  return out;
}

export function newLine(p, startMs, character) {
  const start = Math.round(clamp(startMs, 0, Math.max(0, p.durationMs - 300)));
  return {
    id: uid(), start_ms: start, end_ms: Math.round(Math.min(p.durationMs, start + 1500)),
    character: character ?? p.characters[0].id, text: '', draft: true,
  };
}

function copyTranslations(p, fromId, toId) {
  for (const byId of Object.values(p.translations ?? {})) {
    if (byId[fromId]) byId[toId] = structuredClone(byId[fromId]);
  }
}

// 同時間、同文字就算同一句（合唱各角色的時間常差幾毫秒）。
const sameLine = (a, b) => a.text.trim() === b.text.trim()
  && Math.abs(a.start_ms - b.start_ms) < 50 && Math.abs(a.end_ms - b.end_ms) < 50;

/* ---------- 合唱記號 ---------- */
// 遊戲用 together 記住哪幾句是同一組合唱：記號相同、時間和文字完全相同、角色各不相同才算。
// 只在使用者動到那幾句時才加上或拿掉，開啟和存檔都不會自動改。
export function chorusUnits(lines) {
  const units = [], open = new Map();
  for (const l of lines) {
    const key = l.together ? JSON.stringify([l.together, l.start_ms, l.end_ms, l.text]) : '';
    const unit = open.get(key);
    if (unit && unit.every((x) => x.character !== l.character)) { unit.push(l); continue; }
    const alone = [l];
    units.push(alone);
    if (key && !unit) open.set(key, alone);
  }
  return units;
}

// 執行會改變合唱成員的操作，做完後拿掉落單的記號。change 可以回傳新台詞的 id，一起檢查。
// 只改時間或文字的操作不用這個：一句一句調整合唱時，全部調成一樣就會重新成為同一組。
export function regroup(p, ids, change) {
  const touched = new Set(ids);
  for (const unit of chorusUnits(p.lines)) if (unit.some((l) => touched.has(l.id))) for (const l of unit) touched.add(l.id);
  const marks = new Set(p.lines.filter((l) => touched.has(l.id) && l.together).map((l) => l.together));
  const result = change();
  if (Array.isArray(result)) for (const id of result) touched.add(id);
  for (const unit of chorusUnits(p.lines)) if (unit.length === 1 && touched.has(unit[0].id)) delete unit[0].together;
  for (const mark of marks) {
    const left = p.lines.filter((l) => l.together === mark);
    if (left.length === 1) delete left[0].together;
  }
  return result;
}

// 把時間和文字都和 src 完全相同的句子標成同一組，每個角色一句。
// 同角色可能有重複的句子，所以從現有最大的一組開始補，沒選上的不留落單的記號。
function tie(p, src) {
  const same = p.lines.filter((l) => l.start_ms === src.start_ms && l.end_ms === src.end_ms && l.text === src.text);
  if (same.every((l) => l.character === src.character)) return;
  regroup(p, same.map((l) => l.id), () => {
    const base = chorusUnits(same).reduce((a, b) => (b.length > a.length ? b : a), [src]);
    const unit = new Map(base.map((l) => [l.character, l])), mark = base[0].together || uid();
    for (const l of same) if (!unit.has(l.character)) unit.set(l.character, l);
    for (const l of unit.values()) l.together = mark;
  });
}

// 複製出來的句子換成新的記號，和原本的那一組分開
function freshMarks(lines) {
  const marks = new Map();
  for (const l of lines) {
    if (!l.together) continue;
    if (!marks.has(l.together)) marks.set(l.together, uid());
    l.together = marks.get(l.together);
  }
}

export const removeLines = (p, ids) => regroup(p, ids, () => { p.lines = p.lines.filter((l) => !ids.includes(l.id)); });
export const assignLines = (p, ids, character) => regroup(p, ids, () => { for (const l of p.lines) if (ids.includes(l.id)) l.character = character; });

// 把選取的台詞複製給其他角色（合唱）。同角色、同時間、同文字的不重複建立。
export function copyToCharacters(p, ids, characterIds) {
  const made = [];
  for (const src of p.lines.filter((l) => ids.includes(l.id))) {
    for (const character of characterIds) {
      const exists = p.lines.some((l) => l.character === character && sameLine(l, src));
      if (exists) continue;
      const copy = { ...structuredClone(src), id: uid(), character };
      p.lines.push(copy);
      copyTranslations(p, src.id, copy.id);
      made.push(copy.id);
    }
    tie(p, src);
  }
  return made;
}

// 縱向複製：每一句往下複製給下一個還沒有這句的角色，到底就從最上面繼續。
// 回傳的 ids 包含原句、途中已有的同一句和新的一句，所以連按會一路往下延伸。
export function copyDown(p, ids) {
  const order = p.characters.map((c) => c.id);
  const groups = [];
  for (const l of sortLines(p.lines.filter((x) => ids.includes(x.id)))) {
    const g = groups.find((x) => sameLine(x[0], l));
    if (g) g.push(l); else groups.push([l]);
  }
  const all = new Set(ids), made = [];
  for (const g of groups) {
    const src = g.reduce((a, b) => (order.indexOf(b.character) > order.indexOf(a.character) ? b : a));
    for (let n = 1; n < order.length; n++) {
      const character = order[(order.indexOf(src.character) + n) % order.length];
      const there = p.lines.find((l) => l.character === character && sameLine(l, src));
      if (there) { all.add(there.id); continue; }
      const [id] = copyToCharacters(p, [src.id], [character]);
      all.add(id); made.push(id);
      break;
    }
  }
  return { ids: [...all], made };
}

// 整組上下換角色（dir 為 -1 或 1）。有任何一句會超出最上或最下時整組不動，保持彼此的相對位置。
export function moveLanes(p, ids, dir) {
  const order = p.characters.map((c) => c.id);
  const set = p.lines.filter((l) => ids.includes(l.id));
  const to = set.map((l) => order[order.indexOf(l.character) + dir]);
  if (!set.length || to.includes(undefined)) return false;
  regroup(p, ids, () => { set.forEach((l, i) => { l.character = to[i]; }); });
  return true;
}

export function duplicateLines(p, ids, atMs) {
  const src = sortLines(p.lines.filter((l) => ids.includes(l.id)));
  if (!src.length) return [];
  const end = Math.max(...src.map((l) => l.end_ms));
  const offset = clamp(Math.round(atMs) - src[0].start_ms, -src[0].start_ms, p.durationMs - end);
  const copies = src.map((l) => ({ ...structuredClone(l), id: uid(), start_ms: l.start_ms + offset, end_ms: l.end_ms + offset }));
  freshMarks(copies);
  src.forEach((l, i) => copyTranslations(p, l.id, copies[i].id));
  return regroup(p, [], () => { p.lines.push(...copies); return copies.map((l) => l.id); });
}

// 整組平移，撞到頭尾時整組一起停，保持彼此的間距。
export function shiftLines(p, ids, deltaMs) {
  const set = p.lines.filter((l) => ids.includes(l.id));
  if (!set.length) return 0;
  const lo = -Math.min(...set.map((l) => l.start_ms));
  const hi = p.durationMs - Math.max(...set.map((l) => l.end_ms));
  const d = Math.round(clamp(deltaMs, lo, Math.max(lo, hi)));
  for (const l of set) { l.start_ms += d; l.end_ms += d; }
  return d;
}

// 一起移動同一端時可以動的範圍：任何一句碰到最短長度或片段頭尾，整組就停。
export function trimRange(set, edge, durationMs) {
  const spare = Math.max(0, Math.min(...set.map((l) => l.end_ms - l.start_ms - LIMITS.minLineMs)));
  return edge === 'start_ms' ? [-Math.min(...set.map((l) => l.start_ms)), spare]
    : [-spare, Math.max(0, durationMs - Math.max(...set.map((l) => l.end_ms)))];
}

// 選取的台詞同一端一起提早或延後。回傳實際移動的毫秒數。
export function trimLines(p, ids, edge, deltaMs) {
  const set = p.lines.filter((l) => ids.includes(l.id));
  if (!set.length) return 0;
  const d = Math.round(clamp(deltaMs, ...trimRange(set, edge, p.durationMs)));
  for (const l of set) l[edge] += d;
  return d;
}

// 在同一個時間點切開這幾句。合唱整組切開後，前後各自仍是一組。回傳右半邊的 id。
export function splitLines(p, ids, atMs) {
  return regroup(p, ids, () => {
    const made = ids.map((id) => splitLine(p, id, atMs)).filter((id) => id !== null);
    freshMarks(p.lines.filter((l) => made.includes(l.id)));
    return made;
  });
}

function splitLine(p, id, atMs) {
  const l = p.lines.find((x) => x.id === id);
  const at = Math.round(atMs);
  if (!l || at - l.start_ms < LIMITS.minLineMs || l.end_ms - at < LIMITS.minLineMs) return null;
  const right = { ...structuredClone(l), id: uid(), start_ms: at };
  delete right.fade_in_ms;
  delete l.fade_out_ms;
  const chars = [...l.text];
  const cut = Math.round(chars.length * (at - l.start_ms) / (l.end_ms - l.start_ms));
  l.text = chars.slice(0, cut).join('').trim();
  right.text = chars.slice(cut).join('').trim();
  l.end_ms = at;
  p.lines.push(right);
  return right.id;
}

// 每個角色各自把選取的台詞合成一句，只選到一句的角色不變。
// 回傳合併後的選取。沒有可合併的回傳 null，台詞或譯文會超過字數上限時回傳 'long' 或 'long-translation'，都不改動。
export function mergeLines(p, ids) {
  const groups = p.characters
    .map((c) => sortLines(p.lines.filter((l) => l.character === c.id && ids.includes(l.id))))
    .filter((g) => g.length > 1);
  if (!groups.length) return null;
  const join = (list) => list.map((t) => t.trim()).filter(Boolean).join(' ');
  if (groups.some((g) => join(g.map((l) => l.text)).length > LIMITS.lineText)) return 'long';
  const tooLong = (byId) => groups.some((g) => join(g.map((l) => byId[l.id]?.text ?? '')).length > LIMITS.translation);
  if (Object.values(p.translations ?? {}).some(tooLong)) return 'long-translation';
  regroup(p, ids, () => mergeGroups(p, groups, join));
  const left = new Set(p.lines.map((l) => l.id));
  return ids.filter((id) => left.has(id));
}

function mergeGroups(p, groups, join) {
  const drop = new Set();
  for (const g of groups) {
    const [keep, ...rest] = g, text = join(g.map((l) => l.text));
    for (const byId of Object.values(p.translations ?? {})) {
      const parts = g.map((l) => byId[l.id]);
      if (!parts.some((x) => x?.text.trim())) continue;
      // 每句都翻好且沒過期，合併後才算翻好；否則保留舊的 src，遊戲會標示原文已變更
      const fresh = parts.every((x, i) => x?.text.trim() && x.src === g[i].text);
      byId[keep.id] = { ...parts[0], text: join(parts.map((x) => x?.text ?? '')), src: fresh ? text : (parts[0]?.src ?? '') };
      for (const l of rest) delete byId[l.id];
    }
    keep.end_ms = Math.max(...g.map((l) => l.end_ms));
    keep.text = text;
    const mark = g.find((l) => l.together)?.together; // 前半句沒有記號時，用後半句的
    if (mark) keep.together = mark;
    for (const l of rest) drop.add(l.id);
  }
  p.lines = p.lines.filter((l) => !drop.has(l.id));
}

export function replaceText(p, ids, find, to) {
  if (!find) return 0;
  let n = 0;
  for (const l of p.lines) {
    if (ids && !ids.includes(l.id)) continue;
    const next = l.text.split(find).join(to).slice(0, LIMITS.lineText);
    if (next !== l.text) { l.text = next; n++; }
  }
  return n;
}

export const isEventCue = (text) => /^\s*[([（【♪].*[)\]）】♪]\s*$/.test(text);

// 字幕時間抓得很緊，前後各留一點空間，但不侵入相鄰的字幕。
export function linesFromCues(p, cues, character, { skipEvents = true } = {}) {
  const list = cues.filter((c) => c.end_ms > c.start_ms && c.start_ms < p.durationMs && !(skipEvents && isEventCue(c.text)));
  return list.map((c, i) => {
    const prev = list[i - 1], next = list[i + 1];
    const lead = prev ? clamp((c.start_ms - prev.end_ms) / 2, 0, 120) : 120;
    const tail = next ? clamp((next.start_ms - c.end_ms) / 2, 0, 200) : 200;
    const start = Math.max(0, Math.round(c.start_ms - lead));
    return {
      id: uid(), start_ms: start,
      end_ms: Math.max(start + 1, Math.min(p.durationMs, Math.round(c.end_ms + tail))),
      character: c.character ?? character, text: c.text.trim().slice(0, LIMITS.lineText), draft: true,
    };
  });
}

const srtTime = (ms) => {
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${[h, m, s].map((n) => String(n).padStart(2, '0')).join(':')},${String(ms % 1000).padStart(3, '0')}`;
};

export function toSrt(p) {
  const name = new Map(p.characters.map((c) => [c.id, c.name]));
  return sortLines(p.lines).map((l, i) =>
    `${i + 1}\n${srtTime(l.start_ms)} --> ${srtTime(l.end_ms)}\n${name.get(l.character)}：${l.text.trim()}\n`).join('\n');
}

// 讀 SRT 或 WebVTT。「角色名：文字」若對得上現有角色，會直接分配給該角色。
export function parseSrt(text, characters = []) {
  const byName = new Map(characters.map((c) => [c.name.trim(), c.id]));
  const time = (h, m, s, ms) => (Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s)) * 1000 + Number(ms.padEnd(3, '0'));
  const cues = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const rows = block.split('\n');
    const at = rows.findIndex((r) => r.includes('-->'));
    if (at < 0) continue;
    const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d+):(\d+)[.,](\d{1,3})/.exec(rows[at]);
    if (!m) continue;
    let body = rows.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').trim();
    if (!body) continue;
    const cue = { start_ms: time(m[1], m[2], m[3], m[4]), end_ms: time(m[5], m[6], m[7], m[8]) };
    const who = /^([^：:]{1,60})[：:]\s*(.*)$/s.exec(body);
    if (who && byName.has(who[1].trim())) { cue.character = byName.get(who[1].trim()); body = who[2]; }
    cue.text = body;
    cues.push(cue);
  }
  return cues;
}

// 自訂標籤：英數標籤會轉成 a-b 形式；中日韓等文字標籤保留原字。回傳 null 表示不能用。
export function cleanTag(raw) {
  let s = raw.normalize('NFC').replace(/^\s*#+/, '').toLowerCase().trim().replace(/\s+/g, '-');
  if (/[^\p{L}\p{M}\p{N}-]/u.test(s)) return null;
  s = [...s.replace(/-+/g, '-').replace(/^-|-$/g, '')].slice(0, 20).join('').replace(/-$/, '');
  const n = [...s].length;
  if (n >= 2) return s;
  return n === 1 && /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(s) ? s : null;
}

/* ---------- 遊戲的台詞 CSV ---------- */
// 欄位和遊戲的 LANGUAGES 相同：id、no、start、end、character、emotion、原文語言、各翻譯語言。
const CSV_COLUMNS = ['id', 'no', 'start', 'end', 'character', 'emotion'];
const CSV_HINT = '影片辨識參考'; // 遊戲會忽略這一欄

export function langCode(raw) {
  const m = /^([a-z]{2,3})(?:[-_]([a-z0-9]{2,4}))?$/i.exec(raw.trim());
  return m ? m[1].toLowerCase() + (m[2] ? `-${m[2].toUpperCase()}` : '') : null;
}

// 把現在的台詞文字放到某個翻譯語言。原文先留著當占位，等真正的原文填進來再取代。
export function textToTranslation(p, code) {
  p.translations = { ...p.translations, [code]: Object.fromEntries(p.lines.map((l) => [l.id, { text: l.text.trim(), src: l.text }])) };
}

// 合唱的同一句算一組，依時間排序
export function lineGroups(p) {
  const groups = [];
  let near = 0; // 開始時間差太多的組不用再比
  for (const l of sortLines(p.lines)) {
    while (near < groups.length && l.start_ms - groups[near][0].start_ms >= 50) near++;
    const g = groups.slice(near).find((x) => sameLine(x[0], l));
    if (g) g.push(l); else groups.push([l]);
  }
  return groups;
}

/* ---------- 翻譯 ---------- */
// translations[語言][台詞 id] = { text, src }，src 是翻譯當時的原文。規則和遊戲的 LANGUAGES 相同。

const SPEECH_CPS = 17; // 每秒超過這麼多字就來不及唸
// 括號裡是動作說明，不用唸出來
const spoken = (text) => text.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim().length;
export function tooLongToSay(text, line) {
  const n = spoken(text), seconds = Math.max(0.3, (line.end_ms - line.start_ms) / 1000);
  return n / seconds > SPEECH_CPS && n > spoken(line.text) * 1.3 + 6;
}

// 可以編輯的翻譯語言。和原文相同的語言，遊戲不當成翻譯。
export const translationCodes = (p) => Object.keys(p.translations ?? {}).filter((code) => !sameLanguage(code, p.language));

export function addLanguage(p, code) {
  if (sameLanguage(code, p.language) || p.translations?.[code]) return false;
  p.translations = { ...p.translations, [code]: {} };
  return true;
}
export function removeLanguage(p, code) {
  const { [code]: _, ...rest } = p.translations ?? {};
  if (Object.keys(rest).length) p.translations = rest; else delete p.translations;
}

// 各句的狀態，每一項都是台詞 id。過長和原文已變更只看有譯文的句子。
export function translationStatus(p, code) {
  const byId = p.translations?.[code] ?? {}, out = { total: p.lines.length, done: 0, missing: [], changed: [], tooLong: [] };
  for (const l of sortLines(p.lines)) {
    const entry = byId[l.id];
    if (!entry?.text.trim()) { out.missing.push(l.id); continue; }
    out.done++;
    if (entry.src !== l.text) out.changed.push(l.id);
    if (tooLongToSay(entry.text, l)) out.tooLong.push(l.id);
  }
  return out;
}

// 翻譯表的每一列。合唱的同一句放在一列，譯文不同時分開，才不會互相蓋掉。
// together 是正在輸入的那一列：打字途中譯文剛好和別列相同，也不要合在一起。
export function translationRows(groups, byId = {}, together = new Set()) {
  return groups.flatMap((group) => {
    const rows = new Map();
    for (const l of group) {
      const entry = byId[l.id];
      const key = together.has(l.id) ? 'editing' : !entry?.text.trim() ? '' : JSON.stringify(entry.src === l.text ? [entry.text] : [entry.text, entry.src]);
      if (rows.has(key)) rows.get(key).push(l); else rows.set(key, [l]);
    }
    return [...rows.values()];
  });
}

// 這一格最多能填幾個字。舊版匯入的譯文可能已經超過上限，可以慢慢縮短，但不能再加長。
export const translationRoom = (text = '') => Math.max(LIMITS.translation, text.length);

// 填這幾句的譯文，空白就是刪掉。restore 用在復原：之前的內容再長也照樣放回去。
export function setTranslation(p, code, ids, text, restore = false) {
  p.translations ??= {};
  const byId = p.translations[code] ??= {};
  const old = ids.map((id) => byId[id]?.text ?? '').reduce((a, b) => (b.length > a.length ? b : a), '');
  if (!restore && old.length > LIMITS.translation && text.length > old.length) return;
  const value = restore ? text : text.slice(0, translationRoom(old));
  for (const l of p.lines) {
    if (!ids.includes(l.id)) continue;
    if (value.trim()) byId[l.id] = { text: value, src: l.text }; else delete byId[l.id];
  }
}
// 原文改過但譯文仍然適用：把目前的原文記成翻譯當時的原文
export function keepTranslation(p, code, ids) {
  const byId = p.translations?.[code] ?? {};
  for (const l of p.lines) if (ids.includes(l.id) && byId[l.id]) byId[l.id].src = l.text;
}

// grouped 為 true 時合唱每組只有一列，方便手填。原文若還只是占位（和某個譯文相同）就留空。
export function toCsv(p, { grouped = false } = {}) {
  const name = new Map(p.characters.map((c) => [c.id, c.name]));
  const number = new Map([...p.lines].sort((a, b) => a.start_ms - b.start_ms).map((l, i) => [l.id, i + 1]));
  const codes = Object.keys(p.translations ?? {}).filter((c) => c !== p.language);
  const tr = (code, l) => p.translations[code][l.id]?.text ?? '';
  const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
  const cues = grouped ? p.subtitles ?? [] : [];
  const hint = (l) => cues.filter((c) => Math.min(c.end_ms, l.end_ms) - Math.max(c.start_ms, l.start_ms) > 100).map((c) => c.text).join(' / ');
  const groups = grouped ? lineGroups(p) : [...p.lines].sort((a, b) => number.get(a.id) - number.get(b.id)).map((l) => [l]);
  const rows = groups.map((g) => {
    const l = g[0];
    return [l.id, String(number.get(l.id)), clock(l.start_ms), clock(l.end_ms), g.map((x) => name.get(x.character)).join('、'), l.emotion ?? '',
      codes.some((c) => tr(c, l) === l.text.trim()) ? '' : l.text, ...codes.map((c) => tr(c, l)), ...(cues.length ? [hint(l)] : [])];
  });
  const cell = (v) => (/[",\r\n;\t]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v);
  return `\uFEFF${[[...CSV_COLUMNS, p.language.toLowerCase(), ...codes.map((c) => c.toLowerCase()), ...(cues.length ? [CSV_HINT] : [])], ...rows]
    .map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, ''), first = src.split(/\r?\n/, 1)[0];
  const delimiter = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', quoted = false;
  const endRow = () => { row.push(field); field = ''; if (row.some((v) => v !== '')) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') field += c;
  }
  endRow();
  return rows;
}

// 讀回 CSV：空格子保留原樣。合唱只填一列時，同組沒填（或沒改）的句子跟著套用。
// 譯文會重新對應到目前的原文，遊戲就不會標成「原文已變更」。
export function applyCsv(p, text) {
  const [header = [], ...table] = parseCsv(text);
  const lower = header.map((x) => x.trim().toLowerCase()), idCol = lower.indexOf('id');
  if (idCol < 0) return { error: '找不到 id 欄，這不是台詞 CSV' };
  const columns = header.map((x, col) => ({ col, code: CSV_COLUMNS.includes(lower[col]) ? null : langCode(x) })).filter((c) => c.code);
  if (!columns.length) return { error: '找不到語言欄，欄名要是語言代碼，例如 ja 或 zh-tw' };
  const rows = new Map(table.map((r) => [(r[idCol] ?? '').trim(), r]));
  const known = new Set(p.lines.map((l) => l.id));
  const unknown = [...rows.keys()].filter((id) => !known.has(id)).length;
  const groups = lineGroups(p), done = { original: 0, translated: {}, unknown };
  // 某一欄裡每一句該變成什麼；沒有要變的不列出
  const wanted = (col, current) => {
    const out = new Map();
    for (const g of groups) {
      const own = g.map((l) => (rows.get(l.id)?.[col] ?? '').replace(/\r\n?/g, '\n').trim());
      const shared = own.find((v, i) => v && v !== current(g[i]));
      g.forEach((l, i) => {
        // 自己那列有改就用自己的，其次用同組改過的；都沒改時沿用現值，讓譯文能重新對應原文
        const v = own[i] && own[i] !== current(l) ? own[i] : shared ?? (own.includes(current(l)) ? current(l) : own[i]);
        if (v) out.set(l.id, v);
      });
    }
    return out;
  };
  const original = columns.find((c) => c.code === p.language);
  const plans = columns.filter((c) => c.code !== p.language)
    .map((c) => [c.code, wanted(c.col, (l) => p.translations?.[c.code]?.[l.id]?.text ?? '')]);
  const texts = original ? wanted(original.col, (l) => l.text.trim()) : new Map();
  if ([...texts.values()].some((v) => v.length > LIMITS.lineText)) return { error: `有台詞超過 ${LIMITS.lineText} 字` };
  for (const [code, plan] of plans) {
    const over = sortLines(p.lines).filter((l) => plan.get(l.id)?.length > LIMITS.translation && plan.get(l.id) !== p.translations?.[code]?.[l.id]?.text);
    if (over.length) return { error: `${languageName(code)}有 ${over.length} 句譯文超過 ${LIMITS.translation} 字，第一句在 ${fmt(over[0].start_ms)}。請縮短後再匯入一次，這次沒有匯入任何內容` };
  }
  for (const l of p.lines) {
    const v = texts.get(l.id);
    if (v && v !== l.text.trim()) { l.text = v; l.draft = false; done.original++; }
  }
  for (const [code, plan] of plans) {
    if (!plan.size) continue;
    p.translations = { ...p.translations, [code]: { ...p.translations?.[code] } };
    for (const l of p.lines) if (plan.has(l.id)) p.translations[code][l.id] = { text: plan.get(l.id), src: l.text };
    done.translated[code] = plan.size;
  }
  return done;
}
