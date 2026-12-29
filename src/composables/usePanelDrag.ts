import { onBeforeUnmount, ref, shallowRef } from 'vue';
import { arrange, dropAt, edgeAt, movePanel, moveToEdge, setRatio, type Bar, type PanelId, type Rect, type Side, type Tree } from '../lib/layout';
import { area, arranging, hidden, placed, resetRatio, setTree, standard, tree, trial } from '../state/panels';

// target 是 null 表示占滿整個區域的那一側
export interface Drop { target: PanelId | null; side: Side; next: Tree; rect: Rect }

// 拖分隔線改大小、拖標題移動面板。放開才寫進設定，Esc 取消。
export function usePanelDrag(origin: () => { left: number; top: number }) {
  const moving = ref<PanelId | null>(null);
  const drop = shallowRef<Drop | null>(null); // 現在放開會落在哪裡
  let untrack = () => {};
  onBeforeUnmount(() => untrack());

  // 由按下的元素接住後面的滑鼠事件，經過別的面板時才不會有反應，游標也不會變
  function track(e: PointerEvent, move: (e: PointerEvent) => void, done: (cancelled: boolean) => void) {
    untrack();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const finish = (cancelled: boolean) => { done(cancelled); untrack(); };
    const up = () => finish(false), cancel = () => finish(true);
    // 拖曳途中按鍵都不作用，才不會觸發快捷鍵或打字
    const onKey = (k: KeyboardEvent) => { k.preventDefault(); k.stopPropagation(); if (k.key === 'Escape' && k.type === 'keydown') cancel(); };
    const events = [['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['blur', cancel]] as [string, EventListener][];
    for (const [type, fn] of events) window.addEventListener(type, fn);
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, onKey, true);
    untrack = () => {
      for (const [type, fn] of events) window.removeEventListener(type, fn);
      for (const type of ['keydown', 'keyup'] as const) window.removeEventListener(type, onKey, true);
      arranging.value = false; moving.value = null; drop.value = null; trial.value = null;
      untrack = () => {};
    };
  }

  function dragBar(e: PointerEvent, bar: Bar) {
    if (e.button !== 0) return;
    const pos = (ev: PointerEvent) => (bar.dir === 'row' ? ev.clientX : ev.clientY), from = pos(e), base = tree.value;
    let next: Tree | null = null;
    track(e, (ev) => {
      const by = pos(ev) - from;
      if (!next && !by) return;
      trial.value = next = by ? setRatio(base, bar.path, Math.max(bar.min, Math.min(bar.max, bar.at + by)) / bar.size) : base;
    }, (cancelled) => { if (next && next !== base && !cancelled) setTree(next); });
    arranging.value = true;
  }

  function barKey(e: KeyboardEvent, bar: Bar) {
    const step = (bar.dir === 'row' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key as 'ArrowLeft'];
    if (e.ctrlKey || e.metaKey || e.altKey || (!e.key.startsWith('Arrow') && e.key !== 'Enter')) return;
    e.preventDefault(); e.stopPropagation(); // 分隔線在焦點時，方向鍵不移動播放點
    if (e.key === 'Enter') return resetRatio(bar.path);
    if (step) setTree(setRatio(tree.value, bar.path, Math.max(bar.min, Math.min(bar.max, bar.at + step * (e.shiftKey ? 50 : 10))) / bar.size));
  }

  function dragPanel(e: PointerEvent, id: PanelId) {
    if (e.button !== 0) return;
    const { left, top } = origin();
    // 上排面板的標題本來就在邊緣裡。還在自己的面板上、也沒離開過那個邊緣時不算，不然稍微動一下就會改掉版面
    let from = edgeAt(area.value, e.clientX - left, e.clientY - top);
    track(e, (ev) => {
      if (!moving.value && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moving.value = id; arranging.value = true;
      const x = ev.clientX - left, y = ev.clientY - top, edge = edgeAt(area.value, x, y);
      const over = dropAt(placed.value.rects, x, y);
      if (edge !== from || over?.target !== id) from = null;
      const whole = from ? null : edge, at = whole ? { target: null, side: whole } : over;
      const next = whole ? moveToEdge(tree.value, id, whole, standard.value, hidden.value) : over && movePanel(tree.value, id, over.target, over.side);
      drop.value = at && next && next !== tree.value ? { ...at, next, rect: arrange(next, area.value, hidden.value).rects[id]! } : null;
    }, (cancelled) => { if (drop.value && !cancelled) setTree(drop.value.next); });
  }

  return { moving, drop, dragBar, barKey, dragPanel };
}
