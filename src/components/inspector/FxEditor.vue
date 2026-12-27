<script setup lang="ts">
import { computed } from 'vue';
import { FX, FX_DEFAULTS, FX_PARAMS, LIMITS, newFx, type FxUnit } from '../../core/core.js';
import { selected } from '../../state/editor';
import { editSelected } from '../../state/lines';
import { common } from './common';

const mixed = computed(() => common((l) => JSON.stringify(l.fx ?? [])) === undefined);
const chain = computed<FxUnit[]>(() => JSON.parse(JSON.stringify(selected.value[0]?.fx ?? [])));
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;

function apply(next: FxUnit[], key: string | null = null) {
  editSelected((l) => { if (next.length) l.fx = structuredClone(next); else delete l.fx; }, key);
}
function add(e: Event) {
  apply([...chain.value, newFx(valueOf(e))]);
  (e.target as HTMLSelectElement).value = '';
}
const remove = (i: number) => apply(chain.value.filter((_, k) => k !== i));
function tune(i: number, param: string, e: Event) {
  const v = Math.round(Number(valueOf(e)) * 100) / 100;
  apply(chain.value.map((u, k) => (k === i ? { ...u, params: { ...u.params, [param]: v } } : u)), `fx${i}${param}`);
}

const amount = (u: FxUnit, param: string) => u.params?.[param] ?? FX_DEFAULTS[param]!;
function show(param: string, v: number) {
  const sign = v >= 0.5 ? '+' : '';
  if (param === 'shift') return `${sign}${Math.round((v * 24 - 12) * 10) / 10}`;
  if (param === 'boost') return `${sign}${Math.round(v * 24 - 12)}dB`;
  if (param === 'position') return Math.abs(v - 0.5) < 0.005 ? '中' : `${v < 0.5 ? '左' : '右'}${Math.round(Math.abs(v - 0.5) * 200)}`;
  return `${Math.round(v * 100)}`;
}
</script>

<template>
  <div v-if="mixed" class="field">
    <span>聲音效果</span>
    <p class="dim">選取的台詞效果不同。</p>
    <button @click="apply(chain)">全部套用第一句的效果</button>
  </div>
  <template v-else>
    <div class="field">
      <span>聲音效果<span>{{ chain.length }} / {{ LIMITS.fx }}</span></span>
      <select v-if="chain.length < LIMITS.fx" value="" aria-label="加入效果" @change="add">
        <option value="">加入效果…</option>
        <option v-for="(f, tool) in FX" :key="tool" :value="tool">{{ f.name }}</option>
      </select>
      <small>這裡聽不到效果，請在遊戲裡試聽。</small>
    </div>
    <div v-for="(u, i) in chain" :key="i" class="fx">
      <header>{{ FX[u.tool]?.name ?? u.tool }}<button class="quiet" @click="remove(i)">移除</button></header>
      <label v-for="param in FX[u.tool]?.params" :key="param" class="slide">{{ FX_PARAMS[param] }}<input type="range" min="0" max="1" step="any" :value="amount(u, param)" @input="tune(i, param, $event)"><span class="num">{{ show(param, amount(u, param)) }}</span></label>
    </div>
  </template>
</template>
