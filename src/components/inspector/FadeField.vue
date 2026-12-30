<script setup lang="ts">
import { computed } from 'vue';
import { editSelected } from '../../state/lines';
import { toast } from '../../state/toasts';
import { common } from './common';
import { t } from '../../i18n';

const { field } = defineProps<{ label: string; field: 'fade_in_ms' | 'fade_out_ms' }>();
const seconds = computed(() => String((common((l) => l[field] ?? 0) ?? 0) / 1000));

function type(e: Event) {
  const box = e.target as HTMLInputElement, s = Number(box.value);
  if (!(s >= 0)) return toast(t('inspector.badSeconds'));
  editSelected((l) => {
    const ms = Math.round(Math.min(s * 1000, l.end_ms - l.start_ms));
    if (ms > 0) l[field] = ms; else delete l[field];
  });
  box.value = seconds.value;
}
</script>

<template>
  <label class="field"><span>{{ label }}</span><input type="text" :value="seconds" @change="type"></label>
</template>
