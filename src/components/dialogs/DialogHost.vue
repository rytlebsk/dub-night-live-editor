<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue';
import { current } from '../../state/dialogs';

const dialog = useTemplateRef('dialog');
let result: unknown = null;

// 內容先畫好再打開，瀏覽器才找得到第一個可以聚焦的元素
watch(current, async (now) => {
  if (!now) return;
  result = null;
  await nextTick();
  dialog.value?.showModal();
});
function done(value: unknown) { result = value; dialog.value?.close(); }
function closed() {
  const { resolve } = current.value!;
  current.value = null;
  resolve(result);
}
</script>

<template>
  <dialog id="dialog" ref="dialog" @close="closed">
    <component :is="current.component" v-if="current" :key="current.key" v-bind="current.props" @done="done" />
  </dialog>
</template>
