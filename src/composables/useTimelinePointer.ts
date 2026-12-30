import { onBeforeUnmount, ref, watch } from 'vue';
import { clamp, regroup, trimRange } from '../core/core.js';
import { clickLine, commit, jumpTo, project, select, selection, state } from '../state/editor';
import { record } from '../lib/log';
import { addLine } from '../state/lines';
import { nowMs, seek } from '../state/playback';
import { box, dragging, msAt, preview, scale, snap, type Place } from '../state/timeline';

const EDGE = 7, SNAP_PX = 7, DOUBLE_MS = 380;
type Mode = 'move' | 'start_ms' | 'end_ms';

// 時間軸的滑鼠操作：點波形移動播放點、點空白處取消選取、點兩下新增、拖曳台詞移動或改長度。
export function useTimelinePointer() {
  const snapAt = ref<number | null>(null); // 吸附到的時間，用來畫輔助線
  let last = { at: 0, x: 0, y: 0 };
  let untrack = () => {};
  onBeforeUnmount(() => { untrack(); preview.value = null; });

  function track(move: (e: PointerEvent) => void, up: (cancelled: boolean) => void) {
    dragging.value = true;
    let last: PointerEvent | null = null;
    const follow = (e: PointerEvent) => { last = e; move(e); };
    // 拖曳途中縮放或捲動，滑鼠沒動也要重算，台詞才會留在游標下
    const again = () => { if (last) move(last); };
    const unwatch = watch(scale, again, { flush: 'post' }), scroller = box.value;
    const drop = (e: PointerEvent) => { if (last) move(e); untrack(); up(false); };
    const cancel = () => { untrack(); up(true); };
    untrack = () => {
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
      scroller?.removeEventListener('scroll', again);
      unwatch();
      dragging.value = false;
      untrack = () => {};
    };
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    scroller?.addEventListener('scroll', again);
  }

  function onPointerDown(e: PointerEvent) {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || target === box.value || target.closest('.hd')) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    const double = Date.now() - last.at < DOUBLE_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 5;
    last = { at: double ? 0 : Date.now(), x: e.clientX, y: e.clientY };
    const block = target.closest<HTMLElement>('.blk');
    if (block) return dragLine(e, block);
    const lane = target.closest<HTMLElement>('.lane');
    if (lane?.dataset.char && double) return addLine(msAt(e.clientX), lane.dataset.char);
    if (lane?.classList.contains('top')) { // 只有波形那一列會移動播放點
      seek(msAt(e.clientX));
      track((ev) => seek(msAt(ev.clientX)), () => {});
    } else if ((!lane || lane.dataset.char) && state.sel.length) select([]); // 影片字幕列沒有作用
  }

  function dragLine(e: PointerEvent, block: HTMLElement) {
    const id = block.dataset.id!, r = block.getBoundingClientRect(), wide = r.width > EDGE * 3;
    const mode: Mode = wide && e.clientX - r.left < EDGE ? 'start_ms' : wide && r.right - e.clientX < EDGE ? 'end_ms' : 'move';
    const together = selection.value.has(id); // 拖沒選取的台詞兩端，只改那一句
    const extend = e.ctrlKey || e.metaKey || e.shiftKey;
    if (extend) { clickLine(id, e); if (!selection.value.has(id)) return; }
    else if (!selection.value.has(id)) select([id]);

    const p = project.value, t0 = msAt(e.clientX);
    const from = new Map<string, Place>(p.lines.filter((l) => (mode === 'move' || together ? selection.value.has(l.id) : l.id === id))
      .map(({ id: key, start_ms, end_ms, character }) => [key, { start_ms, end_ms, character }]));
    const origin = from.get(id)!, all = [...from.values()];
    const oneRole = new Set(all.map((o) => o.character)).size === 1;
    const [lo, hi] = mode === 'move' ? [-Math.min(...all.map((o) => o.start_ms)), p.durationMs - Math.max(...all.map((o) => o.end_ms))] : trimRange(all, mode, p.durationMs);
    const order = p.characters.map((c) => c.id), rows = all.map((o) => order.indexOf(o.character)), home = order.indexOf(origin.character);
    const edges = mode === 'move' ? [origin.start_ms, origin.end_ms] : [origin[mode]];
    const marks = [0, p.durationMs, Math.round(nowMs()), ...p.lines.filter((l) => !from.has(l.id)).flatMap((l) => [l.start_ms, l.end_ms])];

    const place = (d: number, ev: PointerEvent): Map<string, Place> => {
      const by = Math.round(clamp(d, lo, hi));
      if (mode !== 'move') return new Map([...from].map(([key, o]) => [key, { ...o, [mode]: o[mode] + by }]));
      if (!oneRole) { // 多個角色：整組移相同的列數，到第一個或最後一個角色就停
        const down = clamp(laneAt(ev.clientY) - home, -Math.min(...rows), order.length - 1 - Math.max(...rows));
        return new Map([...from].map(([key, o]) => [key, { start_ms: o.start_ms + by, end_ms: o.end_ms + by, character: order[order.indexOf(o.character) + down]! }]));
      }
      const lane = oneRole ? document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.lane')?.dataset.char : undefined;
      return new Map([...from].map(([key, o]) => [key, { start_ms: o.start_ms + by, end_ms: o.end_ms + by, character: lane ?? o.character }]));
    };

    track((ev) => {
      if (!preview.value && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      let d = msAt(ev.clientX) - t0;
      const hit = snap.value && !ev.altKey ? nearest(edges, marks, d, SNAP_PX / scale.value * 1000) : null;
      if (hit) d = hit.d;
      const next = place(d, ev), at = next.get(id)!;
      snapAt.value = hit && (at.start_ms === hit.at || at.end_ms === hit.at) ? hit.at : null; // 整組被擋住而貼不到時不畫線
      preview.value = next;
    }, (cancelled) => {
      const result = preview.value;
      snapAt.value = null; preview.value = null;
      if (result) {
        const moved = [...result].filter(([key, at]) => at.character !== from.get(key)!.character).map(([key]) => key);
        regroup(p, moved, () => { for (const l of p.lines) Object.assign(l, result.get(l.id)); });
        commit();
        record(mode === 'move' ? 'dragLines' : 'resizeLines');
      } else if (!extend) { if (e.altKey && !cancelled) jumpTo(id); else select([id]); }
    });
  }

  return { onPointerDown, snapAt };
}

// 滑鼠高度對應第幾個角色；超出上下時算第一個或最後一個
function laneAt(y: number) {
  const lanes = [...box.value!.querySelectorAll('.lane[data-char]')], i = lanes.findIndex((el) => el.getBoundingClientRect().bottom > y);
  return i < 0 ? lanes.length - 1 : i;
}

// 找出離任一端最近、在容許距離內的時間點
function nearest(edges: number[], marks: number[], d: number, within: number) {
  let best = within, hit: { d: number; at: number } | null = null;
  for (const edge of edges) for (const at of marks) {
    const off = Math.abs(at - (edge + d));
    if (off < best) { best = off; hit = { d: at - edge, at }; }
  }
  return hit;
}
