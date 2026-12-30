<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { fmt } from '../core/core.js';
import type { Mix } from '../lib/player';
import { hint } from '../state/commands';
import { project } from '../state/editor';
import { togglePlay } from '../state/lines';
import { attachVideo, detachVideo, loop, mix, playing, positionMs, rate, setMix, setRate, waiting } from '../state/playback';
import CaptionOverlay from './CaptionOverlay.vue';
import { t } from '../i18n';

const video = useTemplateRef('video');
onMounted(() => attachVideo(video.value!));
onBeforeUnmount(detachVideo);

const mixes = computed<Partial<Record<Mix, string>>>(() => (project.value.vocals && project.value.backing
  ? { both: t('stage.mixBoth'), vocals: t('stage.mixVocals'), backing: t('stage.mixBacking') } : { both: t('stage.mixOriginal') }));
const valueOf = (e: Event) => (e.target as HTMLSelectElement).value;
</script>

<template>
  <div class="stage">
    <div class="screen">
      <video id="video" ref="video" muted playsinline preload="auto" />
      <CaptionOverlay />
    </div>
    <div class="transport">
      <button id="play" class="primary" :title="hint('play')" @click="togglePlay">{{ playing ? t('stage.pause') : waiting ? t('stage.preparing') : t('stage.play') }}</button>
      <output id="clock">{{ fmt(positionMs) }}</output>
      <label>{{ t('stage.sound') }} <select id="mix" :value="mix" @change="setMix(valueOf($event) as Mix)">
        <option v-for="(label, key) in mixes" :key="key" :value="key">{{ label }}</option>
      </select></label>
      <label>{{ t('stage.speed') }} <select id="rate" :value="rate" @change="setRate(Number(valueOf($event)))">
        <option value="1">1×</option><option value="0.75">0.75×</option><option value="0.5">0.5×</option>
      </select></label>
      <label class="check"><input id="loop" v-model="loop" type="checkbox"> {{ t('stage.loop') }}</label>
    </div>
  </div>
</template>
