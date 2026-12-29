// 面板版面的分割樹和計算。不碰 DOM 也不碰狀態，測試可以直接載入。
// 面板本身不會搬動，畫面只依照這裡算出的位置擺放。

export const PANELS = ['stage', 'side', 'inspector', 'timeline'] as const;
export type PanelId = (typeof PANELS)[number];
export type Dir = 'row' | 'col'; // 左右並排、上下排列
export interface Split { dir: Dir; ratio: number; a: Tree; b: Tree } // ratio 是 a 占的比例
export type Tree = PanelId | Split;
export interface Layout { tree: Tree | null; hidden: PanelId[] } // tree 是 null 表示沒調整過，用預設版面
export interface Rect { x: number; y: number; w: number; h: number }
export interface Bar { path: string; dir: Dir; rect: Rect; start: number; size: number; at: number; min: number; max: number } // path 例如 'ba'：根的 b 的 a
export type Side = 'left' | 'right' | 'top' | 'bottom' | 'center';

export type Edge = Exclude<Side, 'center'>;

export const GAP = 5, EDGE = 24;
const MIN: Record<PanelId, { w: number; h: number }> = {
  stage: { w: 240, h: 160 }, side: { w: 280, h: 140 }, inspector: { w: 220, h: 120 }, timeline: { w: 260, h: 180 },
};
const NONE: ReadonlySet<PanelId> = new Set();
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isPanel = (v: unknown): v is PanelId => PANELS.includes(v as PanelId);
const leaves = (t: Tree): PanelId[] => (isPanel(t) ? [t] : [...leaves(t.a), ...leaves(t.b)]);

/* ---------- 讀取設定 ---------- */
const emptyLayout = (): Layout => ({ tree: null, hidden: [] });
// 缺面板、重複、比例錯誤的一律不用，回到預設版面
export function parseLayout(raw: unknown): Layout {
  if (typeof raw !== 'object' || raw === null) return emptyLayout();
  const { tree, hidden } = raw as Record<string, unknown>, seen = new Set<PanelId>();
  const read = (v: unknown): Tree | null => {
    if (isPanel(v)) return seen.has(v) ? null : (seen.add(v), v);
    if (typeof v !== 'object' || v === null) return null;
    const { dir, ratio, a, b } = v as Record<string, unknown>;
    if ((dir !== 'row' && dir !== 'col') || typeof ratio !== 'number' || !(ratio > 0 && ratio < 1)) return null;
    const left = read(a), right = left && read(b);
    return left && right ? { dir, ratio, a: left, b: right } : null;
  };
  const good = tree === null ? null : read(tree);
  if (tree !== null && (!good || seen.size !== PANELS.length)) return emptyLayout();
  if (!Array.isArray(hidden) || !hidden.every(isPanel) || new Set(hidden).size !== hidden.length || hidden.length >= PANELS.length) return emptyLayout();
  return { tree: good, hidden: [...hidden] };
}

/* ---------- 預設版面 ---------- */
// 尺寸和 1.1.1 的固定版面相同；winH 是整個視窗的高度
export function defaultTree(w: number, h: number, winH: number): Tree {
  const split = (dir: Dir, size: number, total: number, a: Tree, b: Tree): Split => ({ dir, ratio: clamp(size / Math.max(1, total - GAP), 0.02, 0.98), a, b });
  const top = h - GAP - Math.max(200, winH * 0.4);
  if (w <= 1080) return split('col', top, h, split('row', Math.max(260, w * 0.38), w, { dir: 'col', ratio: 0.5, a: 'stage', b: 'inspector' }, 'side'), 'timeline');
  const stage = Math.max(300, w * 0.36), rest = w - GAP - stage;
  return split('col', top, h, split('row', stage, w, 'stage', split('row', rest - GAP - 280, rest, 'side', 'inspector')), 'timeline');
}

