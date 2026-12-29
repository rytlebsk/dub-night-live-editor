<script setup lang="ts">
import { computed } from 'vue';
import type { Line } from '../../core/core.js';
import { hint } from '../../state/commands';
import { project, selected } from '../../state/editor';
import { assign, chorus, copyDown, duplicate, editSelected, merge, playSelection, removeLines, shift, trim } from '../../state/lines';
import FadeField from './FadeField.vue';
import FlagField from './FlagField.vue';
import FxEditor from './FxEditor.vue';
import LineFields from './LineFields.vue';
import ShiftField from './ShiftField.vue';
import { common } from './common';

const one = computed(() => (selected.value.length === 1 ? selected.value[0]! : null));
const character = computed(() => common((l) => l.character));
const emotion = computed(() => common((l) => l.emotion ?? ''));
const canMerge = computed(() => new Set(selected.value.map((l) => l.character)).size < selected.value.length);
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;

function setEmotion(e: Event) {
  const v = valueOf(e);
  editSelected((l) => { if (v) l.emotion = v; else delete l.emotion; }, 'emo');
}
const setDraft = (l: Line, on: boolean) => { l.draft = on; };
const setSfx = (l: Line, on: boolean) => { if (on) l.kind = 'sfx'; else delete l.kind; };
const setChorus = (l: Line, on: boolean) => { if (on) { l.chorus = true; delete l.roomUnder; } else delete l.chorus; };
</script>

<template>
  <aside id="inspector" aria-label="選取的台詞">
    <template v-if="!selected.length">
      <h2>沒有選取台詞</h2>
      <p class="dim">點清單或時間軸上的台詞來編輯。按住 Ctrl 可以多選，按住 Shift 選一整段，按住 Alt 會跳到那一句的開頭。</p>
    </template>
    <template v-else>
      <h2>{{ selected.length }} 句台詞</h2>
      <div class="btns">
        <button :title="hint('playSelection')" @click="playSelection">播放</button>
        <button @click="chorus">複製給角色…</button>
        <button :title="hint('copyDown')" @click="copyDown">往下複製</button>
        <button :title="hint('duplicate')" @click="duplicate">往後再製</button>
        <button v-if="canMerge" :title="hint('merge')" @click="merge">合併</button>
        <button :title="hint('remove')" @click="removeLines">刪除</button>
      </div>
      <label class="field"><span>角色</span><select :value="character ?? ''" @change="assign(valueOf($event))">
        <option v-if="character === undefined" value="">（多個角色）</option>
        <option v-for="c in project.characters" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select></label>
      <LineFields v-if="one" :line="one" />
      <template v-else>
        <ShiftField label="整組平移（毫秒）" :act="shift" />
        <ShiftField label="開頭（毫秒）" name="開頭" :act="(ms) => trim('start_ms', ms)" />
        <ShiftField label="結尾（毫秒）" name="結尾" :act="(ms) => trim('end_ms', ms)" />
      </template>
      <label class="field"><span>情緒提示</span><input type="text" maxlength="60" :value="emotion ?? ''" :placeholder="emotion === undefined ? '（各句不同）' : '例如：生氣、小聲'" @input="setEmotion"></label>
      <FlagField label="草稿" :test="(l) => l.draft === true" :set="setDraft" />
      <FlagField label="擬音，不是對白" :test="(l) => l.kind === 'sfx'" :set="setSfx" />
      <FlagField label="合唱，保留原本的人聲" title="播放時，原本的人聲會墊在配音下面" :test="(l) => l.chorus === true" :set="setChorus" />
      <div class="pair"><FadeField label="淡入（秒）" field="fade_in_ms" /><FadeField label="淡出（秒）" field="fade_out_ms" /></div>
      <FxEditor />
    </template>
  </aside>
</template>
