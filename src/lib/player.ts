import type { Project } from '../core/core.js';

export type Mix = 'both' | 'vocals' | 'backing';
type Track = 'vocals' | 'backing' | 'video';
export interface Range { start: number; end: number }
export interface Peaks { data: Float32Array; perSec: number }

// 播放器：影片只出畫面，聲音由 Web Audio 播放，人聲和伴奏才會完全對齊。
// 時間以聲音的時鐘為準，影片落後時再追上。這裡不碰 Vue，由 state/playback.ts 包成響應式狀態。
export class Player {
  mix: Mix = 'both';
  rate = 1;
  playing = false;
  private video: HTMLVideoElement | null = null;
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<Track, AudioBuffer>> = {};
  private sources: AudioBufferSourceNode[] = [];
  private range: Range | null = null;
  private pos = 0;
  private t0 = 0;
  private duration = 0;
  private token = {};

  attach(video: HTMLVideoElement) { this.video = video; }
  detach() {
    this.stop();
    this.token = {}; // 還在載入的聲音作廢
    this.video?.removeAttribute('src');
    this.video?.load();
    this.video = null;
  }

  // 載入途中又換了專案時回傳 false
  async load(base: string, project: Project) {
    this.stop();
    const token = this.token = {};
    this.buffers = {}; this.pos = 0; this.duration = project.durationMs / 1000;
    if (this.video) this.video.src = base + project.video;
    const ctx = this.ctx ??= new AudioContext();
    const files: [Track, string][] = project.vocals && project.backing
      ? [['vocals', project.vocals], ['backing', project.backing]] : [['video', project.video]];
    await Promise.all(files.map(async ([track, file]) => {
      const buffer = await ctx.decodeAudioData(await (await fetch(base + file)).arrayBuffer());
      if (this.token === token) this.buffers[track] = buffer;
    }));
    return this.token === token;
  }

  get now() {
    if (!this.playing || !this.ctx) return this.pos;
    return Math.min(this.duration, this.pos + Math.max(0, this.ctx.currentTime - this.t0) * this.rate);
  }

  private audible(): Track[] {
    if (this.buffers.video) return ['video'];
    return this.mix === 'both' ? ['vocals', 'backing'] : [this.mix];
  }

  play(range: Range | null = null) {
    if (this.playing) this.stop();
    if (range) this.pos = range.start;
    else if (this.pos >= this.duration - 0.05) this.pos = 0;
    this.range = range;
    const ctx = this.ctx ??= new AudioContext();
    void ctx.resume();
    this.t0 = ctx.currentTime + 0.04;
    for (const track of this.audible()) {
      const buffer = this.buffers[track];
      if (!buffer || this.pos >= buffer.duration) continue;
      const src = ctx.createBufferSource();
      src.buffer = buffer; src.playbackRate.value = this.rate;
      src.connect(ctx.destination); src.start(this.t0, this.pos);
      this.sources.push(src);
    }
    this.playing = true;
    if (!this.video) return;
    this.video.playbackRate = this.rate;
    this.video.currentTime = this.pos;
    this.video.play().catch(() => {});
  }

  stop() {
    if (!this.playing) return;
    this.pos = this.now; this.playing = false;
    for (const s of this.sources) { try { s.stop(); } catch { /* 已經停了 */ } s.disconnect(); }
    this.sources = [];
    this.video?.pause();
    this.showFrame();
  }

  seek(sec: number) {
    const was = this.playing;
    this.stop();
    this.pos = Math.min(this.duration, Math.max(0, sec));
    this.showFrame();
    if (was) this.play();
  }

  retune(change: Partial<Pick<Player, 'mix' | 'rate'>>) {
    const was = this.playing, range = this.range;
    this.stop();
    Object.assign(this, change);
    if (was) { this.play(); this.range = range; }
  }

  // 每個畫面更新呼叫一次
  tick(loop: boolean) {
    if (!this.playing) return;
    const t = this.now, end = this.range?.end ?? this.duration;
    if (t >= end) {
      if (loop && this.range) return this.play(this.range);
      this.stop();
      this.pos = Math.min(end, this.duration); this.range = null;
      this.showFrame();
    } else if (this.video && Math.abs(this.video.currentTime - t) > 0.12 && !this.video.seeking) this.video.currentTime = t;
  }

  private showFrame() { if (this.video) this.video.currentTime = this.pos; }

  peaks(perSec = 200): Peaks | null {
    const b = this.buffers.vocals ?? this.buffers.video;
    if (!b) return null;
    const data = b.getChannelData(0), step = b.sampleRate / perSec, out = new Float32Array(Math.ceil(data.length / step));
    let top = 0.01;
    for (let i = 0; i < out.length; i++) {
      let m = 0;
      for (let k = Math.floor(i * step), z = Math.min(data.length, Math.floor((i + 1) * step)); k < z; k++) m = Math.max(m, Math.abs(data[k]!));
      out[i] = m; top = Math.max(top, m);
    }
    return { data: out.map((v) => v / top), perSec };
  }
}
