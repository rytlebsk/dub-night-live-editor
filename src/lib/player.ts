import { t } from '../i18n';
import type { Project } from '../core/core.js';
import StretchWorker from './stretchWorker?worker&inline';

export type Mix = 'both' | 'vocals' | 'backing';
type Track = 'vocals' | 'backing' | 'video';
export interface Range { start: number; end: number }
type Buffers = Partial<Record<Track, AudioBuffer>>;
export interface Peaks { data: Float32Array; perSec: number }

// 播放器：影片只出畫面，聲音由 Web Audio 播放，人聲和伴奏才會完全對齊。
// 時間以聲音的時鐘為準，影片落後時再追上。這裡不碰 Vue，由 state/playback.ts 包成響應式狀態。
// 變速時播放事先拉長的聲音，聲調才不會變；對外的時間一律是原本的時間，只有 start() 換算成拉長後的位置。
export class Player {
  mix: Mix = 'both';
  rate = 1;
  playing = false;
  onError: (message: string) => void = () => {};
  private video: HTMLVideoElement | null = null;
  private ctx: AudioContext | null = null;
  private buffers: Buffers = {};
  private loaded = false;
  private slow: Buffers | null = null; // 目前速度的版本，1× 時不需要
  private worker: Worker | null = null;
  private wanted: { range: Range | null } | null = null; // 按了播放，等聲音算好
  private sources: AudioBufferSourceNode[] = [];
  private range: Range | null = null;
  private pos = 0;
  private t0 = 0;
  private duration = 0;
  private token = {};

  get waiting() { return this.wanted !== null; }

  attach(video: HTMLVideoElement) { this.video = video; }
  detach() {
    this.stop();
    this.token = {}; // 還在載入的聲音作廢
    this.forget();
    this.buffers = {}; this.loaded = false;
    this.video?.removeAttribute('src');
    this.video?.load();
    this.video = null;
  }

  // 載入途中又換了專案時回傳 false
  async load(base: string, project: Project) {
    this.stop();
    const token = this.token = {};
    this.forget();
    this.buffers = {}; this.loaded = false; this.pos = 0; this.duration = project.durationMs / 1000;
    if (this.video) this.video.src = base + project.video;
    const ctx = this.ctx ??= new AudioContext();
    const files: [Track, string][] = project.vocals && project.backing
      ? [['vocals', project.vocals], ['backing', project.backing]] : [['video', project.video]];
    const results = await Promise.allSettled(files.map(async ([track, file]) => {
      const buffer = await ctx.decodeAudioData(await (await fetch(base + file)).arrayBuffer());
      if (this.token === token) this.buffers[track] = buffer;
    }));
    if (this.token !== token) return false;
    this.loaded = true;
    this.prepare();
    for (const r of results) if (r.status === 'rejected') throw r.reason;
    return true;
  }

  /* ---------- 變速 ---------- */
  private get needsSlow() { return this.rate !== 1 && !this.slow && this.loaded && Object.keys(this.buffers).length > 0; }

  // 丟掉算好的和正在算的版本
  private forget() { this.worker?.terminate(); this.worker = null; this.slow = null; }

  // 在背景把所有聲道一起拉長成目前的速度
  private prepare() {
    if (!this.needsSlow || this.worker) return;
    const tracks = Object.entries(this.buffers) as [Track, AudioBuffer][], sampleRate = tracks[0]![1].sampleRate;
    const channels = tracks.flatMap(([, b]) => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).slice()));
    const worker = this.worker = new StretchWorker();
    const fail = () => {
      if (this.worker !== worker) return;
      this.worker.terminate(); this.worker = null; this.wanted = null;
      this.onError(t('stage.speedFailed'));
    };
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>[]>) => {
      if (this.worker !== worker) return;
      try {
        const slow: Buffers = {};
        for (const [track, b] of tracks) {
          const made = slow[track] = new AudioBuffer({ length: data[0]!.length, numberOfChannels: b.numberOfChannels, sampleRate });
          for (let i = 0; i < b.numberOfChannels; i++) made.copyToChannel(data.shift()!, i);
        }
        this.slow = slow;
      } catch { return fail(); }
      worker.terminate(); this.worker = null;
      const next = this.wanted;
      this.wanted = null;
      if (next) this.start(next.range);
    };
    worker.postMessage({ tracks: channels, sampleRate, rate: this.rate }, channels.map((c) => c.buffer));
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
    if (this.playing || this.wanted) this.stop();
    if (range) this.pos = range.start;
    else if (this.pos >= this.duration - 0.05) this.pos = 0;
    this.begin(range);
  }

  // 從目前位置開始；這個速度的聲音還沒算好就先等
  private begin(range: Range | null) {
    void (this.ctx ??= new AudioContext()).resume(); // 要在使用者操作的當下呼叫
    if (this.needsSlow) { this.wanted = { range }; this.showFrame(); this.prepare(); } else this.start(range);
  }

  private start(range: Range | null) {
    this.range = range;
    const ctx = this.ctx ??= new AudioContext(), buffers = this.rate === 1 ? this.buffers : this.slow ?? {};
    this.t0 = ctx.currentTime + 0.04;
    for (const track of this.audible()) {
      const buffer = buffers[track], at = this.pos / this.rate;
      if (!buffer || at >= buffer.duration) continue;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination); src.start(this.t0, at);
      this.sources.push(src);
    }
    this.playing = true;
    if (!this.video) return;
    this.video.playbackRate = this.rate;
    this.video.currentTime = this.pos;
    this.video.play().catch(() => {});
  }

  stop() {
    this.wanted = null; // 還在等就不等了，已經在算的留著，下次按播放會快一點
    if (!this.playing) return;
    this.pos = this.now; this.playing = false;
    for (const s of this.sources) { try { s.stop(); } catch { /* 已經停了 */ } s.disconnect(); }
    this.sources = [];
    this.video?.pause();
    this.showFrame();
  }

  seek(sec: number) {
    const was = this.playing || this.waiting;
    this.stop();
    this.pos = Math.min(this.duration, Math.max(0, sec));
    this.showFrame();
    if (was) this.play();
  }

  retune(change: Partial<Pick<Player, 'mix' | 'rate'>>) {
    const was = this.playing || this.waiting, range = this.wanted ? this.wanted.range : this.range;
    this.stop();
    if (change.rate !== undefined && change.rate !== this.rate) this.forget();
    Object.assign(this, change);
    this.prepare();
    if (was) this.begin(range);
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
