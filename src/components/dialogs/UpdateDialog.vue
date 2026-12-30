<script setup lang="ts">
import type { Release } from '../../lib/api';
import type { Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

defineProps<{ found: Release }>();
defineEmits<{ done: [value: unknown] }>();
const ACTIONS: Action<'now' | 'skip'>[] = [{ label: '略過這一版', value: 'skip' }, { label: '稍後', value: null, focus: true }, { label: '更新並重開', value: 'now', primary: true }];
</script>

<template>
  <DialogFrame :title="`有新版 ${found.version}`" :actions="ACTIONS" @pick="$emit('done', $event)">
    <!-- 說明來自網路，只當成純文字顯示 -->
    <p v-if="found.notes" class="notes">{{ found.notes }}</p>
    <p class="dim">按「更新並重開」才會開始下載。專案、備份和設定都不會變。</p>
  </DialogFrame>
</template>
