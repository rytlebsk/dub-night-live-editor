import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core/core.js';
import * as keys from '../src/lib/keys.ts';
import * as lay from '../src/lib/layout.ts';
import { stretch } from '../src/lib/stretch.ts';

const line = (id, s, e, character = 'a', text = id) => ({ id, start_ms: s, end_ms: e, character, text, draft: false });
const project = (lines = []) => ({
  id: 'p', title: 'T', durationMs: 10000, ageRating: 'all', tags: ['anime'],
  characters: [{ id: 'a', name: '甲', color: '#ffd76a' }, { id: 'b', name: '乙', color: '#ff4fa3' }], lines,
});

test('時間格式來回一致', () => {
  for (const ms of [0, 5, 999, 61001, 209999]) assert.equal(core.parseTime(core.fmt(ms)), ms);
  assert.equal(core.parseTime('62.5'), 62500);
  assert.equal(core.parseTime('abc'), null);
});

test('整組平移撞到頭尾時保持間距', () => {
  const p = project([line('x', 500, 1000), line('y', 2000, 3000)]);
  assert.equal(core.shiftLines(p, ['x', 'y'], -900), -500);
  assert.deepEqual(p.lines.map((l) => l.start_ms), [0, 1500]);
  assert.equal(core.shiftLines(p, ['x', 'y'], 99999), 7500);
});

test('一起移動同一端：碰到最短長度或頭尾整組停住，往回能恢復', () => {
  const lines = () => [line('x', 500, 1000), line('y', 2000, 3000, 'b'), line('z', 4000, 4300)];
  const p = project(lines()), spans = () => p.lines.map((l) => [l.start_ms, l.end_ms]);
  assert.equal(core.trimLines(p, ['x', 'y'], 'end_ms', -9999), -400); // x 剩 100 毫秒
  assert.deepEqual(spans(), [[500, 600], [2000, 2600], [4000, 4300]]);
  assert.equal(core.trimLines(p, ['x', 'y'], 'end_ms', 400), 400);
  assert.deepEqual(spans(), lines().map((l) => [l.start_ms, l.end_ms]));
  assert.equal(core.trimLines(p, ['x', 'y'], 'start_ms', -9999), -500);
  assert.equal(core.trimLines(p, ['x', 'y'], 'start_ms', 9999), 900);
  assert.equal(core.trimLines(p, ['x', 'y', 'z'], 'end_ms', 99999), 5700); // z 先到片尾
  assert.equal(core.trimLines(p, [], 'end_ms', 10), 0);
  const tiny = project([line('t', 100, 150), line('u', 1000, 2000)]); // 原本就短於下限的句子不會被改長
  assert.equal(core.trimLines(tiny, ['t', 'u'], 'start_ms', 10), 0); assert.equal(core.trimLines(tiny, ['t', 'u'], 'end_ms', 10), 10);
});

test('合唱複製：帶特效與翻譯，不重複建立', () => {
  const p = project([{ ...line('x', 0, 1000), fx: [core.newFx('echo')] }]);
  p.translations = { en: { x: { text: 'hi', src: 'x' } } };
  const made = core.copyToCharacters(p, ['x'], ['a', 'b']);
  assert.equal(made.length, 1);
  const copy = p.lines.find((l) => l.id === made[0]);
  assert.equal(copy.character, 'b');
  assert.deepEqual(copy.fx, p.lines[0].fx);
  assert.notEqual(copy.fx, p.lines[0].fx);
  assert.equal(p.translations.en[made[0]].text, 'hi');
  assert.equal(core.copyToCharacters(p, ['x'], ['a', 'b']).length, 0);
});

test('縱向複製：連按往下延伸，跳過已有的角色，到底繞回最上面', () => {
  const p = project([line('x', 0, 1000, 'b', '合唱'), line('old', 20, 1010, 'c', '合唱')]);
  p.characters.push({ id: 'c', name: '丙', color: '#35e0ff' }, { id: 'd', name: '丁', color: '#b98cff' });
  const who = (r) => p.lines.filter((l) => r.ids.includes(l.id)).map((l) => l.character).sort().join('');
  let r = core.copyDown(p, ['x']);
  assert.deepEqual([who(r), r.made.length], ['bcd', 1]);
  r = core.copyDown(p, r.ids);
  assert.deepEqual([who(r), r.made.length], ['abcd', 1]);
  assert.equal(core.copyDown(p, r.ids).made.length, 0);
  assert.equal(p.lines.length, 4);
});

test('縱向複製：一次選好幾句時，每句各自往下', () => {
  const p = project([line('x', 0, 1000), line('y', 2000, 3000)]);
  assert.equal(core.copyDown(p, ['x', 'y']).made.length, 2);
  assert.deepEqual(p.lines.filter((l) => l.character === 'b').map((l) => l.text), ['x', 'y']);
});

test('上下換角色：整組一起動，超出邊界時整組不動', () => {
  const p = project([line('x', 0, 1000), line('y', 0, 1000, 'b')]);
  p.characters.push({ id: 'c', name: '丙', color: '#35e0ff' });
  const at = () => p.lines.map((l) => l.character).join('');
  assert.equal(core.moveLanes(p, ['x', 'y'], -1), false);
  assert.equal(at(), 'ab');
  assert.equal(core.moveLanes(p, ['x', 'y'], 1), true);
  assert.equal(at(), 'bc');
  assert.equal(core.moveLanes(p, ['x', 'y'], 1), false);
  assert.equal(core.moveLanes(p, [], 1), false);
  assert.equal(at(), 'bc');
});

test('切開再合併會回到原本的範圍', () => {
  const p = project([line('x', 0, 1000, 'a', '一二三四')]);
  assert.deepEqual(core.splitLines(p, ['x'], 50), []);
  const [right] = core.splitLines(p, ['x'], 500);
  assert.deepEqual(p.lines.map((l) => l.text), ['一二', '三四']);
  assert.deepEqual(core.mergeLines(p, ['x', right]), ['x']);
  assert.deepEqual([p.lines.length, p.lines[0].start_ms, p.lines[0].end_ms], [1, 0, 1000]);
});

