<script setup lang="ts">
import { computed } from 'vue';
import { activeLines } from '../composables/useActiveLines';
import { pickFile } from '../lib/files';
import { project, selection, sorted } from '../state/editor';
import { addCues, exportCsv, exportSrt, importCsv, importSrt, replaceText } from '../state/lines';
import LineRow from './LineRow.vue';
import { t } from '../i18n';

const cues = computed(() => project.value.subtitles ?? []);
const now = computed(() => new Set(activeLines.value.map((l) => l.id)));
</script>

<template>
  <div class="tools">
    <button v-if="cues.length" @click="addCues(cues, t('lines.fromCuesTitle'))">{{ t('lines.fromCues') }}</button>
    <button @click="pickFile('.srt,.vtt', importSrt)">{{ t('lines.importSrt') }}</button>
    <template v-if="sorted.length">
      <button @click="exportSrt">{{ t('lines.exportSrt') }}</button>
      <button @click="pickFile('.csv', importCsv)">{{ t('lines.importCsv') }}</button>
      <button @click="exportCsv">{{ t('lines.exportCsv') }}</button>
      <button @click="replaceText">{{ t('lines.replace') }}</button>
    </template>
  </div>
  <div class="list">
    <LineRow v-for="l in sorted" :key="l.id" :line="l" :on="selection.has(l.id)" :now="now.has(l.id)" />
    <div v-if="!sorted.length" class="empty">{{ cues.length ? t('lines.emptyWithCues') : t('lines.empty') }}</div>
  </div>
</template>
