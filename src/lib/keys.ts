import { t } from '../i18n/index.ts';

// 按鍵組合的寫法、比對和顯示。不碰 DOM 也不碰狀態，測試可以直接載入。
// 組合一律寫成 Ctrl+Alt+Shift+鍵，例如 Ctrl+Shift+D、Shift+,、ArrowUp、Space。

export interface KeyPress { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
export type Bindings = Readonly<Record<string, readonly string[]>>;

// 要按 Shift 才打得出來的符號，一律記成「Shift+原本的鍵」，顯示和比對才會一致
const SHIFTED = new Map([...'~!@#$%^&*()_+{}|:"<>?'].map((c, i) => [c, '`1234567890-=[]\\;\',./'[i]!]));
const NAMED = /^(?:Space|Enter|Delete|Backspace|Insert|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|F(?:[1-9]|1\d|2[0-4]))$/;
const LABELS: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', PageUp: 'Page Up', PageDown: 'Page Down',
};

const parts = (combo: string) => /^(Ctrl\+)?(Alt\+)?(Shift\+)?(.+)$/s.exec(combo);

// 這次按下的組合；只按了 Ctrl 之類、輸入法處理中或認不得的鍵回傳 null
export function comboOf(e: KeyPress): string | null {
  let { key } = e, shift = e.shiftKey;
  if (key === ' ') key = 'Space';
  const base = SHIFTED.get(key);
  if (base) { key = base; shift = true; } else if ([...key].length === 1) key = key.toUpperCase();
  if (key !== 'Escape' && !isKey(key)) return null;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${shift ? 'Shift+' : ''}${key}`;
}
const isKey = (key: string) => NAMED.test(key) || (/^[^\s\p{C}\p{Ll}]$/u.test(key) && !SHIFTED.has(key));

// 實體按鍵對應的字。中文輸入法開著時 key 只會是 Process，或變成注音、全形符號，錄製時改看這個
const PLAIN = new Map(Object.entries({
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  NumpadEnter: 'Enter', NumpadDecimal: '.', NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/',
}));
const keyOfCode = (code: string) => /^(?:Key|Digit|Numpad)([A-Z\d])$/.exec(code)?.[1] ?? PLAIN.get(code) ?? (NAMED.test(code) || code === 'Escape' || code === 'Tab' ? code : null);
type Recording = KeyPress & { code: string; keyCode: number; type: string };
const MODIFIER = /^(?:Control|Alt|Shift|Meta)(?:Left|Right)$/;

// 錄製時按下的組合。還只有 Ctrl 之類時是 'modifier'，讀不出是哪個鍵時是 null；能不能指定另外用 isCombo 判斷
export function recorded(e: Recording): string | null {
  if (/^(?:Control|Alt|AltGraph|Shift|Meta)$/.test(e.key) || MODIFIER.test(e.code)) return 'modifier';
  const ime = e.key === 'Process' || e.keyCode === 229;
  const key = ime || /^[\u3000-\u312f\uff00-\uffef]$/.test(e.key) ? keyOfCode(e.code) : e.key;
  if (!key || key === 'Unidentified') return null;
  return comboOf({ key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey }) ?? key;
}
// 現在按住的 Ctrl、Alt、Shift。有些輸入法按下 Shift 的當下 shiftKey 還沒變，所以也看 code
export function modifiersOf(e: Recording): string[] {
  const down = (name: string) => e.type === 'keydown' && e.code.startsWith(name);
  return [(e.ctrlKey || e.metaKey || down('Control')) && 'Ctrl', (e.altKey || down('Alt')) && 'Alt', (e.shiftKey || down('Shift')) && 'Shift'].filter((v) => typeof v === 'string');
}

// 使用者可以指定的組合。Esc 用來取消，不能指定
export const isCombo = (v: unknown): v is string => typeof v === 'string' && isKey(parts(v)?.[4] ?? '');
export const labelOf = (combo: string) => { const [, ctrl, alt, shift, key] = parts(combo)!; return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', key === 'Space' ? t('keys.space') : LABELS[key!] ?? key].filter(Boolean).join('+'); };

// 打字時只有含 Ctrl 的組合或功能鍵能觸發，其他一律當作打字
export const worksWhileTyping = (combo: string) => combo.startsWith('Ctrl+') || /(?:^|\+)F\d+$/.test(combo);

// 每個指令實際的按鍵：使用者改過的優先，預設的按鍵如果已經給了別的指令就讓出來
export function resolve(defaults: Bindings, custom: Bindings): Record<string, string[]> {
  const used = new Set<string>(), out: Record<string, string[]> = {};
  const claim = (id: string, keys: readonly string[]) => { out[id] = keys.filter((k) => !used.has(k) && used.add(k)); };
  for (const id in defaults) if (custom[id]) claim(id, custom[id]);
  for (const id in defaults) if (!custom[id]) claim(id, defaults[id]!);
  return out;
}

// 依序要試的組合。原本多按了 Shift（例如 Shift+N）或 Ctrl 之外又按了 Alt 也有作用，
// 所以沒有指令用到時去掉再試。遇到預設按鍵就停：清除 Ctrl+Shift+D 後，不能變成 Ctrl+D。
export function candidates(combo: string, isDefault: (combo: string) => boolean): string[] {
  const [, ctrl = '', alt = '', shift = '', key] = parts(combo)!, out = [combo];
  const plain = /^\p{L}$/u.test(key!) || key!.length > 1; // 符號和數字加 Shift 是另一個字
  const looser = [ctrl && alt && `${ctrl}${shift}${key}`, plain && shift && `${ctrl}${ctrl ? '' : alt}${key}`];
  for (const next of looser) if (next && !isDefault(out.at(-1)!)) out.push(next);
  return out;
}