test('合唱合併：每個角色各合成一句，落單的不變', () => {
  const p = project([line('a1', 0, 1000, 'a', '來'), line('a2', 1000, 2000, 'a', '玩'), line('b1', 5, 1005, 'b', '來'), line('b2', 1005, 2005, 'b', '玩'), line('c1', 0, 900, 'c', '啊')]);
  p.characters.push({ id: 'c', name: '丙', color: '#35e0ff' });
  assert.deepEqual(core.mergeLines(p, ['a1', 'a2', 'b1', 'b2', 'c1']), ['a1', 'b1', 'c1']);
  assert.deepEqual(p.lines.map((l) => [l.id, l.text, l.end_ms]), [['a1', '來 玩', 2000], ['b1', '來 玩', 2005], ['c1', '啊', 900]]);
  assert.equal(core.mergeLines(p, ['a1', 'b1']), null);
});

test('合併時譯文一起接，沒翻完的不會被當成翻好', () => {
  const p = project([line('x', 0, 1000, 'a', '來'), line('y', 1000, 2000, 'a', '玩')]);
  p.translations = { en: { x: { text: 'come', src: '來' }, y: { text: 'play', src: '玩' } }, ja: { x: { text: 'おいで', src: '來' } } };
  core.mergeLines(p, ['x', 'y']);
  assert.deepEqual(p.translations.en, { x: { text: 'come play', src: '來 玩' } });
  assert.notEqual(p.translations.ja.x.src, p.lines[0].text);
});

test('合併後太長就不動', () => {
  const p = project([line('x', 0, 1000, 'a', '字'.repeat(200)), line('y', 1000, 2000, 'a', '字'.repeat(200))]);
  assert.equal(core.mergeLines(p, ['x', 'y']), 'long');
  assert.equal(p.lines.length, 2);
});

/* ---------- 合唱記號 ---------- */
const units = (p) => core.chorusUnits(p.lines).filter((u) => u.length > 1).map((u) => u.map((l) => l.character).join('')).sort();
const marks = (p) => p.lines.filter((l) => l.together).length;
const choir = (n = 3, mark = 'T') => {
  const p = project(['a', 'b', 'c', 'd'].slice(0, n).map((c) => ({ ...line(`${c}1`, 0, 1000, c, '一起來唱'), together: mark })));
  p.characters.push({ id: 'c', name: '丙', color: '#35e0ff' }, { id: 'd', name: '丁', color: '#b98cff' });
  return p;
};

