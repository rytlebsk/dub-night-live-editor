<script setup lang="ts">
import { computed } from 'vue';
import type { Character } from '../core/core.js';
import { activeLines } from '../composables/useActiveLines';
import { characterOf } from '../state/editor';
import { placeOf } from '../state/timeline';
import { list, t } from '../i18n';
import { OWN } from '../lib/own';

// 合唱時同一句只顯示一次，前面列出所有角色
const groups = computed(() => {
  const byText = new Map<string, Character[]>();
  for (const l of activeLines.value) {
    const text = l.text.trim();
    byText.set(text, [...(byText.get(text) ?? []), characterOf(placeOf(l).character)]);
  }
  return [...byText].map(([text, who]) => ({
    text, color: who.length === 1 ? who[0]!.color : '#fff', names: who.length > 3 ? t('stage.people', { count: who.length }) : list(who.map((c) => c.name)),
  }));
});
</script>

<template>
  <div id="caption">
    <div v-for="g in groups" :key="g.text" :style="{ color: g.color }" v-bind="OWN"><small>{{ g.names }}</small>{{ g.text }}</div>
  </div>
</template>
