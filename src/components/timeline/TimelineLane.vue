<script setup lang="ts">
import { fmt, type Character, type Line } from '../../core/core.js';
import { selection } from '../../state/editor';
import { scale, xOf } from '../../state/timeline';
import { language, t } from '../../i18n';
import { OWN, own } from '../../lib/own';

export interface Block { line: Line; start_ms: number; end_ms: number; top: number }
defineProps<{ character: Character; blocks: Block[]; height: number }>();

const label = (l: Line) => l.text.trim() || t('common.noText');
</script>

<template>
  <div class="lane" :data-char="character.id" :style="{ '--c': character.color, height: `${height}px` }">
    <div class="hd" :title="character.name"><i /><span v-bind="OWN">{{ character.name }}</span></div>
    <!-- v-memo：拖曳時只有真的移動的台詞會更新 -->
    <div
      v-for="{ line, start_ms, end_ms, top } in blocks" :key="line.id"
      v-memo="[start_ms, end_ms, top, line.text, line.draft, language, selection.has(line.id), scale, xOf(0)]"
      v-bind="own(line.text)" class="blk" :class="{ draft: line.draft, on: selection.has(line.id) }" :data-id="line.id"
      :title="`${label(line)}\n${fmt(start_ms)} – ${fmt(end_ms)}`"
      :style="{ left: `${xOf(start_ms)}px`, width: `${Math.max(3, (end_ms - start_ms) / 1000 * scale)}px`, top: `${top}px` }"
    >{{ label(line) }}</div>
  </div>
</template>
