import type { Line } from '../../core/core.js';
import { selected } from '../../state/editor';

// 選取的每一句都一樣時回傳那個值，不一樣回傳 undefined
export function common<T>(get: (l: Line) => T): T | undefined {
  const [first, ...rest] = selected.value;
  if (!first) return undefined;
  const v = get(first);
  return rest.every((l) => get(l) === v) ? v : undefined;
}
