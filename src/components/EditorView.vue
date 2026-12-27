<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { showHelp, useShortcuts } from '../composables/useShortcuts';
import { canRedo, canUndo, dirty, project, state, step } from '../state/editor';
import { startClock } from '../state/playback';
import { browseBackups, leave, save } from '../state/session';
import InspectorPanel from './inspector/InspectorPanel.vue';
import SidePanel from './SidePanel.vue';
import StagePanel from './StagePanel.vue';
import TimelinePanel from './timeline/TimelinePanel.vue';

useShortcuts();
let stopClock = () => {};
onMounted(() => { stopClock = startClock(); });
onUnmounted(() => stopClock());
</script>

<template>
  <main id="editor">
    <header class="bar">
      <button id="back" class="quiet" @click="leave">← 專案</button>
      <h1 id="title">{{ project.title || '（沒有標題）' }}</h1>
      <span id="save-state" role="status">{{ state.saving ? '存檔中…' : dirty ? '有修改還沒存檔' : '已存檔' }}</span>
      <span class="grow" />
      <button id="undo" class="quiet" title="Ctrl+Z" :disabled="!canUndo" @click="step(-1)">復原</button>
      <button id="redo" class="quiet" title="Ctrl+Y" :disabled="!canRedo" @click="step(1)">重做</button>
      <button id="backups" class="quiet" @click="browseBackups">備份</button>
      <button id="help" class="quiet" title="?" @click="showHelp">快捷鍵</button>
      <button id="save" class="primary" title="Ctrl+S" :disabled="!dirty || state.saving" @click="save()">存檔</button>
    </header>
    <section class="work">
      <StagePanel />
      <SidePanel />
      <InspectorPanel />
    </section>
    <TimelinePanel />
  </main>
</template>
