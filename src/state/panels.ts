import { computed, ref, shallowRef } from 'vue';
import { PANELS, arrange, defaultRatio, defaultTree, setRatio, splitAt, type PanelId, type Tree } from '../lib/layout';
import { settings } from './settings';

export const PANEL_NAMES: Record<PanelId, string> = { stage: '影片', side: '清單', inspector: '檢視欄', timeline: '時間軸' };

// 面板的排法。設定裡只記使用者調整過的版面，沒調整過就依視窗大小算出預設的。
export const dock = shallowRef({ w: 0, h: 0, winH: 0 }); // 面板區域的大小，由 PanelDock 提供
export const arranging = ref(false); // 正在拖分隔線或面板
export const narrow = ref(false); // 視窗很窄，用單欄版面，四個面板都看得到
export const trial = shallowRef<Tree | null>(null); // 拖分隔線途中的版面，放開才寫進設定

export const standard = computed(() => defaultTree(dock.value.w, dock.value.h, dock.value.winH));
export const tree = computed(() => trial.value ?? settings.layout.tree ?? standard.value);
export const hidden = computed(() => new Set(settings.layout.hidden));
export const area = computed(() => ({ x: 0, y: 0, w: dock.value.w, h: dock.value.h }));
export const placed = computed(() => arrange(tree.value, area.value, hidden.value));
// 藏起來的面板留在它顯示時的位置，再打開時捲動位置和縮放才會一樣
const parked = computed(() => arrange(tree.value, area.value).rects);
export const rectOf = (id: PanelId) => placed.value.rects[id] ?? parked.value[id]!;

export const setTree = (next: Tree) => { settings.layout.tree = next; };
export function resetRatio(path: string) {
  const split = splitAt(tree.value, path);
  if (split && settings.layout.tree) setTree(setRatio(tree.value, path, defaultRatio(split, standard.value)));
}
export const resetLayout = () => { settings.layout = { tree: null, hidden: [] }; };

export function toggle(id: PanelId, on: boolean) {
  const next = PANELS.filter((p) => (p === id ? !on : hidden.value.has(p)));
  if (next.length < PANELS.length) settings.layout.hidden = next; // 至少留一個
}
// 操作需要用到的面板如果藏著，就打開
export const reveal = (id: PanelId) => { if (!narrow.value && hidden.value.has(id)) toggle(id, true); };
