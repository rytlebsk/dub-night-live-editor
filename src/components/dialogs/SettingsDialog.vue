<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';
import GeneralPage from './settings/GeneralPage.vue';
import KeysPage from './settings/KeysPage.vue';
import SupportPage from './settings/SupportPage.vue';
import { t } from '../../i18n';

const ids = ['general', 'keys', 'support'] as const;
type PageId = (typeof ids)[number];

const { start = 'general' } = defineProps<{ start?: PageId }>();
defineEmits<{ done: [value: unknown] }>();
const page = ref(start);

const tabs = useTemplateRef<HTMLElement>('tabs');
async function open(id: PageId) {
  page.value = id;
  await nextTick();
  tabs.value?.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
}
// 分頁用方向鍵、Home、End 切換
async function move(e: KeyboardEvent) {
  const at = ids.indexOf(page.value), to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: ids.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  await open(ids.at(to % ids.length)!);
}
</script>

<template>
  <div class="settings">
    <h2>{{ t('common.settings') }}</h2>
    <nav ref="tabs" class="tabs" role="tablist" :aria-label="t('settings.pages')" @keydown="move">
      <button
        v-for="id in ids" :id="`settings-${id}`" :key="id" type="button" role="tab" aria-controls="settings-page"
        :aria-selected="page === id" :tabindex="page === id ? 0 : -1" :autofocus="page === id" @click="page = id"
      >{{ t(`settings.${id}`) }}</button>
    </nav>
    <div id="settings-page" :key="page" role="tabpanel" :aria-labelledby="`settings-${page}`">
      <GeneralPage v-if="page === 'general'" @done="$emit('done', $event)" @report="open('support')" />
      <KeysPage v-else-if="page === 'keys'" />
      <SupportPage v-else />
    </div>
    <div class="end"><button type="button" @click="$emit('done', null)">{{ t('common.close') }}</button></div>
  </div>
</template>
