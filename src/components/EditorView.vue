<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useShortcuts } from '../composables/useShortcuts';
import { saveStatus, startAutosave } from '../state/autosave';
import { hint, showHelp } from '../state/commands';
import { canRedo, canUndo, dirty, project, state, step } from '../state/editor';
import { startClock } from '../state/playback';
import { browseBackups, leave, save } from '../state/session';
import { AUTOSAVE_MINUTES, settings } from '../state/settings';
import InspectorPanel from './inspector/InspectorPanel.vue';
import SidePanel from './SidePanel.vue';
import StagePanel from './StagePanel.vue';
import TimelinePanel from './timeline/TimelinePanel.vue';

useShortcuts();
let stops: (() => void)[] = [];
onMounted(() => { stops = [startClock(), startAutosave()]; });
onUnmounted(() => { for (const stop of stops) stop(); });
</script>

<template>
  <main id="editor">
    <header class="bar">
      <button id="back" class="quiet" @click="leave">← 專案</button>
      <h1 id="title">{{ project.title || '（沒有標題）' }}</h1>
      <span id="save-state" role="status">{{ saveStatus }}</span>
      <label class="auto">自動存檔 <select id="autosave" v-model="settings.autosave">
        <option v-for="n in AUTOSAVE_MINUTES" :key="n" :value="n">{{ n ? `${n} 分鐘` : '關閉' }}</option>
      </select></label>
      <span class="grow" />
      <button id="undo" class="quiet" :title="hint('undo')" :disabled="!canUndo" @click="step(-1)">復原</button>
      <button id="redo" class="quiet" :title="hint('redo')" :disabled="!canRedo" @click="step(1)">重做</button>
      <button id="backups" class="quiet" @click="browseBackups">備份</button>
      <button id="help" class="quiet" :title="hint('help')" @click="showHelp">快捷鍵</button>
      <button id="save" class="primary" :title="hint('save')" :disabled="!dirty || state.saving" @click="save()">存檔</button>
    </header>
    <section class="work">
      <StagePanel />
      <SidePanel />
      <InspectorPanel />
    </section>
    <TimelinePanel />
  </main>
</template>
