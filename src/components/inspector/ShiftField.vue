<script setup lang="ts">
import { ref, watch } from 'vue';
import { state } from '../../state/editor';
import { toast } from '../../state/toasts';

// name 只有開頭、結尾需要，用來和「整組平移」的按鈕區分
const { act, name = '' } = defineProps<{ label: string; act: (ms: number) => void; name?: string }>();
const by = ref('100');
watch(() => state.sel, () => { by.value = '100'; });

function go(sign: -1 | 1) {
  const n = Number(by.value);
  if (!Number.isFinite(n)) return toast('請輸入毫秒數');
  act(sign * n);
}
</script>

<template>
  <div class="field">
    <span>{{ label }}</span>
    <div class="time"><input v-model="by" type="text" :aria-label="`${name || '平移'}毫秒數`"><button :aria-label="`${name}提早`" @click="go(-1)">提早</button><button :aria-label="`${name}延後`" @click="go(1)">延後</button></div>
  </div>
</template>
