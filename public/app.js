import * as core from './core.js';
import { Player } from './player.js';
import { Timeline } from './timeline.js';
import { $, h, toast, ask, api, rebuild } from './ui.js';

const { LIMITS, fmt } = core;
const player = new Player($('video'));
const S = { id: null, p: null, hash: '', saved: '', sel: [], anchor: null, tab: 'lines', hist: [], at: 0, key: null, keyAt: 0, saving: false };

const media = (file) => `/media/${S.id}/${file}`;
const charOf = (id) => S.p.characters.find((c) => c.id === id);
const selected = () => core.sortLines(S.p.lines.filter((l) => S.sel.includes(l.id)));
const nowMs = () => player.now * 1000;

/* ---------- 專案清單 ---------- */
async function shelf() {
  player.stop();
  S.id = null; S.p = null;
  document.title = 'Dub Night Live 專案編輯器';
  history.replaceState(null, '', '/');
  $('editor').hidden = true;
  const box = $('shelf');
  box.hidden = false;
  try {
    const [status, list] = await Promise.all([api('GET', '/api/status'), api('GET', '/api/projects')]);
    box.replaceChildren(...[
      h('h1', {}, '專案'),
      h('p', {}, status.found ? status.projectsDir : `找不到專案資料夾：${status.projectsDir}`),
      status.gameRunning && h('p', { cls: 'note' }, '遊戲正在執行。在這裡存檔前，請先在遊戲裡離開同一個專案，否則修改會被遊戲蓋掉。'),
      list.length ? h('div', { cls: 'cards' }, list.map((p) => h('button', { cls: 'card', disabled: !!p.error, onclick: () => open(p.id) },
        h('img', { cls: 'pic', alt: '', src: `/api/projects/${p.id}/thumb`, onerror: (e) => { e.target.replaceWith(h('span', { cls: 'pic' })); } }),
        h('span', { cls: 'txt' },
          h('strong', {}, p.title || '（沒有標題）'),
          p.error ? h('span', { cls: 'dim' }, `無法開啟：${p.error}`) : [
            h('span', { cls: 'dots' }, p.characters.map((c) => h('i', { title: c.name, style: { background: c.color } }))),
            h('span', { cls: 'dim' }, `${fmt(p.durationMs).slice(0, -4)}，${p.lines} 句${p.workshopId ? '，已發布' : ''}`),
            h('span', { cls: 'dim' }, `編輯於 ${new Date(p.editedAt).toLocaleString('zh-TW')}`)]))))
        : h('div', { cls: 'empty' }, '還沒有專案。請先在遊戲裡用影片建立一個，再回到這裡編輯。')].filter(Boolean));
  } catch (e) { box.replaceChildren(h('h1', {}, '無法讀取專案'), h('p', {}, e.message), h('button', { onclick: shelf }, '再試一次')); }
}

async function open(id) {
  try {
    const { project, hash } = await api('GET', `/api/projects/${encodeURIComponent(id)}`);
    adopt(id, project, hash);
    $('shelf').hidden = true;
    $('editor').hidden = false;
    history.replaceState(null, '', `#${id}`);
    const mixes = project.vocals && project.backing ? { both: '人聲＋伴奏', vocals: '只有人聲', backing: '只有伴奏' } : { both: '影片原聲' };
    $('mix').replaceChildren(...Object.entries(mixes).map(([v, t]) => h('option', { value: v }, t)));
    player.mix = 'both';
    timeline.reset();
    render();
    timeline.fit();
    if (await player.load(`/media/${id}/`, project)) { timeline.peaks = player.peaks(); timeline.draw(); }
  } catch (e) {
    if (S.id === id) toast(`聲音載入失敗：${e.message}`);
    else { await shelf(); toast(e.message); }
  }
}

function adopt(id, project, hash) {
  Object.assign(S, { id, p: project, hash, sel: S.id === id ? S.sel : [], key: null });
  S.saved = snap();
  S.hist = [S.saved]; S.at = 0;
  S.sel = S.sel.filter((x) => project.lines.some((l) => l.id === x));
}

/* ---------- 修改、復原、存檔 ---------- */
const snap = () => JSON.stringify(Object.fromEntries(core.EDITABLE.map((k) => [k, S.p[k]])));
const dirty = () => S.p && S.hist[S.at] !== S.saved;

// 每次修改後呼叫。key 相同的連續修改（打字、拉滑桿）合併成一步復原。
// keep 指定正在操作的區塊，避免重建時打斷輸入。
function commit(key = null, keep = null) {
  const s = snap();
  if (s !== S.hist[S.at]) {
    const merge = key && key === S.key && Date.now() - S.keyAt < 1200 && S.at > 0 && S.hist[S.at] !== S.saved;
    S.hist.length = S.at + 1;
    if (merge) S.hist[S.at] = s;
    else { S.hist.push(s); S.at++; if (S.hist.length > 300) { S.hist.shift(); S.at--; } }
    S.key = key; S.keyAt = Date.now();
  }
  render(keep);
}

function step(d) {
  const to = S.at + d;
  if (to < 0 || to >= S.hist.length) return;
  S.at = to; S.key = null;
  const s = JSON.parse(S.hist[to]);
  for (const k of core.EDITABLE) if (s[k] === undefined) delete S.p[k]; else S.p[k] = s[k];
  S.sel = S.sel.filter((id) => S.p.lines.some((l) => l.id === id));
  render();
}

