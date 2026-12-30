<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useShortcuts } from '../composables/useShortcuts';
import { saveStatus, startAutosave } from '../state/autosave';
import { hint, showSettings } from '../state/commands';
import { canRedo, canUndo, dirty, project, state, step } from '../state/editor';
import { narrow } from '../state/panels';
import { startClock } from '../state/playback';
import { browseBackups, leave, save } from '../state/session';
import LayoutMenu from './LayoutMenu.vue';
import PanelDock from './PanelDock.vue';
import { t } from '../i18n';
import { own } from '../lib/own';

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
      <button id="back" class="quiet" @click="leave">{{ t('header.back') }}</button>
      <h1 id="title" v-bind="own(project.title)">{{ project.title || t('common.noTitle') }}</h1>
      <span id="save-state" role="status">{{ saveStatus }}</span>
      <div class="actions">
        <span class="grow" />
        <button id="undo" class="quiet" :title="hint('undo')" :disabled="!canUndo" @click="step(-1)">{{ t('header.undo') }}</button>
        <button id="redo" class="quiet" :title="hint('redo')" :disabled="!canRedo" @click="step(1)">{{ t('header.redo') }}</button>
        <LayoutMenu v-if="!narrow" />
        <button id="backups" class="quiet" @click="browseBackups">{{ t('header.backups') }}</button>
        <button id="settings" class="quiet" :title="hint('settings')" @click="showSettings()">{{ t('common.settings') }}</button>
        <button id="save" class="primary" :title="hint('save')" :disabled="!dirty || state.saving" @click="save()">{{ t('common.save') }}</button>
      </div>
    </header>
    <PanelDock />
  </main>
</template>
