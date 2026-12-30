<script setup lang="ts">
import { useTemplateRef, watchPostEffect } from 'vue';
import { fmt } from '../../core/core.js';
import { project } from '../../state/editor';
import { peaks } from '../../state/playback';
import { WAVE_HEIGHT as H, scale, scrollLeft, viewWidth } from '../../state/timeline';
import { t } from '../../i18n';

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60];
const MID = 40, AMP = 20;
const canvas = useTemplateRef('canvas');

// 只畫看得到的範圍；用到的狀態一變就自動重畫
watchPostEffect(() => {
  const cv = canvas.value;
  if (!cv) return;
  const w = Math.max(1, viewWidth.value), dpr = window.devicePixelRatio || 1;
  const pps = scale.value, t0 = scrollLeft.value / pps, duration = project.value.durationMs / 1000;
  const pw = Math.round(w * dpr), ph = Math.round(H * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; cv.style.width = `${w}px`; cv.style.height = `${H}px`; }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, H);
  drawRuler(g, w, pps, t0, duration);
  drawWave(g, w, pps, t0);
});

function drawRuler(g: CanvasRenderingContext2D, w: number, pps: number, t0: number, duration: number) {
  g.font = '11px Consolas, monospace'; g.textBaseline = 'top';
  g.strokeStyle = '#363b41'; g.fillStyle = '#a3aab2';
  const step = STEPS.find((s) => s * pps >= 64) ?? 60;
  for (let n = Math.ceil(t0 / step); n * step <= Math.min(duration, t0 + w / pps); n++) {
    const x = Math.round((n * step - t0) * pps) + 0.5;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    g.fillText(fmt(n * step * 1000).slice(0, step < 1 ? -2 : -4), x + 4, 3);
  }
}

function drawWave(g: CanvasRenderingContext2D, w: number, pps: number, t0: number) {
  if (!peaks.value) return;
  const { data, perSec } = peaks.value;
  g.fillStyle = '#a3aab2';
  for (let x = 0; x < w; x++) {
    const a = Math.floor((t0 + x / pps) * perSec), b = Math.max(a + 1, Math.floor((t0 + (x + 1) / pps) * perSec));
    if (a >= data.length) break;
    let m = 0;
    for (let i = a; i < b && i < data.length; i++) m = Math.max(m, data[i]!);
    const y = Math.max(0.5, m * AMP);
    g.fillRect(x, MID - y, 1, y * 2);
  }
}
</script>

<template>
  <div class="lane top" :style="{ height: `${H + 1}px` }">
    <div class="hd dim" :title="t('timeline.waveform')"><span>{{ t('timeline.waveform') }}</span></div>
    <canvas ref="canvas" :height="H" />
  </div>
</template>
