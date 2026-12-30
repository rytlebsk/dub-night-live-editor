<script setup lang="ts">
import { computed, nextTick, useTemplateRef } from 'vue';
import { check } from '../core/core.js';
import { project, state, type Tab } from '../state/editor';
import CastPane from './CastPane.vue';
import CheckPane from './CheckPane.vue';
import InfoPane from './InfoPane.vue';
import LinesPane from './LinesPane.vue';
import TranslationsPane from './TranslationsPane.vue';

const panes = { lines: LinesPane, translations: TranslationsPane, cast: CastPane, info: InfoPane };
const findings = computed(() => check(project.value));
const tabs = computed<Record<Tab, string>>(() => {
  const fails = findings.value.filter((f) => f.level === 'fail').length;
  return {
    lines: `台詞 ${project.value.lines.length}`, translations: '翻譯', cast: `角色 ${project.value.characters.length}`,
    info: '專案資訊', check: fails ? `檢查（${fails}）` : '檢查',
  };
});

const pane = useTemplateRef('pane');
async function open(tab: Tab) {
  state.tab = tab;
  await nextTick();
  if (pane.value) pane.value.scrollTop = 0;
}
</script>

<template>
  <div class="panel">
    <nav id="tabs" role="tablist">
      <button v-for="(label, key) in tabs" :key="key" role="tab" :aria-selected="state.tab === key" @click="open(key)">{{ label }}</button>
    </nav>
    <div id="pane" ref="pane">
      <CheckPane v-if="state.tab === 'check'" :findings="findings" />
      <component :is="panes[state.tab]" v-else />
    </div>
  </div>
</template>
