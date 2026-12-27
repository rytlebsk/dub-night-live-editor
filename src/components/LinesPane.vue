<script setup lang="ts">
import { computed } from 'vue';
import { activeLines } from '../composables/useActiveLines';
import { pickFile } from '../lib/files';
import { project, selection, sorted } from '../state/editor';
import { addCues, exportCsv, exportSrt, importCsv, importSrt, replaceText } from '../state/lines';
import LineRow from './LineRow.vue';

const cues = computed(() => project.value.subtitles ?? []);
const now = computed(() => new Set(activeLines.value.map((l) => l.id)));
</script>

<template>
  <div class="tools">
    <button v-if="cues.length" @click="addCues(cues, '從影片字幕建立台詞')">從字幕建立</button>
    <button @click="pickFile('.srt,.vtt', importSrt)">匯入 SRT</button>
    <template v-if="sorted.length">
      <button @click="exportSrt">匯出 SRT</button>
      <button @click="pickFile('.csv', importCsv)">匯入 CSV</button>
      <button @click="exportCsv">匯出 CSV</button>
      <button @click="replaceText">取代文字</button>
    </template>
  </div>
  <div class="list">
    <LineRow v-for="l in sorted" :key="l.id" :line="l" :on="selection.has(l.id)" :now="now.has(l.id)" />
    <div v-if="!sorted.length" class="empty">{{ cues.length ? '還沒有台詞。可以從影片字幕建立，再逐句修改。' : '還沒有台詞。在下方時間軸的角色列上點兩下就能新增。' }}</div>
  </div>
</template>
