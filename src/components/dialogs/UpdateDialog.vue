<script setup lang="ts">
import type { Release } from '../../lib/api';
import type { Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';

defineProps<{ found: Release }>();
defineEmits<{ done: [value: unknown] }>();
const actions: Action<'now' | 'skip'>[] = [{ label: t('update.skip'), value: 'skip' }, { label: t('update.later'), value: null, focus: true }, { label: t('update.now'), value: 'now', primary: true }];
</script>

<template>
  <DialogFrame :title="t('update.title', { version: found.version })" :actions="actions" @pick="$emit('done', $event)">
    <!-- 說明來自網路，只當成純文字顯示 -->
    <p v-if="found.notes" class="notes">{{ found.notes }}</p>
    <p class="dim">{{ t('update.text') }}</p>
  </DialogFrame>
</template>
