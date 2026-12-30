// 語言檔的檢查：每種語言的項目和變數一致、程式裡沒有直接寫的文字、後端的代碼都有說明。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { latest, readNotes } from '../dev/notes.mjs';
import { addLanguage, choices, closest, language, list, localized, lookup, setLanguage, t, timeOfDay } from '../src/i18n/index.ts';
import { LOCALES } from '../src/i18n/locales.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(ROOT, ...p);
const read = (...p) => fs.readFileSync(at(...p), 'utf8');
const files = (dir, types) => fs.readdirSync(at(dir), { recursive: true }).map((f) => path.join(dir, f).replaceAll('\\', '/')).filter((f) => types.some((t_) => f.endsWith(t_)));
const code = (text) => text.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');
const base = LOCALES['zh-TW'];
const varsOf = (text) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/** 這份語言檔的問題，沒有就是空的 */
function problems(locale, messages) {
  const out = [], forms = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
  if (!messages['language.name']) out.push('缺少 language.name');
  for (const [name, text] of Object.entries(messages)) {
    const [, stem, form] = /^(.*?)(?:_(zero|one|two|few|many|other))?$/.exec(name), key = name in base ? name : stem;
    if (typeof text !== 'string' || !text.trim()) { out.push(`${name} 是空的`); continue; }
    if (!(key in base)) { out.push(`${name} 不是用得到的項目`); continue; }
    if (key !== name && (!forms.includes(form) || !varsOf(base[key]).includes('count'))) out.push(`${name} 不需要分這種數量`);
    // 「一個」的寫法可以不寫出數字
    const want = varsOf(base[key]), has = varsOf(text), missing = want.filter((v) => !has.includes(v) && !(form === 'one' && v === 'count')), extra = has.filter((v) => !want.includes(v));
    if (missing.length || extra.length) out.push(`${name} 的變數不對：少了 ${missing}，多了 ${extra}`);
    if (key !== name && !messages[`${key}_other`]) out.push(`${key} 缺少 _other`);
  }
  return out;
}

test('語言檔：格式正確，項目和變數和繁體中文一致', () => {
  const names = files('src/i18n', ['.json']).map((f) => path.basename(f, '.json'));
  assert.deepEqual(names.sort(), Object.keys(LOCALES).sort(), 'locales.ts 要列出每個語言檔');
  for (const name of names) {
    const text = read(`src/i18n/${name}.json`), keys = [...text.matchAll(/^\s*("(?:[^"\\]|\\.)*")\s*:/gm)].map((m) => JSON.parse(m[1]));
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], `${name} 有重複的項目`);
    assert.equal(keys.length, Object.keys(LOCALES[name]).length, `${name} 要一行一項`);
    assert.deepEqual(problems(name, LOCALES[name]), [], name);
  }
  // 檢查本身抓得到問題
  const bad = { 'language.name': 'x', 'cast.lineCount_one': 'one line', 'cast.lineCount_few': '{count}', 'shelf.cannotOpen': '{why}', 'nope.x': 'x', 'common.save': '' };
  assert.equal(problems('en', bad).length, 6, problems('en', bad).join('\n'));
  for (const m of read('src/i18n/README.md').matchAll(/^- `([a-z]+\.\w+)`/gm)) assert.ok(m[1] in base, `README 提到的 ${m[1]} 已經沒有了`);
});

test('程式裡沒有直接寫中文，也不把文字當成 HTML', () => {
  const HAN = /[\u3400-\u9fff\uff0c\u3001\u3002\uff1a\uff08\uff09]/;
  // 檔案格式的一部分，不是介面文字：SRT 的「名稱：台詞」、CSV 給遊戲看的欄位、聲音標記的括號
  const formats = [/isEventCue = /, /\}：\$\{l\.text/, /\[\^：:\]/, /CSV_HINT = /, /\.join\('、'\), l\.emotion/];
  const left = [];
  for (const f of [...files('src', ['.ts', '.js', '.vue', '.css']), 'index.html']) {
    code(read(f)).split('\n').forEach((line) => { if (HAN.test(line) && !(f === 'src/core/core.js' && formats.some((r) => r.test(line)))) left.push(`${f}: ${line.trim()}`); });
    assert.doesNotMatch(read(f), /v-html|innerHTML|insertAdjacentHTML|outerHTML/, f);
  }
  // Rust：對話框的文字在 text.rs，更新用的檔名在 update.rs
  for (const f of files('src-tauri/src', ['.rs']).filter((x) => !/(text|update)\.rs$/.test(x))) code(read(f).split('#[cfg(test)]')[0]).split('\n').forEach((line) => { if (HAN.test(line)) left.push(`${f}: ${line.trim()}`); });
  assert.deepEqual(left, []);
});

