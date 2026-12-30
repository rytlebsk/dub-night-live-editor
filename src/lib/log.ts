import { api } from './api';

// 本機紀錄：執行過的指令名稱和畫面的錯誤，集中送給後端寫進檔案。
// 只送固定的名稱，不送內容。錯誤訊息先拿掉專案裡的文字，後端會再清一次。
export type LogEvent = { type: 'command'; name: string; times: number } | { type: 'error'; message: string; stack: string; times: number };

const SEND_MS = 5000, MAX_ERRORS = 50; // 錯誤一直重複時不要寫滿紀錄
let queue: LogEvent[] = [], timer: number | undefined, errors = 0;
let secrets: () => string[] = () => [];
export const hideFromLog = (texts: () => string[]) => { secrets = texts; };

function push(e: LogEvent, key: string, keyOf: (x: LogEvent) => string) {
  const last = queue.at(-1);
  if (last && last.type === e.type && keyOf(last) === key) last.times++; else if (queue.length < 500) queue.push(e);
  timer ??= window.setTimeout(sendLog, SEND_MS);
}

export function record(name: string) { push({ type: 'command', name, times: 1 }, name, (x) => (x.type === 'command' ? x.name : '')); }

export function recordError(e: unknown) {
  if (errors++ >= MAX_ERRORS) return;
  const { name, message, stack } = e instanceof Error ? e : { name: 'Error', message: String(e), stack: '' };
  const hidden = secrets().filter((s) => s.length > 1).sort((a, b) => b.length - a.length);
  const text = `${name}: ${hidden.reduce((all, s) => all.replaceAll(s, '…'), message)}`;
  // 只留每一層的函式名稱和程式位置
  const at = [...(stack ?? '').matchAll(/^\s+at (?:([\w$.<> ]+) \()?\S*?([\w.-]+:\d+:\d+)\)?$/gm)].slice(0, 12).map(([, fn, place]) => `${fn ?? '?'}@${place}`).join(' < ');
  push({ type: 'error', message: text, stack: at, times: 1 }, text + at, (x) => (x.type === 'error' ? x.message + x.stack : ''));
}

export function sendLog(): Promise<void> {
  clearTimeout(timer); timer = undefined;
  const events = queue;
  queue = [];
  return events.length ? api.log(events).catch(() => {}) : Promise.resolve(); // 寫不進去就算了
}
