<script setup lang="ts">
import { ref, watch } from 'vue';
import { state } from '../../state/editor';
import { shift } from '../../state/lines';
import { toast } from '../../state/toasts';

const by = ref('100');
watch(() => state.sel, () => { by.value = '100'; });

function go(sign: -1 | 1) {
  const n = Number(by.value);
  if (!Number.isFinite(n)) return toast('請輸入毫秒數');
  shift(sign * n);
}
</script>

<template>
  <div class="field">
    <span>整組平移（毫秒）</span>
    <div class="time"><input v-model="by" type="text" aria-label="平移毫秒數"><button @click="go(-1)">提早</button><button @click="go(1)">延後</button></div>
  </div>
</template>
