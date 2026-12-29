<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { fmt } from '../core/core.js';
import type { Mix } from '../lib/player';
import { hint } from '../state/commands';
import { project } from '../state/editor';
import { togglePlay } from '../state/lines';
import { attachVideo, detachVideo, loop, mix, playing, positionMs, rate, setMix, setRate, waiting } from '../state/playback';
import CaptionOverlay from './CaptionOverlay.vue';

const video = useTemplateRef('video');
onMounted(() => attachVideo(video.value!));
onBeforeUnmount(detachVideo);

const mixes = computed<Partial<Record<Mix, string>>>(() => (project.value.vocals && project.value.backing
  ? { both: '人聲＋伴奏', vocals: '只有人聲', backing: '只有伴奏' } : { both: '影片原聲' }));
const valueOf = (e: Event) => (e.target as HTMLSelectElement).value;
</script>

<template>
  <div class="stage">
    <div class="screen">
      <video id="video" ref="video" muted playsinline preload="auto" />
      <CaptionOverlay />
    </div>
    <div class="transport">
      <button id="play" class="primary" :title="hint('play')" @click="togglePlay">{{ playing ? '暫停' : waiting ? '準備中…' : '播放' }}</button>
      <output id="clock">{{ fmt(positionMs) }}</output>
      <label>聲音 <select id="mix" :value="mix" @change="setMix(valueOf($event) as Mix)">
        <option v-for="(label, key) in mixes" :key="key" :value="key">{{ label }}</option>
      </select></label>
      <label>速度 <select id="rate" :value="rate" @change="setRate(Number(valueOf($event)))">
        <option value="1">1×</option><option value="0.75">0.75×</option><option value="0.5">0.5×</option>
      </select></label>
      <label class="check"><input id="loop" v-model="loop" type="checkbox"> 循環選取的台詞</label>
    </div>
  </div>
</template>
