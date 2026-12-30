<script setup lang="ts">
import { ref } from 'vue';
import { fmt } from '../core/core.js';
import { describe, thumbUrl, type ProjectSummary } from '../lib/api';
import { dateTime, t } from '../i18n';
import { own } from '../lib/own';

defineProps<{ project: ProjectSummary }>();
defineEmits<{ open: [] }>();
const noThumb = ref(false);
</script>

<template>
  <button class="card" :disabled="!!project.problem" @click="$emit('open')">
    <span v-if="noThumb" class="pic" />
    <img v-else class="pic" alt="" :src="thumbUrl(project.id)" @error="noThumb = true">
    <span class="txt">
      <strong v-bind="own(project.title)">{{ project.title || t('common.noTitle') }}</strong>
      <span v-if="project.problem" class="dim">{{ t('shelf.cannotOpen', { reason: describe(project.problem) }) }}</span>
      <template v-else>
        <span class="dots"><i v-for="(c, i) in project.characters" :key="i" :title="c.name" :style="{ background: c.color }" /></span>
        <span class="dim">{{ t(project.workshopId ? 'shelf.summaryPublished' : 'shelf.summary', { length: fmt(project.durationMs).slice(0, -4), count: project.lines }) }}</span>
        <span class="dim">{{ t('shelf.editedAt', { date: dateTime(project.editedAt) }) }}</span>
      </template>
    </span>
  </button>
</template>
