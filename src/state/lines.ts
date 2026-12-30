import { nextTick } from 'vue';
import * as core from '../core/core.js';
import type { Cue, Edge, Line } from '../core/core.js';
import ChorusDialog from '../components/dialogs/ChorusDialog.vue';
import CuesDialog from '../components/dialogs/CuesDialog.vue';
import ReplaceDialog from '../components/dialogs/ReplaceDialog.vue';
import { downloadText } from '../lib/files';
import { hint } from './commands';
import { CANCEL, ask, openDialog } from './dialogs';
import { commit, draft, project, select, selected, state } from './editor';
import { reveal as revealPanel } from './panels';
import { isPlaying, isWaiting, loop, nowMs, play, stop } from './playback';
import { settings } from './settings';
import { reveal } from './timeline';
import { toast } from './toasts';
import { record } from '../lib/log';

const { LIMITS } = core;

function full(extra = 1) {
  const over = project.value.lines.length + extra > LIMITS.lines;
  if (over) toast(`台詞上限是 ${LIMITS.lines} 句`);
  return over;
}

/* ---------- 新增、刪除、複製 ---------- */
export function addLine(ms = nowMs(), character = selected.value[0]?.character) {
  record('addLine');
  if (full()) return;
  const line = core.newLine(project.value, ms, character);
  project.value.lines.push(line);
  if (!settings.typeAfterAdd) { // 只選取，可以接著新增或播放
    select([line.id]);
    commit();
    const at = document.activeElement;
    if (at instanceof HTMLButtonElement) at.blur(); // 焦點留在按鈕上的話，空白鍵會變成再按一次
    return;
  }
  state.sel = [line.id]; state.anchor = line.id; state.tab = 'lines';
  commit();
  revealPanel('inspector'); // 新增後要能直接打字
  void nextTick(() => document.querySelector<HTMLElement>('#inspector textarea')?.focus());
}

export function removeLines() {
  record('removeLines');
  const gone = state.sel;
  if (!gone.length) return;
  core.removeLines(project.value, gone);
  state.sel = [];
  commit();
  const undo = hint('undo');
  toast(`已刪除 ${gone.length} 句${undo ? `，按 ${undo} 復原` : ''}`);
}

export function duplicate() {
  record('duplicate');
  if (!state.sel.length || full(state.sel.length)) return;
  const last = Math.max(...selected.value.map((l) => l.end_ms));
  const { copy, apply } = draft();
  const made = core.duplicateLines(copy, state.sel, Math.max(nowMs(), last));
  apply(); state.sel = made; commit();
}

export function copyDown() {
  record('copyDown');
  if (!state.sel.length) return toast('請先選取台詞');
  if (project.value.characters.length < 2) return toast('只有一個角色，請先在「角色」分頁新增');
  const { copy, apply } = draft();
  const { ids, made } = core.copyDown(copy, state.sel);
  if (copy.lines.length > LIMITS.lines) return toast(`會超過 ${LIMITS.lines} 句的上限，沒有複製`);
  if (made.length) apply(); else toast('所有角色都已經有這句了');
  state.sel = ids; commit();
  void reveal(made.at(-1));
}

export async function chorus() {
  record('chorus');
  const to = await openDialog<string[]>(ChorusDialog, { count: state.sel.length, characters: project.value.characters });
  if (!to) return;
  const { copy, apply } = draft();
  const made = core.copyToCharacters(copy, state.sel, to);
  if (copy.lines.length > LIMITS.lines) return toast(`會超過 ${LIMITS.lines} 句的上限，沒有複製`);
  apply(); // 沒有新增時，也可能把原本就相同的幾句標成同一組
  state.sel = [...state.sel, ...made];
  const changed = commit();
  toast(made.length ? `新增了 ${made.length} 句` : changed ? '沒有新增台詞，已標成同一組合唱' : '沒有需要新增的台詞');
}

/* ---------- 切開、合併、換角色、時間 ---------- */
export function split() {
  record('split');
  const t = nowMs();
  const targets = (state.sel.length ? selected.value : project.value.lines).filter((l) => l.start_ms < t && l.end_ms > t);
  if (!targets.length) return toast('播放點不在台詞上');
  if (full(targets.length)) return;
  const { copy, apply } = draft();
  const made = core.splitLines(copy, targets.map((l) => l.id), t);
  if (!made.length) return toast('太靠近頭尾，切不開');
  apply(); state.sel = made; commit();
}

export function merge() {
  record('merge');
  const { copy, apply } = draft();
  const ids = core.mergeLines(copy, state.sel);
  if (!ids) return toast('要選取同一個角色的兩句以上才能合併');
  if (ids === 'long') return toast(`合併後會超過 ${LIMITS.lineText} 字，沒有合併`);
  if (ids === 'long-translation') return toast(`合併後有譯文會超過 ${LIMITS.translation} 字，沒有合併`);
  apply(); state.sel = ids; commit();
}

export function moveLanes(dir: -1 | 1) {
  record('moveLanes');
  if (!state.sel.length) return toast('請先選取台詞');
  if (!core.moveLanes(project.value, state.sel, dir)) return toast(dir < 0 ? '已經在最上面的角色' : '已經在最下面的角色');
  commit();
  void reveal(state.sel[0]);
}

