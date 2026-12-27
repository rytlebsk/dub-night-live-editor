<script setup lang="ts">
import { ref } from 'vue';
import { fmt } from '../core/core.js';
import { thumbUrl, type ProjectSummary } from '../lib/api';

defineProps<{ project: ProjectSummary }>();
defineEmits<{ open: [] }>();
const noThumb = ref(false);
</script>

<template>
  <button class="card" :disabled="!!project.error" @click="$emit('open')">
    <span v-if="noThumb" class="pic" />
    <img v-else class="pic" alt="" :src="thumbUrl(project.id)" @error="noThumb = true">
    <span class="txt">
      <strong>{{ project.title || '（沒有標題）' }}</strong>
      <span v-if="project.error" class="dim">無法開啟：{{ project.error }}</span>
      <template v-else>
        <span class="dots"><i v-for="(c, i) in project.characters" :key="i" :title="c.name" :style="{ background: c.color }" /></span>
        <span class="dim">{{ fmt(project.durationMs).slice(0, -4) }}，{{ project.lines }} 句{{ project.workshopId ? '，已發布' : '' }}</span>
        <span class="dim">編輯於 {{ new Date(project.editedAt).toLocaleString('zh-TW') }}</span>
      </template>
    </span>
  </button>
</template>
