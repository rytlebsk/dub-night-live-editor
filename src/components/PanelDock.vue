<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, type Component, type CSSProperties } from 'vue';
import { usePanelDrag, type Drop } from '../composables/usePanelDrag';
import { PANELS, type PanelId, type Rect } from '../lib/layout';
import { dock, hidden, narrow, placed, rectOf, resetRatio } from '../state/panels';
import InspectorPanel from './inspector/InspectorPanel.vue';
import SidePanel from './SidePanel.vue';
import StagePanel from './StagePanel.vue';
import TimelinePanel from './timeline/TimelinePanel.vue';
import { t } from '../i18n';

// 四個面板固定依這個順序放在 DOM 裡，排法只改位置和大小。搬動或重建的話，影片會停住，捲動和輸入中的文字會消失。
const VIEWS: Record<PanelId, Component> = { stage: StagePanel, side: SidePanel, inspector: InspectorPanel, timeline: TimelinePanel };

const el = useTemplateRef('el');
const { moving, drop, dragBar, barKey, dragPanel } = usePanelDrag(() => el.value!.getBoundingClientRect());

const measure = () => { const r = el.value!.getBoundingClientRect(); dock.value = { w: r.width, h: r.height, winH: window.innerHeight }; };
const resize = new ResizeObserver(measure);
onMounted(() => { measure(); resize.observe(el.value!); });
onBeforeUnmount(() => resize.disconnect());

const css = (r: Rect): CSSProperties => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
// 視窗很窄時是單欄版面，由 CSS 排，不套用也不改掉記住的版面
const styleOf = (id: PanelId): CSSProperties | undefined => (narrow.value ? undefined : { ...css(rectOf(id)), visibility: hidden.value.has(id) ? 'hidden' : undefined });
function textOf({ target, side }: Drop) {
  const panel = target && t(`panels.${target}`);
  if (side === 'center') return panel ? t('panels.dropSwap', { panel }) : '';
  return panel ? t(`panels.dropBeside.${side}`, { panel }) : t(`panels.dropWhole.${side}`);
}
</script>

<template>
  <div id="dock" ref="el" :class="{ free: !narrow }">
    <section v-for="id in PANELS" :key="id" class="dock-panel" :class="{ moving: moving === id }" :data-panel="id" :aria-label="t(`panels.${id}`)" :style="styleOf(id)">
      <header class="dock-title" :title="t('panels.dragPanel')" @mousedown.prevent @pointerdown="dragPanel($event, id)">{{ t(`panels.${id}`) }}</header>
      <component :is="VIEWS[id]" />
    </section>
    <template v-if="!narrow">
      <div
        v-for="bar in placed.bars" :key="bar.path" class="dock-bar" :class="bar.dir" role="separator" tabindex="0" :title="t('panels.dragBar')"
        :aria-label="t('panels.barLabel')" :aria-orientation="bar.dir === 'row' ? 'vertical' : 'horizontal'" :aria-valuenow="Math.round(bar.at / bar.size * 100)" :style="css(bar.rect)"
        @mousedown.prevent @pointerdown="dragBar($event, bar)" @dblclick="resetRatio(bar.path)" @keydown="barKey($event, bar)"
      />
      <div v-if="drop" class="dock-drop" :style="css(drop.rect)"><span>{{ textOf(drop) }}</span></div>
    </template>
  </div>
</template>
