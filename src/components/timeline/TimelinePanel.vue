<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import { useTimelinePointer } from '../../composables/useTimelinePointer';
import { clamp, sortLines } from '../../core/core.js';
import { hint } from '../../state/commands';
import { project } from '../../state/editor';
import { addLine, split } from '../../state/lines';
import { playing, positionMs } from '../../state/playback';
import { ROW, box, fit, forgetWidth, headWidth, innerWidth, dragging, forgetAnchor, placeOf, resized, scale, scrollLeft, snap, viewWidth, xOf, zoom, zoomTo, zoomToSlider } from '../../state/timeline';
import TimelineLane from './TimelineLane.vue';
import WaveformCanvas from './WaveformCanvas.vue';
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

const el = useTemplateRef('el');
const resize = new ResizeObserver(([entry]) => void resized(entry!.contentRect.width));
onMounted(() => { box.value = el.value; resize.observe(el.value!); });
onBeforeUnmount(() => { resize.disconnect(); box.value = null; forgetWidth(); });

async function slide(e: Event) {
  const input = e.target as HTMLInputElement;
  await zoomToSlider(Number(input.value));
  input.value = String(zoom.value); // 短片段不能再放大時 zoom 一直是 0，Vue 不會重繪，要自己把滑桿拉回來
}

const { onPointerDown, snapAt } = useTimelinePointer();

// 同一個角色重疊的台詞往下排
const lanes = computed(() => {
  const byCharacter = Map.groupBy(project.value.lines, (l) => placeOf(l).character);
  return project.value.characters.map((character) => {
    const ends: number[] = [];
    const items = sortLines((byCharacter.get(character.id) ?? []).map((line) => { const { start_ms, end_ms } = placeOf(line); return { line, start_ms, end_ms }; }));
    const blocks = items.map(({ line, start_ms, end_ms }) => {
      let row = ends.findIndex((end) => end <= start_ms);
      if (row < 0) row = ends.length;
      ends[row] = end_ms;
      return { line, start_ms, end_ms, top: 2 + row * ROW };
    });
    return { character, blocks, height: Math.max(1, ends.length) * ROW + 1 };
  });
});
const cues = computed(() => (project.value.subtitles ?? []).map((c) => ({
  text: c.text, style: { left: `${xOf(c.start_ms)}px`, width: `${(c.end_ms - c.start_ms) / 1000 * scale.value}px` },
})));

/* ---------- 播放點 ---------- */
const headX = computed(() => xOf(positionMs.value));
// 播放點捲到角色名稱底下時不要蓋在上面
const headHidden = computed(() => headX.value - scrollLeft.value < headWidth.value - 1);
watch(positionMs, () => {
  if (!playing.value || dragging.value || !el.value) return;
  const at = headX.value - el.value.scrollLeft;
  if (at > el.value.clientWidth - 30 || at < headWidth.value) el.value.scrollLeft = headX.value - headWidth.value - viewWidth.value * 0.1;
});

// 滾輪縮放；加 Shift 或觸控板左右滑是左右捲動；在角色名稱欄上是上下捲動
function onWheel(e: WheelEvent) {
  const unit = [1, 100 / 3, 100][e.deltaMode] ?? 1; // 像素、行、頁都換算成「一格約 100」
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.shiftKey && !e.ctrlKey) {
    e.preventDefault();
    el.value!.scrollLeft += dx || dy;
    return;
  }
  if (!e.ctrlKey && (Math.abs(dx) > Math.abs(dy) || (e.target as HTMLElement).closest('.hd'))) return; // 交給瀏覽器捲動
  e.preventDefault();
  // 有些滑鼠一格就送出很大的值，限制每次的幅度
  if (dy) void zoomTo(scale.value * Math.exp(-clamp(dy, -150, 150) / 400), e.clientX);
}
</script>

<template>
  <section class="timeline">
    <div class="tl-bar">
      <button id="add" :title="hint('add')" @click="addLine()">{{ t('timeline.add') }}</button>
      <button id="split" :title="hint('split')" @click="split">{{ t('timeline.split') }}</button>
      <span class="grow" />
      <label class="check"><input id="snap" v-model="snap" type="checkbox"> {{ t('timeline.snap') }}</label>
      <label>{{ t('timeline.zoom') }} <input id="zoom" type="range" min="0" max="100" :value="zoom" @input="slide"></label>
      <button id="fit" class="quiet" @click="fit">{{ t('timeline.fit') }}</button>
    </div>
    <div id="tl" ref="el" tabindex="-1" @scroll="scrollLeft = el!.scrollLeft" @pointerdown="onPointerDown" @pointermove="forgetAnchor" @wheel="onWheel">
      <div id="tl-in" :style="{ width: `${innerWidth}px` }">
        <WaveformCanvas />
        <div v-if="cues.length" class="lane" style="height: 25px">
          <div class="hd dim" :title="t('timeline.cues')"><span>{{ t('timeline.cues') }}</span></div>
          <div v-for="(c, i) in cues" :key="i" class="cue" v-bind="OWN" :title="c.text" :style="c.style">{{ c.text }}</div>
        </div>
        <TimelineLane v-for="lane in lanes" :key="lane.character.id" v-bind="lane" />
        <div v-show="snapAt !== null" id="snapline" :style="{ left: `${xOf(snapAt ?? 0)}px` }" />
        <div id="head" :style="{ left: `${headX}px`, visibility: headHidden ? 'hidden' : undefined }" />
      </div>
    </div>
  </section>
</template>
