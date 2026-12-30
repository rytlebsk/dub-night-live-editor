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
import { list, t } from '../i18n';

// typing：在輸入框裡也能用，不然瀏覽器會跳出存檔或加入書籤
interface Command { keys: string[]; run: () => unknown; typing?: boolean }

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
  play: { keys: ['Space'], run: lines.togglePlay },
  playSelection: { keys: ['Enter'], run: lines.playSelection },
  back: { keys: ['ArrowLeft'], run: move(-100) },
  forward: { keys: ['ArrowRight'], run: move(100) },
  backMore: { keys: ['Shift+ArrowLeft'], run: move(-1000) },
  forwardMore: { keys: ['Shift+ArrowRight'], run: move(1000) },
  previous: { keys: ['ArrowUp'], run: () => selectNeighbour(-1) },
  next: { keys: ['ArrowDown'], run: () => selectNeighbour(1) },
  selectAll: { keys: ['Ctrl+A'], run: () => select(sorted.value.map((l) => l.id)) },
  deselect: { keys: ['Escape'], run: () => select([]) },
  add: { keys: ['N'], run: () => lines.addLine() },
  split: { keys: ['S'], run: lines.split },
  merge: { keys: ['M'], run: lines.merge },
  remove: { keys: ['Delete', 'Backspace'], run: lines.removeLines },
  copyDown: { keys: ['Ctrl+D'], run: lines.copyDown, typing: true },
  duplicate: { keys: ['Ctrl+Shift+D'], run: lines.duplicate, typing: true },
  startHere: { keys: ['['], run: () => lines.trimToPlayhead('start_ms') },
  endHere: { keys: [']'], run: () => lines.trimToPlayhead('end_ms') },
  startEarlier: { keys: ['Shift+,'], run: () => lines.trim('start_ms', -10, 'trim-start') },
  startLater: { keys: ['Shift+.'], run: () => lines.trim('start_ms', 10, 'trim-start') },
  endEarlier: { keys: [','], run: () => lines.trim('end_ms', -10, 'trim-end') },
  endLater: { keys: ['.'], run: () => lines.trim('end_ms', 10, 'trim-end') },
  earlier: { keys: ['Alt+ArrowLeft'], run: () => lines.shift(-10, 'nudge') },
  later: { keys: ['Alt+ArrowRight'], run: () => lines.shift(10, 'nudge') },
  laneUp: { keys: ['Ctrl+ArrowUp'], run: () => lines.moveLanes(-1), typing: true },
  laneDown: { keys: ['Ctrl+ArrowDown'], run: () => lines.moveLanes(1), typing: true },
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`cast${i + 1}` as const,
    { keys: [String(i + 1)], run: () => lines.assign(project.value.characters[i]?.id) }])) as Record<`cast${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`, Command>,
  undo: { keys: ['Ctrl+Z'], run: () => step(-1) },
  redo: { keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], run: () => step(1) },
  save: { keys: ['Ctrl+S'], run: () => save(), typing: true },
  help: { keys: ['Shift+/'], run: () => showSettings('keys') },
  settings: { keys: ['Ctrl+,'], run: () => showSettings(), typing: true },
} satisfies Record<string, Command>;

export type CommandId = keyof typeof COMMANDS;
export const commandIds = Object.keys(COMMANDS) as CommandId[];
export const command = (id: CommandId): Command => COMMANDS[id];
export function commandName(id: CommandId): string {
  const cast = /^cast(\d)$/.exec(id);
  return cast ? t('commands.cast', { n: cast[1]! }) : t(`commands.${id as Exclude<CommandId, `cast${number}`>}`);
}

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
export const hint = (id: CommandId) => list(keysOf(id).map(labelOf)) || undefined;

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
