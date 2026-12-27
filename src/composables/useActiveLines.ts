import { computed } from 'vue';
import type { Line } from '../core/core.js';
import { sorted } from '../state/editor';
import { positionMs } from '../state/playback';
import { placeOf } from '../state/timeline';

// 播放點上的台詞。每個畫面更新都會重算，內容沒變就沿用舊陣列，畫面才不會跟著更新。
export const activeLines = computed<Line[]>((old) => {
  const t = positionMs.value;
  const next = sorted.value.filter((l) => { const at = placeOf(l); return at.start_ms <= t && at.end_ms > t; });
  return old?.length === next.length && next.every((l, i) => l === old[i]) ? old : next;
});
