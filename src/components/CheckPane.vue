<script setup lang="ts">
import { computed } from 'vue';
import type { Finding } from '../core/core.js';
import { select, state } from '../state/editor';
import { show } from '../state/translations';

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
    <b>{{ f.level === 'fail' ? '要修正' : '提醒' }}</b><span>{{ f.text }}</span>
    <button @click="go(f)">{{ f.ids ? '選取' : '前往' }}</button>
  </div>
  <p class="dim" style="margin-top: 12px">{{ blocked ? '「要修正」的項目會擋住遊戲裡的匯出或發布，但不影響在這裡存檔。' : '沒有會擋住匯出或發布的問題。' }} 存檔只會更新專案。要更新收藏庫或工作坊，請在遊戲裡打開這個專案再按更新。</p>
</template>
