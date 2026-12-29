import { stretch } from './stretch';

// 在另一個執行緒算，畫面才不會卡住。不需要時由 player.ts 直接 terminate。
self.onmessage = ({ data }: MessageEvent<{ tracks: Float32Array[]; sampleRate: number; rate: number }>) => {
  const out = stretch(data.tracks, data.sampleRate, data.rate);
  (self as unknown as { postMessage(message: unknown, transfer: Transferable[]): void }).postMessage(out, out.map((t) => t.buffer));
};
