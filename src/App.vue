<script setup lang="ts">
import { onMounted, watchEffect } from 'vue';
import DialogHost from './components/dialogs/DialogHost.vue';
import EditorView from './components/EditorView.vue';
import ShelfView from './components/ShelfView.vue';
import ToastList from './components/ToastList.vue';
import { dirty, state, view } from './state/editor';
import { openProject, showShelf } from './state/session';

watchEffect(() => {
  document.title = state.project ? `${dirty.value ? '● ' : ''}${state.project.title || '專案'}` : 'Dub Night Live 專案編輯器';
});

onMounted(() => {
  const wanted = decodeURIComponent(location.hash.slice(1));
  void (wanted ? openProject(wanted) : showShelf());
});
</script>

<template>
  <ShelfView v-if="view === 'shelf'" />
  <EditorView v-else-if="view === 'editor'" />
  <DialogHost />
  <ToastList />
</template>
