<script setup lang="ts">
import { computed } from 'vue';
import type { Release } from '../../lib/api';
import type { Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { localized, t } from '../../i18n';

const props = defineProps<{ found: Release }>();
defineEmits<{ done: [value: unknown] }>();
const notes = computed(() => localized(props.found.notesByLanguage) ?? props.found.notes);
const actions: Action<'now' | 'skip'>[] = [{ label: t('update.skip'), value: 'skip' }, { label: t('update.later'), value: null, focus: true }, { label: t('update.now'), value: 'now', primary: true }];
</script>

<template>
  <DialogFrame :title="t('update.title', { version: found.version })" :actions="actions" @pick="$emit('done', $event)">
    <!-- 說明來自網路，只當成純文字顯示 -->
    <p v-if="notes" class="notes">{{ notes }}</p>
    <p class="dim">{{ t('update.text') }}</p>
  </DialogFrame>
</template>
