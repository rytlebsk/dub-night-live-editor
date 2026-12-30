<script setup lang="ts">
import { computed } from 'vue';
import { FX, FX_DEFAULTS, LIMITS, newFx, type FxParam, type FxTool, type FxUnit } from '../../core/core.js';
import { selected } from '../../state/editor';
import { editSelected } from '../../state/lines';
import { common } from './common';
import { t } from '../../i18n';

const mixed = computed(() => common((l) => JSON.stringify(l.fx ?? [])) === undefined);
const chain = computed<FxUnit[]>(() => JSON.parse(JSON.stringify(selected.value[0]?.fx ?? [])));
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;

function apply(next: FxUnit[], key: string | null = null) {
  editSelected((l) => { if (next.length) l.fx = structuredClone(next); else delete l.fx; }, key);
}
function add(e: Event) {
  apply([...chain.value, newFx(valueOf(e) as FxTool)]);
  (e.target as HTMLSelectElement).value = '';
}
const remove = (i: number) => apply(chain.value.filter((_, k) => k !== i));
function tune(i: number, param: string, e: Event) {
  const v = Math.round(Number(valueOf(e)) * 100) / 100;
  apply(chain.value.map((u, k) => (k === i ? { ...u, params: { ...u.params, [param]: v } } : u)), `fx${i}${param}`);
}

const known = (tool: string): tool is FxTool => Object.hasOwn(FX, tool); // 遊戲以後可能新增這裡不認得的效果
const amount = (u: FxUnit, param: FxParam) => u.params?.[param] ?? FX_DEFAULTS[param];
function show(param: string, v: number) {
  const sign = v >= 0.5 ? '+' : '';
  if (param === 'shift') return `${sign}${Math.round((v * 24 - 12) * 10) / 10}`;
  if (param === 'boost') return `${sign}${Math.round(v * 24 - 12)}dB`;
  if (param === 'position') return Math.abs(v - 0.5) < 0.005 ? t('effects.center') : t(v < 0.5 ? 'effects.left' : 'effects.right', { amount: Math.round(Math.abs(v - 0.5) * 200) });
  return `${Math.round(v * 100)}`;
}
</script>

<template>
  <div v-if="mixed" class="field">
    <span>{{ t('effects.title') }}</span>
    <p class="dim">{{ t('effects.mixed') }}</p>
    <button class="long" @click="apply(chain)">{{ t('effects.applyFirst') }}</button>
  </div>
  <template v-else>
    <div class="field">
      <span>{{ t('effects.title') }}<span>{{ chain.length }} / {{ LIMITS.fx }}</span></span>
      <select v-if="chain.length < LIMITS.fx" value="" :aria-label="t('effects.addLabel')" @change="add">
        <option value="">{{ t('effects.add') }}</option>
        <option v-for="(_, tool) in FX" :key="tool" :value="tool">{{ t(`effects.names.${tool}`) }}</option>
      </select>
      <small>{{ t('effects.note') }}</small>
    </div>
    <div v-for="(u, i) in chain" :key="i" class="fx">
      <header>{{ known(u.tool) ? t(`effects.names.${u.tool}`) : u.tool }}<button class="quiet" @click="remove(i)">{{ t('effects.remove') }}</button></header>
      <label v-for="param in known(u.tool) ? FX[u.tool] : []" :key="param" class="slide">{{ t(`effects.params.${param}`) }}<input type="range" min="0" max="1" step="any" :value="amount(u, param)" @input="tune(i, param, $event)"><span class="num">{{ show(param, amount(u, param)) }}</span></label>
    </div>
  </template>
</template>
