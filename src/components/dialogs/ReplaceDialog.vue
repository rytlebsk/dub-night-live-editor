<script setup lang="ts">
import { ref } from 'vue';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

const { count } = defineProps<{ count: number }>();
const emit = defineEmits<{ done: [answer: { find: string; to: string; only: boolean } | null] }>();
const find = ref(''), to = ref(''), only = ref(count > 1);
const actions: Action<true>[] = [CANCEL, { label: t('replaceDialog.all'), value: true, primary: true }];
</script>

<template>
  <DialogFrame :title="t('lines.replace')" :actions="actions" @pick="emit('done', $event && { find, to, only })">
    <label class="field"><span>{{ t('replaceDialog.find') }}</span><input v-bind="OWN" v-model="find" type="text"></label>
    <label class="field"><span>{{ t('replaceDialog.to') }}</span><input v-bind="OWN" v-model="to" type="text"></label>
    <label v-if="count" class="check"><input v-model="only" type="checkbox">{{ t('replaceDialog.onlySelected', { count }) }}</label>
  </DialogFrame>
</template>
