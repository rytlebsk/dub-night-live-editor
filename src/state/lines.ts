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
import { t } from '../i18n';

const { LIMITS } = core;

function full(extra = 1) {
  const over = project.value.lines.length + extra > LIMITS.lines;
  if (over) toast(t('notices.lineLimit', { max: LIMITS.lines }));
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
  const count = gone.length, key = hint('undo');
  toast(key ? t('notices.deletedWithKey', { count, key }) : t('notices.deleted', { count }));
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
  if (!state.sel.length) return toast(t('notices.selectFirst'));
  if (project.value.characters.length < 2) return toast(t('notices.oneCharacter'));
  const { copy, apply } = draft();
  const { ids, made } = core.copyDown(copy, state.sel);
  if (copy.lines.length > LIMITS.lines) return toast(t('notices.copyOverLimit', { max: LIMITS.lines }));
  if (made.length) apply(); else toast(t('notices.allHaveIt'));
  state.sel = ids; commit();
  void reveal(made.at(-1));
}

export async function chorus() {
  record('chorus');
  const to = await openDialog<string[]>(ChorusDialog, { count: state.sel.length, characters: project.value.characters });
  if (!to) return;
  const { copy, apply } = draft();
  const made = core.copyToCharacters(copy, state.sel, to);
  if (copy.lines.length > LIMITS.lines) return toast(t('notices.copyOverLimit', { max: LIMITS.lines }));
  apply(); // 沒有新增時，也可能把原本就相同的幾句標成同一組
  state.sel = [...state.sel, ...made];
  const changed = commit();
  toast(made.length ? t('notices.added', { count: made.length }) : changed ? t('notices.markedChorus') : t('notices.nothingToAdd'));
}

/* ---------- 切開、合併、換角色、時間 ---------- */
export function split() {
  record('split');
  const now = nowMs();
  const targets = (state.sel.length ? selected.value : project.value.lines).filter((l) => l.start_ms < now && l.end_ms > now);
  if (!targets.length) return toast(t('notices.notOnLine'));
  if (full(targets.length)) return;
  const { copy, apply } = draft();
  const made = core.splitLines(copy, targets.map((l) => l.id), now);
  if (!made.length) return toast(t('notices.tooCloseToSplit'));
  apply(); state.sel = made; commit();
}

export function merge() {
  record('merge');
  const { copy, apply } = draft();
  const ids = core.mergeLines(copy, state.sel);
  if (!ids) return toast(t('notices.mergeNeedsTwo'));
  if (ids === 'long') return toast(t('notices.mergeTooLong', { max: LIMITS.lineText }));
  if (ids === 'long-translation') return toast(t('notices.mergeTranslationTooLong', { max: LIMITS.translation }));
  apply(); state.sel = ids; commit();
}

export function moveLanes(dir: -1 | 1) {
  record('moveLanes');
  if (!state.sel.length) return toast(t('notices.selectFirst'));
  if (!core.moveLanes(project.value, state.sel, dir)) return toast(dir < 0 ? t('notices.alreadyTop') : t('notices.alreadyBottom'));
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
  const [line, more] = selected.value, now = Math.round(nowMs());
  if (!line) return toast(t('notices.selectFirst'));
  if (!more) return setTime(line, edge, now);
  // 多選時各自對齊；對齊後會太短的句子不動
  const fits = selected.value.filter((l) => (edge === 'start_ms' ? l.end_ms - now : now - l.start_ms) >= LIMITS.minLineMs);
  for (const l of fits) l[edge] = now;
  commit();
  const skipped = selected.value.length - fits.length;
  if (skipped) toast(t('notices.skippedShort', { count: skipped }));
}
// 選取的台詞同一端一起提早或延後，規則和拖兩端相同
export function trim(edge: Edge, ms: number, key: string | null = null) {
  record('trim');
  if (!state.sel.length) return toast(t('notices.selectFirst'));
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
  toast(n ? t('notices.replaced', { count: n }) : t('notices.notFound'));
}

export async function addCues(cues: readonly Cue[], title: string) {
  record('addCues');
  if (!cues.length) return toast(t('notices.noCues'));
  const p = project.value;
  const answer = await openDialog<{ mode: 'add' | 'replace'; character: string; skipEvents: boolean }>(CuesDialog,
    { title, cues, characters: p.characters, canReplace: p.lines.length > 0 });
  if (!answer) return;
  const made = core.linesFromCues(p, cues, answer.character, { skipEvents: answer.skipEvents });
  const base = answer.mode === 'replace' ? [] : p.lines;
  if (base.length + made.length > LIMITS.lines) return toast(t('notices.cuesOverLimit', { max: LIMITS.lines }));
  p.lines = [...base, ...made]; state.sel = [];
  commit();
  toast(t('notices.cuesAdded', { count: made.length }));
}

export const importSrt = async (file: File) => addCues(core.parseSrt(await file.text(), project.value.characters), t('cuesDialog.importTitle', { file: file.name }));
export const exportSrt = () => downloadText(core.toSrt(project.value), project.value.title, '.srt');

export async function exportCsv() {
  record('exportCsv');
  const go = await ask<'all' | 'grouped'>(t('csv.exportTitle'), t('csv.exportText'),
    [CANCEL, { label: t('csv.eachLine'), value: 'all' }, { label: t('csv.grouped'), value: 'grouped', primary: true }]);
  if (go) downloadText(core.toCsv(project.value, { grouped: go === 'grouped' }), project.value.title, go === 'grouped' ? t('csv.groupedFile') : '.lines.csv');
}

export async function importCsv(file: File) {
  record('importCsv');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
  catch { return void ask(t('csv.unreadable'), t('csv.notUtf8')); }
  const { copy, apply } = draft();
  const r = core.applyCsv(copy, text);
  if (r.error !== undefined) return void ask(t('csv.unreadable'), r.error);
  apply(); commit();
  const parts = [r.original && t('csv.changedLines', { count: r.original }), ...Object.entries(r.translated).map(([code, count]) => t('csv.changedTranslations', { code, count })), r.unknown && t('csv.skippedRows', { count: r.unknown })].filter(Boolean);
  toast(parts.length ? t('csv.done', { changes: parts.join(t('csv.separator')) }) : t('csv.nothingNew'));
}