export function assign(character: string | undefined) {
  record('assign');
  if (!character || !state.sel.length) return;
  core.assignLines(project.value, state.sel, character);
  editSelected((l) => { l.draft = false; });
}

// 對每一句選取的台詞做同樣的修改
export function editSelected(change: (l: Line) => void, key: string | null = null) {
  selected.value.forEach(change);
  commit(key);
}

export function setTime(l: Line, edge: Edge, ms: number) {
  if (edge === 'start_ms') l.start_ms = Math.round(core.clamp(ms, 0, l.end_ms - LIMITS.minLineMs));
  else l.end_ms = Math.round(core.clamp(ms, l.start_ms + LIMITS.minLineMs, project.value.durationMs));
  commit();
}
export function trimToPlayhead(edge: Edge) {
  record('trimToPlayhead');
  const [line, more] = selected.value, t = Math.round(nowMs());
  if (!line) return toast('請先選取台詞');
  if (!more) return setTime(line, edge, t);
  // 多選時各自對齊；對齊後會太短的句子不動
  const fits = selected.value.filter((l) => (edge === 'start_ms' ? l.end_ms - t : t - l.start_ms) >= LIMITS.minLineMs);
  for (const l of fits) l[edge] = t;
  commit();
  const skipped = selected.value.length - fits.length;
  if (skipped) toast(`略過 ${skipped} 句，對齊播放點後會太短`);
}
// 選取的台詞同一端一起提早或延後，規則和拖兩端相同
export function trim(edge: Edge, ms: number, key: string | null = null) {
  record('trim');
  if (!state.sel.length) return toast('請先選取台詞');
  if (core.trimLines(project.value, state.sel, edge, ms)) commit(key);
}
export function shift(ms: number, key: string | null = null) {
  record('shift');
  if (core.shiftLines(project.value, state.sel, ms)) commit(key);
}

/* ---------- 播放 ---------- */
export function playSelection() {
  record('playSelection');
  const first = selected.value[0];
  if (first) play({ start: first.start_ms / 1000, end: Math.max(...selected.value.map((l) => l.end_ms)) / 1000 });
}
export function togglePlay() {
  record('togglePlay');
  if (isPlaying() || isWaiting()) stop();
  else if (loop.value && state.sel.length) playSelection();
  else play();
}

/* ---------- 取代、字幕、CSV ---------- */
export async function replaceText() {
  record('replaceText');
  const answer = await openDialog<{ find: string; to: string; only: boolean }>(ReplaceDialog, { count: state.sel.length });
  if (!answer?.find) return;
  const n = core.replaceText(project.value, state.sel.length && answer.only ? state.sel : null, answer.find, answer.to);
  commit();
  toast(n ? `改了 ${n} 句` : '找不到這段文字');
}

export async function addCues(cues: readonly Cue[], title: string) {
  record('addCues');
  if (!cues.length) return toast('沒有讀到任何字幕');
  const p = project.value;
  const answer = await openDialog<{ mode: 'add' | 'replace'; character: string; skipEvents: boolean }>(CuesDialog,
    { title, cues, characters: p.characters, canReplace: p.lines.length > 0 });
  if (!answer) return;
  const made = core.linesFromCues(p, cues, answer.character, { skipEvents: answer.skipEvents });
  const base = answer.mode === 'replace' ? [] : p.lines;
  if (base.length + made.length > LIMITS.lines) return toast(`會超過 ${LIMITS.lines} 句的上限，沒有加入`);
  p.lines = [...base, ...made]; state.sel = [];
  commit();
  toast(`加入了 ${made.length} 句`);
}

export const importSrt = async (file: File) => addCues(core.parseSrt(await file.text(), project.value.characters), `匯入 ${file.name}`);
export const exportSrt = () => downloadText(core.toSrt(project.value), project.value.title, '.srt');

export async function exportCsv() {
  record('exportCsv');
  const go = await ask<'all' | 'grouped'>('匯出 CSV', '格式和遊戲的翻譯 CSV 相同。手動填歌詞時選「合唱一列」，填一次就會套用到整組；交給遊戲讀取時選「每句一列」。',
    [CANCEL, { label: '每句一列', value: 'all' }, { label: '合唱一列', value: 'grouped', primary: true }]);
  if (go) downloadText(core.toCsv(project.value, { grouped: go === 'grouped' }), project.value.title, go === 'grouped' ? '.歌詞對照.csv' : '.lines.csv');
}

export async function importCsv(file: File) {
  record('importCsv');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
  catch { return void ask('讀不了這個 CSV', '檔案不是 UTF-8 編碼，日文可能已經遺失。請在 Excel 用「另存新檔」選「CSV UTF-8（逗號分隔）」，確認日文還在，再匯入一次。'); }
  const { copy, apply } = draft();
  const r = core.applyCsv(copy, text);
  if (r.error !== undefined) return void ask('讀不了這個 CSV', r.error);
  apply(); commit();
  const parts = [r.original && `台詞改了 ${r.original} 句`, ...Object.entries(r.translated).map(([c, n]) => `${c} 翻譯 ${n} 句`), r.unknown && `略過 ${r.unknown} 列對不上的`].filter(Boolean);
  toast(parts.length ? `${parts.join('，')}。記得存檔` : '檔案裡沒有新的內容');
}