/* ---------- 位置 ---------- */
const shown = (t: Tree, hidden: ReadonlySet<PanelId>): boolean => (isPanel(t) ? !hidden.has(t) : shown(t.a, hidden) || shown(t.b, hidden));
function minOf(t: Tree, axis: 'w' | 'h', hidden: ReadonlySet<PanelId>): number {
  if (isPanel(t)) return MIN[t][axis];
  if (!shown(t.a, hidden)) return minOf(t.b, axis, hidden);
  if (!shown(t.b, hidden)) return minOf(t.a, axis, hidden);
  const a = minOf(t.a, axis, hidden), b = minOf(t.b, axis, hidden);
  return (t.dir === 'row') === (axis === 'w') ? a + GAP + b : Math.max(a, b);
}

// 每個面板的位置和分隔線。藏起來的面板不占空間；記住的比例不會被視窗大小或最小尺寸改掉。
export function arrange(tree: Tree, area: Rect, hidden: ReadonlySet<PanelId> = NONE) {
  const rects: Partial<Record<PanelId, Rect>> = {}, bars: Bar[] = [];
  const place = (t: Tree, r: Rect, path: string): void => {
    if (isPanel(t)) { rects[t] = r; return; }
    if (!shown(t.a, hidden)) return place(t.b, r, `${path}b`);
    if (!shown(t.b, hidden)) return place(t.a, r, `${path}a`);
    const row = t.dir === 'row', total = Math.max(0, (row ? r.w : r.h) - GAP), start = row ? r.x : r.y;
    const minA = minOf(t.a, row ? 'w' : 'h', hidden), minB = minOf(t.b, row ? 'w' : 'h', hidden);
    const tight = total < minA + minB; // 放不下最小尺寸時照比例分
    const size = Math.round(tight ? total * minA / (minA + minB) : clamp(total * t.ratio, minA, total - minB));
    const cut = (from: number, length: number): Rect => (row ? { ...r, x: from, w: length } : { ...r, y: from, h: length });
    bars.push({ path, dir: t.dir, rect: cut(start + size, GAP), start, size: total, at: size, min: tight ? size : minA, max: tight ? size : total - minB });
    place(t.a, cut(start, size), `${path}a`);
    place(t.b, cut(start + size + GAP, total - size), `${path}b`);
  };
  if (shown(tree, hidden)) place(tree, area, '');
  return { rects, bars };
}

/* ---------- 調整 ---------- */
export function splitAt(tree: Tree, path: string): Split | null {
  let t = tree;
  for (const step of path) { if (isPanel(t)) return null; t = step === 'a' ? t.a : t.b; }
  return isPanel(t) ? null : t;
}
export function setRatio(tree: Tree, path: string, ratio: number): Tree {
  if (isPanel(tree)) return tree;
  if (!path) return { ...tree, ratio: clamp(ratio, 0.01, 0.99) };
  return path[0] === 'a' ? { ...tree, a: setRatio(tree.a, path.slice(1), ratio) } : { ...tree, b: setRatio(tree.b, path.slice(1), ratio) };
}
// 預設版面裡有同樣兩邊的分割就用它的比例，否則對半
export function defaultRatio(split: Split, standard: Tree): number {
  const key = (t: Split) => `${t.dir}:${leaves(t.a).sort().join()}|${leaves(t.b).sort().join()}`;
  const find = (t: Tree): number | null => (isPanel(t) ? null : key(t) === key(split) ? t.ratio : find(t.a) ?? find(t.b));
  return find(standard) ?? 0.5;
}