test('語言檔的每一項都用得到', () => {
  const source = files('src', ['.ts', '.js', '.vue']).filter((f) => !f.startsWith('src/i18n/keys')).map((f) => code(read(f))).join('\n');
  const used = new Set([...source.matchAll(/['"`]([a-z]\w*(?:\.[\w-]+)+)['"`]/gi)].map((m) => m[1]));
  // t(`tags.${slug}`) 這種寫法，前後固定、中間會變
  const shapes = [...source.matchAll(/`([a-z]\w*\.[\w.]*)\$\{/gi)].map((m) => m[1]);
  const unused = Object.keys(base).filter((k) => !used.has(k) && !shapes.some((s) => k.startsWith(s)) && !/^time\.(start|end)\./.test(k));
  assert.deepEqual(unused, []);
});

test('後端的錯誤代碼都有說明', () => {
  const all = (text, re) => [...new Set([...text.matchAll(re)].map((m) => m[1]))];
  const api = read('src-tauri/src/api.rs');
  // 只有程式寫錯或別的程式亂送請求才會出現，畫面顯示「錯誤 代碼」
  const internal = ['host', 'origin', 'no-route', 'no-file', 'no-thumb', 'no-update', 'bad-name', 'bad-url', 'bad-json', 'not-png'];
  const codes = [...all(api, /fail\(\d+, "([\w-]+)"/g), ...all(api, /problem\("([\w-]+)"/g), ...all(api, /=> "(E[A-Z]+|server)",/g)];
  assert.ok(codes.length > 20 && codes.includes('EBUSY'));
  assert.deepEqual(codes.filter((c) => !lookup(`errors.${c}`) && !internal.includes(c)), []);
  const invalid = all(read('src-tauri/src/rules.rs'), /(?:only|at)\("([\w-]+)"\)|/g).filter(Boolean);
  assert.ok(invalid.length > 10); assert.deepEqual(invalid.filter((c) => !lookup(`invalid.${c}`)), []);
  // 沒有列出來的更新代碼都顯示「讀不出來」
  const unreadable = ['bad-host', 'bad-response', 'too-large', 'not-found', 'not-ready', 'cancelled'];
  const update = ['http', 'update', 'handover'].flatMap((f) => all(read(`src-tauri/src/${f}.rs`).split('#[cfg(test)]')[0], /error\("([\w-]+)"/g)).concat(all(read('src-tauri/src/main.rs'), /Some\("([\w-]+)"\)/g));
  assert.ok(update.includes('unsaved') && update.includes('offline')); assert.deepEqual(update.filter((c) => !lookup(`updateErrors.${c}`) && !unreadable.includes(c)), []);
});

test('選語言：跟著 Windows、最接近的、都不合就用英文', () => {
  const all = ['zh-TW', 'en', 'zh-CN', 'ja', 'es'];
  for (const [wanted, want] of [['zh-TW', 'zh-TW'], ['zh-HK', 'zh-TW'], ['zh-Hant-MO', 'zh-TW'], ['zh', 'zh-CN'], ['zh-SG', 'zh-CN'], ['EN-gb', 'en'], ['ja-JP', 'ja'], ['es-MX', 'es'], ['fr', 'en'], ['', 'en']]) assert.equal(closest(wanted, all), want, wanted);
  assert.equal(closest('zh-CN', ['zh-TW', 'en']), 'en'); assert.equal(closest('fr', ['zh-TW']), 'zh-TW');
});

test('切換語言：缺少的用英文、再來是繁體中文；數量的寫法依語言；時間固定 24 小時', () => {
  setLanguage('zh-TW'); assert.equal(t('common.save'), '存檔');
  addLanguage('en', { 'language.name': 'English', 'common.save': 'Save', 'common.close': 'Close', 'common.listSeparator': ', ', 'cast.lineCount_one': '{count} line', 'cast.lineCount_other': '{count} lines' });
  addLanguage('ru', { 'language.name': 'Русский', 'common.save': 'Сохранить', 'cast.lineCount_one': '{count} реплика', 'cast.lineCount_few': '{count} реплики', 'cast.lineCount_many': '{count} реплик', 'cast.lineCount_other': '{count} реплики' });
  assert.deepEqual(choices.value.map((c) => c.name), ['繁體中文', 'English', '日本語', '한국어', '简体中文', 'Русский']);
  const lines = (count) => t('cast.lineCount', { count });
  setLanguage('ru'); assert.deepEqual([language.value, t('common.save'), t('common.close'), t('common.cancel')], ['ru', 'Сохранить', 'Close', '取消']);
  assert.deepEqual([1, 3, 5, 11, 21, 22, 112].map(lines), ['1 реплика', '3 реплики', '5 реплик', '11 реплик', '21 реплика', '22 реплики', '112 реплик']);
  setLanguage('en'); assert.deepEqual([0, 1, 2].map(lines), ['0 lines', '1 line', '2 lines']); assert.equal(list(['a', 'b']), 'a, b'); assert.match(timeOfDay(new Date(2026, 0, 1, 15, 5)), /^15:05$/);
  // 更新說明：介面的語言、英文，都沒有就由畫面用 notes
  assert.deepEqual([localized({ en: 'a', ru: 'b' }), localized({ ru: 'b' }), localized({}), localized()], ['a', undefined, undefined, undefined]);
  setLanguage('ru'); assert.deepEqual([localized({ en: 'a', ru: 'b' }), localized({ en: 'a', ru: '' })], ['b', 'a']);
  setLanguage('xx'); assert.equal(language.value, closest(navigator.language, ['zh-TW', 'en', 'ru'])); // 已經沒有的語言：跟著 Windows
  setLanguage('zh-TW'); assert.equal(lines(1), '1 句');
  assert.equal(lookup('errors.server', {}), '讀寫檔案時出錯（Windows 錯誤 {detail}）'); assert.equal(lookup('errors.toString'), undefined);
});

test('更新說明：每個檔案的版本都要對，太長或太大就停下', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnl-notes-')), put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  try {
    await assert.rejects(readNotes(dir, '1.5.0'), /找不到/);
    put('更新內容.txt', '\uFEFF1.5.0\r\n- 多語言\r\n- 修正\r\n'); put('更新內容.en.txt', '1.5.0\n- Languages\n'); put('說明.txt', 'x');
    const texts = await readNotes(dir, '1.5.0');
    assert.deepEqual(JSON.parse(latest('1.5.0', texts)), { version: '1.5.0', notes: 'Now in English / 日本語対応 / 한국어 지원 / 支持简体中文\n- 多語言\n- 修正', notesByLanguage: { 'zh-TW': '- 多語言\n- 修正', en: '- Languages' } });
    put('更新內容.ja.txt', '1.4.0\n- 古い'); await assert.rejects(readNotes(dir, '1.5.0'), /更新內容\.ja\.txt 的第一行是 1\.4\.0/);
  } finally { fs.rmSync(dir, { recursive: true }); }
  assert.throws(() => latest('1.5.0', { 'zh-TW': '長'.repeat(4001) }), /zh-TW 的更新說明超過 4000 字/);
  const full = Object.fromEntries(['zh-TW', 'ja', 'ko', 'zh-CN', 'ru'].map((c) => [c, '長'.repeat(3900)])); // 5 × 12 KB
  assert.throws(() => latest('1.5.0', full), /超過 48 KB/);
  assert.ok(Buffer.byteLength(latest('1.5.0', { 'zh-TW': '長'.repeat(3900), en: 'x'.repeat(4000) })) < 48 * 1024);
});