test('合唱記號：記號、時間、文字都相同而且角色不同才是一組', () => {
  assert.deepEqual(units(choir()), ['abc']);
  for (const change of [{ start_ms: 1 }, { end_ms: 999 }, { text: '一起來唱 ' }, { together: 'U' }, { together: undefined }]) { const p = choir(); Object.assign(p.lines[1], change); assert.deepEqual(units(p), ['ac'], JSON.stringify(change)); }
  const p = choir(); p.lines[1].character = 'a'; assert.deepEqual(units(p), ['ac']);
  assert.deepEqual(units(choir(3, '')), []);
});
test('合唱記號：複製給角色和往下複製', () => {
  let p = choir(1, ''); core.copyToCharacters(p, ['a1'], ['b', 'c']); assert.deepEqual(units(p), ['abc']);
  p = choir(2); core.copyToCharacters(p, ['a1'], ['c']); assert.deepEqual([units(p), p.lines[2].together], [['abc'], 'T']); // 加入原本的那一組
  p = choir(1, ''); let ids = ['a1']; for (let i = 0; i < 3; i++) ids = core.copyDown(p, ids).ids; assert.deepEqual(units(p), ['abcd']);
  p = choir(2, ''); core.copyDown(p, ['a1']); assert.deepEqual(units(p), ['abc']); // 舊專案沒有記號的同一句也一起標
  p = choir(2, ''); assert.deepEqual(core.copyToCharacters(p, ['a1'], ['a', 'b']), []); assert.deepEqual(units(p), ['ab']);
  p = choir(2, ''); p.lines[1].start_ms = 20; core.copyToCharacters(p, ['a1'], ['b', 'c']); assert.deepEqual([units(p), p.lines[1].start_ms], [['ac'], 20]); // 時間差一點的不算同一組，也不會被改
  p = project([line('x', 0, 1000), line('y', 2000, 3000)]); core.copyToCharacters(p, ['x', 'y'], ['b']); assert.equal(new Set(p.lines.map((l) => l.together)).size, 2); // 兩句各自一組
});
test('合唱記號：同角色有重複的台詞時，複製給角色不會留下落單的記號', () => {
  const lone = (p) => core.chorusUnits(p.lines).filter((u) => u.length === 1 && u[0].together).map((u) => u[0].id);
  let p = project([line('x', 0, 1000, 'a', '唱'), line('y', 0, 1000, 'a', '唱'), line('z', 0, 1000, 'a', '唱')]); core.copyToCharacters(p, ['x', 'y', 'z'], ['a', 'b']); assert.deepEqual([units(p), lone(p), p.lines.length], [['ab'], [], 4]);
  p = choir(3); p.lines.push(line('dup', 0, 1000, 'a', '一起來唱')); core.copyToCharacters(p, ['dup'], ['d']); assert.deepEqual([units(p), lone(p)], [['abcd'], []]); // 只選重複的那句，也加入原本的一組
  p = choir(4); p.lines[2].together = p.lines[3].together = 'U'; p.lines[2].character = 'a'; core.copyToCharacters(p, ['c1'], ['b']); assert.deepEqual(lone(p), []); // 兩組併成一組後，剩下的不留記號
  let seed = 3; const rnd = (n) => (seed = seed * 16807 % 2147483647) % n;
  for (let n = 0; n < 500; n++) {
    p = choir(1, ''); p.lines = Array.from({ length: 2 + rnd(6) }, (_, i) => line(`l${i}`, 0, 1000, 'abcd'[rnd(4)], '唱'));
    for (let k = 0; k < 4; k++) { core.copyToCharacters(p, p.lines.filter(() => rnd(2)).map((l) => l.id), 'abcd'.split('').filter(() => rnd(2))); assert.deepEqual(lone(p), [], `${n}`); }
  }
});
test('合唱記號：切開整組後前後各一組，只切一句時拆開', () => {
  let p = choir(); const made = core.splitLines(p, ['a1', 'b1', 'c1'], 500);
  assert.deepEqual([units(p), made.length, new Set(p.lines.map((l) => l.together)).size], [['abc', 'abc'], 3, 2]);
  assert.deepEqual([core.mergeLines(p, p.lines.map((l) => l.id)).length, units(p), marks(p)], [3, ['abc'], 3]);
  p = choir(); core.splitLines(p, ['a1'], 500); assert.deepEqual([units(p), marks(p)], [['bc'], 2]);
  p = choir(2); core.splitLines(p, ['a1'], 500); assert.deepEqual([units(p), marks(p)], [[], 0]);
});
test('合唱記號：再製出新的一組，原本的不變；只再製一句就沒有記號', () => {
  let p = choir(); core.duplicateLines(p, ['a1', 'b1', 'c1'], 3000); assert.deepEqual([units(p), new Set(p.lines.map((l) => l.together)).size, p.lines[0].together], [['abc', 'abc'], 2, 'T']);
  p = choir(); core.duplicateLines(p, ['a1'], 3000); assert.deepEqual([units(p), marks(p)], [['abc'], 3]);
  p = choir(); core.duplicateLines(p, ['a1', 'b1'], 0); assert.deepEqual(units(p), ['ab', 'abc']); // 時間相同也不會混在一起
});
test('合唱記號：合併、換角色、刪除', () => {
  const two = () => { const p = choir(); p.lines.push(...['a', 'b', 'c'].map((c) => ({ ...line(`${c}2`, 1000, 2000, c, '好嗎'), together: 'U' }))); return p; };
  let p = two(); core.mergeLines(p, ['a1', 'a2', 'b1', 'b2']); assert.deepEqual([units(p), marks(p)], [['ab'], 2]);
  p = two(); for (const l of p.lines) if (l.together === 'T') delete l.together; core.mergeLines(p, p.lines.map((l) => l.id)); assert.deepEqual(units(p), ['abc']); // 只有後半句有記號
  p = choir(); core.moveLanes(p, ['a1', 'b1', 'c1'], 1); assert.deepEqual(units(p), ['bcd']);
  p = choir(); core.assignLines(p, ['a1'], 'd'); assert.deepEqual(units(p), ['dbc']);
  p = choir(); core.assignLines(p, ['a1'], 'b'); assert.deepEqual([units(p), marks(p)], [['bc'], 2]);
  p = choir(); core.assignLines(p, ['a1', 'b1', 'c1'], 'a'); assert.equal(marks(p), 0);
  p = choir(); core.removeLines(p, ['b1']); assert.deepEqual([units(p), marks(p)], [['ac'], 2]);
  core.removeLines(p, ['a1']); assert.equal('together' in p.lines[0], false);
});
test('合唱記號：一句一句調整時間時留著，調成一樣就恢復同一組；不相關的句子不動', () => {
  const p = choir(); p.lines.push({ ...line('lone', 5000, 6000), together: 'Z' });
  core.shiftLines(p, ['a1'], 100); assert.deepEqual([units(p), marks(p)], [['bc'], 4]);
  core.shiftLines(p, ['b1', 'c1'], 100); assert.deepEqual(units(p), ['abc']);
  core.removeLines(p, ['a1']); assert.equal(p.lines.find((l) => l.id === 'lone').together, 'Z');
});
test('合併後譯文會超過 500 字就不動', () => {
  const p = project([line('x', 0, 1000), line('y', 1000, 2000)]), before = structuredClone(p.lines);
  p.translations = { en: { x: { text: 'a'.repeat(300), src: 'x' }, y: { text: 'b'.repeat(200), src: 'y' } } };
  assert.equal(core.mergeLines(p, ['x', 'y']), 'long-translation'); assert.deepEqual(p.lines, before);
});

test('SRT 匯出再匯入，角色與時間不變', () => {
  const p = project([line('x', 1234, 2345, 'b', '你好'), line('y', 3000, 4000, 'a', '註：這句有冒號')]);
  const back = core.parseSrt(core.toSrt(p), p.characters);
  assert.deepEqual(back, [
    { start_ms: 1234, end_ms: 2345, character: 'b', text: '你好' },
    { start_ms: 3000, end_ms: 4000, character: 'a', text: '註：這句有冒號' },
  ]);
});

test('字幕轉台詞：略過聲音標記，不超出影片也不互相重疊', () => {
  const p = project();
  const made = core.linesFromCues(p, [
    { start_ms: 50, end_ms: 1000, text: 'A' }, { start_ms: 1040, end_ms: 2000, text: 'B' },
    { start_ms: 3000, end_ms: 4000, text: '(SINGING)' }, { start_ms: 9000, end_ms: 9950, text: 'C' },
  ], 'a');
  assert.deepEqual(made.map((l) => l.text), ['A', 'B', 'C']);
  assert.equal(made[0].start_ms, 0);
  assert.ok(made[0].end_ms <= made[1].start_ms);
  assert.equal(made[2].end_ms, 10000);
  assert.deepEqual(core.structureErrors({ ...p, lines: made }), []);
});

