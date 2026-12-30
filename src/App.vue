<script setup lang="ts">
import { onMounted, watchEffect } from 'vue';
import DialogHost from './components/dialogs/DialogHost.vue';
import EditorView from './components/EditorView.vue';
import ShelfView from './components/ShelfView.vue';
import ToastList from './components/ToastList.vue';
import WindowButtons from './components/WindowButtons.vue';
import { dirty, state, view } from './state/editor';
import { api } from './lib/api';
import { openProject, showShelf } from './state/session';
import { startUpdates } from './state/updates';
import { language, t } from './i18n';

watchEffect(() => { document.documentElement.lang = language.value; }); // 字型、朗讀和外殼的對話框都看這個
watchEffect(() => {
  document.title = state.project ? `${dirty.value ? '● ' : ''}${state.project.title || t('common.untitledWindow')}` : t('common.windowTitle');
});

onMounted(async () => {
  const wanted = decodeURIComponent(location.hash.slice(1));
  await (wanted ? openProject(wanted) : showShelf());
  await api.ready().catch(() => {}); // 剛更新完時，舊版在等這個通知
  void startUpdates();
});
</script>

<template>
  <EditorView v-if="view === 'editor'" />
  <template v-else>
    <header class="bar plain">{{ t('common.appName') }}</header>
    <ShelfView v-if="view === 'shelf'" />
  </template>
  <DialogHost />
  <ToastList />
  <WindowButtons />
</template>
