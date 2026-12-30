import zhTW from './zh-TW.ts';

// 畫面上的文字都從這裡來，內容在同一個資料夾裡，一種語言一個檔案。
type Tree = { readonly [name: string]: string | Tree };
// 每一項的名稱，例如 'shelf.title'
type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
export type Key = Paths<typeof zhTW>;
type At<T, K> = K extends `${infer A}.${infer B}` ? (A extends keyof T ? At<T[A], B> : never) : K extends keyof T ? T[K] : never;
type Names<S> = S extends `${string}{${infer N}}${infer Rest}` ? N | Names<Rest> : never;
// 這一項需要填的變數；沒有就不用給
type Vars<K> = [Names<At<typeof zhTW, K>>] extends [never] ? [] : [vars: Record<Names<At<typeof zhTW, K>>, string | number>];

function flatten(tree: Tree, before = ''): [string, string][] {
  return Object.entries(tree).flatMap(([name, v]) => (typeof v === 'string' ? [[before + name, v] as [string, string]] : flatten(v, `${before}${name}.`)));
}
const messages = new Map(flatten(zhTW));

/** 名稱要到執行時才知道的項目，例如後端給的錯誤代碼。沒有這一項就回傳 undefined */
export function lookup(key: string, vars: Record<string, string | number> = {}): string | undefined {
  return messages.get(key)?.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));
}
export function t<K extends Key>(key: K, ...[vars]: Vars<K>): string { return lookup(key, vars)!; }
/** 把幾個名稱或按鍵列成一串 */
export const list = (items: readonly string[]) => items.join(t('common.listSeparator'));