test('結構檢查擋下壞資料', () => {
  assert.deepEqual(core.structureErrors(project([line('x', 0, 100)])), []);
  assert.equal(core.structureErrors(project([line('x', 100, 100)])).length, 1);
  assert.equal(core.structureErrors(project([line('x', 0, 100, 'nobody')])).length, 1);
  assert.equal(core.structureErrors(project([line('x', 0, 100), line('x', 0, 100)])).length, 1);
  assert.ok(core.structureErrors(null).length);
  assert.deepEqual(core.structureErrors(project([line('x', 100, 100, 'nobody')])), [{ code: 'line-time', text: 'x' }, { code: 'line-character', text: 'x' }]);
});

test('內容檢查抓出同角色重疊，不同角色不算', () => {
  const has = (p) => core.check(p).some((c) => c.text.includes('重疊'));
  assert.equal(has(project([line('x', 0, 1000), line('y', 500, 1500)])), true);
  assert.equal(has(project([line('x', 0, 1000), line('y', 500, 1500, 'b')])), false);
});

const song = () => {
  const p = project([line('a1', 0, 1000, 'a', '來, "玩"'), line('b1', 10, 1010, 'b', '來, "玩"'), line('a2', 2000, 3000, 'a', '再見')]);
  p.language = 'ja'; p.subtitles = [{ start_ms: 0, end_ms: 1500, text: 'cue' }];
  core.textToTranslation(p, 'zh-TW');
  return p;
};

/* ---------- 翻譯 ---------- */
const translated = () => { const p = project([line('a1', 0, 1000, 'a', '一起唱'), line('b1', 10, 1010, 'b', '一起唱'), line('a2', 2000, 3000, 'a', '再見')]); p.language = 'zh-TW'; return p; };
const rowsOf = (p, code, keep) => core.translationRows(core.lineGroups(p), p.translations?.[code], keep).map((r) => r.map((l) => l.id).join('+'));

test('翻譯：填一列套用整組，記下當時的原文；空白就刪掉；最多 500 字', () => {
  const p = translated(); core.addLanguage(p, 'ja');
  core.setTranslation(p, 'ja', ['a1', 'b1'], '歌おう '); assert.deepEqual(p.translations.ja, { a1: { text: '歌おう ', src: '一起唱' }, b1: { text: '歌おう ', src: '一起唱' } });
  core.setTranslation(p, 'ja', ['a1', 'b1'], ' \n'); assert.deepEqual(p.translations, { ja: {} });
  core.setTranslation(p, 'ja', ['a2'], 'あ'.repeat(501)); assert.equal(p.translations.ja.a2.text.length, 500);
});
test('翻譯：原本就超過 500 字的不會被截掉，可以縮短，不能加長', () => {
  const p = translated(), set = (n, ids = ['a1', 'b1']) => { core.setTranslation(p, 'en', ids, 'x'.repeat(n)); return ids.map((id) => p.translations.en[id].text.length); };
  p.translations = { en: { a1: { text: 'x'.repeat(600), src: '一起唱' }, b1: { text: 'x'.repeat(600), src: '一起唱' } } };
  assert.deepEqual([set(599), set(620), set(510), set(511), set(500), set(501)], [[599, 599], [599, 599], [510, 510], [510, 510], [500, 500], [500, 500]]);
  p.translations.en.a1.text = 'x'.repeat(600); assert.deepEqual(set(599), [599, 599]); // 同一列的各句一起縮短，不會變成不一樣
  core.setTranslation(p, 'en', ['a1'], 'x'.repeat(600), 600); assert.equal(p.translations.en.a1.text.length, 600); // 復原
});
test('翻譯：語言的新增和移除', () => {
  const p = translated(), before = structuredClone(p);
  assert.equal(core.addLanguage(p, 'ja'), true); assert.equal(core.addLanguage(p, 'ja'), false); assert.equal(core.addLanguage(p, 'zh-TW'), false);
  core.addLanguage(p, 'en'); core.setTranslation(p, 'en', ['a1'], 'hi'); core.removeLanguage(p, 'ja'); assert.deepEqual(Object.keys(p.translations), ['en']);
  core.removeLanguage(p, 'en'); assert.deepEqual(p, before); // 和從來沒加過一樣
  assert.equal(Object.keys(core.LANGUAGES).length, 32); assert.equal(core.languageName('ja'), '日文'); assert.equal(core.languageName('xx'), 'xx');
});
test('翻譯：和原文相同的語言不算，包括其他寫法', () => {
  for (const [a, b] of [['zh', 'zh-CN'], ['zh-Hant', 'zh-TW'], ['EN_us', 'en'], ['es-419', 'es-MX'], ['jp', 'ja'], ['xx', 'xx']]) assert.ok(core.sameLanguage(a, b), `${a} ${b}`);
  for (const [a, b] of [['zh-TW', 'zh-CN'], ['pt', 'pt-BR'], ['es', 'es-MX'], ['xx', 'yy'], ['', 'en']]) assert.ok(!core.sameLanguage(a, b), `${a} ${b}`);
  const p = translated(); p.translations = { 'zh-hant': {}, 'zh-TW': {}, ja: {}, xx: {} }; assert.deepEqual(core.translationCodes(p), ['ja', 'xx']);
});
test('翻譯：狀態數到每一句；原文改過會標出來，保留後恢復', () => {
  const p = translated(); core.setTranslation(p, 'ja', ['a1', 'b1'], '歌おう');
  assert.deepEqual(core.translationStatus(p, 'ja'), { total: 3, done: 2, missing: ['a2'], changed: [], tooLong: [] });
  p.lines[0].text = p.lines[1].text = '大家一起唱'; assert.deepEqual(core.translationStatus(p, 'ja').changed, ['a1', 'b1']);
  core.keepTranslation(p, 'ja', ['a1', 'b1', 'a2']); assert.deepEqual(core.translationStatus(p, 'ja').changed, []); assert.equal(p.translations.ja.a1.text, '歌おう'); assert.equal(p.translations.ja.a2, undefined);
  p.translations.ja.a2 = { text: '  ', src: '再見' }; assert.deepEqual(core.translationStatus(p, 'ja').missing, ['a2']); // 只有空白不算翻好
  assert.deepEqual(core.translationStatus(p, 'en'), { total: 3, done: 0, missing: ['a1', 'b1', 'a2'], changed: [], tooLong: [] });
});
test('翻譯：同一組的譯文不同時分開列，正在輸入的那一列不合併', () => {
  const p = translated(); assert.deepEqual(rowsOf(p, 'ja'), ['a1+b1', 'a2']);
  core.setTranslation(p, 'ja', ['a1'], '歌おう'); assert.deepEqual(rowsOf(p, 'ja'), ['a1', 'b1', 'a2']);
  core.setTranslation(p, 'ja', ['b1'], '歌おう'); assert.deepEqual(rowsOf(p, 'ja'), ['a1+b1', 'a2']); assert.deepEqual(rowsOf(p, 'ja', new Set(['b1'])), ['a1', 'b1', 'a2']);
  p.translations.ja.b1.src = '舊的'; assert.deepEqual(rowsOf(p, 'ja'), ['a1', 'b1', 'a2']); assert.deepEqual(rowsOf(p, 'ja', new Set(['a1', 'b1'])), ['a1+b1', 'a2']);
});
test('翻譯過長：每秒超過 17 字，而且比原文 × 1.3 + 6 還長', () => {
  const long = (n, ms, src = '') => core.tooLongToSay('字'.repeat(n), { start_ms: 0, end_ms: ms, text: src });
  assert.deepEqual([long(17, 1000), long(18, 1000)], [false, true]);
  assert.deepEqual([long(19, 1000, '一二三四五六七八九十'), long(20, 1000, '一二三四五六七八九十')], [false, true]); // 10 × 1.3 + 6 = 19
  assert.deepEqual([long(6, 10), long(7, 10), long(5, 10)], [false, true, false]); // 不足 0.3 秒以 0.3 秒計
  assert.equal(core.tooLongToSay(`${'字'.repeat(17)}(${'笑'.repeat(20)})[${'哭'.repeat(20)}]`, { start_ms: 0, end_ms: 1000, text: '' }), false);
});

