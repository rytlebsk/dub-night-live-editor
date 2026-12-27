<script setup lang="ts">
import { fmt, parseTime, type Line } from '../../core/core.js';
import { setTime, type Edge } from '../../state/lines';
import { nowMs } from '../../state/playback';
import { toast } from '../../state/toasts';

const { line, edge } = defineProps<{ line: Line; edge: Edge; label: string }>();

function type(e: Event) {
  const box = e.target as HTMLInputElement, ms = parseTime(box.value);
  if (ms === null) toast('時間格式像 0:12.345');
  else setTime(line, edge, ms);
  box.value = fmt(line[edge]); // 值沒變時 Vue 不會重繪，要自己把格式改回來
}
</script>

<template>
  <div class="field">
    <span>{{ label }}</span>
    <div class="time">
      <button :aria-label="`${label}提早 10 毫秒`" @click="setTime(line, edge, line[edge] - 10)">−</button>
      <input type="text" :value="fmt(line[edge])" :aria-label="`${label}時間`" @change="type">
      <button :aria-label="`${label}延後 10 毫秒`" @click="setTime(line, edge, line[edge] + 10)">＋</button>
      <button title="設成目前播放點" @click="setTime(line, edge, nowMs())">播放點</button>
    </div>
  </div>
</template>
