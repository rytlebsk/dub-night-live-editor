// 播放器：影片只出畫面，聲音由 Web Audio 播放，人聲和伴奏才會完全對齊。
// 時間以聲音的時鐘為準，影片落後時再追上。
export class Player {
  constructor(video) {
    this.video = video; this.buffers = {}; this.mix = 'both'; this.rate = 1;
    this.playing = false; this.pos = 0; this.duration = 0; this.sources = []; this.range = null;
    this.onend = () => {};
  }

  async load(base, project) {
    this.stop(); this.token = {}; const token = this.token;
    this.buffers = {}; this.pos = 0; this.duration = project.durationMs / 1000;
    this.video.src = base + project.video;
    this.ctx ??= new AudioContext();
    const get = async (file) => this.ctx.decodeAudioData(await (await fetch(base + file)).arrayBuffer());
    const want = project.vocals && project.backing
      ? { vocals: project.vocals, backing: project.backing } : { video: project.video };
    await Promise.all(Object.entries(want).map(async ([k, f]) => {
      const buffer = await get(f);
      if (this.token === token) this.buffers[k] = buffer;
    }));
    return this.token === token;
  }

  get now() {
    if (!this.playing) return this.pos;
    return Math.min(this.duration, this.pos + Math.max(0, this.ctx.currentTime - this.t0) * this.rate);
  }

  audible() {
    if (this.buffers.video) return ['video'];
    return this.mix === 'both' ? ['vocals', 'backing'] : [this.mix];
  }

  play(range = null) {
    if (this.playing) this.stop();
    if (range) this.pos = range.start;
    else if (this.pos >= this.duration - 0.05) this.pos = 0;
    this.range = range;
    this.ctx.resume();
    this.t0 = this.ctx.currentTime + 0.04;
    for (const key of this.audible()) {
      const buffer = this.buffers[key];
      if (!buffer || this.pos >= buffer.duration) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer; src.playbackRate.value = this.rate;
      src.connect(this.ctx.destination); src.start(this.t0, this.pos);
      this.sources.push(src);
    }
    this.playing = true;
    this.video.playbackRate = this.rate;
    this.video.currentTime = this.pos;
    this.video.play().catch(() => {});
  }

  stop() {
    if (!this.playing) return;
    this.pos = this.now; this.playing = false;
    for (const s of this.sources) { try { s.stop(); } catch { /* 已經停了 */ } s.disconnect(); }
    this.sources = [];
    this.video.pause();
    this.video.currentTime = this.pos;
  }

  seek(sec) {
    const was = this.playing;
    this.stop();
    this.pos = Math.min(this.duration, Math.max(0, sec));
    this.video.currentTime = this.pos;
    if (was) this.play();
  }

  retune(change) { const was = this.playing, range = this.range; this.stop(); change(); if (was) { this.play(); this.range = range; } }

  // 每個畫面更新呼叫一次
  tick(loop) {
    if (!this.playing) return;
    const t = this.now, end = this.range?.end ?? this.duration;
    if (t >= end) {
      if (loop && this.range) return this.play(this.range);
      this.stop(); this.pos = Math.min(end, this.duration); this.video.currentTime = this.pos; this.range = null;
      return this.onend();
    }
    if (Math.abs(this.video.currentTime - t) > 0.12 && !this.video.seeking) this.video.currentTime = t;
  }

  peaks(perSec = 200) {
    const b = this.buffers.vocals ?? this.buffers.video;
    if (!b) return null;
    const data = b.getChannelData(0), step = b.sampleRate / perSec, out = new Float32Array(Math.ceil(data.length / step));
    let top = 0.01;
    for (let i = 0; i < out.length; i++) {
      let m = 0;
      for (let k = Math.floor(i * step), z = Math.min(data.length, Math.floor((i + 1) * step)); k < z; k++) { const v = Math.abs(data[k]); if (v > m) m = v; }
      out[i] = m; if (m > top) top = m;
    }
    for (let i = 0; i < out.length; i++) out[i] /= top;
    return { data: out, perSec };
  }
}
