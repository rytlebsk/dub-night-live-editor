// 更新說明：dev/更新內容.txt 是繁體中文，其他語言放在 dev/更新內容.en.txt 這種檔名，沒有就不放。
// 每個檔案的第一行都是版本號，忘了更新的翻譯才不會混進新版。
import fs from 'node:fs/promises';
import path from 'node:path';

export const BASE = 'zh-TW';
// 1.4.0 最多讀 64 KB，超過就不能更新，所以留一些餘裕
const SIZE_MAX = 48 * 1024;
// 1.4.0 只看得到繁體中文的說明，所以在最上面用各種語言說一聲。加了新語言要一起改
const HEADLINE = 'Now in English / 日本語対応 / 한국어 지원 / 支持简体中文';
const NOTES_MAX = 4000; // 編輯器只顯示這麼多字

/** 讀所有語言的說明，回傳 { 'zh-TW': …, en: … } */
export async function readNotes(dir, version) {
  const texts = {};
  for (const file of (await fs.readdir(dir)).sort()) {
    const code = file === '更新內容.txt' ? BASE : /^更新內容\.([\w-]+)\.txt$/.exec(file)?.[1];
    if (!code) continue;
    const [first, ...notes] = (await fs.readFile(path.join(dir, file), 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/);
    if (first.trim() !== version) throw new Error(`dev/${file} 的第一行是 ${first.trim()}，和這次的版本 ${version} 不同，請先更新內容。`);
    texts[code] = notes.join('\n').trim();
  }
  if (!(BASE in texts)) throw new Error('找不到 dev/更新內容.txt。');
  return texts;
}

/** latest.json 的內容。1.4.0 只讀 version 和 notes，新版依介面語言從 notesByLanguage 選 */
export function latest(version, texts) {
  const notes = `${HEADLINE}\n${texts[BASE]}`;
  for (const [code, text] of Object.entries({ ...texts, [BASE]: notes })) if ([...text].length > NOTES_MAX) throw new Error(`${code} 的更新說明超過 ${NOTES_MAX} 字，後面會看不到，請縮短。`);
  const json = `${JSON.stringify({ version, notes, notesByLanguage: texts }, null, 2)}\n`, size = Buffer.byteLength(json);
  if (size > SIZE_MAX) throw new Error(`latest.json 有 ${(size / 1024).toFixed(1)} KB，超過 ${SIZE_MAX / 1024} KB，舊版會不能更新。請縮短更新說明。`);
  return json;
}
