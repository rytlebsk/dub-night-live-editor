<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import { LIMITS, languageName, type Line } from '../../core/core.js';
import { commit } from '../../state/editor';
import { codes, entryOf, roomOf, rowOf, startEditing, stopEditing, type as translate } from '../../state/translations';
import TranslationFlags from '../TranslationFlags.vue';
import TimeField from './TimeField.vue';

const { line } = defineProps<{ line: Line }>();
let focused = false;
function focus(code: string) { focused = true; startEditing(code, rowOf(line, code)); }
function blur() { focused = false; stopEditing(); }
// 只清自己開始的輸入。點翻譯頁的列也會換掉這裡，那時正在輸入的是那一列
onBeforeUnmount(() => { if (focused) stopEditing(); });

function type(e: Event) {
  line.text = (e.target as HTMLTextAreaElement).value;
  line.draft = false;
  commit(`text${line.id}`);
}
</script>

<template>
  <label class="field"><span>文字<span>{{ line.text.length }} / {{ LIMITS.lineText }}</span></span><textarea rows="3" :maxlength="LIMITS.lineText" :value="line.text" @input="type" /></label>
  <div v-for="code in codes" :key="code" class="field">
    <span>{{ languageName(code) }}翻譯<span v-if="rowOf(line, code).length > 1">合唱 {{ rowOf(line, code).length }} 句一起改</span></span>
    <textarea
      rows="2" :value="entryOf(line, code)?.text ?? ''" :maxlength="roomOf(line, code)" :lang="code" :aria-label="`${languageName(code)}翻譯`" placeholder="（還沒翻譯）"
      @focus="focus(code)" @blur="blur" @input="translate(code, rowOf(line, code), $event)"
    />
    <TranslationFlags :lines="rowOf(line, code)" :code="code" />
  </div>
  <TimeField :line="line" edge="start_ms" label="開始" />
  <TimeField :line="line" edge="end_ms" label="結束" />
  <p class="dim num" style="font-size: 12px; margin-bottom: 12px">長度 {{ ((line.end_ms - line.start_ms) / 1000).toFixed(3) }} 秒</p>
</template>
