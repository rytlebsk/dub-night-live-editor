<script setup lang="ts">
import { computed } from 'vue';
import { LIMITS, tooLongToSay, type Line } from '../core/core.js';
import { entryOf, keep } from '../state/translations';

const { lines, code } = defineProps<{ lines: Line[]; code: string }>();
const changed = computed(() => lines.map((l) => ({ line: l, entry: entryOf(l, code) })).find(({ line, entry }) => entry?.text.trim() && entry.src !== line.text)?.entry);
const long = computed(() => lines.some((l) => tooLongToSay(entryOf(l, code)?.text ?? '', l)));
const over = computed(() => lines.some((l) => (entryOf(l, code)?.text.length ?? 0) > LIMITS.translation));
</script>

<template>
  <div v-if="changed || long || over" class="flags">
    <template v-if="changed">
      <span :title="`翻譯時的原文：${changed.src}`">原文已變更</span>
      <button type="button" title="譯文仍然正確，不用改" @click.stop="keep(code, lines)" @dblclick.stop>保留目前翻譯</button>
    </template>
    <span v-if="over">超過 {{ LIMITS.translation }} 字，遊戲發布時會截掉後面</span>
    <span v-if="long">太長，可能來不及唸</span>
  </div>
</template>
