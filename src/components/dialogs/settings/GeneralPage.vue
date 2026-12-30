<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { updateProblem, type Release } from '../../../lib/api';
import { AUTOSAVE_MINUTES, settings } from '../../../state/settings';
import { checkNow, openDownloads } from '../../../state/updates';
import { BASE, choices, language, t } from '../../../i18n';

defineEmits<{ done: [found: Release]; report: [] }>();
// 選過的語言已經沒有時，實際上是跟著 Windows，選單也這樣顯示
const picked = computed({ get: () => (choices.value.some((c) => c.code === settings.language) ? settings.language : ''), set: (code) => { settings.language = code; } });
const status = shallowRef<() => string>(() => ''), found = ref<Release | null>(null), checking = ref(false), manual = ref(false);
async function check() {
  checking.value = true; status.value = () => t('settings.checking'); found.value = null; manual.value = false;
  const result = await checkNow();
  checking.value = false;
  if ('failed' in result) { status.value = () => updateProblem(result.failed); manual.value = true; return; }
  const version = result.found?.version;
  found.value = result.found; manual.value = !result.supported;
  status.value = () => version ? t('settings.found', { version }) : result.supported ? t('settings.upToDate') : t('settings.unsupported');
}
</script>

<template>
  <div class="option">
    <label for="language">{{ t('settings.language') }}</label>
    <select id="language" v-model="picked">
      <option value="">{{ t('settings.followWindows') }}</option>
      <option v-for="c in choices" :key="c.code" :value="c.code" :lang="c.code">{{ c.name }}</option>
    </select>
    <template v-if="language !== BASE">
      <p class="beside">{{ t('settings.aiTranslated') }}</p>
      <button type="button" class="small" @click="$emit('report')">{{ t('settings.support') }}</button>
    </template>
  </div>
  <div class="option">
    <label for="autosave">{{ t('settings.autosave') }}</label>
    <select id="autosave" v-model="settings.autosave" aria-describedby="autosave-note">
      <option v-for="n in AUTOSAVE_MINUTES" :key="n" :value="n">{{ n ? t('settings.minutes', { count: n }) : t('settings.off') }}</option>
    </select>
    <p id="autosave-note">{{ t('settings.autosaveNote') }}</p>
  </div>
  <div class="option">
    <label for="type-after-add">{{ t('settings.typeAfterAdd') }}</label>
    <input id="type-after-add" v-model="settings.typeAfterAdd" type="checkbox" aria-describedby="type-after-add-note">
    <p id="type-after-add-note">{{ t('settings.typeAfterAddNote') }}</p>
  </div>
  <div class="option">
    <label for="check-updates">{{ t('settings.checkUpdates') }}</label>
    <input id="check-updates" v-model="settings.checkUpdates" type="checkbox" aria-describedby="check-updates-note">
    <p id="check-updates-note">{{ t('settings.checkUpdatesNote') }}</p>
  </div>
  <div class="tools">
    <button type="button" :disabled="checking" @click="check">{{ t('settings.checkNow') }}</button>
    <button v-if="found" type="button" class="primary" @click="$emit('done', found)">{{ t('settings.viewNew') }}</button>
    <button v-if="manual" type="button" @click="openDownloads">{{ t('settings.openDownloads') }}</button>
    <span role="status">{{ status() }}</span>
  </div>
</template>
