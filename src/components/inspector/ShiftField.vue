<script setup lang="ts">
import { ref, watch } from 'vue';
import { state } from '../../state/editor';
import { toast } from '../../state/toasts';
import { t } from '../../i18n';

const { act, kind } = defineProps<{ kind: 'all' | 'start' | 'end'; act: (ms: number) => void }>();
const by = ref('100');
watch(() => state.sel, () => { by.value = '100'; });

function go(sign: -1 | 1) {
  const n = Number(by.value);
  if (!Number.isFinite(n)) return toast(t('shift.bad'));
  act(sign * n);
}
</script>

<template>
  <div class="field">
    <span>{{ t(`shift.${kind}.label`) }}</span>
    <div class="time"><input v-model="by" type="text" :aria-label="t(`shift.${kind}.input`)"><button :aria-label="t(`shift.${kind}.earlier`)" @click="go(-1)">{{ t('shift.earlier') }}</button><button :aria-label="t(`shift.${kind}.later`)" @click="go(1)">{{ t('shift.later') }}</button></div>
  </div>
</template>