test('檢查：翻譯沒翻完、原文已變更、過長只是提醒；完全沒有翻譯時不顯示', () => {
  const found = (p) => core.check(p).filter((f) => f.translation).map((f) => [f.level, f.translation.code, f.translation.issue]);
  const p = translated(); assert.deepEqual(found(p), []); core.addLanguage(p, 'ja'); assert.deepEqual(found(p), []);
  core.setTranslation(p, 'ja', ['a1', 'b1'], '歌おう'); assert.deepEqual(found(p), [['warn', 'ja', 'missing']]); assert.match(core.check(p).at(-1).text, /日文翻譯還差 1 句/);
  core.setTranslation(p, 'ja', ['a2'], 'ばいばい'.repeat(8)); assert.deepEqual(found(p), [['warn', 'ja', 'tooLong']]);
  p.lines[2].text = '拜拜'; assert.deepEqual(found(p), [['warn', 'ja', 'changed'], ['warn', 'ja', 'tooLong']]);
  core.addLanguage(p, 'en'); assert.deepEqual(found(p).at(-1), ['warn', 'en', 'missing']);
  p.language = 'ja'; core.removeLanguage(p, 'en'); assert.deepEqual(found(p), []); // 變成原文的語言
});

test('CSV：占位的原文留空，合唱一列，欄名和遊戲相同', () => {
  const rows = core.parseCsv(core.toCsv(song(), { grouped: true }));
  assert.deepEqual(rows, [
    ['id', 'no', 'start', 'end', 'character', 'emotion', 'ja', 'zh-tw', '影片辨識參考'],
    ['a1', '1', '0:00.0', '0:01.0', '甲、乙', '', '', '來, "玩"', 'cue'],
    ['a2', '3', '0:02.0', '0:03.0', '甲', '', '', '再見', ''],
  ]);
  assert.equal(core.parseCsv(core.toCsv(song())).length, 4);
});

test('CSV：填一列套用整組，沒填的不動，譯文對應到新的原文', () => {
  const p = song();
  const csv = core.toCsv(p, { grouped: true }).replace('甲、乙,,,', '甲、乙,,あそぼう,');
  assert.deepEqual(core.applyCsv(p, csv), { original: 2, translated: { 'zh-TW': 3 }, unknown: 0 });
  assert.deepEqual(p.lines.map((l) => l.text), ['あそぼう', 'あそぼう', '再見']);
  assert.deepEqual(p.translations['zh-TW'].b1, { text: '來, "玩"', src: 'あそぼう' });
  assert.equal(core.applyCsv(p, core.toCsv(p)).original, 0);
});

test('CSV：合唱裡各自填不同內容時不互相覆蓋', () => {
  const p = song();
  core.applyCsv(p, 'id,ja\na1,ひとつ\nb1,ふたつ\nzzz,x');
  assert.deepEqual(p.lines.map((l) => l.text), ['ひとつ', 'ふたつ', '再見']);
  assert.ok(core.applyCsv(p, 'foo,bar\n1,2').error);
  assert.ok(core.applyCsv(p, 'id,備註\na1,2').error);
});

