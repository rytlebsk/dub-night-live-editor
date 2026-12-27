<script setup lang="ts">
import { computed } from 'vue';
import { LIMITS, TAGS, cleanTag, fmt } from '../core/core.js';
import { commit, project } from '../state/editor';
import { nowMs, seek } from '../state/playback';
import { toast } from '../state/toasts';

const LANGUAGES: Record<string, string> = { 'zh-TW': '繁體中文', 'zh-CN': '簡體中文', ja: '日文', en: '英文', ko: '韓文', es: '西班牙文', fr: '法文', de: '德文', pt: '葡萄牙文', it: '義大利文', ru: '俄文', tr: '土耳其文', th: '泰文', vi: '越南文', id: '印尼文' };
const RATINGS = { '': '還沒選', all: '全年齡', '16+': '16+', '18+': '18+' };

const languages = computed(() => ({ ...LANGUAGES, [project.value.language]: LANGUAGES[project.value.language] ?? project.value.language }));
const tags = computed(() => project.value.tags ?? []);
const custom = computed(() => project.value.customTags ?? []);
const customFull = computed(() => custom.value.length >= LIMITS.customTags);
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;

function type(key: 'title' | 'description' | 'credits', e: Event) { project.value[key] = valueOf(e); commit(key); }
function setLanguage(e: Event) { project.value.language = valueOf(e); project.value.languagePicked = true; commit(); }
function setRating(e: Event) { project.value.ageRating = valueOf(e); commit(); }
function toggleTag(slug: string) {
  project.value.tags = tags.value.includes(slug) ? tags.value.filter((t) => t !== slug) : [...tags.value, slug];
  commit();
}
function addTag(e: KeyboardEvent) {
  if (e.isComposing) return;
  e.stopPropagation(); // 加滿後輸入框會停用，別讓 Enter 變成播放快捷鍵
  const box = e.target as HTMLInputElement, tag = cleanTag(box.value);
  if (!tag) return toast('標籤只能用文字、數字和連字號，至少兩個字');
  if (custom.value.includes(tag) || TAGS[tag]) return toast('已經有這個標籤或分類了');
  project.value.customTags = [...custom.value, tag];
  box.value = '';
  commit();
}
function removeTag(tag: string) { project.value.customTags = custom.value.filter((t) => t !== tag); commit(); }
function setCover() { project.value.thumbnailMs = Math.round(nowMs()); commit(); }
</script>

<template>
  <label class="field"><span>標題</span><input type="text" :value="project.title" :maxlength="LIMITS.title" @input="type('title', $event)"></label>
  <label class="field"><span>說明</span><textarea rows="4" :value="project.description ?? ''" :maxlength="LIMITS.description" @input="type('description', $event)" /></label>
  <label class="field"><span>製作者</span><input type="text" :value="project.credits ?? ''" maxlength="120" @input="type('credits', $event)"></label>
  <div class="pair">
    <label class="field"><span>台詞語言</span><select :value="project.language" @change="setLanguage">
      <option v-for="(name, code) in languages" :key="code" :value="code">{{ name }}</option>
    </select></label>
    <label class="field"><span>年齡分級</span><select :value="project.ageRating ?? ''" @change="setRating">
      <option v-for="(name, code) in RATINGS" :key="code" :value="code">{{ name }}</option>
    </select></label>
  </div>
  <div class="field">
    <span>分類<span>{{ tags.length }} / {{ LIMITS.tags }}</span></span>
    <div class="chips">
      <button v-for="(name, slug) in TAGS" :key="slug" :aria-pressed="tags.includes(slug)" :disabled="!tags.includes(slug) && tags.length >= LIMITS.tags" @click="toggleTag(slug)">{{ name }}</button>
    </div>
  </div>
  <div class="field">
    <span>自訂標籤<span>{{ custom.length }} / {{ LIMITS.customTags }}</span></span>
    <input type="text" :placeholder="customFull ? '已達上限' : '輸入後按 Enter'" :disabled="customFull" @keydown.enter="addTag">
    <div class="chips"><button v-for="t in custom" :key="t" :aria-label="`移除標籤 ${t}`" @click="removeTag(t)">{{ t }} ×</button></div>
  </div>
  <div class="field">
    <span>封面時間</span>
    <div class="chips">
      <button @click="seek(project.thumbnailMs ?? 0)">跳到 {{ fmt(project.thumbnailMs ?? 0) }}</button>
      <button @click="setCover">用目前畫面當封面</button>
    </div>
  </div>
</template>
