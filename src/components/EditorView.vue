<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useShortcuts } from '../composables/useShortcuts';
import { saveStatus, startAutosave } from '../state/autosave';
import { hint, showHelp } from '../state/commands';
import { canRedo, canUndo, dirty, project, state, step } from '../state/editor';
import { narrow } from '../state/panels';
import { startClock } from '../state/playback';
import { browseBackups, leave, save } from '../state/session';
import { AUTOSAVE_MINUTES, settings } from '../state/settings';
import LayoutMenu from './LayoutMenu.vue';
import PanelDock from './PanelDock.vue';

useShortcuts();
const small = window.matchMedia('(max-width: 720px)'); // 和 style.css 的單欄版面一致
const onSmall = () => { narrow.value = small.matches; };
onSmall();
let stops: (() => void)[] = [];
onMounted(() => { small.addEventListener('change', onSmall); stops = [startClock(), startAutosave(), () => small.removeEventListener('change', onSmall)]; });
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
      <LayoutMenu v-if="!narrow" />
      <button id="backups" class="quiet" @click="browseBackups">備份</button>
      <button id="help" class="quiet" :title="hint('help')" @click="showHelp">快捷鍵</button>
      <button id="save" class="primary" :title="hint('save')" :disabled="!dirty || state.saving" @click="save()">存檔</button>
    </header>
    <PanelDock />
  </main>
</template>
