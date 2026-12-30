import { computed, reactive, watch } from 'vue';
import * as core from '../core/core.js';
import type { Line, TranslationIssue } from '../core/core.js';
import { hint } from './commands';
import { CANCEL, ask } from './dialogs';
import { commit, project, sorted, state } from './editor';
import { record } from '../lib/log';

export type Filter = 'all' | TranslationIssue;

const view = reactive({
  code: '', filter: 'all' as Filter,
  editing: new Set<string>(), // 正在輸入的那一列有哪幾句。輸入途中不和別列合併
  kept: new Set<string>(), // 選了篩選之後編輯過的句子。填好了也留在畫面上，重新選篩選才整理
});
watch(() => state.id, () => show('', 'all'), { flush: 'sync' });

export const codes = computed(() => core.translationCodes(project.value));
export const code = computed(() => (codes.value.includes(view.code) ? view.code : codes.value[0]));
export const filter = computed(() => view.filter);
export const statuses = computed(() => new Map(codes.value.map((c) => [c, core.translationStatus(project.value, c)])));
export const addable = computed(() => Object.keys(core.LANGUAGES)
  .filter((c) => ![project.value.language, ...codes.value].some((x) => core.sameLanguage(x, c))));

const groups = computed(() => core.lineGroups(project.value));
const sameRow = (a: readonly Line[] | undefined, b: readonly Line[]) => a?.length === b.length && b.every((l, i) => l === a[i]);
// 內容沒變的列沿用舊陣列，打字時只有那一列要更新
export const rows = computed<Line[][]>((old) => {
  if (!code.value) return [];
  const { filter: by, kept, editing } = view, issues = by === 'all' ? null : new Set(statuses.value.get(code.value)![by]);
  const all = core.translationRows(groups.value, project.value.translations?.[code.value], editing);
  const next = issues ? all.filter((row) => row.some((l) => issues.has(l.id) || kept.has(l.id))) : all;
  return next.map((row, i) => (sameRow(old?.[i], row) ? old![i]! : row));
});
// 改這一句的翻譯時，會一起改到的句子
export function rowOf(line: Line, language: string): Line[] {
  const group = groups.value.find((g) => g.includes(line)) ?? [line];
  return core.translationRows([group], project.value.translations?.[language], view.editing).find((row) => row.includes(line))!;
}
export const entryOf = (line: Line, language: string) => project.value.translations?.[language]?.[line.id];

export function show(language: string, by: Filter) { view.code = language; view.filter = by; view.kept.clear(); view.editing.clear(); }

const idsOf = (lines: readonly Line[]) => lines.map((l) => l.id);
export function startEditing(lines: readonly Line[]) { view.editing = new Set(idsOf(lines)); for (const l of lines) view.kept.add(l.id); }
export const stopEditing = () => { view.editing = new Set(); };

export function type(language: string, lines: readonly Line[], text: string) {
  core.setTranslation(project.value, language, idsOf(lines), text);
  commit(`translation-${language}-${lines[0]!.id}`);
}
export function keep(language: string, lines: readonly Line[]) {
  record('keepTranslation');
  for (const l of lines) view.kept.add(l.id);
  core.keepTranslation(project.value, language, idsOf(lines));
  commit();
}

export function add(language: string) {
  record('addLanguage');
  if (!core.addLanguage(project.value, language)) return;
  commit();
  show(language, 'all');
}
export async function remove(language: string) {
  record('removeLanguage');
  const name = core.languageName(language), undo = hint('undo');
  const text = `會刪掉${name}的 ${statuses.value.get(language)!.done} 句譯文。${undo ? `之後可以按 ${undo} 復原。` : '之後可以復原。'}`;
  if (!await ask<true>(`移除${name}翻譯`, text, [CANCEL, { label: '移除', value: true, primary: true }])) return;
  core.removeLanguage(project.value, language);
  commit();
  show('', 'all');
}
export const hasLines = computed(() => sorted.value.length > 0);
