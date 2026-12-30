<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue';
import { api, messageOf, type About } from '../../../lib/api';
import { downloadText } from '../../../lib/files';
import { sendLog } from '../../../lib/log';
import { t } from '../../../i18n';

const ISSUES = 'https://github.com/rytlebsk/dub-night-live-editor/issues/new';
const about = ref<About | null>(null), note = shallowRef<() => string>(() => '');
onMounted(async () => { about.value = await api.about().catch(() => null); });

const system = (a: About) => t('support.system', { windows: a.windows, webview: a.webview2 });
// 網址只帶版本和系統資訊，其他由使用者自己填
function report(template: 'bug' | 'feature') {
  const url = new URL(ISSUES);
  url.searchParams.set('template', `${template}.yml`);
  if (template === 'bug' && about.value) { url.searchParams.set('version', about.value.version); url.searchParams.set('system', system(about.value)); }
  window.open(url.href, '_blank', 'noopener');
}
async function act(job: () => Promise<() => string>) {
  note.value = () => '';
  await sendLog(); // 剛做的事也要在紀錄裡
  try { note.value = await job(); } catch (e) { note.value = () => t('support.failed', { reason: messageOf(e) }); }
}
const openFolder = () => act(async () => { await api.openLog(); return () => ''; });
const clear = () => act(async () => { await api.clearLog(); return () => t('support.cleared'); });
const save = () => act(async () => {
  const { text } = await api.readLog();
  if (!text) return () => t('support.noLog');
  downloadText(text, 'dub-night-live-editor', '.log');
  return () => t('support.exported');
});
</script>

<template>
  <div class="support">
    <h3>{{ t('support.reportTitle') }}</h3>
    <p class="dim">{{ t('support.reportText') }}</p>
    <div class="tools">
      <button type="button" class="primary" @click="report('bug')">{{ t('support.report') }}</button>
      <button type="button" @click="report('feature')">{{ t('support.suggest') }}</button>
    </div>
    <p v-if="about" class="dim">{{ t('support.version', { version: about.version, system: system(about) }) }}</p>
    <h3>{{ t('support.logTitle') }}</h3>
    <p class="dim">{{ t('support.logText') }}</p>
    <div class="tools">
      <button type="button" @click="save">{{ t('support.exportLog') }}</button>
      <button type="button" @click="openFolder">{{ t('support.openFolder') }}</button>
      <button type="button" @click="clear">{{ t('support.clearLog') }}</button>
    </div>
    <p v-if="note()" role="status">{{ note() }}</p>
  </div>
</template>