async function save(force = false) {
  if (!S.p || S.saving) return false;
  if (!dirty() && !force) { toast('沒有需要存的修改'); return true; }
  S.saving = true; renderBar();
  const sent = snap();
  try {
    const { hash } = await api('PUT', `/api/projects/${S.id}`, { base: S.hash, project: S.p, force });
    S.hash = hash; S.saved = sent;
    toast('已存檔，存檔前的版本在「備份」裡');
    return true;
  } catch (e) {
    S.saving = false;
    if (e.code === 'game-running') {
      const go = await ask('遊戲正在執行', '如果遊戲裡正開著這個專案，它自動存檔時會蓋掉你在這裡的修改。建議先在遊戲裡離開這個專案，或關閉遊戲。',
        [{ label: '取消', value: null }, { label: '仍要存檔', value: true, primary: true }]);
      return go ? await save(true) : false;
    }
    if (e.code === 'changed') {
      const go = await ask('專案在別的地方被改過了', '可能是遊戲或另一個分頁存了新版本。用你的版本覆蓋時，新版本會先放進備份。',
        [{ label: '取消', value: null }, { label: '載入新版本，放棄我的修改', value: 'load' }, { label: '用我的版本覆蓋', value: 'mine', primary: true }]);
      if (go === 'load') { S.saved = S.hist[S.at]; await open(S.id); }
      if (go === 'mine') { S.hash = (await api('GET', `/api/projects/${S.id}`)).hash; return await save(force); }
      return false;
    }
    await ask('沒有存成功', e.message);
    return false;
  } finally { S.saving = false; if (S.p) renderBar(); }
}

async function leave() {
  if (dirty()) {
    const go = await ask('有修改還沒存檔', '要先存檔再回到專案清單嗎？',
      [{ label: '取消', value: null }, { label: '不存檔', value: 'drop' }, { label: '存檔', value: 'save', primary: true }]);
    if (!go || (go === 'save' && !await save())) return;
  }
  shelf();
}

async function backups() {
  const list = await api('GET', `/api/projects/${S.id}/backups`).catch((e) => { toast(e.message); return null; });
  if (!list) return;
  let pick = null;
  await ask('備份', list.length ? [
    '每次存檔前會自動備份，最多保留 100 份。還原時，目前存檔的版本也會先備份。',
    h('div', {}, list.map((b) => h('div', { cls: 'old' },
      h('div', {}, new Date(b.editedAt).toLocaleString('zh-TW'), h('div', { cls: 'dim' }, `${b.lines} 句，${b.characters} 個角色`)),
      h('button', { onclick: () => { pick = b; $('dialog').close(); } }, '還原'))))] : '還沒有備份。第一次存檔時會自動建立。');
  if (!pick) return;
  if (dirty() && !await ask('放棄還沒存檔的修改？', '還原後，目前還沒存檔的修改會消失。', [{ label: '取消', value: null }, { label: '放棄並還原', value: true, primary: true }])) return;
  const send = (force) => api('POST', `/api/projects/${S.id}/backups/${pick.name}/restore`, { base: S.hash, force });
  try {
    const r = await send(false).catch(async (e) => {
      if (e.code === 'game-running' && await ask('遊戲正在執行', '如果遊戲裡正開著這個專案，還原的內容可能會被蓋掉。', [{ label: '取消', value: null }, { label: '仍要還原', value: true, primary: true }])) return send(true);
      throw e;
    });
    adopt(S.id, r.project, r.hash); render(); toast('已還原');
  } catch (e) { toast(e.message); }
}

/* ---------- 選取與台詞操作 ---------- */
function select(ids, { seek = false } = {}) {
  S.sel = ids; S.anchor = ids.at(-1) ?? null;
  if (seek && ids.length && !player.playing) player.seek(S.p.lines.find((l) => l.id === ids[0]).start_ms / 1000);
  render(document.activeElement?.closest?.('#pane') ? 'pane' : null);
  if (ids.length) document.querySelector(`.row[data-id="${CSS.escape(ids[0])}"]`)?.scrollIntoView({ block: 'nearest' });
}

function clickLine(id, e) {
  if (e.shiftKey && S.anchor) {
    const order = core.sortLines(S.p.lines).map((l) => l.id);
    const [a, b] = [order.indexOf(S.anchor), order.indexOf(id)].sort((x, y) => x - y);
    const keep = S.anchor;
    select(order.slice(a, b + 1)); S.anchor = keep;
  } else if (e.ctrlKey || e.metaKey) select(S.sel.includes(id) ? S.sel.filter((x) => x !== id) : [...S.sel, id]);
  else select([id], { seek: true });
}

const full = (n = 1) => S.p.lines.length + n > LIMITS.lines && (toast(`台詞上限是 ${LIMITS.lines} 句`), true);

