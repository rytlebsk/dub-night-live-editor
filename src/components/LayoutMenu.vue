<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { PANELS } from '../lib/layout';
import { hidden, resetLayout, toggle } from '../state/panels';
import { t } from '../i18n';

const open = ref(false), el = useTemplateRef('el');
const outside = (e: PointerEvent) => { if (!el.value?.contains(e.target as Node)) open.value = false; };
onMounted(() => window.addEventListener('pointerdown', outside, true));
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true));
// 選單開著時，Esc 只關選單，不取消選取
function escape(e: KeyboardEvent) { if (open.value) { e.stopPropagation(); open.value = false; } }
</script>

<template>
  <div ref="el" class="menu" @keydown.esc="escape">
    <button id="layout" class="quiet" :aria-expanded="open" @click="open = !open">{{ t('header.layout') }}</button>
    <div v-if="open" class="menu-list">
      <label v-for="id in PANELS" :key="id" class="check">
        <input type="checkbox" :checked="!hidden.has(id)" :disabled="!hidden.has(id) && hidden.size === PANELS.length - 1" @change="toggle(id, ($event.target as HTMLInputElement).checked)"> {{ t(`panels.${id}`) }}
      </label>
      <button @click="resetLayout">{{ t('panels.resetLayout') }}</button>
    </div>
  </div>
</template>
