<script setup lang="ts">
import type { Backup } from '../../lib/api';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';

defineProps<{ list: Backup[] }>();
defineEmits<{ done: [value: Backup | null] }>();
</script>

<template>
  <DialogFrame :title="t('backups.title')" :actions="[{ label: t('common.close'), value: null }]" @pick="$emit('done', null)">
    <p v-if="!list.length">{{ t('backups.none') }}</p>
    <template v-else>
      <p>{{ t('backups.text') }}</p>
      <div>
        <div v-for="b in list" :key="b.name" class="old">
          <div>{{ new Date(b.editedAt).toLocaleString('zh-TW') }}<div class="dim">{{ [t('backups.lineCount', { count: b.lines }), t('backups.characterCount', { count: b.characters })].join(t('backups.separator')) }}</div></div>
          <button @click="$emit('done', b)">{{ t('backups.restore') }}</button>
        </div>
      </div>
    </template>
  </DialogFrame>
</template>