function addLine(ms = nowMs(), character) {
  if (full()) return;
  const l = core.newLine(S.p, ms, character ?? selected()[0]?.character);
  S.p.lines.push(l); S.sel = [l.id]; S.anchor = l.id; S.tab = 'lines';
  commit();
  const box = $('inspector').querySelector('textarea');
  box?.focus();
}
function removeLines() {
  if (!S.sel.length) return;
  const n = S.sel.length;
  S.p.lines = S.p.lines.filter((l) => !S.sel.includes(l.id)); S.sel = [];
  commit(); toast(`已刪除 ${n} 句，按 Ctrl+Z 復原`);
}
function duplicate() {
  if (!S.sel.length || full(S.sel.length)) return;
  const last = Math.max(...selected().map((l) => l.end_ms));
  S.sel = core.duplicateLines(S.p, S.sel, nowMs() > last ? nowMs() : last); commit();
}
function copyDown() {
  if (!S.sel.length) return toast('請先選取台詞');
  if (S.p.characters.length < 2) return toast('只有一個角色，請先在「角色」分頁新增');
  const before = [...S.p.lines];
  const { ids, made } = core.copyDown(S.p, S.sel);
  if (S.p.lines.length > LIMITS.lines) { S.p.lines = before; return toast(`會超過 ${LIMITS.lines} 句的上限，沒有複製`); }
  if (!made.length) toast('所有角色都已經有這句了');
  S.sel = ids; commit(); timeline.reveal(made.at(-1));
}
function moveLanes(dir) {
  if (!S.sel.length) return toast('請先選取台詞');
  if (!core.moveLanes(S.p, S.sel, dir)) return toast(dir < 0 ? '已經在最上面的角色' : '已經在最下面的角色');
  commit(); timeline.reveal(S.sel[0]);
}
function split() {
  const t = nowMs();
  const targets = (S.sel.length ? selected() : S.p.lines).filter((l) => l.start_ms < t && l.end_ms > t);
  if (!targets.length) return toast('播放點不在台詞上');
  if (full(targets.length)) return;
  const made = targets.map((l) => core.splitLine(S.p, l.id, t)).filter(Boolean);
  if (!made.length) return toast('太靠近頭尾，切不開');
  S.sel = made; commit();
}
function merge() {
  const ids = core.mergeLines(S.p, S.sel);
  if (!ids) return toast('要選取同一個角色的兩句以上才能合併');
  if (ids === 'long') return toast(`合併後會超過 ${LIMITS.lineText} 字，沒有合併`);
  S.sel = ids; commit();
}
function assign(character) {
  if (!character || !S.sel.length) return;
  for (const l of selected()) { l.character = character; l.draft = false; }
  commit();
}
function edge(which) {
  if (S.sel.length !== 1) return toast('請先選取一句台詞');
  setTime(selected()[0], which, nowMs());
}
function setTime(l, which, ms) {
  if (which === 'start_ms') l.start_ms = Math.round(core.clamp(ms, 0, l.end_ms - LIMITS.minLineMs));
  else l.end_ms = Math.round(core.clamp(ms, l.start_ms + LIMITS.minLineMs, S.p.durationMs));
  commit();
}
function playSelection() {
  const set = selected();
  if (!set.length) return;
  player.play({ start: set[0].start_ms / 1000, end: Math.max(...set.map((l) => l.end_ms)) / 1000 });
}
function togglePlay() {
  if (player.playing) player.stop();
  else if ($('loop').checked && S.sel.length) playSelection();
  else player.play();
}
async function chorus() {
  const boxes = S.p.characters.map((c) => ({ c, box: h('input', { type: 'checkbox' }) }));
  const ok = await ask(`把 ${S.sel.length} 句複製給其他角色`, [
    '複製的台詞時間、文字和效果都一樣，已經有相同台詞的角色會略過。',
    h('div', {}, boxes.map(({ c, box }) => h('div', {}, h('label', { cls: 'check' }, box, h('i', { style: { width: '10px', height: '10px', borderRadius: '50%', background: c.color } }), c.name))))],
  [{ label: '取消', value: null }, { label: '所有角色', value: 'all' }, { label: '複製給勾選的角色', value: 'some', primary: true }]);
  if (!ok) return;
  const to = boxes.filter((b) => ok === 'all' || b.box.checked).map((b) => b.c.id);
  const before = [...S.p.lines];
  const made = core.copyToCharacters(S.p, S.sel, to);
  if (S.p.lines.length > LIMITS.lines) { S.p.lines = before; return toast(`會超過 ${LIMITS.lines} 句的上限，沒有複製`); }
  S.sel = [...S.sel, ...made]; commit(); toast(made.length ? `新增了 ${made.length} 句` : '沒有需要新增的台詞');
}
async function replaceDialog() {
  const find = h('input', { type: 'text' }), to = h('input', { type: 'text' });
  const only = h('input', { type: 'checkbox', checked: S.sel.length > 1 });
  const ok = await ask('取代文字', [h('label', { cls: 'field' }, h('span', {}, '尋找'), find), h('label', { cls: 'field' }, h('span', {}, '換成'), to),
    S.sel.length > 0 && h('label', { cls: 'check' }, only, `只處理選取的 ${S.sel.length} 句`)].filter(Boolean),
  [{ label: '取消', value: null }, { label: '全部取代', value: true, primary: true }]);
  if (!ok || !find.value) return;
  const n = core.replaceText(S.p, S.sel.length && only.checked ? S.sel : null, find.value, to.value);
  commit(); toast(n ? `改了 ${n} 句` : '找不到這段文字');
}
async function addCues(cues, title) {
  if (!cues.length) return toast('沒有讀到任何字幕');
  const who = h('select', {}, S.p.characters.map((c) => h('option', { value: c.id }, c.name)));
  const events = cues.filter((c) => core.isEventCue(c.text)).length;
  const skip = h('input', { type: 'checkbox', checked: true });
  const ok = await ask(title, [`共 ${cues.length} 條字幕。新台詞會標成草稿，方便逐句確認。`,
    h('label', { cls: 'field' }, h('span', {}, '分配給'), who),
    events > 0 && h('label', { cls: 'check' }, skip, `略過 ${events} 條聲音標記，例如 (SINGING)`)].filter(Boolean),
  [{ label: '取消', value: null }, S.p.lines.length > 0 && { label: '取代現有台詞', value: 'replace' }, { label: '加入', value: 'add', primary: true }].filter(Boolean));
  if (!ok) return;
  const made = core.linesFromCues(S.p, cues, who.value, { skipEvents: skip.checked });
  const base = ok === 'replace' ? [] : S.p.lines;
  if (base.length + made.length > LIMITS.lines) return toast(`會超過 ${LIMITS.lines} 句的上限，沒有加入`);
  S.p.lines = [...base, ...made]; S.sel = []; commit(); toast(`加入了 ${made.length} 句`);
}
function pickFile(accept, use) {
  h('input', { type: 'file', accept, onchange: (e) => e.target.files[0] && use(e.target.files[0]) }).click();
}
function download(text, suffix) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  h('a', { href: url, download: `${S.p.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '台詞'}${suffix}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function exportCsv() {
  const go = await ask('匯出 CSV', ['格式和遊戲的翻譯 CSV 相同。手動填歌詞時選「合唱一列」，填一次就會套用到整組；交給遊戲讀取時選「每句一列」。'],
    [{ label: '取消', value: null }, { label: '每句一列', value: 'all' }, { label: '合唱一列', value: 'grouped', primary: true }]);
  if (go) download(core.toCsv(S.p, { grouped: go === 'grouped' }), go === 'grouped' ? '.歌詞對照.csv' : '.lines.csv');
}
async function importCsv(file) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
  catch { return ask('讀不了這個 CSV', '檔案不是 UTF-8 編碼，日文可能已經遺失。請在 Excel 用「另存新檔」選「CSV UTF-8（逗號分隔）」，確認日文還在，再匯入一次。'); }
  const r = core.applyCsv(S.p, text);
  if (r.error) return ask('讀不了這個 CSV', r.error);
  commit();
  const parts = [r.original && `台詞改了 ${r.original} 句`, ...Object.entries(r.translated).map(([c, n]) => `${c} 翻譯 ${n} 句`), r.unknown && `略過 ${r.unknown} 列對不上的`].filter(Boolean);
  toast(parts.length ? `${parts.join('，')}。記得存檔` : '檔案裡沒有新的內容');
}

/* ---------- 頭像 ---------- */
async function crop(source, sw, sh, character) {
  const canvas = h('canvas', { width: sw, height: sh });
  canvas.getContext('2d').drawImage(source, 0, 0, sw, sh);
  const box = h('div'), size = h('input', { type: 'range', min: 10, max: 100, value: 60, 'aria-label': '範圍大小' });
  let x = 0.5, y = 0.5;
  const side = () => Math.min(sw, sh) * size.value / 100;
  const place = () => {
    const s = side();
    x = core.clamp(x, s / 2 / sw, 1 - s / 2 / sw); y = core.clamp(y, s / 2 / sh, 1 - s / 2 / sh);
    Object.assign(box.style, { width: `${s / sw * 100}%`, height: `${s / sh * 100}%`, left: `${(x - s / 2 / sw) * 100}%`, top: `${(y - s / 2 / sh) * 100}%` });
  };
  const area = h('div', { cls: 'crop' }, canvas, box);
  const move = (e) => { if (!e.buttons) return; const r = area.getBoundingClientRect(); x = (e.clientX - r.left) / r.width; y = (e.clientY - r.top) / r.height; place(); };
  area.addEventListener('pointerdown', (e) => { area.setPointerCapture(e.pointerId); move(e); });
  area.addEventListener('pointermove', move);
  size.addEventListener('input', place); place();
  const ok = await ask(`${character.name}的頭像`, ['點一下或拖曳來選擇範圍。', area, h('label', { cls: 'field' }, h('span', {}, '範圍大小'), size)],
    [{ label: '取消', value: null }, { label: '使用這個範圍', value: true, primary: true }]);
  if (!ok) return;
  const out = h('canvas', { width: 512, height: 512 }), s = side();
  out.getContext('2d').drawImage(canvas, x * sw - s / 2, y * sh - s / 2, s, s, 0, 0, 512, 512);
  try {
    const { file } = await api('POST', `/api/projects/${S.id}/portrait`, await new Promise((r) => out.toBlob(r, 'image/png')));
    const c = charOf(character.id);
    if (c) { c.portrait = file; commit(); }
  } catch (e) { toast(`頭像沒有存成功：${e.message}`); }
}
async function grab(character) {
  player.stop();
  const v = $('video');
  if (v.seeking) await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
  if (!v.videoWidth) return toast('影片還沒載入完成');
  crop(v, v.videoWidth, v.videoHeight, character);
}
const upload = (character) => pickFile('image/*', async (file) => {
  try { const img = await createImageBitmap(file); crop(img, img.width, img.height, character); } catch { toast('讀不了這張圖片'); }
});

/* ---------- 畫面 ---------- */
function render(keep) { renderBar(); renderTabs(); renderPane(keep === 'pane'); if (keep !== 'insp') renderInspector(); timeline.render(); caption(); }

function renderBar() {
  const d = dirty();
  $('title').textContent = S.p.title || '（沒有標題）';
  document.title = `${d ? '● ' : ''}${S.p.title || '專案'}`;
  $('save-state').textContent = S.saving ? '存檔中…' : d ? '有修改還沒存檔' : '已存檔';
  $('save').disabled = !d || S.saving;
  $('undo').disabled = S.at === 0;
  $('redo').disabled = S.at >= S.hist.length - 1;
}

function renderTabs() {
  const fails = core.check(S.p).filter((c) => c.level === 'fail').length;
  const tabs = { lines: `台詞 ${S.p.lines.length}`, cast: `角色 ${S.p.characters.length}`, info: '專案資訊', check: fails ? `檢查（${fails}）` : '檢查' };
  rebuild($('tabs'), Object.entries(tabs).map(([k, t]) => h('button', { role: 'tab', 'data-k': k, 'aria-selected': String(S.tab === k), onclick: () => { S.tab = k; render(); $('pane').scrollTop = 0; } }, t)));
}

function renderPane(keep) {
  const pane = $('pane');
  if (S.tab === 'lines') return renderLines(pane);
  if (keep && pane.dataset.tab === S.tab) return;
  pane.dataset.tab = S.tab;
  rebuild(pane, { cast: castPane, info: infoPane, check: checkPane }[S.tab]());
}

// 台詞清單逐列更新，不整個重建，打字時游標才不會跳掉。
const rows = new Map();
function renderLines(pane) {
  const p = S.p, lines = core.sortLines(p.lines);
  if (pane.dataset.tab !== 'lines') { rows.clear(); pane.dataset.tab = 'lines'; pane.replaceChildren(h('div', { cls: 'tools' }), h('div', { cls: 'list' })); }
  const [tools, list] = pane.children;
  const cues = p.subtitles ?? [];
  rebuild(tools, [
    cues.length > 0 && h('button', { 'data-k': 'cc', onclick: () => addCues(cues, '從影片字幕建立台詞') }, '從字幕建立'),
    h('button', { 'data-k': 'in', onclick: () => pickFile('.srt,.vtt', async (f) => addCues(core.parseSrt(await f.text(), S.p.characters), `匯入 ${f.name}`)) }, '匯入 SRT'),
    lines.length > 0 && h('button', { 'data-k': 'out', onclick: () => download(core.toSrt(S.p), '.srt') }, '匯出 SRT'),
    lines.length > 0 && h('button', { 'data-k': 'cin', onclick: () => pickFile('.csv', importCsv) }, '匯入 CSV'),
    lines.length > 0 && h('button', { 'data-k': 'cout', onclick: exportCsv }, '匯出 CSV'),
    lines.length > 0 && h('button', { 'data-k': 'rep', onclick: replaceDialog }, '取代文字'),
  ].filter(Boolean));
  for (const [id, row] of rows) if (!p.lines.some((l) => l.id === id)) { row.el.remove(); rows.delete(id); }
  list.querySelector('.empty')?.remove();
  if (!lines.length) list.append(h('div', { cls: 'empty' }, cues.length ? '還沒有台詞。可以從影片字幕建立，再逐句修改。' : '還沒有台詞。在下方時間軸的角色列上點兩下就能新增。'));
  lines.forEach((l, i) => {
    let row = rows.get(l.id);
    if (!row) { row = makeRow(l.id); rows.set(l.id, row); }
    if (list.children[i] !== row.el) list.insertBefore(row.el, list.children[i] ?? null);
    const c = charOf(l.character);
    row.el.style.setProperty('--c', c.color);
    row.el.classList.toggle('on', S.sel.includes(l.id));
    row.time.textContent = fmt(l.start_ms);
    row.who.textContent = c.name;
    if (row.text.value !== l.text && !(document.activeElement === row.text && row.text.value === l.text.replace(/\n/g, ''))) row.text.value = l.text;
  });
}
function makeRow(id) {
  const line = () => S.p.lines.find((l) => l.id === id);
  const time = h('span', { cls: 'num' }), who = h('span', { cls: 'who' });
  const text = h('input', {
    type: 'text', maxlength: LIMITS.lineText, 'aria-label': '台詞文字', placeholder: '（沒有文字）',
    onfocus: () => { if (!S.sel.includes(id)) select([id], { seek: true }); },
    oninput: () => { const l = line(); l.text = text.value; l.draft = false; commit(`text${id}`, 'pane'); },
    onkeydown: (e) => {
      const d = e.isComposing || e.ctrlKey || e.metaKey ? 0 : { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = (d > 0 ? el.nextElementSibling : el.previousElementSibling)?.querySelector('input');
      if (next) { S.sel = []; next.focus(); }
    },
  });
  const el = h('div', { cls: 'row', 'data-id': id, onclick: (e) => { if (e.target !== text) clickLine(id, e); }, ondblclick: (e) => { if (e.target !== text) playSelection(); } }, time, who, text);
  return { el, time, who, text };
}

function castPane() {
  const p = S.p;
  const swap = (i, j) => { [p.characters[i], p.characters[j]] = [p.characters[j], p.characters[i]]; commit(); };
  return [
    ...p.characters.map((c, i) => {
      const mine = p.lines.filter((l) => l.character === c.id);
      return h('div', { cls: 'cast', color: c.color },
        c.portrait ? h('img', { cls: 'face', alt: '', src: media(c.portrait) }) : h('div', { cls: 'face' }, '沒有頭像'),
        h('div', {},
          h('div', { cls: 'r' },
            h('input', { type: 'color', value: c.color, 'aria-label': `${c.name}的顏色`, 'data-k': `col${c.id}`, oninput: (e) => { c.color = e.target.value; e.target.closest('.cast').style.setProperty('--c', c.color); commit(`col${c.id}`, 'pane'); } }),
            h('input', { type: 'text', value: c.name, maxlength: LIMITS.characterName, 'aria-label': '角色名稱', 'data-k': `name${c.id}`, oninput: (e) => { c.name = e.target.value; commit(`name${c.id}`, 'pane'); } }),
            h('button', { onclick: () => select(core.sortLines(mine).map((l) => l.id)), disabled: !mine.length, title: '選取這個角色的所有台詞' }, `${mine.length} 句`)),
          h('div', { cls: 'r' },
            h('button', { onclick: () => grab(c) }, '從畫面擷取頭像'), h('button', { onclick: () => upload(c) }, '上傳圖片'),
            h('button', { onclick: () => swap(i, i - 1), disabled: i === 0, 'aria-label': `${c.name}往上移`, 'data-k': `up${c.id}` }, '↑'),
            h('button', { onclick: () => swap(i, i + 1), disabled: i === p.characters.length - 1, 'aria-label': `${c.name}往下移`, 'data-k': `dn${c.id}` }, '↓'),
            h('button', { onclick: () => removeCharacter(c, mine.length), disabled: p.characters.length < 2 }, '刪除'))));
    }),
    h('div', { cls: 'tools', style: { marginTop: '12px' } }, h('button', {
      'data-k': 'addchar', disabled: p.characters.length >= LIMITS.characters,
      onclick: () => {
        const n = p.characters.length + 1, used = new Set(p.characters.map((c) => c.color));
        p.characters.push({ id: `c${n}-${core.uid().slice(0, 3)}`, name: `角色 ${n}`, color: core.CAST_COLORS.find((c) => !used.has(c)) ?? core.CAST_COLORS[0] });
        commit();
      },
    }, p.characters.length >= LIMITS.characters ? `最多 ${LIMITS.characters} 個角色` : '新增角色')),
  ];
}
async function removeCharacter(c, count) {
  if (count) {
    const others = S.p.characters.filter((x) => x.id !== c.id);
    const to = h('select', {}, others.map((x) => h('option', { value: x.id }, x.name)));
    const go = await ask(`刪除「${c.name}」`, [`這個角色有 ${count} 句台詞。`, h('label', { cls: 'field' }, h('span', {}, '台詞改給'), to)],
      [{ label: '取消', value: null }, { label: '連台詞一起刪除', value: 'drop' }, { label: '轉移台詞並刪除角色', value: 'move', primary: true }]);
    if (!go) return;
    if (go === 'drop') S.p.lines = S.p.lines.filter((l) => l.character !== c.id);
    else for (const l of S.p.lines) if (l.character === c.id) l.character = to.value;
  }
  S.p.characters = S.p.characters.filter((x) => x.id !== c.id);
  S.sel = S.sel.filter((id) => S.p.lines.some((l) => l.id === id));
  commit();
}

function infoPane() {
  const p = S.p;
  const field = (label, el, note) => h('label', { cls: 'field' }, h('span', {}, label), el, note && h('small', {}, note));
  const text = (key, max, area) => h(area ? 'textarea' : 'input', { ...(area ? { rows: 4 } : { type: 'text' }), maxlength: max, value: p[key] ?? '', 'data-k': key, oninput: (e) => { p[key] = e.target.value; commit(key, 'pane'); } });
  const langs = { 'zh-TW': '繁體中文', 'zh-CN': '簡體中文', ja: '日文', en: '英文', ko: '韓文', es: '西班牙文', fr: '法文', de: '德文', pt: '葡萄牙文', it: '義大利文', ru: '俄文', tr: '土耳其文', th: '泰文', vi: '越南文', id: '印尼文' };
  if (!langs[p.language]) langs[p.language] = p.language;
  const tags = p.tags ?? [], custom = p.customTags ?? [];
  const tagBox = h('input', { type: 'text', placeholder: custom.length >= LIMITS.customTags ? '已達上限' : '輸入後按 Enter', disabled: custom.length >= LIMITS.customTags, 'data-k': 'ctag', onkeydown: (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.stopPropagation(); // 加滿後輸入框會停用，別讓 Enter 變成播放快捷鍵
    const tag = core.cleanTag(e.target.value);
    if (!tag) return toast('標籤只能用文字、數字和連字號，至少兩個字');
    if (custom.includes(tag) || core.TAGS[tag]) return toast('已經有這個標籤或分類了');
    p.customTags = [...custom, tag]; commit();
  } });
  return [
    field('標題', text('title', LIMITS.title)),
    field('說明', text('description', LIMITS.description, true)),
    field('製作者', text('credits', 120)),
    h('div', { cls: 'pair' },
      field('台詞語言', h('select', { value: p.language, 'data-k': 'lang', onchange: (e) => { p.language = e.target.value; p.languagePicked = true; commit(); } }, Object.entries(langs).map(([v, t]) => h('option', { value: v }, t)))),
      field('年齡分級', h('select', { value: p.ageRating ?? '', 'data-k': 'age', onchange: (e) => { p.ageRating = e.target.value; commit(); } }, [['', '還沒選'], ['all', '全年齡'], ['16+', '16+'], ['18+', '18+']].map(([v, t]) => h('option', { value: v }, t))))),
    h('div', { cls: 'field' }, h('span', {}, '分類', h('span', {}, `${tags.length} / ${LIMITS.tags}`)), h('div', { cls: 'chips' }, Object.entries(core.TAGS).map(([slug, name]) => h('button', {
      'aria-pressed': String(tags.includes(slug)), 'data-k': `t${slug}`, disabled: !tags.includes(slug) && tags.length >= LIMITS.tags,
      onclick: () => { p.tags = tags.includes(slug) ? tags.filter((t) => t !== slug) : [...tags, slug]; commit(); } }, name)))),
    h('div', { cls: 'field' }, h('span', {}, '自訂標籤', h('span', {}, `${custom.length} / ${LIMITS.customTags}`)), tagBox,
      h('div', { cls: 'chips' }, custom.map((t) => h('button', { 'aria-label': `移除標籤 ${t}`, onclick: () => { p.customTags = custom.filter((x) => x !== t); commit(); } }, `${t} ×`)))),
    h('div', { cls: 'field' }, h('span', {}, '封面時間'), h('div', { cls: 'chips' }, h('button', { onclick: () => player.seek(p.thumbnailMs / 1000) }, `跳到 ${fmt(p.thumbnailMs ?? 0)}`),
      h('button', { 'data-k': 'cover', onclick: () => { p.thumbnailMs = Math.round(nowMs()); commit(); } }, '用目前畫面當封面'))),
  ];
}

function checkPane() {
  const found = core.check(S.p);
  return [
    ...found.map((c) => h('div', { cls: `finding ${c.level}` }, h('b', {}, c.level === 'fail' ? '要修正' : '提醒'), h('span', {}, c.text),
      h('button', { onclick: () => { if (c.tab) { S.tab = c.tab; render(); } else { S.tab = 'lines'; select(c.ids, { seek: true }); } } }, c.ids ? '選取' : '前往'))),
    h('p', { cls: 'dim', style: { marginTop: '12px' } }, found.some((c) => c.level === 'fail') ? '「要修正」的項目會擋住遊戲裡的匯出或發布，但不影響在這裡存檔。' : '沒有會擋住匯出或發布的問題。',
      ' 存檔只會更新專案。要更新收藏庫或工作坊，請在遊戲裡打開這個專案再按更新。'),
  ];
}

function renderInspector() {
  const box = $('inspector'), set = selected(), p = S.p;
  if (!set.length) {
    return rebuild(box, [h('h2', {}, '沒有選取台詞'), h('p', { cls: 'dim' }, '點清單或時間軸上的台詞來編輯。按住 Ctrl 可以多選，按住 Shift 選一整段。')]);
  }
  const one = set.length === 1 ? set[0] : null;
  const same = (f) => { const v = f(set[0]); return set.every((l) => f(l) === v) ? v : undefined; };
  const field = (label, el, right) => h('label', { cls: 'field' }, h('span', {}, label, right), el);
  const all = (fn, key, keep) => { for (const l of selected()) fn(l); commit(key, keep); };
  const flag = (label, on, fn, title) => { const v = same(on); return h('div', { cls: 'field' }, h('label', { cls: 'check', title }, h('input', { type: 'checkbox', checked: v === true, indeterminate: v === undefined, 'data-k': label, onchange: (e) => all((l) => fn(l, e.target.checked)) }), label)); };
  const who = same((l) => l.character);
  const nodes = [
    h('h2', {}, one ? '1 句台詞' : `${set.length} 句台詞`),
    h('div', { cls: 'btns' }, h('button', { onclick: playSelection, 'data-k': 'play' }, '播放'), h('button', { onclick: chorus, 'data-k': 'cho' }, '複製給角色…'), h('button', { onclick: copyDown, 'data-k': 'down', title: 'Ctrl+D' }, '往下複製'), h('button', { onclick: duplicate, 'data-k': 'dup', title: 'Ctrl+Shift+D' }, '往後再製'),
      new Set(set.map((l) => l.character)).size < set.length && h('button', { onclick: merge, title: 'M' }, '合併'), h('button', { onclick: removeLines }, '刪除')),
    field('角色', h('select', { value: who ?? '', 'data-k': 'who', onchange: (e) => assign(e.target.value) }, who === undefined && h('option', { value: '' }, '（多個角色）'), p.characters.map((c) => h('option', { value: c.id }, c.name)))),
  ];
  if (one) {
    const count = h('span', {}, `${one.text.length} / ${LIMITS.lineText}`);
    const line = () => selected()[0];
    nodes.push(field('文字', h('textarea', { rows: 3, maxlength: LIMITS.lineText, value: one.text, 'data-k': 'text', oninput: (e) => { const l = line(); l.text = e.target.value; l.draft = false; count.textContent = `${l.text.length} / ${LIMITS.lineText}`; commit(`text${l.id}`, 'insp'); } }), count));
    for (const [code, byId] of Object.entries(p.translations ?? {})) {
      const t = byId[one.id]?.text;
      if (t && t !== one.text.trim()) nodes.push(h('div', { cls: 'field' }, h('span', {}, `翻譯（${code}）`), h('div', {}, t)));
    }
    for (const [key, label] of [['start_ms', '開始'], ['end_ms', '結束']]) {
      nodes.push(h('div', { cls: 'field' }, h('span', {}, label), h('div', { cls: 'time' },
        h('button', { 'data-k': `${key}-`, 'aria-label': `${label}提早 10 毫秒`, onclick: () => setTime(line(), key, line()[key] - 10) }, '−'),
        h('input', { type: 'text', value: fmt(one[key]), 'aria-label': `${label}時間`, 'data-k': key, onchange: (e) => { const ms = core.parseTime(e.target.value); if (ms === null) { toast('時間格式像 0:12.345'); e.target.value = fmt(line()[key]); } else setTime(line(), key, ms); } }),
        h('button', { 'data-k': `${key}+`, 'aria-label': `${label}延後 10 毫秒`, onclick: () => setTime(line(), key, line()[key] + 10) }, '＋'),
        h('button', { 'data-k': `${key}=`, title: '設成目前播放點', onclick: () => setTime(line(), key, nowMs()) }, '播放點'))));
    }
    nodes.push(h('p', { cls: 'dim num', style: { fontSize: '12px', marginBottom: '12px' } }, `長度 ${((one.end_ms - one.start_ms) / 1000).toFixed(3)} 秒`));
  } else {
    const by = h('input', { type: 'text', value: '100', 'aria-label': '平移毫秒數', 'data-k': 'by' });
    const go = (sign) => { const n = Number(by.value); if (!Number.isFinite(n)) return toast('請輸入毫秒數'); const v = by.value; core.shiftLines(p, S.sel, sign * n); commit(); $('inspector').querySelector('[data-k=by]').value = v; };
    nodes.push(h('div', { cls: 'field' }, h('span', {}, '整組平移（毫秒）'), h('div', { cls: 'time' }, by, h('button', { 'data-k': 'by-', onclick: () => go(-1) }, '提早'), h('button', { 'data-k': 'by+', onclick: () => go(1) }, '延後'))));
  }
  nodes.push(
    field('情緒提示', h('input', { type: 'text', maxlength: 60, value: same((l) => l.emotion ?? '') ?? '', placeholder: same((l) => l.emotion ?? '') === undefined ? '（各句不同）' : '例如：生氣、小聲', 'data-k': 'emo', oninput: (e) => all((l) => { if (e.target.value) l.emotion = e.target.value; else delete l.emotion; }, 'emo', 'insp') })),
    flag('草稿', (l) => l.draft === true, (l, on) => { l.draft = on; }),
    flag('擬音，不是對白', (l) => l.kind === 'sfx', (l, on) => { if (on) l.kind = 'sfx'; else delete l.kind; }),
    flag('合唱，保留原本的人聲', (l) => l.chorus === true, (l, on) => { if (on) { l.chorus = true; delete l.roomUnder; } else delete l.chorus; }, '播放時，原本的人聲會墊在配音下面'));
  const fade = (key, label) => field(label, h('input', { type: 'text', value: String((same((l) => l[key] ?? 0) ?? 0) / 1000), 'data-k': key, onchange: (e) => {
    const s = Number(e.target.value);
    if (!(s >= 0)) return toast('請輸入秒數，例如 0.3');
    all((l) => { const ms = Math.round(Math.min(s * 1000, l.end_ms - l.start_ms)); if (ms > 0) l[key] = ms; else delete l[key]; });
  } }));
  nodes.push(h('div', { cls: 'pair' }, fade('fade_in_ms', '淡入（秒）'), fade('fade_out_ms', '淡出（秒）')), ...fxNodes(set));
  rebuild(box, nodes.filter(Boolean));
}

function fxNodes(set) {
  const sig = JSON.stringify(set[0].fx ?? []);
  const apply = (chain, key, keep) => { for (const l of selected()) { if (chain.length) l.fx = structuredClone(chain); else delete l.fx; } commit(key, keep); };
  if (!set.every((l) => JSON.stringify(l.fx ?? []) === sig)) {
    return [h('div', { cls: 'field' }, h('span', {}, '聲音效果'), h('p', { cls: 'dim' }, '選取的台詞效果不同。'),
      h('button', { onclick: () => apply(JSON.parse(sig)) }, '全部套用第一句的效果'))];
  }
  const chain = JSON.parse(sig);
  const show = (param, v) => (param === 'shift' ? `${v >= 0.5 ? '+' : ''}${Math.round((v * 24 - 12) * 10) / 10}` : param === 'boost' ? `${v >= 0.5 ? '+' : ''}${Math.round(v * 24 - 12)}dB` : param === 'position' ? (Math.abs(v - 0.5) < 0.005 ? '中' : `${v < 0.5 ? '左' : '右'}${Math.round(Math.abs(v - 0.5) * 200)}`) : `${Math.round(v * 100)}`);
  return [
    h('div', { cls: 'field' }, h('span', {}, '聲音效果', h('span', {}, `${chain.length} / ${LIMITS.fx}`)),
      chain.length < LIMITS.fx && h('select', { value: '', 'aria-label': '加入效果', 'data-k': 'addfx', onchange: (e) => apply([...chain, core.newFx(e.target.value)]) }, h('option', { value: '' }, '加入效果…'), Object.entries(core.FX).map(([k, f]) => h('option', { value: k }, f.name))),
      h('small', {}, '這裡聽不到效果，請在遊戲裡試聽。')),
    ...chain.map((u, i) => h('div', { cls: 'fx' }, h('header', {}, core.FX[u.tool]?.name ?? u.tool, h('button', { cls: 'quiet', onclick: () => apply(chain.filter((_, k) => k !== i)) }, '移除')),
      (core.FX[u.tool]?.params ?? []).map((param) => {
        const v = u.params?.[param] ?? core.FX_DEFAULTS[param], out = h('span', { cls: 'num' }, show(param, v));
        return h('label', { cls: 'slide' }, core.FX_PARAMS[param], h('input', { type: 'range', min: 0, max: 1, step: 'any', value: v, oninput: (e) => {
          const n = Math.round(Number(e.target.value) * 100) / 100;
          u.params = { ...u.params, [param]: n }; out.textContent = show(param, n); apply(chain, `fx${i}${param}`, 'insp');
        } }), out);
      }))),
  ];
}

let shown = '';
function caption() {
  const t = nowMs(), on = core.sortLines(S.p.lines).filter((l) => l.start_ms <= t && l.end_ms > t);
  const groups = new Map();
  for (const l of on) { const k = l.text.trim(); groups.set(k, [...(groups.get(k) ?? []), charOf(l.character)]); }
  const key = JSON.stringify([...groups]);
  if (key !== shown) {
    shown = key;
    $('caption').replaceChildren(...[...groups].map(([text, who]) => h('div', { style: { color: who.length === 1 ? who[0].color : '#fff' } }, h('small', {}, who.length > 3 ? `${who.length} 人` : who.map((c) => c.name).join('、')), text)));
  }
  const ids = new Set(on.map((l) => l.id));
  for (const [id, row] of rows) row.el.classList.toggle('now', ids.has(id));
}

/* ---------- 時間軸與鍵盤 ---------- */
const timeline = new Timeline({
  S, player, seek: (ms) => { player.seek(ms / 1000); caption(); }, select, clickLine, commit,
  addLine: (ms, character) => addLine(ms, character),
});

function frame() {
  if (S.p) {
    player.tick($('loop').checked);
    $('clock').textContent = fmt(nowMs());
    $('play').textContent = player.playing ? '暫停' : '播放';
    timeline.head(player.playing);
    if (player.playing) caption();
  }
  requestAnimationFrame(frame);
}

const KEYS = [['空白鍵', '播放或暫停'], ['Enter', '播放選取的台詞'], ['← →', '移動播放點 0.1 秒，加 Shift 為 1 秒'], ['↑ ↓', '選上一句或下一句'], ['N', '在播放點新增台詞'], ['S', '在播放點切開台詞'], ['M', '合併選取的台詞，每個角色各合成一句'],
  ['[ ]', '把開始或結束設成播放點'], ['Alt + ← →', '選取的台詞平移 10 毫秒'], ['1 – 8', '指定角色'], ['Ctrl + ↑ ↓', '選取的台詞移到上一個或下一個角色'], ['Ctrl+D', '同一句往下複製給下一個角色，可以連按'], ['Ctrl+Shift+D', '同一個角色往後再製一份'], ['Ctrl+A', '全選台詞'], ['Delete', '刪除選取的台詞'], ['Ctrl+Z / Ctrl+Y', '復原、重做'], ['Ctrl+S', '存檔'],
  ['時間軸點兩下', '新增台詞'], ['拖曳台詞', '移動、換角色；拖兩端改長度'], ['拖曳時按住 Alt', '暫時不吸附']];
const help = () => ask('快捷鍵', h('dl', {}, KEYS.flatMap(([k, t]) => [h('dt', {}, k), h('dd', {}, t)])));

window.addEventListener('keydown', (e) => {
  if (!S.p || $('dialog').open || e.isComposing) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (ctrl && k === 's') { e.preventDefault(); return void save(); }
  // 打字時也能用，不然瀏覽器會跳出加入書籤
  if (ctrl && k === 'd') { e.preventDefault(); return e.shiftKey ? duplicate() : copyDown(); }
  if (ctrl && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); return moveLanes(e.key === 'ArrowUp' ? -1 : 1); }
  const el = document.activeElement;
  if (el?.matches('textarea, select, input:not([type=checkbox]):not([type=range])')) { if (e.key === 'Escape') el.blur(); return; }
  if (el?.matches('button, input') && (e.key === ' ' || e.key === 'Enter')) return;
  if (el?.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
  const run = (fn) => { e.preventDefault(); fn(); };
  if (ctrl) {
    if (k === 'z') run(() => step(e.shiftKey ? 1 : -1));
    else if (k === 'y') run(() => step(1));
    else if (k === 'a') run(() => select(core.sortLines(S.p.lines).map((l) => l.id)));
    return;
  }
  const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (dir && e.altKey) return run(() => { if (core.shiftLines(S.p, S.sel, dir * 10)) commit('nudge'); });
  if (e.altKey) return;
  if (dir) return run(() => { player.seek(player.now + dir * (e.shiftKey ? 1 : 0.1)); caption(); });
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return run(() => {
    const order = core.sortLines(S.p.lines).map((l) => l.id), i = order.indexOf(S.sel[0]);
    const to = order[core.clamp(i + (e.key === 'ArrowUp' ? -1 : 1), 0, order.length - 1)];
    if (to) select([to], { seek: true });
  });
  if (/^[1-8]$/.test(e.key)) return run(() => assign(S.p.characters[e.key - 1]?.id));
  const act = { ' ': togglePlay, enter: playSelection, n: () => addLine(), s: split, m: merge, '[': () => edge('start_ms'), ']': () => edge('end_ms'), delete: removeLines, backspace: removeLines, escape: () => select([]), '?': help }[k];
  if (act) run(act);
});

$('back').onclick = leave;
$('save').onclick = () => save();
$('undo').onclick = () => step(-1);
$('redo').onclick = () => step(1);
$('help').onclick = help;
$('backups').onclick = backups;
$('play').onclick = togglePlay;
$('add').onclick = () => addLine();
$('split').onclick = split;
$('mix').onchange = (e) => player.retune(() => { player.mix = e.target.value; });
$('rate').onchange = (e) => player.retune(() => { player.rate = Number(e.target.value); });
window.addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });
window.addEventListener('hashchange', () => location.reload());

const wanted = decodeURIComponent(location.hash.slice(1));
if (wanted) open(wanted); else shelf();
requestAnimationFrame(frame);
