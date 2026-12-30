import { computed, nextTick, reactive, ref, toRaw } from 'vue';
import * as core from '../core/core.js';
import type { Character, Line, Project } from '../core/core.js';
import { record } from '../lib/log';
import { isPlaying, seek } from './playback';

export type Tab = 'lines' | 'translations' | 'cast' | 'info' | 'check';

// 目前開著的專案與選取。只有一個專案，所以直接用模組層級的狀態，不需要 Pinia。
export const state = reactive({
  id: null as string | null,
  project: null as Project | null,
  hash: '',
  sel: [] as string[],
  anchor: null as string | null,
  tab: 'lines' as Tab,
  saving: false,
});
// 只在編輯器畫面裡使用，這時專案一定存在
export const project = computed(() => state.project!);

/* ---------- 衍生資料 ---------- */
// 順序沒變就沿用同一個陣列，打字時清單不必重新比對
export const sorted = computed<Line[]>((old) => {
  const next = core.sortLines(project.value.lines);
  return old?.length === next.length && next.every((l, i) => l === old[i]) ? old : next;
});
export const selection = computed(() => new Set(state.sel));
export const selected = computed(() => sorted.value.filter((l) => selection.value.has(l.id)));
const cast = computed(() => new Map(project.value.characters.map((c) => [c.id, c])));
export const characterOf = (id: string): Character => cast.value.get(id)!;

/* ---------- 復原紀錄 ---------- */
// 每一步存一份可編輯欄位的 JSON。內容不需要響應式，只有位置和長度要通知畫面。
let steps: string[] = [];
let lastKey: string | null = null, lastAt = 0;
const history = reactive({ at: 0, length: 0, now: '', saved: '' });
const sync = (at: number) => { history.at = at; history.length = steps.length; history.now = steps[at] ?? ''; };

export const canUndo = computed(() => history.at > 0);
export const canRedo = computed(() => history.at < history.length - 1);
export const dirty = computed(() => state.project !== null && history.now !== history.saved);
// 手動存檔後的修改要另起一步，才能復原到存檔時的樣子；自動存檔不打斷正在合併的那一步
let sealed = '';
export const markSaved = (snapshot = history.now, auto = false) => { history.saved = snapshot; if (!auto) sealed = snapshot; };

export function snapshot() {
  const p = toRaw(state.project!);
  return JSON.stringify(Object.fromEntries(core.EDITABLE.map((k) => [k, p[k]])));
}

function overwrite(from: Partial<Project>) {
  const p = state.project as unknown as Record<string, unknown>;
  for (const k of core.EDITABLE) if (from[k] === undefined) delete p[k]; else p[k] = from[k];
}

const dropMissing = (p: Project) => { const ids = new Set(p.lines.map((l) => l.id)); state.sel = state.sel.filter((id) => ids.has(id)); };

export function adopt(id: string, p: Project, hash: string) {
  if (state.id !== id) { state.sel = []; state.anchor = null; }
  state.id = id; state.project = p; state.hash = hash;
  steps = [snapshot()]; lastKey = null;
  sync(0); markSaved();
  dropMissing(p);
}

export function close() { state.id = null; state.project = null; }

// 每次修改後呼叫。key 相同的連續修改（打字、拉滑桿）合併成一步復原。
// 回傳有沒有真的改變。
export function commit(key: string | null = null) {
  const s = snapshot();
  if (s === history.now) return false;
  const merge = key !== null && key === lastKey && Date.now() - lastAt < 1200 && history.at > 0 && history.now !== sealed;
  let at = history.at;
  steps.length = at + 1;
  if (merge) steps[at] = s;
  else { steps.push(s); at++; if (steps.length > 300) { steps.shift(); at--; } }
  lastKey = key; lastAt = Date.now();
  sync(at);
  return true;
}

export function step(d: -1 | 1) {
  const to = history.at + d, s = steps[to];
  if (s === undefined) return;
  record(d < 0 ? 'undo' : 'redo');
  lastKey = null;
  sync(to);
  overwrite(JSON.parse(s));
  dropMissing(state.project!);
}

// core.js 有些操作會用 structuredClone，不能直接吃響應式物件；
// 先在一份普通的複本上做，apply 才換上去，不 apply 就等於沒發生。
export function draft() {
  const copy: Project = { ...toRaw(state.project!), ...JSON.parse(snapshot()) };
  return { copy, apply: () => overwrite(copy) };
}

/* ---------- 選取 ---------- */
export function select(ids: string[], options: { seek?: boolean } = {}) {
  state.sel = ids; state.anchor = ids.at(-1) ?? null;
  const first = ids[0];
  if (first === undefined) return;
  if (options.seek && !isPlaying()) seek(project.value.lines.find((l) => l.id === first)!.start_ms);
  void nextTick(() => document.querySelector(`.row[data-id="${CSS.escape(first)}"]`)?.scrollIntoView({ block: 'nearest' }));
}

// 選取一句（或合唱的一組）並跳到它的開頭，播放中也跳
export function jumpTo(id: string | string[]) {
  const ids = [id].flat();
  select(ids);
  seek(project.value.lines.find((l) => l.id === ids[0])!.start_ms);
}

// 點台詞只選取，不動播放點；Alt+點才跳過去
export function clickLine(id: string | string[], e: MouseEvent) {
  const ids = [id].flat();
  if (e.shiftKey && state.anchor) {
    const keep = state.anchor, order = sorted.value.map((l) => l.id);
    const at = [keep, ...ids].map((x) => order.indexOf(x));
    select(order.slice(Math.min(...at), Math.max(...at) + 1));
    state.anchor = keep;
  } else if (e.ctrlKey || e.metaKey) {
    const others = state.sel.filter((x) => !ids.includes(x));
    select(ids.every((x) => selection.value.has(x)) ? others : [...others, ...ids]);
  } else if (e.altKey) jumpTo(ids);
  else select(ids);
}

export const view = ref<'none' | 'shelf' | 'editor'>('none');
