import { computed } from 'vue';
import SettingsDialog from '../components/dialogs/SettingsDialog.vue';
import { clamp } from '../core/core.js';
import { labelOf, resolve } from '../lib/keys';
import type { Release } from '../lib/api';
import { record } from '../lib/log';
import { openDialog } from './dialogs';
import { offerUpdate } from './updates';
import { project, select, sorted, state, step } from './editor';
import * as lines from './lines';
import { nowMs, seek } from './playback';
import { save } from './session';
import { settings } from './settings';

// typing：在輸入框裡也能用，不然瀏覽器會跳出存檔或加入書籤
interface Command { name: string; keys: string[]; run: () => unknown; typing?: boolean }

export const showSettings = async (start: 'general' | 'keys' = 'general') => {
  record('settings');
  const found = await openDialog<Release>(SettingsDialog, { start }); // 在設定裡找到新版、按了查看
  if (found) void offerUpdate(found);
};
const move = (ms: number) => () => seek(nowMs() + ms);
function selectNeighbour(d: -1 | 1) {
  const order = sorted.value, i = order.findIndex((l) => l.id === state.sel[0]);
  const to = order[clamp(i + d, 0, order.length - 1)];
  if (to) select([to.id], { seek: true });
}

// 所有指令。按鍵處理、快捷鍵視窗和按鈕上的提示都從這裡來。編號會存進設定，不要改名。
const COMMANDS = {
  play: { name: '播放或暫停', keys: ['Space'], run: lines.togglePlay },
  playSelection: { name: '播放選取的台詞', keys: ['Enter'], run: lines.playSelection },
  back: { name: '播放點往前 0.1 秒', keys: ['ArrowLeft'], run: move(-100) },
  forward: { name: '播放點往後 0.1 秒', keys: ['ArrowRight'], run: move(100) },
  backMore: { name: '播放點往前 1 秒', keys: ['Shift+ArrowLeft'], run: move(-1000) },
  forwardMore: { name: '播放點往後 1 秒', keys: ['Shift+ArrowRight'], run: move(1000) },
  previous: { name: '選上一句', keys: ['ArrowUp'], run: () => selectNeighbour(-1) },
  next: { name: '選下一句', keys: ['ArrowDown'], run: () => selectNeighbour(1) },
  selectAll: { name: '全選台詞', keys: ['Ctrl+A'], run: () => select(sorted.value.map((l) => l.id)) },
  deselect: { name: '取消選取', keys: ['Escape'], run: () => select([]) },
  add: { name: '在播放點新增台詞', keys: ['N'], run: () => lines.addLine() },
  split: { name: '在播放點切開台詞', keys: ['S'], run: lines.split },
  merge: { name: '合併選取的台詞，每個角色各合成一句', keys: ['M'], run: lines.merge },
  remove: { name: '刪除選取的台詞', keys: ['Delete', 'Backspace'], run: lines.removeLines },
  copyDown: { name: '同一句往下複製給下一個角色，可以連按', keys: ['Ctrl+D'], run: lines.copyDown, typing: true },
  duplicate: { name: '同一個角色往後再製一份', keys: ['Ctrl+Shift+D'], run: lines.duplicate, typing: true },
  startHere: { name: '開頭對齊播放點', keys: ['['], run: () => lines.trimToPlayhead('start_ms') },
  endHere: { name: '結尾對齊播放點', keys: [']'], run: () => lines.trimToPlayhead('end_ms') },
  startEarlier: { name: '開頭提早 10 毫秒', keys: ['Shift+,'], run: () => lines.trim('start_ms', -10, 'trim-start') },
  startLater: { name: '開頭延後 10 毫秒', keys: ['Shift+.'], run: () => lines.trim('start_ms', 10, 'trim-start') },
  endEarlier: { name: '結尾提早 10 毫秒', keys: [','], run: () => lines.trim('end_ms', -10, 'trim-end') },
  endLater: { name: '結尾延後 10 毫秒', keys: ['.'], run: () => lines.trim('end_ms', 10, 'trim-end') },
  earlier: { name: '平移，提早 10 毫秒', keys: ['Alt+ArrowLeft'], run: () => lines.shift(-10, 'nudge') },
  later: { name: '平移，延後 10 毫秒', keys: ['Alt+ArrowRight'], run: () => lines.shift(10, 'nudge') },
  laneUp: { name: '移到上一個角色', keys: ['Ctrl+ArrowUp'], run: () => lines.moveLanes(-1), typing: true },
  laneDown: { name: '移到下一個角色', keys: ['Ctrl+ArrowDown'], run: () => lines.moveLanes(1), typing: true },
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`cast${i + 1}` as const,
    { name: `指定給第 ${i + 1} 個角色`, keys: [String(i + 1)], run: () => lines.assign(project.value.characters[i]?.id) }])) as Record<`cast${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`, Command>,
  undo: { name: '復原', keys: ['Ctrl+Z'], run: () => step(-1) },
  redo: { name: '重做', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], run: () => step(1) },
  save: { name: '存檔', keys: ['Ctrl+S'], run: () => save(), typing: true },
  help: { name: '快捷鍵', keys: ['Shift+/'], run: () => showSettings('keys') },
  settings: { name: '設定', keys: ['Ctrl+,'], run: () => showSettings(), typing: true },
} satisfies Record<string, Command>;

export type CommandId = keyof typeof COMMANDS;
export const commandIds = Object.keys(COMMANDS) as CommandId[];
export const command = (id: CommandId): Command => COMMANDS[id];

/* ---------- 按鍵 ---------- */
const DEFAULTS = Object.fromEntries(commandIds.map((id) => [id, command(id).keys]));
const defaultKeys = new Set(Object.values(DEFAULTS).flat());
export const isDefaultKey = (combo: string) => defaultKeys.has(combo);

const bindings = computed(() => resolve(DEFAULTS, settings.keys));
const owners = computed(() => new Map(commandIds.flatMap((id) => keysOf(id).map((k) => [k, id] as const))));
export const keysOf = (id: CommandId): readonly string[] => bindings.value[id]!;
export const ownerOf = (combo: string) => owners.value.get(combo);
export const isCustom = (id: CommandId) => id in settings.keys;
// 按鈕上的提示；沒有按鍵就不顯示
export const hint = (id: CommandId) => keysOf(id).map(labelOf).join('、') || undefined;

// 把指令改成這些按鍵，原本用著的別的指令讓出來
export function setKeys(id: CommandId, keys: readonly string[]) {
  for (const key of keys) {
    const other = ownerOf(key);
    if (other && other !== id) settings.keys[other] = keysOf(other).filter((k) => k !== key);
  }
  if (keys.join() === command(id).keys.join()) delete settings.keys[id]; else settings.keys[id] = [...keys];
}
export function resetKeys() { settings.keys = {}; }
export const defaultsOf = (id: CommandId) => command(id).keys;
