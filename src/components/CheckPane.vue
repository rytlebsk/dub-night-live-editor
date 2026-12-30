<script setup lang="ts">
import { computed } from 'vue';
import type { Finding } from '../core/core.js';
import { select, state } from '../state/editor';
import { show } from '../state/translations';
import { t } from '../i18n';

const { findings } = defineProps<{ findings: Finding[] }>();
const blocked = computed(() => findings.some((f) => f.level === 'fail'));

function go(f: Finding) {
  if (f.translation) show(f.translation.code, f.translation.issue);
  state.tab = f.tab ?? 'lines';
  if (!f.tab && f.ids) select(f.ids, { seek: true });
}
</script>

<template>
  <div v-for="f in findings" :key="f.text" class="finding" :class="f.level">
    <b>{{ f.level === 'fail' ? t('check.fail') : t('check.warn') }}</b><span>{{ f.text }}</span>
    <button @click="go(f)">{{ f.ids ? t('check.select') : t('check.go') }}</button>
  </div>
  <p class="dim" style="margin-top: 12px">{{ blocked ? t('check.blocked') : t('check.clear') }}</p>
  <p class="dim" style="margin-top: 4px">{{ t('check.note') }}</p>
</template>
