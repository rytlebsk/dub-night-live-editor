<script setup lang="ts">
import { showSettings } from '../state/commands';
import { openProject, shelf, showShelf } from '../state/session';
import ProjectCard from './ProjectCard.vue';
</script>

<template>
  <main id="shelf"><div class="page">
    <button v-if="shelf" id="settings" class="quiet" @click="showSettings()">設定</button>
    <template v-if="shelf && 'error' in shelf">
      <h1>無法讀取專案</h1>
      <p>{{ shelf.error }}</p>
      <button @click="showShelf">再試一次</button>
    </template>
    <template v-else-if="shelf">
      <h1>專案</h1>
      <p>{{ shelf.status.found ? shelf.status.projectsDir : `找不到專案資料夾：${shelf.status.projectsDir}` }}</p>
      <p v-if="shelf.status.gameRunning" class="note">遊戲正在執行。在這裡存檔前，請先在遊戲裡離開同一個專案，否則修改會被遊戲蓋掉。</p>
      <div v-if="shelf.projects.length" class="cards">
        <ProjectCard v-for="p in shelf.projects" :key="p.id" :project="p" @open="openProject(p.id)" />
      </div>
      <div v-else class="empty">還沒有專案。請先在遊戲裡用影片建立一個，再回到這裡編輯。</div>
    </template>
  </div></main>
</template>
