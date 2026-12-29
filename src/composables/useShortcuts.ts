import { onMounted, onUnmounted } from 'vue';
import HelpDialog from '../components/dialogs/HelpDialog.vue';
import { clamp } from '../core/core.js';
import { current, openDialog } from '../state/dialogs';
import { project, select, sorted, state, step } from '../state/editor';
import * as lines from '../state/lines';
import { nowMs, seek } from '../state/playback';
import { save } from '../state/session';

export const showHelp = () => void openDialog(HelpDialog);

function selectNeighbour(d: -1 | 1) {
  const order = sorted.value, i = order.findIndex((l) => l.id === state.sel[0]);
  const to = order[clamp(i + d, 0, order.length - 1)];
  if (to) select([to.id], { seek: true });
}

const PLAIN: Record<string, () => void> = {
  ' ': lines.togglePlay, enter: lines.playSelection, n: () => lines.addLine(), s: lines.split, m: lines.merge,
  '[': () => lines.trimToPlayhead('start_ms'), ']': () => lines.trimToPlayhead('end_ms'),
  // 加 Shift 時瀏覽器給的是 < 和 >
  ',': () => lines.trim('end_ms', -10, 'trim-end'), '.': () => lines.trim('end_ms', 10, 'trim-end'),
  '<': () => lines.trim('start_ms', -10, 'trim-start'), '>': () => lines.trim('start_ms', 10, 'trim-start'),
  delete: lines.removeLines, backspace: lines.removeLines, escape: () => select([]), '?': showHelp,
  arrowup: () => selectNeighbour(-1), arrowdown: () => selectNeighbour(1),
};

// 回傳這個按鍵要做的事；undefined 代表交給瀏覽器
function actionFor(e: KeyboardEvent): (() => unknown) | undefined {
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  // 這幾個打字時也能用，不然瀏覽器會跳出存檔或加入書籤
  if (ctrl && k === 's') return () => save();
  if (ctrl && k === 'd') return e.shiftKey ? lines.duplicate : lines.copyDown;
  if (ctrl && k === 'arrowup') return () => lines.moveLanes(-1);
  if (ctrl && k === 'arrowdown') return () => lines.moveLanes(1);

  const el = document.activeElement as HTMLElement | null;
  if (el?.matches('textarea, select, input:not([type=checkbox]):not([type=range])')) { if (k === 'escape') el.blur(); return; }
  if (el?.matches('button, input') && (k === ' ' || k === 'enter')) return;
  if (el?.matches('input[type=range]') && k.startsWith('arrow')) return;

  if (ctrl) {
    if (k === 'z') return () => step(e.shiftKey ? 1 : -1);
    if (k === 'y') return () => step(1);
    if (k === 'a') return () => select(sorted.value.map((l) => l.id));
    return;
  }
  const dir = { arrowleft: -1, arrowright: 1 }[k];
  if (e.altKey) return dir ? () => lines.shift(dir * 10, 'nudge') : undefined;
  if (dir) return () => seek(nowMs() + dir * (e.shiftKey ? 1000 : 100));
  if (/^[1-8]$/.test(k)) return () => lines.assign(project.value.characters[Number(k) - 1]?.id);
  return PLAIN[k];
}

export function useShortcuts() {
  const onKeydown = (e: KeyboardEvent) => {
    if (current.value || e.isComposing) return;
    const act = actionFor(e);
    if (!act) return;
    e.preventDefault();
    act();
  };
  onMounted(() => window.addEventListener('keydown', onKeydown));
  onUnmounted(() => window.removeEventListener('keydown', onKeydown));
}
