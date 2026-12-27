<script setup lang="ts">
import { ref } from 'vue';
import type { Character } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

const { others } = defineProps<{ name: string; count: number; others: Character[] }>();
const emit = defineEmits<{ done: [answer: { moveTo: string | null } | null] }>();
const to = ref(others[0]!.id);
const actions: Action<'drop' | 'move'>[] = [CANCEL, { label: '連台詞一起刪除', value: 'drop' }, { label: '轉移台詞並刪除角色', value: 'move', primary: true }];
</script>

<template>
  <DialogFrame :title="`刪除「${name}」`" :actions="actions" @pick="emit('done', $event && { moveTo: $event === 'move' ? to : null })">
    <p>這個角色有 {{ count }} 句台詞。</p>
    <label class="field"><span>台詞改給</span><select v-model="to"><option v-for="c in others" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
  </DialogFrame>
</template>
