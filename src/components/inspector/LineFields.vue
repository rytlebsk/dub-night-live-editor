<script setup lang="ts">
import { computed } from 'vue';
import { LIMITS, type Line } from '../../core/core.js';
import { commit, project } from '../../state/editor';
import TimeField from './TimeField.vue';

const { line } = defineProps<{ line: Line }>();
const translations = computed(() => Object.entries(project.value.translations ?? {})
  .map(([code, byId]) => ({ code, text: byId[line.id]?.text }))
  .filter((t) => t.text && t.text !== line.text.trim()));

function type(e: Event) {
  line.text = (e.target as HTMLTextAreaElement).value;
  line.draft = false;
  commit(`text${line.id}`);
}
</script>

<template>
  <label class="field"><span>文字<span>{{ line.text.length }} / {{ LIMITS.lineText }}</span></span><textarea rows="3" :maxlength="LIMITS.lineText" :value="line.text" @input="type" /></label>
  <div v-for="t in translations" :key="t.code" class="field"><span>翻譯（{{ t.code }}）</span><div>{{ t.text }}</div></div>
  <TimeField :line="line" edge="start_ms" label="開始" />
  <TimeField :line="line" edge="end_ms" label="結束" />
  <p class="dim num" style="font-size: 12px; margin-bottom: 12px">長度 {{ ((line.end_ms - line.start_ms) / 1000).toFixed(3) }} 秒</p>
</template>
