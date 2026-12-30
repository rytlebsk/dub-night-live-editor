<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue';
import { activeLines } from '../composables/useActiveLines';
import { languageName, type Line } from '../core/core.js';
import { project, select, state } from '../state/editor';
import { add, addable, code, codes, filter, hasLines, remove, rows, show, statuses, type Filter } from '../state/translations';
import TranslationRow from './TranslationRow.vue';

const status = computed(() => (code.value ? statuses.value.get(code.value) : undefined));
const filters = computed<Record<Filter, string>>(() => ({
  all: `全部 ${status.value!.total}`, missing: `未翻 ${status.value!.missing.length}`,
  changed: `原文已變更 ${status.value!.changed.length}`, tooLong: `過長 ${status.value!.tooLong.length}`,
}));
const now = computed(() => new Set(activeLines.value.map((l) => l.id)));
const valueOf = (e: Event) => (e.target as HTMLSelectElement).value;
function pickNew(e: Event) { const picked = valueOf(e); (e.target as HTMLSelectElement).value = ''; if (picked) add(picked); }

const list = useTemplateRef('list');
async function move(row: Line[], by: -1 | 1) {
  const next = rows.value[rows.value.indexOf(row) + by];
  if (!next) return;
  const id = next[0]!.id;
  select(next.map((l) => l.id), { seek: true }); // 用鍵盤換句會跟著跳
  await nextTick();
  list.value?.querySelector<HTMLElement>(`.row[data-id="${CSS.escape(id)}"] textarea`)?.focus();
}

// 合唱只有一列，選到其中任何一句都要捲到那一列
function reveal() {
  const first = state.sel[0], row = first && rows.value.find((r) => r.some((l) => l.id === first));
  if (row) list.value?.querySelector(`.row[data-id="${CSS.escape(row[0]!.id)}"]`)?.scrollIntoView({ block: 'nearest' });
}
watch(() => state.sel, reveal, { flush: 'post' });
onMounted(() => { if (code.value) show(code.value, filter.value); });
</script>

<template>
  <div v-if="!hasLines" class="empty">還沒有台詞。先新增台詞，再來翻譯。</div>
  <template v-else>
    <div class="tools">
      <select v-if="code" :value="code" aria-label="翻譯語言" @change="show(valueOf($event), 'all')">
        <option v-for="c in codes" :key="c" :value="c">{{ languageName(c) }} {{ statuses.get(c)!.done }} / {{ statuses.get(c)!.total }}</option>
      </select>
      <button v-if="code" @click="remove(code)">移除這個語言</button>
      <select v-if="addable.length" value="" aria-label="新增翻譯語言" @change="pickNew">
        <option value="">新增語言…</option>
        <option v-for="c in addable" :key="c" :value="c">{{ languageName(c) }}</option>
      </select>
    </div>
    <div v-if="!code || !status" class="empty">還沒有翻譯。選一種語言，就能對照{{ languageName(project.language) }}原文一句一句填。</div>
    <template v-else>
      <div class="chips filters">
        <button v-for="(label, key) in filters" :key="key" :aria-pressed="filter === key" @click="show(code, key)">{{ label }}</button>
      </div>
      <p class="dim note">{{ status.missing.length ? `還差 ${status.missing.length} 句。全部翻完才會隨片段發布。` : '全部翻完了，發布時會隨片段提供。' }}</p>
      <div ref="list" class="list translations">
        <TranslationRow v-for="row in rows" :key="`${code}-${row[0]!.id}`" :lines="row" :code="code" :now="row.some((l) => now.has(l.id))" @move="move(row, $event)" />
        <div v-if="!rows.length" class="empty">沒有符合的台詞。</div>
      </div>
    </template>
  </template>
</template>