const sameShape = (x: Tree, y: Tree): boolean => (isPanel(x) || isPanel(y) ? x === y : x.dir === y.dir && sameShape(x.a, y.a) && sameShape(x.b, y.b));
// 把面板移到 target 的某一側，或（center）兩個對調。位置沒有改變時回傳原本的樹。
export function movePanel(tree: Tree, id: PanelId, target: PanelId, side: Side): Tree {
  if (id === target) return tree;
  if (side === 'center') {
    const swap = (t: Tree): Tree => (isPanel(t) ? (t === id ? target : t === target ? id : t) : { ...t, a: swap(t.a), b: swap(t.b) });
    return swap(tree);
  }
  const first = side === 'left' || side === 'top', dir = side === 'left' || side === 'right' ? 'row' : 'col';
  const move = (t: Tree): Tree | null => {
    if (t === id) return null;
    if (isPanel(t)) return t === target ? { dir, ratio: 0.5, a: first ? id : t, b: first ? t : id } : t;
    const a = move(t.a), b = move(t.b);
    return a && b ? { ...t, a, b } : a ?? b;
  };
  const next = move(tree)!;
  return sameShape(next, tree) ? tree : next;
}

// 占滿整個一側時的大小。時間軸在上下側用預設版面的高度，其他的照各面板平常需要的大小
const SHARE: Record<PanelId, Record<Dir, number>> = {
  stage: { row: 0.36, col: 0.5 }, side: { row: 0.36, col: 0.4 }, inspector: { row: 0.22, col: 0.35 }, timeline: { row: 0.36, col: 0.4 },
};
// 看得到的面板裡，id 是不是已經占滿那一側
function spans(t: Tree, id: PanelId, edge: Edge, hidden: ReadonlySet<PanelId>): boolean {
  if (isPanel(t)) return t === id;
  if (!shown(t.a, hidden)) return spans(t.b, id, edge, hidden);
  if (!shown(t.b, hidden)) return spans(t.a, id, edge, hidden);
  if ((t.dir === 'row') !== (edge === 'left' || edge === 'right')) return false;
  return spans(edge === 'left' || edge === 'top' ? t.a : t.b, id, edge, hidden);
}
// 把面板移到整個區域的一側。已經在那一側時回傳原本的樹。
export function moveToEdge(tree: Tree, id: PanelId, edge: Edge, standard: Tree, hidden: ReadonlySet<PanelId> = NONE): Tree {
  if (spans(tree, id, edge, hidden)) return tree;
  const drop = (t: Tree): Tree | null => {
    if (isPanel(t)) return t === id ? null : t;
    const a = drop(t.a), b = drop(t.b);
    return a && b ? { ...t, a, b } : a ?? b;
  };
  const rest = drop(tree)!, dir: Dir = edge === 'left' || edge === 'right' ? 'row' : 'col', first = edge === 'left' || edge === 'top';
  const share = id === 'timeline' && dir === 'col' && !isPanel(standard) ? 1 - standard.ratio : SHARE[id][dir];
  return { dir, ratio: first ? share : 1 - share, a: first ? id : rest, b: first ? rest : id };
}
// 滑鼠在整個區域的哪一個邊緣；角落算比較近的那一邊
export function edgeAt(area: Rect, x: number, y: number): Edge | null {
  const to: Record<Edge, number> = { left: x - area.x, right: area.x + area.w - x, top: y - area.y, bottom: area.y + area.h - y };
  const edge = (Object.keys(to) as Edge[]).reduce((m, k) => (to[k] < to[m] ? k : m));
  return to[edge] >= 0 && to[edge] < EDGE ? edge : null;
}

// 滑鼠在哪個面板的哪一側；中間一半的範圍是對調
export function dropAt(rects: Partial<Record<PanelId, Rect>>, x: number, y: number): { target: PanelId; side: Side } | null {
  for (const target of PANELS) {
    const r = rects[target];
    if (!r || x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) continue;
    const to = { left: (x - r.x) / r.w, right: (r.x + r.w - x) / r.w, top: (y - r.y) / r.h, bottom: (r.y + r.h - y) / r.h };
    const side = (Object.keys(to) as (keyof typeof to)[]).reduce((m, k) => (to[k] < to[m] ? k : m));
    return { target, side: to[side] >= 0.25 ? 'center' : side };
  }
  return null;
}
