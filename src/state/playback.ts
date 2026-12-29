import { ref, shallowRef } from 'vue';
import type { Project } from '../core/core.js';
import { mediaUrl } from '../lib/api';
import { Player, type Mix, type Peaks, type Range } from '../lib/player';
import { toast } from './toasts';

const player = new Player();

export const positionMs = ref(0);
export const playing = ref(false);
export const waiting = ref(false); // 按了播放，變速的聲音還在準備
export const loop = ref(false);
export const mix = ref<Mix>('both');
export const rate = ref(1);
export const peaks = shallowRef<Peaks | null>(null);

const sync = () => { positionMs.value = player.now * 1000; playing.value = player.playing; waiting.value = player.waiting; };
player.onError = (message) => { sync(); toast(message); };

export const attachVideo = (video: HTMLVideoElement) => player.attach(video);
export const detachVideo = () => { player.detach(); sync(); };
export const nowMs = () => player.now * 1000;
export const isPlaying = () => player.playing;
export const isWaiting = () => player.waiting;

export function play(range?: Range) { player.play(range); sync(); }
export function stop() { player.stop(); sync(); }
export function seek(ms: number) { player.seek(ms / 1000); sync(); }
export function setMix(value: Mix) { mix.value = value; player.retune({ mix: value }); sync(); }
export function setRate(value: number) { rate.value = value; player.retune({ rate: value }); sync(); }

export async function loadAudio(id: string, project: Project) {
  peaks.value = null;
  mix.value = player.mix = 'both';
  const ready = player.load(mediaUrl(id), project);
  sync();
  if (await ready) peaks.value = player.peaks();
}

// 影片長度以聲音時鐘推算，每個畫面更新同步一次。回傳停止函式。
export function startClock() {
  let frame = requestAnimationFrame(function step() {
    player.tick(loop.value);
    sync();
    frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}
