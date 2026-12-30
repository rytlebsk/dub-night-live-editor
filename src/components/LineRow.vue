<script setup lang="ts">
import { computed } from 'vue';
import { LIMITS, fmt, type Line } from '../core/core.js';
import { characterOf, clickLine, commit, jumpTo, select } from '../state/editor';
import { playSelection } from '../state/lines';
import { t } from '../i18n';
import { OWN } from '../lib/own';

const { line, on } = defineProps<{ line: Line; on: boolean; now: boolean }>();
const character = computed(() => characterOf(line.character));
// 單行輸入框會去掉換行，先去掉再比對，重繪時游標才不會跳
const text = computed(() => line.text.replace(/[\r\n]/g, ''));

function type(e: Event) {
  line.text = (e.target as HTMLInputElement).value;
  line.draft = false;
  commit(`text${line.id}`);
}
function move(e: KeyboardEvent) {
  const d = e.isComposing || e.ctrlKey || e.metaKey ? 0 : { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const row = (e.currentTarget as HTMLElement).closest('.row')!;
  const next = d > 0 ? row.nextElementSibling : row.previousElementSibling, input = next?.querySelector('input');
  if (!input) return;
  select([(next as HTMLElement).dataset.id!], { seek: true }); // 用鍵盤換句會跟著跳
  input.focus();
}
</script>

<template>
  <div class="row" :class="{ on, now }" :data-id="line.id" :style="{ '--c': character.color }" @click="clickLine(line.id, $event)" @dblclick="playSelection">
    <span class="num">{{ fmt(line.start_ms) }}</span>
    <span class="who" v-bind="OWN">{{ character.name }}</span>
    <input
      v-bind="OWN" type="text" :value="text" :maxlength="LIMITS.lineText" :aria-label="t('lines.textLabel')" :placeholder="t('common.noText')"
      @click.stop="$event.altKey && jumpTo(line.id)" @dblclick.stop @focus="on || select([line.id])" @input="type" @keydown="move"
    >
  </div>
</template>
