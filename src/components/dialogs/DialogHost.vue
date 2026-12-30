<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue';
import { current, locked } from '../../state/dialogs';

const dialog = useTemplateRef('dialog');
let result: unknown = null;

// 內容先畫好再打開，瀏覽器才找得到第一個可以聚焦的元素
watch(current, async (now) => {
  if (!now) return;
  result = null;
  await nextTick();
  dialog.value?.showModal();
});
function done(value: unknown) { result = value; dialog.value?.close(); finish(); }
// close 事件會晚一點才到，那時可能已經開了下一個對話框，不能把它收掉
function closed() {
  if (dialog.value?.open) return;
  if (locked.value) dialog.value?.showModal(); // 連按 Esc 時瀏覽器會略過 cancel 直接關掉
  else finish();
}
function finish() {
  const now = current.value;
  current.value = null;
  locked.value = false;
  now?.resolve(result);
}
</script>

<template>
  <dialog id="dialog" ref="dialog" @cancel="locked && $event.preventDefault()" @close="closed">
    <component :is="current.component" v-if="current" :key="current.key" v-bind="current.props" @done="done" />
  </dialog>
</template>
