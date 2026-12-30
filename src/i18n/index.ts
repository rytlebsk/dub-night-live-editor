import { computed, shallowReactive, shallowRef } from 'vue';
import type { Keys } from './keys.ts';
import { LOCALES } from './locales.ts';

// 畫面上的文字都從這裡來。內容在同一個資料夾的 JSON，寫法見 README.md。
// keys.ts 是 npm run build:ui 從 zh-TW.json 產生的，讓型別檢查找出寫錯的名稱和變數。
export type Key = keyof Keys;
/** 某個開頭之下的名稱，例如 Under<'tags'> 是所有分類 */
export type Under<P extends string> = Key extends infer K ? (K extends `${P}.${infer Name}` ? Name : never) : never;
type Values = Record<string, string | number>;
type Vars<K extends Key> = [Keys[K]] extends [never] ? [] : [vars: Record<Keys[K], string | number>];

export const BASE = 'zh-TW'; // 項目一定齊全，也是唯一不是翻譯來的語言
const FALLBACK = 'en';
interface Language { code: string; messages: Readonly<Record<string, string>>; plural: Intl.PluralRules }
// 之後要讀使用者自己的語言檔，也是加進這裡
const languages = shallowReactive(new Map<string, Language>());
export function addLanguage(code: string, messages: Language['messages']) { languages.set(code, { code, messages, plural: new Intl.PluralRules(code) }); }
for (const [code, messages] of Object.entries(LOCALES)) addLanguage(code, messages);

/** 從支援的語言裡選最接近的，都不合就用英文 */
export function closest(wanted: string, codes: readonly string[]): string {
  const want = wanted.toLowerCase(), base = want.split('-')[0];
  const same = (code: string) => codes.find((c) => c.toLowerCase() === code);
  const chinese = /-(?:hant|tw|hk|mo)\b/.test(want) ? 'zh-tw' : 'zh-cn';
  return same(want) ?? (base === 'zh' ? same(chinese) : same(base!)) ?? codes.find((c) => c === FALLBACK) ?? BASE;
}

/** 使用者選的語言，空字串是跟著 Windows */
const chosen = shallowRef(''); // 已經沒有的語言也當成跟著 Windows
export function setLanguage(code: string) { chosen.value = code; }
// WebView2 的語言就是 Windows 的顯示語言
const system = globalThis.navigator?.language ?? BASE;
export const language = computed(() => closest(languages.has(chosen.value) ? chosen.value : system, [...languages.keys()]));
/** 語言選單的內容。名稱用那種語言自己的寫法 */
export const choices = computed(() => [...languages.values()].map(({ code, messages }) => ({ code, name: messages['language.name'] ?? code })));

// 這種語言沒有的項目用英文，英文也沒有就用繁體中文，不會出現空白或代號
const order = computed(() => [...new Set([language.value, FALLBACK, BASE])].flatMap((code) => languages.get(code) ?? []));

/** 名稱要到執行時才知道的項目，例如後端給的錯誤代碼。沒有這一項就回傳 undefined */
export function lookup(key: string, vars: Values = {}): string | undefined {
  for (const { messages, plural } of order.value) {
    const form = typeof vars.count === 'number' ? messages[`${key}_${plural.select(vars.count)}`] ?? messages[`${key}_other`] : undefined;
    const text = form || messages[key];
    if (text) return text.replace(/\{(\w+)\}/g, (all, name: string) => String(vars[name] ?? all));
  }
  return undefined;
}
export function t<K extends Key>(key: K, ...[vars]: Vars<K>): string { return lookup(key, vars) ?? key; }
/** 把幾個名稱或按鍵列成一串 */
export const list = (items: readonly string[]) => items.join(t('common.listSeparator'));

/** 從網路來的各語言說明選一種：介面的語言、英文，都沒有就是 undefined */
export const localized = (texts: Record<string, string> = {}) => texts[language.value] || texts[FALLBACK] || undefined;

/* ---------- 日期和時間 ---------- */
// 英文等語言各地寫法不同，Windows 用的是同一種語言時就照它的地區
const region = computed(() => (!language.value.includes('-') && system.split('-')[0] === language.value ? system : language.value));
const clock = computed(() => new Intl.DateTimeFormat(region.value, { hour: '2-digit', minute: '2-digit', hour12: false }));
export const dateTime = (ms: number) => new Date(ms).toLocaleString(region.value);
export const timeOfDay = (ms: number) => clock.value.format(ms);
