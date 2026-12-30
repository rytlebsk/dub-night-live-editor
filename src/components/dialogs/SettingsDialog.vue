<script setup lang="ts">
import { nextTick, ref } from 'vue';
import GeneralPage from './settings/GeneralPage.vue';
import KeysPage from './settings/KeysPage.vue';
import SupportPage from './settings/SupportPage.vue';
import { t } from '../../i18n';

const PAGES = { general: GeneralPage, keys: KeysPage, support: SupportPage };
type PageId = keyof typeof PAGES;
const ids = Object.keys(PAGES) as PageId[];

const { start = 'general' } = defineProps<{ start?: PageId }>();
defineEmits<{ done: [value: unknown] }>();
const page = ref(start);

// 分頁用方向鍵、Home、End 切換
async function move(e: KeyboardEvent) {
  const at = ids.indexOf(page.value), to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: ids.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  page.value = ids.at(to % ids.length)!;
  const tabs = e.currentTarget as HTMLElement;
  await nextTick();
  tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
}
</script>

<template>
  <div class="settings">
    <h2>{{ t('common.settings') }}</h2>
    <nav class="tabs" role="tablist" :aria-label="t('settings.pages')" @keydown="move">
      <button
        v-for="id in ids" :id="`settings-${id}`" :key="id" type="button" role="tab" aria-controls="settings-page"
        :aria-selected="page === id" :tabindex="page === id ? 0 : -1" :autofocus="page === id" @click="page = id"
      >{{ t(`settings.${id}`) }}</button>
    </nav>
    <div id="settings-page" :key="page" role="tabpanel" :aria-labelledby="`settings-${page}`"><component :is="PAGES[page]" @done="$emit('done', $event)" /></div>
    <div class="end"><button type="button" @click="$emit('done', null)">{{ t('common.close') }}</button></div>
  </div>
</template>
