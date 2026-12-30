import { ApiError, api } from './api';

// 本機紀錄：執行過的指令名稱和畫面的錯誤，集中送給後端寫進檔案。
// 只送固定的名稱和程式位置。錯誤訊息可能夾帶專案內容，整段都不送；後端也只收這種格式。
export type LogEvent = { type: 'command'; name: string; times: number } | { type: 'error'; kind: string; at: string; times: number };

const SEND_MS = 5000, MAX_ERRORS = 50; // 錯誤一直重複時不要寫滿紀錄
let queue: LogEvent[] = [], timer: number | undefined, errors = 0;

function push(e: LogEvent, key: string, keyOf: (x: LogEvent) => string) {
  const last = queue.at(-1);
  if (last && last.type === e.type && keyOf(last) === key) last.times++; else if (queue.length < 500) queue.push(e);
  timer ??= window.setTimeout(sendLog, SEND_MS);
}

export function record(name: string) { push({ type: 'command', name, times: 1 }, name, (x) => (x.type === 'command' ? x.name : '')); }

const KINDS = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'AbortError', 'DataCloneError', 'EncodingError', 'InvalidStateError', 'NetworkError', 'NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError', 'QuotaExceededError', 'SecurityError']);
// 錯誤的種類，加上後端給的代碼
function kindOf(e: unknown) {
  if (e instanceof ApiError) return `ApiError/${e.code ?? 'unknown'}`;
  return e instanceof Error && KINDS.has(e.name) ? e.name : 'Error';
}
// 每一層只留檔名和行列，而且只收自己的程式檔。函式名稱不留，因為訊息裡的字可能長得像函式名稱
function placesOf(e: unknown) {
  if (!(e instanceof Error)) return '';
  const lines = (e.stack ?? '').replace(e.message, '').split('\n').map((l) => l.match(/^\s+at .*?(https?:[^\s()]+)\)?$/)?.[1]);
  return lines.filter((url) => url?.startsWith(`${location.origin}/`)).slice(0, 12)
    .map((url) => url!.match(/\/([\w.-]+\.(?:js|ts|vue))(?:\?[^:]*)?(:\d+:\d+)$/)?.slice(1).join('')).filter(Boolean).join(' < ');
}
export function recordError(e: unknown) {
  if (errors++ >= MAX_ERRORS) return;
  const kind = kindOf(e), at = placesOf(e);
  push({ type: 'error', kind, at, times: 1 }, kind + at, (x) => (x.type === 'error' ? x.kind + x.at : ''));
}

export function sendLog(): Promise<void> {
  clearTimeout(timer); timer = undefined;
  const events = queue;
  queue = [];
  return events.length ? api.log(events).catch(() => {}) : Promise.resolve(); // 寫不進去就算了
}
