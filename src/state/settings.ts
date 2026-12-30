import { reactive, watch } from 'vue';
import { setLanguage } from '../i18n';
import { isCombo } from '../lib/keys';
import { parseLayout, type Layout } from '../lib/layout';

// 編輯器自己的設定，存在 localStorage，不寫進專案檔，也不進復原紀錄。
// 每一項各自檢查：讀不到、壞掉或有不認得的值時，只有那一項用預設值。
export interface Settings {
  language: string; // 介面的語言，空字串是跟著 Windows。設定畫面還沒有這一項
  keys: Record<string, string[]>; // 只記使用者改過的指令
  autosave: number; // 幾分鐘自動存檔一次，0 是關閉
  typeAfterAdd: boolean; // 新增台詞後直接輸入文字
  layout: Layout; // 面板的排法
  checkUpdates: boolean; // 自動檢查更新
  skipVersion: string; // 按過「略過這一版」的版本
}

export const AUTOSAVE_MINUTES = [0, 1, 3, 5, 10];
const STORE = 'dnl-settings', VERSION = 1;
type Parsers = { [K in keyof Settings]: (raw: unknown) => Settings[K] };
const PARSERS: Parsers = {
  language: (raw) => (typeof raw === 'string' && /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(raw) ? raw : ''),
  keys: (raw) => Object.fromEntries(Object.entries(isObject(raw) ? raw : {})
    .filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every((k) => isCombo(k) || (k === 'Escape' && e[0] === 'deselect')))),
  autosave: (raw) => (AUTOSAVE_MINUTES.includes(raw as number) ? raw as number : 3),
  typeAfterAdd: (raw) => raw !== false,
  layout: parseLayout,
  checkUpdates: (raw) => raw !== false,
  skipVersion: (raw) => (typeof raw === 'string' ? raw : ''),
};

function isObject(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }

function read(): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return isObject(raw) ? raw : {};
  } catch { return {}; }
}

const stored = read();
export const settings: Settings = reactive(Object.fromEntries(Object.entries(PARSERS).map(([k, parse]) => [k, parse(stored[k])])) as unknown as Settings);
// 不認得的項目原樣留著，換回舊版再換回來時才不會弄丟
watch(settings, (now) => {
  try { localStorage.setItem(STORE, JSON.stringify({ ...stored, ...now, version: VERSION })); } catch { /* 存不了就只在這次有效 */ }
}, { deep: true, flush: 'sync' });
watch(() => settings.language, setLanguage, { immediate: true, flush: 'sync' });
