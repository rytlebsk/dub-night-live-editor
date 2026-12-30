<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue';
import { activeLines } from '../composables/useActiveLines';
import { languageName, type Line } from '../core/core.js';
import { project, select, state } from '../state/editor';
import { add, addable, code, codes, filter, hasLines, remove, rows, show, statuses, type Filter } from '../state/translations';
import TranslationRow from './TranslationRow.vue';
import { t } from '../i18n';

const status = computed(() => (code.value ? statuses.value.get(code.value) : undefined));
const filters = computed<Record<Filter, string>>(() => ({
  all: t('translations.all', { count: status.value!.total }), missing: t('translations.missing', { count: status.value!.missing.length }),
  changed: t('translations.changed', { count: status.value!.changed.length }), tooLong: t('translations.tooLong', { count: status.value!.tooLong.length }),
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
  <div v-if="!hasLines" class="empty">{{ t('translations.noLines') }}</div>
  <template v-else>
    <div class="tools">
      <select v-if="code" :value="code" :aria-label="t('translations.choose')" @change="show(valueOf($event), 'all')">
        <option v-for="c in codes" :key="c" :value="c">{{ languageName(c) }} {{ statuses.get(c)!.done }} / {{ statuses.get(c)!.total }}</option>
      </select>
      <button v-if="code" @click="remove(code)">{{ t('translations.remove') }}</button>
      <select v-if="addable.length" value="" class="add" :aria-label="t('translations.addLabel')" @change="pickNew">
        <option value="">{{ t('translations.add') }}</option>
        <option v-for="c in addable" :key="c" :value="c">{{ languageName(c) }}</option>
      </select>
    </div>
    <div v-if="!code || !status" class="empty">{{ t('translations.none', { language: languageName(project.language) }) }}</div>
    <template v-else>
      <div class="chips filters">
        <button v-for="(label, key) in filters" :key="key" :aria-pressed="filter === key" @click="show(code, key)">{{ label }}</button>
      </div>
      <p class="dim note">{{ status.missing.length ? t('translations.remaining', { count: status.missing.length }) : t('translations.complete') }}</p>
      <div ref="list" class="list translations">
        <TranslationRow v-for="row in rows" :key="`${code}-${row[0]!.id}`" :lines="row" :code="code" :now="row.some((l) => now.has(l.id))" @move="move(row, $event)" />
        <div v-if="!rows.length" class="empty">{{ t('translations.noMatch') }}</div>
      </div>
    </template>
  </template>
</template>