test('角色顏色：16 個都不同，分得開，上面的字看得清楚', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = (c) => { const [r, g, b] = c.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const all = core.CAST_COLORS.map(rgb), ink = light(rgb('#101113'));
  assert.equal(all.length, core.LIMITS.characters);
  for (const [i, a] of all.entries()) { assert.ok((light(a) + 0.05) / (ink + 0.05) > 4.5, core.CAST_COLORS[i]); for (const [j, b] of all.entries()) if (j < i) assert.ok(Math.hypot(...a.map((v, k) => v - b[k])) > 45, `${core.CAST_COLORS[i]} ${core.CAST_COLORS[j]}`); }
});
test('CSV：譯文超過 500 字時說明是哪一種語言、哪一句，什麼都不匯入', () => {
  const p = song(), before = structuredClone(p), csv = (n) => `id,ja,en\na1,あそぼう,ok\na2,,${'x'.repeat(n)}`;
  assert.match(core.applyCsv(p, csv(501)).error, /英文有 1 句譯文超過 500 字，第一句在 0:02\.000/); assert.deepEqual(p, before);
  assert.deepEqual(core.applyCsv(p, csv(500)).translated, { en: 3 });
  p.translations.en.a2.text = 'y'.repeat(600); assert.equal(core.applyCsv(p, core.toCsv(p)).error, undefined); // 原本就過長、這次沒改的不擋
});
test('自訂標籤', () => {
  assert.equal(core.cleanTag('#雲原神'), '雲原神');
  assert.equal(core.cleanTag('  Genshin Impact '), 'genshin-impact');
  assert.equal(core.cleanTag('a'), null);
  assert.equal(core.cleanTag('a!b'), null);
});

/* ---------- 快捷鍵 ---------- */
const press = (key, mods = '') => ({ key, ctrlKey: mods.includes('c'), metaKey: mods.includes('m'), altKey: mods.includes('a'), shiftKey: mods.includes('s') });

test('按鍵組合：字母、符號、Shift、CapsLock 的寫法一致', () => {
  const cases = [[press('n'), 'N'], [press('N'), 'N'], [press('d', 'cs'), 'Ctrl+Shift+D'], [press('D', 'cs'), 'Ctrl+Shift+D'], [press('s', 'm'), 'Ctrl+S'],
    [press('?', 's'), 'Shift+/'], [press('?'), 'Shift+/'], [press('<', 's'), 'Shift+,'], [press(',', 's'), 'Shift+,'], [press(','), ','],
    [press(' '), 'Space'], [press('ArrowLeft', 'a'), 'Alt+ArrowLeft'], [press('F5'), 'F5'], [press('Escape'), 'Escape']];
  for (const [e, want] of cases) assert.equal(keys.comboOf(e), want);
  for (const key of ['Control', 'Shift', 'Process', 'Dead', 'Tab', 'Unidentified']) assert.equal(keys.comboOf(press(key)), null, key);
  assert.equal(keys.labelOf('Ctrl+Shift+ArrowUp'), 'Ctrl+Shift+↑'); assert.equal(keys.labelOf('Shift+,'), 'Shift+,'); assert.equal(keys.labelOf('Space'), '空白鍵');
  for (const ok of ['N', 'Shift+,', 'Ctrl+=', 'F12', 'Ctrl+Alt+Shift+Delete']) assert.ok(keys.isCombo(ok), ok);
  for (const bad of ['Escape', 'n', '?', 'Ctrl+', '', 'Shift+Ctrl+N', 'Tab', 5, null]) assert.ok(!keys.isCombo(bad), String(bad));
});
test('打字時只有含 Ctrl 的組合或功能鍵能用', () => {
  for (const ok of ['Ctrl+S', 'Ctrl+Shift+D', 'F2', 'Shift+F2']) assert.ok(keys.worksWhileTyping(ok), ok);
  for (const no of ['F', 'S', 'Shift+,', 'Alt+ArrowLeft', 'Space', 'Delete']) assert.ok(!keys.worksWhileTyping(no), no);
});
test('按鍵分配：改過的優先，被拿走的預設按鍵讓出來', () => {
  const defaults = { a: ['A'], b: ['B', 'X'], c: ['C'] };
  assert.deepEqual(keys.resolve(defaults, {}), defaults);
  assert.deepEqual(keys.resolve(defaults, { c: ['B'], nope: ['A'] }), { a: ['A'], b: ['X'], c: ['B'] });
  assert.deepEqual(keys.resolve(defaults, { a: [], b: ['Q'], c: ['Q'] }), { a: [], b: ['Q'], c: [] });
  const isDefault = (k) => ['Ctrl+D', 'Ctrl+Shift+D'].includes(k);
  assert.deepEqual(keys.candidates('Shift+N', isDefault), ['Shift+N', 'N']);
  assert.deepEqual(keys.candidates('Ctrl+Shift+D', isDefault), ['Ctrl+Shift+D']); // 清除後不會變成 Ctrl+D
  assert.deepEqual(keys.candidates('Ctrl+Alt+Shift+D', isDefault), ['Ctrl+Alt+Shift+D', 'Ctrl+Shift+D']);
  assert.deepEqual(keys.candidates('Ctrl+Alt+D', isDefault), ['Ctrl+Alt+D', 'Ctrl+D']);
  assert.deepEqual(keys.candidates('Alt+Shift+ArrowLeft', isDefault), ['Alt+Shift+ArrowLeft', 'Alt+ArrowLeft']);
  assert.deepEqual(keys.candidates('Shift+1', isDefault), ['Shift+1']);
});

