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
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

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
  <aside id="inspector" :aria-label="t('inspector.label')">
    <template v-if="!selected.length">
      <h2>{{ t('inspector.none') }}</h2>
      <p class="dim">{{ t('inspector.noneText') }}</p>
    </template>
    <template v-else>
      <h2>{{ t('inspector.count', { count: selected.length }) }}</h2>
      <div class="btns">
        <button :title="hint('playSelection')" @click="playSelection">{{ t('inspector.play') }}</button>
        <button @click="chorus">{{ t('inspector.chorus') }}</button>
        <button :title="hint('copyDown')" @click="copyDown">{{ t('inspector.copyDown') }}</button>
        <button :title="hint('duplicate')" @click="duplicate">{{ t('inspector.duplicate') }}</button>
        <button v-if="canMerge" :title="hint('merge')" @click="merge">{{ t('inspector.merge') }}</button>
        <button :title="hint('remove')" @click="removeLines">{{ t('inspector.remove') }}</button>
      </div>
      <label class="field"><span>{{ t('inspector.character') }}</span><select v-bind="character === undefined ? {} : OWN" :value="character ?? ''" @change="assign(valueOf($event))">
        <option v-if="character === undefined" value="">{{ t('inspector.mixedCharacters') }}</option>
        <option v-for="c in project.characters" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select></label>
      <LineFields v-if="one" :line="one" />
      <template v-else>
        <ShiftField kind="all" :act="shift" />
        <ShiftField kind="start" :act="(ms) => trim('start_ms', ms)" />
        <ShiftField kind="end" :act="(ms) => trim('end_ms', ms)" />
      </template>
      <label class="field"><span>{{ t('inspector.emotion') }}</span><input v-bind="OWN" type="text" maxlength="60" :value="emotion ?? ''" :placeholder="emotion === undefined ? t('inspector.emotionMixed') : t('inspector.emotionHint')" @input="setEmotion"></label>
      <FlagField :label="t('inspector.draft')" :test="(l) => l.draft === true" :set="setDraft" />
      <FlagField :label="t('inspector.sfx')" :test="(l) => l.kind === 'sfx'" :set="setSfx" />
      <FlagField :label="t('inspector.keepVocals')" :title="t('inspector.keepVocalsHint')" :test="(l) => l.chorus === true" :set="setChorus" />
      <div class="pair"><FadeField :label="t('inspector.fadeIn')" field="fade_in_ms" /><FadeField :label="t('inspector.fadeOut')" field="fade_out_ms" /></div>
      <FxEditor />
    </template>
  </aside>
</template>
