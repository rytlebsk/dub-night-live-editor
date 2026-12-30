<script setup lang="ts">
import { computed } from 'vue';
import { LANGUAGES, LIMITS, TAGS, cleanTag, fmt, languageName } from '../core/core.js';
import { commit, project } from '../state/editor';
import { nowMs, seek } from '../state/playback';
import { toast } from '../state/toasts';
import { t } from '../i18n';
import { OWN } from '../lib/own';

const ratings = computed(() => ({ '': t('info.ratingNone'), all: t('info.ratingAll'), '16+': '16+', '18+': '18+' }));

const languages = computed(() => [...new Set([...LANGUAGES, project.value.language])]);
const tags = computed(() => project.value.tags ?? []);
const custom = computed(() => project.value.customTags ?? []);
const customFull = computed(() => custom.value.length >= LIMITS.customTags);
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;

function type(key: 'title' | 'description' | 'credits', e: Event) { project.value[key] = valueOf(e); commit(key); }
function setLanguage(e: Event) { project.value.language = valueOf(e); project.value.languagePicked = true; commit(); }
function setRating(e: Event) { project.value.ageRating = valueOf(e); commit(); }
function toggleTag(slug: string) {
  project.value.tags = tags.value.includes(slug) ? tags.value.filter((x) => x !== slug) : [...tags.value, slug];
  commit();
}
function addTag(e: KeyboardEvent) {
  if (e.isComposing) return;
  e.stopPropagation(); // 加滿後輸入框會停用，別讓 Enter 變成播放快捷鍵
  const box = e.target as HTMLInputElement, tag = cleanTag(box.value);
  if (!tag) return toast(t('info.badTag'));
  if (custom.value.includes(tag) || (TAGS as readonly string[]).includes(tag)) return toast(t('info.sameTag'));
  project.value.customTags = [...custom.value, tag];
  box.value = '';
  commit();
}
function removeTag(tag: string) { project.value.customTags = custom.value.filter((x) => x !== tag); commit(); }
function setCover() { project.value.thumbnailMs = Math.round(nowMs()); commit(); }
</script>

<template>
  <label class="field"><span>{{ t('info.title') }}</span><input v-bind="OWN" type="text" :value="project.title" :maxlength="LIMITS.title" @input="type('title', $event)"></label>
  <label class="field"><span>{{ t('info.description') }}</span><textarea v-bind="OWN" rows="4" :value="project.description ?? ''" :maxlength="LIMITS.description" @input="type('description', $event)" /></label>
  <label class="field"><span>{{ t('info.credits') }}</span><input v-bind="OWN" type="text" :value="project.credits ?? ''" maxlength="120" @input="type('credits', $event)"></label>
  <div class="pair">
    <label class="field"><span>{{ t('info.language') }}</span><select :value="project.language" @change="setLanguage">
      <option v-for="code in languages" :key="code" :value="code">{{ languageName(code) }}</option>
    </select></label>
    <label class="field"><span>{{ t('info.rating') }}</span><select :value="project.ageRating ?? ''" @change="setRating">
      <option v-for="(name, code) in ratings" :key="code" :value="code">{{ name }}</option>
    </select></label>
  </div>
  <div class="field">
    <span>{{ t('info.tags') }}<span>{{ tags.length }} / {{ LIMITS.tags }}</span></span>
    <div class="chips">
      <button v-for="slug in TAGS" :key="slug" :aria-pressed="tags.includes(slug)" :disabled="!tags.includes(slug) && tags.length >= LIMITS.tags" @click="toggleTag(slug)">{{ t(`tags.${slug}`) }}</button>
    </div>
  </div>
  <div class="field">
    <span>{{ t('info.customTags') }}<span>{{ custom.length }} / {{ LIMITS.customTags }}</span></span>
    <input v-bind="OWN" type="text" :placeholder="customFull ? t('info.customTagsFull') : t('info.customTagHint')" :disabled="customFull" @keydown.enter="addTag">
    <div class="chips"><button v-for="tag in custom" v-bind="OWN" :key="tag" :aria-label="t('info.removeTagLabel', { tag })" @click="removeTag(tag)">{{ tag }} ×</button></div>
  </div>
  <div class="field">
    <span>{{ t('info.cover') }}</span>
    <div class="chips">
      <button @click="seek(project.thumbnailMs ?? 0)">{{ t('info.coverGo', { time: fmt(project.thumbnailMs ?? 0) }) }}</button>
      <button @click="setCover">{{ t('info.coverSet') }}</button>
    </div>
  </div>
</template>