/* ---------- 變速不變調 ---------- */
const SR = 48000;
const tone = (hz, sec) => Float32Array.from({ length: SR * sec }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / SR));
const pitch = (x) => { let n = 0; for (let i = SR / 2; i < x.length - SR / 2; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n / (x.length / SR - 1); };

test('變速：長度照速度，音高和音量不變', () => {
  for (const rate of [0.5, 0.75]) for (const hz of [110, 220, 880]) {
    const [out] = stretch([tone(hz, 4)], SR, rate);
    assert.equal(out.length, Math.ceil(SR * 4 / rate));
    assert.ok(Math.abs(pitch(out) - hz) < hz * 0.01, `${rate}× ${hz} Hz → ${pitch(out)}`);
    for (let i = SR / 2; i < out.length - SR / 2; i += 960) { const top = Math.max(...out.subarray(i, i + 480)); assert.ok(top > 0.4 && top < 0.56, `${i}：${top}`); }
  }
});
test('變速：聲音的位置誤差不超過 15 毫秒，頭尾都在', () => {
  const clicks = new Float32Array(SR * 10); // 每秒一個短聲
  for (let s = 0; s < 10; s++) for (let i = 0; i < 480; i++) clicks[s * SR + 2400 + i] = Math.sin(i * 0.2) * Math.exp(-i / 80);
  for (const rate of [0.5, 0.75]) {
    const [out] = stretch([clicks], SR, rate);
    for (let s = 0; s < 10; s++) {
      const want = Math.round((s * SR + 2400) / rate); let at = 0, top = 0;
      for (let i = Math.max(0, want - 4800); i < want + 4800; i++) if (Math.abs(out[i] ?? 0) > top) { top = Math.abs(out[i]); at = i; }
      assert.ok(top > 0.4 && Math.abs(at - want) < SR * 0.015, `${rate}× 第 ${s} 秒：差 ${(at - want) / SR * 1000} 毫秒`);
    }
  }
});
test('變速：人聲和伴奏用同一組位移，長度不同也可以', () => {
  let seed = 1; const noise = (n) => Float32Array.from({ length: n }, () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 - 0.5; });
  const a = noise(SR * 2), b = noise(SR * 2 - 5000), sum = a.map((v, i) => v + (b[i] ?? 0));
  const [x, y, z] = stretch([a, b, sum], SR, 0.75); // 位移相同時，分開處理再相加會等於先相加再處理
  assert.equal(x.length, y.length);
  for (let i = 0; i < z.length; i += 7) assert.ok(Math.abs(x[i] + y[i] - z[i]) < 1e-5);
  assert.deepEqual(stretch([], SR, 0.5), []); assert.equal(stretch([new Float32Array(10)], SR, 0.5)[0].length, 20);
});

test('錄製按鍵：輸入法開著時用實體按鍵，沒開時和平常一樣', () => {
  const rec = (key, code, more = {}) => keys.recorded({ type: 'keydown', key, code, keyCode: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });
  assert.deepEqual([rec('n', 'KeyN'), rec('?', 'Slash', { shiftKey: true }), rec(' ', 'Space')], ['N', 'Shift+/', 'Space']);
  assert.equal(rec('a', 'KeyQ'), 'A'); // 沒開輸入法時照鍵盤配置，不看位置
  for (const [code, want] of [['KeyN', 'N'], ['Digit7', '7'], ['Numpad7', '7'], ['NumpadAdd', 'Shift+='], ['Slash', '/'], ['Backslash', '\\'], ['Space', 'Space'], ['Enter', 'Enter'], ['ArrowUp', 'ArrowUp'], ['F12', 'F12'], ['Escape', 'Escape'], ['ShiftRight', 'modifier'], ['', null], ['LaunchMail', null]]) assert.equal(rec('Process', code, { keyCode: 229 }), want, code);
  assert.equal(rec('Shift', 'ShiftLeft'), 'modifier'); assert.equal(rec('Tab', 'Tab'), 'Tab'); assert.equal(keys.isCombo(rec('Tab', 'Tab')), false); assert.equal(rec('Unidentified', ''), null);
});

