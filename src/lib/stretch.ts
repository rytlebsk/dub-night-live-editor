// 變速不變調（WSOLA）：把聲音切成重疊的小段，依速度重新排開，每段在附近找最接得上的位置。
// 所有聲道共用同一組位移，人聲和伴奏才不會錯開。輸出第 n 個取樣對應來源的 n × rate。

const WINDOW_SEC = 0.04, SEARCH_SEC = 0.01;
const COARSE = 8; // 先每 8 個取樣粗找，再逐一細找

export function stretch(tracks: readonly Float32Array[], sampleRate: number, rate: number): Float32Array<ArrayBuffer>[] {
  const hop = Math.round(sampleRate * WINDOW_SEC / 2), size = hop * 2, reach = Math.round(sampleRate * SEARCH_SEC / COARSE) * COARSE;
  const length = Math.max(0, ...tracks.map((t) => t.length)), total = Math.ceil(length / rate);
  const fade = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
  const out = tracks.map(() => new Float32Array(total));

  // 只用混成單聲道的聲音找位置，前後補零就不必每次檢查邊界
  const pad = size + reach, mono = new Float32Array(length + size * 2 + pad * 2);
  for (const t of tracks) for (let i = 0; i < t.length; i++) mono[pad + i]! += t[i]!;
  const small = new Float32Array(Math.ceil(mono.length / COARSE));
  for (let i = 0; i < mono.length; i++) small[Math.floor(i / COARSE)]! += mono[i]!;

  // 兩段聲音有多像，1 最像
  const alike = (data: Float32Array, a: number, b: number, n: number, step: number) => {
    let dot = 0, energy = 1e-9;
    for (let i = 0; i < n; i += step) { const y = data[b + i]!; dot += data[a + i]! * y; energy += y * y; }
    return dot / Math.sqrt(energy);
  };

  let previous = 0;
  for (let start = 0; start < total; start += hop) {
    let at = 0;
    if (start > 0) {
      // 以每段的中心對齊時間，變慢時聲音才不會整體偏晚
      const wanted = Math.max(0, Math.min(length, Math.round((start + hop) * rate) - hop)), follow = pad + previous + hop;
      let best = alike(small, Math.round(follow / COARSE), Math.round((pad + wanted) / COARSE), hop / COARSE, 1), near = wanted;
      for (let d = COARSE; d <= reach; d += COARSE) for (const c of [wanted - d, wanted + d]) {
        if (c < 0) continue;
        const score = alike(small, Math.round(follow / COARSE), Math.round((pad + c) / COARSE), hop / COARSE, 1);
        if (score > best) { best = score; near = c; }
      }
      at = near; best = alike(mono, follow, pad + near, hop, 3);
      for (let c = Math.max(0, near - COARSE); c <= near + COARSE; c++) {
        const score = alike(mono, follow, pad + c, hop, 3);
        if (score > best) { best = score; at = c; }
      }
    }
    for (let k = 0; k < tracks.length; k++) {
      const from = tracks[k]!, to = out[k]!, n = Math.min(size, total - start, from.length - at);
      for (let i = 0; i < n; i++) to[start + i]! += from[at + i]! * (start === 0 && i < hop ? 1 : fade[i]!);
    }
    previous = at;
  }
  return out;
}
