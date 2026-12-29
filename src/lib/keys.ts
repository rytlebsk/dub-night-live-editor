// 按鍵組合的寫法、比對和顯示。不碰 DOM 也不碰狀態，測試可以直接載入。
// 組合一律寫成 Ctrl+Alt+Shift+鍵，例如 Ctrl+Shift+D、Shift+,、ArrowUp、Space。

export interface KeyPress { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
export type Bindings = Readonly<Record<string, readonly string[]>>;

// 要按 Shift 才打得出來的符號，一律記成「Shift+原本的鍵」，顯示和比對才會一致
const SHIFTED = new Map([...'~!@#$%^&*()_+{}|:"<>?'].map((c, i) => [c, '`1234567890-=[]\\;\',./'[i]!]));
const NAMED = /^(?:Space|Enter|Delete|Backspace|Insert|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|F(?:[1-9]|1\d|2[0-4]))$/;
const LABELS: Record<string, string> = {
  Space: '空白鍵', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', PageUp: 'Page Up', PageDown: 'Page Down',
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

// 使用者可以指定的組合。Esc 用來取消，不能指定
export const isCombo = (v: unknown): v is string => typeof v === 'string' && isKey(parts(v)?.[4] ?? '');
export const labelOf = (combo: string) => { const [, ctrl, alt, shift, key] = parts(combo)!; return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', LABELS[key!] ?? key].filter(Boolean).join('+'); };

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
