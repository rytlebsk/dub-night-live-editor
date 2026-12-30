<script setup lang="ts">
import { ref } from 'vue';
import type { Character } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

const { others } = defineProps<{ name: string; count: number; others: Character[] }>();
const emit = defineEmits<{ done: [answer: { moveTo: string | null } | null] }>();
const to = ref(others[0]!.id);
const actions: Action<'drop' | 'move'>[] = [CANCEL, { label: t('cast.removeWithLines'), value: 'drop' }, { label: t('cast.moveAndRemove'), value: 'move', primary: true }];
</script>

<template>
  <DialogFrame :title="t('cast.removeTitle', { name })" :actions="actions" @pick="emit('done', $event && { moveTo: $event === 'move' ? to : null })">
    <p>{{ t('cast.removeText', { count }) }}</p>
    <label class="field"><span>{{ t('cast.moveTo') }}</span><select v-bind="OWN" v-model="to"><option v-for="c in others" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
  </DialogFrame>
</template>
