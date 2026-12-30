import { computed, reactive, watch } from 'vue';
import * as core from '../core/core.js';
import type { Line, TranslationIssue } from '../core/core.js';
import { hint } from './commands';
import { CANCEL, ask } from './dialogs';
import { commit, project, sorted, state } from './editor';
import { record } from '../lib/log';
import { t } from '../i18n';

export type Filter = 'all' | TranslationIssue;

const view = reactive({
  code: '', filter: 'all' as Filter,
  editing: { code: '', ids: new Set<string>(), room: 0 }, // 正在輸入哪個語言的哪幾句，輸入途中不和別列合併。room 是最多幾個字
  kept: new Set<string>(), // 選了篩選之後編輯過的句子。填好了也留在畫面上，重新選篩選才整理
});
watch(() => state.id, () => show('', 'all'), { flush: 'sync' });
const editingIn = (language: string) => (view.editing.code === language ? view.editing.ids : undefined);

export const codes = computed(() => core.translationCodes(project.value));
export const code = computed(() => (codes.value.includes(view.code) ? view.code : codes.value[0]));
export const filter = computed(() => view.filter);
export const statuses = computed(() => new Map(codes.value.map((c) => [c, core.translationStatus(project.value, c)])));
export const addable = computed(() => core.LANGUAGES
  .filter((c) => ![project.value.language, ...codes.value].some((x) => core.sameLanguage(x, c))));

const groups = computed(() => core.lineGroups(project.value));
const sameRow = (a: readonly Line[] | undefined, b: readonly Line[]) => a?.length === b.length && b.every((l, i) => l === a[i]);
// 內容沒變的列沿用舊陣列，打字時只有那一列要更新
export const rows = computed<Line[][]>((old) => {
  if (!code.value) return [];
  const { filter: by, kept } = view, issues = by === 'all' ? null : new Set(statuses.value.get(code.value)![by]);
  const all = core.translationRows(groups.value, project.value.translations?.[code.value], editingIn(code.value));
  const next = issues ? all.filter((row) => row.some((l) => issues.has(l.id) || kept.has(l.id))) : all;
  return next.map((row, i) => (sameRow(old?.[i], row) ? old![i]! : row));
});
// 改這一句的翻譯時，會一起改到的句子
export function rowOf(line: Line, language: string): Line[] {
  const group = groups.value.find((g) => g.includes(line)) ?? [line];
  return core.translationRows([group], project.value.translations?.[language], editingIn(language)).find((row) => row.includes(line))!;
}
export const entryOf = (line: Line, language: string) => project.value.translations?.[language]?.[line.id];

export function show(language: string, by: Filter) { view.code = language; view.filter = by; view.kept.clear(); stopEditing(); }

const idsOf = (lines: readonly Line[]) => lines.map((l) => l.id);
export function startEditing(language: string, lines: readonly Line[]) { view.editing = { code: language, ids: new Set(idsOf(lines)), room: core.translationRoom(entryOf(lines[0]!, language)?.text) }; }
export function stopEditing() { view.editing = { code: '', ids: new Set(), room: 0 }; }
// 過長的譯文在輸入途中維持開始時的上限，離開後才縮小：輸入法會先刪掉選取的字再組字，中途變短不能算
export const roomOf = (line: Line, language: string) => Math.max(core.translationRoom(entryOf(line, language)?.text), editingIn(language)?.has(line.id) ? view.editing.room : 0);
// 篩選只看翻譯頁的語言，在檢視欄改別的語言不算
function keepShown(language: string, lines: readonly Line[]) { if (language === code.value) for (const l of lines) view.kept.add(l.id); }

export function type(language: string, lines: readonly Line[], e: Event) {
  const box = e.target as HTMLTextAreaElement, { inputType, isComposing } = e as InputEvent;
  // 輸入框自己的復原和重做不受 maxlength 限制，之前的內容再長也照樣放回去
  const room = inputType?.startsWith('history') ? Math.max(core.LIMITS.translation, box.value.length) : roomOf(lines[0]!, language);
  if (box.value.length > room) {
    // 輸入法選字途中會暫時超過，選完後瀏覽器會去掉放不下的字，再通知一次
    if (!isComposing) box.value = entryOf(lines[0]!, language)?.text ?? '';
    return;
  }
  keepShown(language, lines);
  core.setTranslation(project.value, language, idsOf(lines), box.value, room);
  commit(`translation-${language}-${lines[0]!.id}`);
}
export function keep(language: string, lines: readonly Line[]) {
  record('keepTranslation');
  keepShown(language, lines);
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
  const vars = { language: core.languageName(language), count: statuses.value.get(language)!.done }, key = hint('undo');
  const text = key ? t('translations.removeTextWithKey', { ...vars, key }) : t('translations.removeText', vars);
  if (!await ask<true>(t('translations.removeTitle', vars), text, [CANCEL, { label: t('translations.removeConfirm'), value: true, primary: true }])) return;
  core.removeLanguage(project.value, language);
  commit();
  show('', 'all');
}
export const hasLines = computed(() => sorted.value.length > 0);
