<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { LIMITS, fmt, type Line } from '../core/core.js';
import { onEdgeLine } from '../lib/caret';
import { characterOf, clickLine, jumpTo, select, selection } from '../state/editor';
import { playSelection } from '../state/lines';
import { entryOf, startEditing, stopEditing, type } from '../state/translations';
import TranslationFlags from './TranslationFlags.vue';

const { lines, code } = defineProps<{ lines: Line[]; code: string; now: boolean }>();
const emit = defineEmits<{ move: [by: -1 | 1] }>();
const first = computed(() => lines[0]!), ids = computed(() => lines.map((l) => l.id));
const on = computed(() => ids.value.some((id) => selection.value.has(id)));
const who = computed(() => lines.map((l) => characterOf(l.character).name).join('、'));
const text = computed(() => entryOf(first.value, code)?.text ?? '');
let focused = false;

function focus() {
  focused = true;
  startEditing(lines);
  if (!ids.value.every((id) => selection.value.has(id))) select(ids.value);
}
function blur() { focused = false; stopEditing(); }
onBeforeUnmount(() => { if (focused) stopEditing(); });

function keydown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return; // 選字時的 Enter 和方向鍵交給輸入法
  const by = ({ Enter: 1, ArrowDown: 1, ArrowUp: -1 } as const)[e.key];
  // 譯文有好幾行時，方向鍵先在裡面移動
  if (!by || (e.key !== 'Enter' && !onEdgeLine(e.target as HTMLTextAreaElement, by))) return;
  e.preventDefault();
  emit('move', by);
}
</script>

<template>
  <div class="row translation" :class="{ on, now }" :data-id="first.id" :style="{ '--c': characterOf(first.character).color }" @click="clickLine(ids, $event)" @dblclick="playSelection">
    <span class="num">{{ fmt(first.start_ms) }}</span>
    <span class="who">{{ who }}</span>
    <span class="source">{{ first.text.trim() || '（沒有文字）' }}</span>
    <textarea
      rows="1" :value="text" :maxlength="LIMITS.translation" :lang="code" aria-label="譯文" placeholder="（還沒翻譯）"
      @click.stop="$event.altKey && jumpTo(ids)" @dblclick.stop @focus="focus" @blur="blur" @input="type(code, lines, ($event.target as HTMLTextAreaElement).value)" @keydown="keydown"
    />
    <TranslationFlags :lines="lines" :code="code" />
  </div>
</template>
