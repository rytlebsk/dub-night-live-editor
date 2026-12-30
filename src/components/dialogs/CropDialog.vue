<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import { clamp } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';

const { source, width, height } = defineProps<{ source: CanvasImageSource; width: number; height: number; name: string }>();
const emit = defineEmits<{ done: [png: Blob | null] }>();
const actions: Action<true>[] = [CANCEL, { label: t('cast.cropUse'), value: true, primary: true }];

const canvas = useTemplateRef('canvas');
onMounted(() => canvas.value!.getContext('2d')!.drawImage(source, 0, 0, width, height));

// 正方形的範圍，x、y 是中心點（相對於整張圖的比例），不會超出圖片
const percent = ref(60), x = ref(0.5), y = ref(0.5);
const side = computed(() => Math.min(width, height) * percent.value / 100);
const w = computed(() => side.value / width), h = computed(() => side.value / height);
const left = computed(() => clamp(x.value - w.value / 2, 0, 1 - w.value));
const top = computed(() => clamp(y.value - h.value / 2, 0, 1 - h.value));
const frame = computed(() => ({ width: `${w.value * 100}%`, height: `${h.value * 100}%`, left: `${left.value * 100}%`, top: `${top.value * 100}%` }));

function move(e: PointerEvent) {
  if (!e.buttons) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  x.value = clamp((e.clientX - r.left) / r.width, w.value / 2, 1 - w.value / 2);
  y.value = clamp((e.clientY - r.top) / r.height, h.value / 2, 1 - h.value / 2);
}
function start(e: PointerEvent) { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); move(e); }

function pick(ok: true | null) {
  if (!ok) return emit('done', null);
  const out = document.createElement('canvas');
  out.width = out.height = 512;
  out.getContext('2d')!.drawImage(canvas.value!, left.value * width, top.value * height, side.value, side.value, 0, 0, 512, 512);
  out.toBlob((png) => emit('done', png), 'image/png');
}
</script>

<template>
  <DialogFrame :title="t('cast.cropTitle', { name })" :actions="actions" @pick="pick">
    <p>{{ t('cast.cropText') }}</p>
    <div class="crop" @pointerdown="start" @pointermove="move"><canvas ref="canvas" :width="width" :height="height" /><div :style="frame" /></div>
    <label class="field"><span>{{ t('cast.cropSize') }}</span><input v-model.number="percent" type="range" min="10" max="100" :aria-label="t('cast.cropSize')"></label>
  </DialogFrame>
</template>
