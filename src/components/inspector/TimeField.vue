<script setup lang="ts">
import { fmt, parseTime, type Edge, type Line } from '../../core/core.js';
import { setTime } from '../../state/lines';
import { nowMs } from '../../state/playback';
import { toast } from '../../state/toasts';
import { t } from '../../i18n';

const { line, edge } = defineProps<{ line: Line; edge: Edge }>();
const names = `time.${edge === 'start_ms' ? 'start' : 'end'}` as const;

function type(e: Event) {
  const box = e.target as HTMLInputElement, ms = parseTime(box.value);
  if (ms === null) toast(t('time.bad'));
  else setTime(line, edge, ms);
  box.value = fmt(line[edge]); // 值沒變時 Vue 不會重繪，要自己把格式改回來
}
</script>

<template>
  <div class="field">
    <span>{{ t(`${names}.label`) }}</span>
    <div class="time">
      <button :aria-label="t(`${names}.earlier`)" @click="setTime(line, edge, line[edge] - 10)">−</button>
      <input type="text" :value="fmt(line[edge])" :aria-label="t(`${names}.input`)" @change="type">
      <button :aria-label="t(`${names}.later`)" @click="setTime(line, edge, line[edge] + 10)">＋</button>
      <button :title="t('time.toPlayheadHint')" @click="setTime(line, edge, nowMs())">{{ t('time.toPlayhead') }}</button>
    </div>
  </div>
</template>
