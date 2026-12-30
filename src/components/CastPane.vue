<script setup lang="ts">
import { computed, nextTick } from 'vue';
import RemoveCharacterDialog from './dialogs/RemoveCharacterDialog.vue';
import * as core from '../core/core.js';
import type { Character } from '../core/core.js';
import { mediaUrl } from '../lib/api';
import { record } from '../lib/log';
import { openDialog } from '../state/dialogs';
import { commit, project, select, sorted, state } from '../state/editor';
import { grabPortrait, uploadPortrait } from '../state/portrait';
import { t } from '../i18n';
import { OWN } from '../lib/own';

const { LIMITS } = core;
const full = computed(() => project.value.characters.length >= LIMITS.characters);
const linesOf = computed(() => Map.groupBy(sorted.value, (l) => l.character));
const count = (c: Character) => linesOf.value.get(c.id)?.length ?? 0;

function edit(c: Character, key: 'color' | 'name', e: Event) {
  c[key] = (e.target as HTMLInputElement).value;
  commit(`${key}${c.id}`);
}

async function swap(i: number, j: number, e: Event) {
  const button = e.currentTarget as HTMLElement, list = project.value.characters;
  [list[i], list[j]] = [list[j]!, list[i]!];
  commit();
  await nextTick();
  button.focus({ preventScroll: true }); // 元素搬動後會失去焦點
}

function add() {
  record('addCharacter');
  const list = project.value.characters, n = list.length + 1, used = new Set(list.map((c) => c.color));
  list.push({ id: `c${n}-${core.uid().slice(0, 3)}`, name: t('cast.newName', { n }), color: core.CAST_COLORS.find((c) => !used.has(c)) ?? core.CAST_COLORS[0]! });
  commit();
}

async function remove(c: Character) {
  record('removeCharacter');
  const p = project.value, others = p.characters.filter((x) => x.id !== c.id);
  if (count(c)) {
    const go = await openDialog<{ moveTo: string | null }>(RemoveCharacterDialog, { name: c.name, count: count(c), others });
    if (!go) return;
    const ids = linesOf.value.get(c.id)!.map((l) => l.id);
    if (go.moveTo === null) core.removeLines(p, ids); else core.assignLines(p, ids, go.moveTo);
  }
  const left = new Set(p.lines.map((l) => l.id));
  p.characters = others;
  state.sel = state.sel.filter((id) => left.has(id));
  commit();
}
</script>

<template>
  <div v-for="(c, i) in project.characters" :key="c.id" class="cast" :style="{ '--c': c.color }">
    <img v-if="c.portrait" class="face" alt="" :src="mediaUrl(state.id!, c.portrait)">
    <div v-else class="face">{{ t('cast.noPortrait') }}</div>
    <div>
      <div class="r">
        <input type="color" :value="c.color" :aria-label="t('cast.colorLabel', { name: c.name })" @input="edit(c, 'color', $event)">
        <input v-bind="OWN" type="text" :value="c.name" :maxlength="LIMITS.characterName" :aria-label="t('cast.nameLabel')" @input="edit(c, 'name', $event)">
        <button :disabled="!count(c)" :title="t('cast.selectLines')" @click="select(linesOf.get(c.id)!.map((l) => l.id))">{{ t('cast.lineCount', { count: count(c) }) }}</button>
      </div>
      <div class="r">
        <button @click="grabPortrait(c)">{{ t('cast.grab') }}</button>
        <button @click="uploadPortrait(c)">{{ t('cast.upload') }}</button>
        <button :disabled="i === 0" :aria-label="t('cast.upLabel', { name: c.name })" @click="swap(i, i - 1, $event)">↑</button>
        <button :disabled="i === project.characters.length - 1" :aria-label="t('cast.downLabel', { name: c.name })" @click="swap(i, i + 1, $event)">↓</button>
        <button :disabled="project.characters.length < 2" @click="remove(c)">{{ t('cast.remove') }}</button>
      </div>
    </div>
  </div>
  <div class="tools" style="margin-top: 12px">
    <button :disabled="full" @click="add">{{ full ? t('cast.full', { max: LIMITS.characters }) : t('cast.add') }}</button>
  </div>
</template>