/* ---------- 面板版面 ---------- */
const AREA = { x: 0, y: 0, w: 1500, h: 850 }, WIDE = lay.defaultTree(1500, 850, 900);
const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} ${b}`);

test('預設版面和原本的固定版面一樣大', () => {
  for (const [w, winH] of [[1500, 900], [1100, 900], [2560, 1400], [1440, 480]]) {
    const h = winH - 50, { rects: r, bars } = lay.arrange(lay.defaultTree(w, h, winH), { x: 0, y: 0, w, h });
    near(r.stage.w, Math.max(300, w * 0.36)); near(r.inspector.w, 280); near(r.timeline.h, Math.max(200, winH * 0.4)); assert.equal(r.timeline.w, w); assert.equal(bars.length, 3);
  }
  const { rects: r } = lay.arrange(lay.defaultTree(900, 650, 700), { x: 0, y: 0, w: 900, h: 650 });
  near(r.stage.w, 342); assert.equal(r.inspector.x, 0); near(r.stage.h, r.inspector.h); near(r.side.h, r.stage.h + r.inspector.h + lay.GAP);
});
test('面板不重疊、剛好鋪滿；最小尺寸不改掉記住的比例', () => {
  const sides = ['left', 'right', 'top', 'bottom', 'center'];
  const covers = ({ rects, bars }, area) => {
    const all = [...Object.values(rects), ...bars.map((b) => b.rect)];
    assert.equal(all.reduce((n, r) => n + r.w * r.h, 0), area.w * area.h);
    for (const [i, a] of all.entries()) { assert.ok(a.w >= 0 && a.h >= 0); for (const b of all.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y); }
  };
  let tree = WIDE, seed = 7; const random = (n) => (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 400; i++) {
    const next = lay.movePanel(tree, lay.PANELS[random(4)], lay.PANELS[random(4)], sides[random(5)]);
    assert.deepEqual(lay.parseLayout(JSON.parse(JSON.stringify({ tree: next, hidden: [] }))).tree, next); // 怎麼移都合法
    tree = lay.setRatio(next, ['', 'a', 'b'][random(3)], random(100) / 100);
    const hidden = new Set(lay.PANELS.filter(() => random(3) === 0)), keep = JSON.stringify(tree);
    for (const area of [AREA, { x: 0, y: 0, w: 730, h: 420 }]) if (hidden.size < 4) { const out = lay.arrange(tree, area, hidden); covers(out, area); assert.equal(Object.keys(out.rects).length, 4 - hidden.size); }
    assert.equal(JSON.stringify(tree), keep);
  }
});
test('移動面板：插到旁邊、對調、位置沒變就不動', () => {
  const left = lay.movePanel(WIDE, 'timeline', 'side', 'left'); assert.equal(left.dir, 'row'); assert.deepEqual(left.b.a, { dir: 'row', ratio: 0.5, a: 'timeline', b: 'side' });
  const swap = lay.movePanel(WIDE, 'stage', 'inspector', 'center'); assert.equal(swap.a.a, 'inspector'); assert.equal(swap.a.b.b, 'stage'); assert.equal(swap.ratio, WIDE.ratio);
  assert.equal(lay.movePanel(WIDE, 'side', 'inspector', 'left'), WIDE); assert.equal(lay.movePanel(WIDE, 'side', 'side', 'top'), WIDE); assert.notEqual(lay.movePanel(WIDE, 'side', 'inspector', 'right'), WIDE);
  const { rects } = lay.arrange(WIDE, AREA), r = rects.side, at = (fx, fy) => lay.dropAt(rects, r.x + r.w * fx, r.y + r.h * fy);
  for (const [fx, fy, side] of [[0.1, 0.5, 'left'], [0.9, 0.5, 'right'], [0.5, 0.1, 'top'], [0.5, 0.9, 'bottom'], [0.5, 0.5, 'center'], [0.3, 0.7, 'center']]) assert.deepEqual(at(fx, fy), { target: 'side', side });
  assert.equal(lay.dropAt(rects, -5, 10), null);
  assert.equal(lay.defaultRatio(WIDE.a, WIDE), WIDE.a.ratio); assert.equal(lay.defaultRatio(left, WIDE), 0.5);
});
test('拖到邊緣占滿那一側；任意版面都能只靠拖曳排回預設', () => {
  const shape = (t) => (typeof t === 'string' ? t : [t.dir, shape(t.a), shape(t.b)]), EDGES = ['left', 'right', 'top', 'bottom'], all = (t) => (typeof t === 'string' ? [t] : [...all(t.a), ...all(t.b)]);
  for (const [x, y, want] of [[5, 400, 'left'], [1490, 400, 'right'], [700, 23, 'top'], [700, 840, 'bottom'], [3, 10, 'left'], [10, 3, 'top'], [24, 400, null], [700, 825, null], [-1, 400, null], [700, 851, null]]) assert.equal(lay.edgeAt(AREA, x, y), want, `${x},${y}`);
  assert.equal(lay.moveToEdge(WIDE, 'timeline', 'bottom', WIDE), WIDE); assert.notEqual(lay.moveToEdge(WIDE, 'inspector', 'right', WIDE), WIDE); // 檢視欄右邊下方還有時間軸
  assert.equal(lay.moveToEdge(WIDE, 'inspector', 'right', WIDE, new Set(['timeline'])), WIDE); // 只看得到上排時已經占滿右側
  const MEDIUM = lay.defaultTree(900, 850, 900); let tree = WIDE, seed = 11; const random = (n) => (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 400; i++) {
    const id = lay.PANELS[random(4)], edge = EDGES[random(4)], hidden = new Set(lay.PANELS.filter((p) => p !== id && random(4) === 0)), next = lay.moveToEdge(tree, id, edge, WIDE, hidden);
    assert.deepEqual(all(next).sort(), [...lay.PANELS].sort()); assert.ok(lay.parseLayout({ tree: next, hidden: [] }).tree); // 藏起來的面板也還在
    const r = lay.arrange(next, AREA, hidden).rects[id], row = edge === 'left' || edge === 'right';
    assert.equal(row ? r.h : r.w, row ? AREA.h : AREA.w); assert.equal({ left: r.x, top: r.y, right: AREA.w - r.x - r.w, bottom: AREA.h - r.y - r.h }[edge], 0);
    assert.equal(lay.moveToEdge(next, id, edge, WIDE, hidden), next); // 再拖一次不變
    if (next !== tree && id === 'timeline' && !row && hidden.size === 0) near(r.h, 360);
    let back = lay.moveToEdge(next, 'timeline', 'bottom', WIDE), narrow = back;
    back = lay.movePanel(lay.movePanel(back, 'side', 'stage', 'right'), 'inspector', 'side', 'right'); assert.deepEqual(shape(back), shape(WIDE));
    narrow = lay.movePanel(lay.movePanel(narrow, 'side', 'stage', 'right'), 'inspector', 'stage', 'bottom'); assert.deepEqual(shape(narrow), shape(MEDIUM));
    tree = lay.movePanel(next, lay.PANELS[random(4)], lay.PANELS[random(4)], [...EDGES, 'center'][random(5)]);
  }
});
test('不合法的版面改用預設', () => {
  const none = { tree: null, hidden: [] }, good = JSON.parse(JSON.stringify(WIDE)), change = (fn) => { const t = structuredClone(good); fn(t); return { tree: t, hidden: [] }; };
  assert.deepEqual(lay.parseLayout({ tree: good, hidden: ['side'] }), { tree: good, hidden: ['side'] }); assert.deepEqual(lay.parseLayout({ tree: null, hidden: ['side'] }), { tree: null, hidden: ['side'] });
  for (const bad of [undefined, null, 3, 'x', [], {}, { tree: 'stage', hidden: [] }, { tree: good }, { tree: good, hidden: ['nope'] }, { tree: good, hidden: ['side', 'side'] }, { tree: null, hidden: [...lay.PANELS] },
    change((t) => { t.b = 'side'; }), change((t) => { t.b = 'other'; }), change((t) => { t.ratio = 0; }), change((t) => { t.ratio = 1.2; }), change((t) => { t.ratio = '0.5'; }), change((t) => { t.ratio = null; }), change((t) => { t.dir = 'x'; }), change((t) => { delete t.a; })]) assert.deepEqual(lay.parseLayout(bad), none);
});
