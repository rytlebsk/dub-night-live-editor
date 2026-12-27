import * as core from './core.js';
import { $, h } from './ui.js';

const TOP = 62, ROW = 30, EDGE = 7, SNAP_PX = 7;

export class Timeline {
  constructor(app) {
    this.app = app; this.box = $('tl'); this.inner = $('tl-in'); this.pps = 20; this.peaks = null; this.last = { at: 0 };
    this.canvas = h('canvas', { height: TOP });
    this.line = h('div', { id: 'head' });
    this.snapLine = h('div', { id: 'snapline', hidden: true });
    this.box.addEventListener('scroll', () => this.draw());
    this.box.addEventListener('pointerdown', (e) => this.down(e));
    this.box.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      this.zoomTo(this.pps * Math.exp(-e.deltaY / 400), e.clientX);
    }, { passive: false });
    $('zoom').addEventListener('input', (e) => { const f = this.fitScale(); this.zoomTo(f * (400 / f) ** (e.target.value / 100)); });
    $('fit').addEventListener('click', () => this.fit());
    new ResizeObserver(() => { if (this.app.S.p) this.render(); }).observe(this.box);
  }

  get hd() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head')); }
  get view() { return this.box.clientWidth - this.hd; }
  x(ms) { return this.hd + ms / 1000 * this.pps; }
  ms(clientX) { return core.clamp((clientX - this.box.getBoundingClientRect().left + this.box.scrollLeft - this.hd) / this.pps * 1000, 0, this.app.S.p.durationMs); }
  fitScale() { return Math.max(2, (this.view - 16) / (this.app.S.p.durationMs / 1000)); }

  reset() { this.peaks = null; this.box.scrollTo(0, 0); }
  fit() { this.pps = this.fitScale(); $('zoom').value = 0; this.render(); }
  // 以滑鼠位置（沒有就用播放點）為中心縮放
  zoomTo(pps, clientX) {
    const f = this.fitScale(), left = this.box.getBoundingClientRect().left + this.hd;
    const t = clientX === undefined ? this.app.player.now * 1000 : this.ms(clientX);
    const headX = this.x(t) - this.hd - this.box.scrollLeft;
    const at = clientX !== undefined ? clientX - left : headX >= 0 && headX <= this.view ? headX : this.view / 2;
    this.pps = core.clamp(pps, f, 400);
    $('zoom').value = Math.log(this.pps / f) / Math.log(400 / f) * 100;
    this.render();
    this.box.scrollLeft = t / 1000 * this.pps - at;
    this.draw();
  }

  render() {
    const { S } = this.app, p = S.p;
    this.inner.style.width = `${this.x(p.durationMs) + 16}px`;
    const lanes = p.characters.map((c) => {
      const ends = [], blocks = [];
      for (const l of core.sortLines(p.lines.filter((x) => x.character === c.id))) {
        let n = ends.findIndex((e) => e <= l.start_ms);
        if (n < 0) n = ends.length;
        ends[n] = l.end_ms;
        const text = l.text.trim() || '（沒有文字）';
        blocks.push(h('div', {
          cls: `blk${l.draft ? ' draft' : ''}${S.sel.includes(l.id) ? ' on' : ''}`, 'data-id': l.id, title: `${text}\n${core.fmt(l.start_ms)} – ${core.fmt(l.end_ms)}`,
          style: { left: `${this.x(l.start_ms)}px`, width: `${Math.max(3, (l.end_ms - l.start_ms) / 1000 * this.pps)}px`, top: `${2 + n * ROW}px` },
        }, text));
      }
      return h('div', { cls: 'lane', 'data-char': c.id, color: c.color, style: { height: `${Math.max(1, ends.length) * ROW + 1}px` } }, h('div', { cls: 'hd', title: c.name }, h('i'), h('span', {}, c.name)), blocks);
    });
    const cues = p.subtitles?.length ? h('div', { cls: 'lane', style: { height: '25px' } }, h('div', { cls: 'hd dim' }, '影片字幕'),
      p.subtitles.map((c) => h('div', { cls: 'cue', title: c.text, style: { left: `${this.x(c.start_ms)}px`, width: `${(c.end_ms - c.start_ms) / 1000 * this.pps}px` } }, c.text))) : null;
    this.inner.replaceChildren(h('div', { cls: 'lane top', style: { height: `${TOP + 1}px` } }, h('div', { cls: 'hd dim' }, '人聲波形'), this.canvas), ...[cues].filter(Boolean), ...lanes, this.snapLine, this.line);
    this.draw(); this.head(false);
  }

  // 把台詞捲進看得到的範圍
  reveal(id) { if (id) this.inner.querySelector(`.blk[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }

  draw() {
    const p = this.app.S.p;
    if (!p) return;
    const w = Math.max(1, this.view), dpr = window.devicePixelRatio || 1, cv = this.canvas;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(TOP * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(TOP * dpr); cv.style.width = `${w}px`; cv.style.height = `${TOP}px`; }
    const g = cv.getContext('2d'), t0 = this.box.scrollLeft / this.pps, dur = p.durationMs / 1000;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, TOP);
    g.font = '11px Consolas, monospace'; g.textBaseline = 'top';
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60].find((s) => s * this.pps >= 64) ?? 60;
    for (let n = Math.ceil(t0 / step); n * step <= Math.min(dur, t0 + w / this.pps); n++) {
      const x = Math.round((n * step - t0) * this.pps) + 0.5;
      g.strokeStyle = '#363b41'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, TOP); g.stroke();
      g.fillStyle = '#a3aab2'; g.fillText(core.fmt(n * step * 1000).slice(0, step < 1 ? -2 : -4), x + 4, 3);
    }
    if (!this.peaks) return;
    const { data, perSec } = this.peaks, mid = 40, amp = 20;
    g.fillStyle = '#a3aab2';
    for (let x = 0; x < w; x++) {
      const a = Math.floor((t0 + x / this.pps) * perSec), b = Math.max(a + 1, Math.floor((t0 + (x + 1) / this.pps) * perSec));
      if (a >= data.length) break;
      let m = 0;
      for (let i = a; i < b && i < data.length; i++) if (data[i] > m) m = data[i];
      const y = Math.max(0.5, m * amp);
      g.fillRect(x, mid - y, 1, y * 2);
    }
  }

  head(follow) {
    const x = this.x(this.app.player.now * 1000);
    this.line.style.left = `${x}px`;
    const rel = x - this.box.scrollLeft;
    if (follow && !this.dragging && (rel > this.box.clientWidth - 30 || rel < this.hd)) this.box.scrollLeft = x - this.hd - this.view * 0.1;
    // 播放點捲到角色名稱底下時不要蓋在上面
    this.line.style.visibility = rel < this.hd - 1 ? 'hidden' : 'visible';
  }

  down(e) {
    if (e.button !== 0 || e.target === this.box || e.target.closest('.hd')) return;
    e.preventDefault();
    document.activeElement?.blur();
    const near = Date.now() - this.last.at < 380 && Math.hypot(e.clientX - this.last.x, e.clientY - this.last.y) < 5;
    this.last = { at: near ? 0 : Date.now(), x: e.clientX, y: e.clientY };
    const block = e.target.closest('.blk');
    if (block) return this.drag(e, block);
    const lane = e.target.closest('.lane');
    if (lane?.dataset.char && near) return this.app.addLine(this.ms(e.clientX), lane.dataset.char);
    if (!lane?.classList.contains('top') && this.app.S.sel.length) this.app.select([]);
    this.app.seek(this.ms(e.clientX));
    this.track((ev) => this.app.seek(this.ms(ev.clientX)), () => {});
  }

  track(move, up) {
    this.dragging = true;
    const stop = (ev) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop);
      this.dragging = false; up(ev);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  }

  drag(e, block) {
    const { S } = this.app, id = block.dataset.id, r = block.getBoundingClientRect();
    const wide = r.width > EDGE * 3;
    const mode = wide && e.clientX - r.left < EDGE ? 'start' : wide && r.right - e.clientX < EDGE ? 'end' : 'move';
    const extend = e.ctrlKey || e.metaKey || e.shiftKey, was = S.sel.includes(id);
    if (extend) { this.app.clickLine(id, e); if (!S.sel.includes(id)) return; }
    else if (!was) this.app.select([id]);
    const from = new Map(S.p.lines.filter((l) => (mode === 'move' ? S.sel.includes(l.id) : l.id === id)).map((l) => [l.id, { start: l.start_ms, end: l.end_ms, character: l.character }]));
    const origin = from.get(id), t0 = this.ms(e.clientX), sx = e.clientX, sy = e.clientY;
    const oneRole = new Set([...from.values()].map((o) => o.character)).size === 1;
    const marks = [0, S.p.durationMs, Math.round(this.app.player.now * 1000), ...S.p.lines.filter((l) => !from.has(l.id)).flatMap((l) => [l.start_ms, l.end_ms])];
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      let d = this.ms(ev.clientX) - t0, stuck = null;
      if ($('snap').checked && !ev.altKey) {
        let best = SNAP_PX / this.pps * 1000;
        for (const edge of mode === 'move' ? [origin.start, origin.end] : [origin[mode]]) for (const m of marks) {
          const off = m - (edge + d);
          if (Math.abs(off) < best) { best = Math.abs(off); stuck = { d: m - edge, at: m }; }
        }
        if (stuck) d = stuck.d;
      }
      const lines = S.p.lines.filter((l) => from.has(l.id));
      if (mode === 'move') {
        const o = [...from.values()];
        d = Math.round(core.clamp(d, -Math.min(...o.map((v) => v.start)), S.p.durationMs - Math.max(...o.map((v) => v.end))));
        const lane = oneRole && document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.lane')?.dataset.char;
        for (const l of lines) { const v = from.get(l.id); l.start_ms = v.start + d; l.end_ms = v.end + d; if (lane) l.character = lane; }
      } else if (mode === 'start') lines[0].start_ms = Math.round(core.clamp(origin.start + d, 0, origin.end - core.LIMITS.minLineMs));
      else lines[0].end_ms = Math.round(core.clamp(origin.end + d, origin.start + core.LIMITS.minLineMs, S.p.durationMs));
      this.render();
      this.snapLine.hidden = !stuck;
      if (stuck) this.snapLine.style.left = `${this.x(stuck.at)}px`;
    };
    this.track(move, () => {
      this.snapLine.hidden = true;
      if (moved) this.app.commit();
      else if (!extend) this.app.select([id], { seek: true });
    });
  }
}
