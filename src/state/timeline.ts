import { computed, nextTick, ref, shallowRef } from 'vue';
import * as core from '../core/core.js';
import type { Line } from '../core/core.js';
import { project } from './editor';
import { nowMs } from './playback';

export const WAVE_HEIGHT = 62, ROW = 30, MAX_SCALE = 400;

// 時間軸的座標換算、縮放與捲動。box 是可捲動的外框，由 TimelinePanel 掛上。
export const box = shallowRef<HTMLElement | null>(null);
export const scale = ref(20); // 每秒幾個像素
export const zoom = ref(0); // 縮放滑桿 0–100
export const snap = ref(true);
export const headWidth = ref(132); // 左側角色名稱欄
export const viewWidth = ref(0); // 扣掉名稱欄後看得到的寬度
export const scrollLeft = ref(0);

export interface Place { start_ms: number; end_ms: number; character: string }
// 拖曳中的位置只放在這裡，放開才寫進專案，所以拖曳時清單和檢視欄完全不用更新
export const preview = shallowRef<ReadonlyMap<string, Place> | null>(null);
export const dragging = ref(false); // 正在拖曳台詞或播放點
export const placeOf = (l: Line): Place => preview.value?.get(l.id) ?? l;

export const xOf = (ms: number) => headWidth.value + ms / 1000 * scale.value;
export const innerWidth = computed(() => xOf(project.value.durationMs) + 16);
export function msAt(clientX: number) {
  const el = box.value!;
  return core.clamp((clientX - el.getBoundingClientRect().left + el.scrollLeft - headWidth.value) / scale.value * 1000, 0, project.value.durationMs);
}
const fitScale = () => Math.max(2, (viewWidth.value - 16) / (project.value.durationMs / 1000));
// 很短的片段在寬視窗裡，剛好占滿的比例可能比 MAX_SCALE 還大
const maxScale = () => Math.max(MAX_SCALE, fitScale());
function setScale(next: number) {
  const min = fitScale(), max = maxScale();
  scale.value = core.clamp(next, min, max);
  zoom.value = scale.value > min ? Math.log(scale.value / min) / Math.log(max / min) * 100 : 0;
}

// 外框內側的實際寬度，由 ResizeObserver 提供。顯示縮放 125%、150% 時會有小數，clientWidth 卻四捨五入，
// 用它來算，內容可能比外框多不到 1px 而冒出橫捲軸。
let contentWidth = 0;
export const forgetWidth = () => { contentWidth = 0; };
function measure() {
  headWidth.value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head'));
  viewWidth.value = Math.floor(contentWidth || box.value?.clientWidth || 0) - headWidth.value;
}

export function fit() { measure(); setScale(0); }

// 外框寬度改變：顯示全長時繼續占滿，已放大時保持比例和左緣的時間點，但至少要占滿
export async function resized(width: number) {
  const el = box.value;
  if (!el || width <= headWidth.value) return; // 縮到最小時沒有寬度，等恢復再算
  contentWidth = width;
  const full = zoom.value === 0, left = scrollLeft.value / scale.value;
  measure();
  setScale(full ? 0 : scale.value);
  await nextTick();
  el.scrollLeft = left * scale.value;
  scrollLeft.value = el.scrollLeft;
}

// 以滑鼠位置（沒有就用播放點）為中心縮放
export async function zoomTo(next: number, clientX?: number) {
  const el = box.value!;
  const t = clientX === undefined ? nowMs() : msAt(clientX);
  const headX = xOf(t) - headWidth.value - el.scrollLeft;
  const at = clientX !== undefined ? clientX - el.getBoundingClientRect().left - headWidth.value
    : headX >= 0 && headX <= viewWidth.value ? headX : viewWidth.value / 2;
  setScale(next);
  await nextTick(); // 內容先變寬，才捲得過去
  el.scrollLeft = t / 1000 * scale.value - at;
  scrollLeft.value = el.scrollLeft;
}
export const zoomToSlider = (value: number) => { const min = fitScale(); return zoomTo(min * (maxScale() / min) ** (value / 100)); };

// 把台詞捲進看得到的範圍
export async function reveal(id: string | undefined) {
  if (!id) return;
  await nextTick();
  box.value?.querySelector(`.blk[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
