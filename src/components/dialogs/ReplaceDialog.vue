<script setup lang="ts">
import { ref } from 'vue';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

const { count } = defineProps<{ count: number }>();
const emit = defineEmits<{ done: [answer: { find: string; to: string; only: boolean } | null] }>();
const find = ref(''), to = ref(''), only = ref(count > 1);
const actions: Action<true>[] = [CANCEL, { label: '全部取代', value: true, primary: true }];
</script>

<template>
  <DialogFrame title="取代文字" :actions="actions" @pick="emit('done', $event && { find, to, only })">
    <label class="field"><span>尋找</span><input v-model="find" type="text"></label>
    <label class="field"><span>換成</span><input v-model="to" type="text"></label>
    <label v-if="count" class="check"><input v-model="only" type="checkbox">只處理選取的 {{ count }} 句</label>
  </DialogFrame>
</template>
