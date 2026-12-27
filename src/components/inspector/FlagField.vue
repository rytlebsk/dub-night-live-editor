<script setup lang="ts">
import { computed } from 'vue';
import type { Line } from '../../core/core.js';
import { editSelected } from '../../state/lines';
import { common } from './common';

const { test, set } = defineProps<{ label: string; title?: string; test: (l: Line) => boolean; set: (l: Line, on: boolean) => void }>();
const value = computed(() => common(test));
function change(e: Event) {
  const on = (e.target as HTMLInputElement).checked;
  editSelected((l) => set(l, on));
}
</script>

<template>
  <div class="field"><label class="check" :title="title"><input type="checkbox" :checked="value === true" :indeterminate="value === undefined" @change="change">{{ label }}</label></div>
</template>
