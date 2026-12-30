<script setup lang="ts">
import { messageOf } from '../lib/api';
import { showSettings } from '../state/commands';
import { openProject, shelf, showShelf } from '../state/session';
import ProjectCard from './ProjectCard.vue';
import { t } from '../i18n';
</script>

<template>
  <main id="shelf"><div class="page">
    <button v-if="shelf" id="settings" class="quiet" @click="showSettings()">{{ t('common.settings') }}</button>
    <template v-if="shelf && 'error' in shelf">
      <h1>{{ t('shelf.loadFailed') }}</h1>
      <p>{{ messageOf(shelf.error) }}</p>
      <button @click="showShelf">{{ t('shelf.retry') }}</button>
    </template>
    <template v-else-if="shelf">
      <h1>{{ t('shelf.title') }}</h1>
      <p>{{ shelf.status.found ? shelf.status.projectsDir : t('shelf.folderMissing', { path: shelf.status.projectsDir }) }}</p>
      <p v-if="shelf.status.gameRunning" class="note">{{ t('shelf.gameRunning') }}</p>
      <div v-if="shelf.projects.length" class="cards">
        <ProjectCard v-for="p in shelf.projects" :key="p.id" :project="p" @open="openProject(p.id)" />
      </div>
      <div v-else class="empty">{{ t('shelf.empty') }}</div>
    </template>
  </div></main>
</template>
