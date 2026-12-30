// 語言的畫面測試：npm run test:languages。設了 DNL_LANGUAGE 時用那種語言正式的譯文走過所有畫面；沒有設的時候，英文換成假語言（見 pseudo.mjs），走過所有畫面，找沒放進語言檔的文字和超出範圍的文字；
// 再檢查切換語言時不影響正在做的事。專案內容全部換成英文，畫面上的中文就一定是介面漏掉的。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SHOTS = path.join(ROOT, '.test/languages-shots', process.env.DNL_LANGUAGE ?? 'pseudo');
const REAL = process.env.DNL_LANGUAGE, json = async (code) => JSON.parse(await fs.readFile(path.join(ROOT, `src/i18n/${code}.json`), 'utf8'));
process.env.DNL_UI = path.join(ROOT, REAL ? 'dist-ui' : '.test/languages-ui'); process.env.DNL_PART ??= '9/10';
const { IDS, PORT, projectFile, startBackend } = await import('../dev/backend.mjs');
const URL_ = `http://127.0.0.1:${PORT}/`;
let browser, backend;
before(async () => {
  if (!REAL) {
    const built = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--config', path.join(ROOT, 'test/pseudo.vite.mjs')], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(built.status, 0, built.stdout + built.stderr);
  }
  await fs.rm(SHOTS, { recursive: true, force: true }); await fs.mkdir(SHOTS, { recursive: true });
  backend = await startBackend();
  let n = 0; const english = (v) => (typeof v === 'string' ? (/[^\x00-\x7f]/.test(v) ? `Text ${++n}` : v) : Array.isArray(v) ? v.map(english) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, english(x)])) : v);
  for (const id of Object.keys(IDS)) await fs.writeFile(projectFile(id), JSON.stringify(english(JSON.parse(await fs.readFile(projectFile(id), 'utf8')))));
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
});
after(async () => { await browser?.close(); backend?.removeAllListeners('exit'); backend?.kill(); });

async function start(locale, width = 1500, height = 900) {
  const page = await (await browser.newContext({ viewport: { width, height }, locale, acceptDownloads: true })).newPage();
  if (REAL) await page.addInitScript((words) => { window.__words = words; }, await json(REAL));
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const open = async (page, key = 'rich') => { await page.goto('about:blank'); await page.goto(`${URL_}#${IDS[key]}`); await page.locator('.blk').first().waitFor(); };

// 不該出現的字：假語言是所有中文；正式的語言是只有繁體中文語言檔才用到的字
const HAN = '[\\u3400-\\u9fff\\uff08\\uff09\\uff0c\\u3002\\u3001\\uff1a]';
async function foreignTo(code) {
  const own = new Set(Object.values(await json(code)).join(''));
  return `[${[...new Set(Object.values(await json('zh-TW')).join('').match(new RegExp(HAN, 'g')))].filter((c) => !own.has(c)).join('')}]`;
}

// 在頁面裡執行：回傳有中文的文字，以及被裁掉、超出容器或蓋到別的按鈕的文字
function inspect(foreign) {
  const han = new RegExp(foreign), left = new Set(), cut = new Set();
  const visible = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length;
  const name = (el) => `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.replaceAll(' ', '.')}` : ''}> ${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 50)}`;
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.matches('option[lang]')) continue; // 語言選單用那種語言自己的寫法
    for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (han.test(el.getAttribute(a) ?? '')) left.add(`${a}: ${el.getAttribute(a)}`);
    const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
    if (texts.some((n) => han.test(n.data))) left.add(name(el));
    if (!texts.length || (el.closest('#tl') && !el.closest('.hd')) || el.closest('#caption, #toasts, option, .cards .txt') || el.tagName === 'TEXTAREA') continue;
    // 文字實際佔的範圍，要在每一層會裁切的容器裡面。可以左右捲動的，或寫明用 … 省略的不算
    const range = document.createRange(); range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    for (let box = el; box && box !== document.documentElement; box = box.parentElement) {
      const s = getComputedStyle(box), b = box.getBoundingClientRect();
      if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') break;
      if (['auto', 'scroll'].includes(s.overflowX) && box.scrollWidth > box.clientWidth + 1) { cut.add(`左右要捲動：${name(box)}`); break; }
      if ((box.matches('button, label, h1, h2, dialog, .panel, .face') || s.overflowX !== 'visible') && (r.right > b.right + 1 || r.left < b.left - 1)) { cut.add(`超出 ${Math.round(Math.max(r.right - b.right, b.left - r.left))}px：${name(box)} ← ${name(el)}`); break; }
    }
    if (el.matches('.face') && r.height > el.clientHeight + 1) cut.add(`太高：${name(el)}`);
    const right = getComputedStyle(el).textOverflow === 'ellipsis' ? Math.min(r.right, el.getBoundingClientRect().right) : r.right; // 用 … 省略的只算看得到的部分
    if (right > innerWidth + 1) cut.add(`超出視窗：${name(el)}`);
  }
  // 下拉選單被切掉的文字量不到，改成用同樣的字型量選到的那一項
  for (const el of document.querySelectorAll('select')) {
    if (!visible(el) || !el.selectedOptions[0]) continue;
    const s = getComputedStyle(el), pen = (inspect.pen ??= document.createElement('canvas').getContext('2d')); pen.font = s.font;
    const text = el.selectedOptions[0].text, room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), need = pen.measureText(text).width;
    if (need > room + 1) cut.add(`選單放不下 ${Math.round(need - room)}px：${name(el).split('>')[0]}> ${text}`);
  }
  // 按鈕和欄位互相蓋到
  const area = (el) => { if (!el.matches('h1, h2, #save-state')) return el.getBoundingClientRect(); const text = document.createRange(); text.selectNodeContents(el); const b = el.getBoundingClientRect(), r = text.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom, right: getComputedStyle(el).overflowX === 'visible' ? r.right : Math.min(r.right, b.right) }; }; // 標題和存檔狀態只算看得到的文字，不算整列
  const items = [...document.querySelectorAll('button, input, select, h1, h2, #save-state')].filter((el) => visible(el) && !el.closest('#tl, #window-buttons') && (!document.querySelector('dialog[open]') || el.closest('dialog')));
  for (const [i, a] of items.entries()) for (const b of items.slice(i + 1)) {
    if (a.contains(b) || b.contains(a) || (a.parentElement !== b.parentElement && !(a.closest('.bar') && b.closest('.bar')))) continue;
    const p = area(a), q = area(b);
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) cut.add(`重疊：${name(a)} 和 ${name(b)}`);
  }
  return { left: [...left], cut: [...cut] };
}

/** 走過所有畫面，每到一個就呼叫 look(名稱) */
async function tour(page, look) {
  const dialog = page.locator('#dialog'), close = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('dialog').open); };
  const pick = (i) => page.locator(`.row >> nth=${i}`).locator('.num').click({ modifiers: i ? ['Control'] : [] });
  await page.goto(URL_); await page.locator('.card').first().waitFor(); await look('專案清單');
  await page.route('**/api/status', async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), found: false, gameRunning: true } })); await page.route('**/api/projects', (r) => r.fulfill({ json: [] }));
  await page.goto('about:blank'); await page.goto(URL_); await page.locator('.empty').waitFor(); await look('專案清單-空的'); await page.unroute('**/api/projects');
  await page.route('**/api/projects', (r) => r.fulfill({ status: 500, json: { error: 'server', detail: 5 } })); await page.goto('about:blank'); await page.goto(URL_); await page.locator('#shelf p').waitFor(); await look('專案清單-讀不到'); await page.unrouteAll({ behavior: 'wait' });
  await open(page);
  const tabs = page.locator('#tabs [role=tab]');
  for (const [i, name] of ['台詞', '翻譯', '角色', '資訊', '檢查'].entries()) { await tabs.nth(i).click(); await look(`分頁-${name}`); }
  await tabs.nth(0).click(); await pick(0); await look('檢視欄-一句'); await pick(1); await look('檢視欄-兩句');
  if (await page.locator('#layout').count()) { await page.locator('#layout').click(); await look('版面選單'); await page.keyboard.press('Escape'); }
  await page.locator('#settings').click(); for (const [i, name] of ['一般', '快捷鍵', '問題回報'].entries()) { await dialog.locator('[role=tab]').nth(i).click(); await page.waitForTimeout(60); await look(`設定-${name}`); }
  await dialog.locator('[role=tab]').nth(1).click(); await dialog.locator('.key').nth(0).click(); await page.waitForTimeout(50); await look('設定-錄製'); await page.keyboard.press('n'); await look('設定-按鍵重複'); await close();
  await page.locator('#backups').click(); await dialog.locator('h2').waitFor(); await look('備份'); await close();
  const button = (key) => page.locator('#pane, #inspector').getByRole('button', { name: words[key], exact: true });
  const words = await page.evaluate(() => window.__words);
  for (const [name, key] of [['取代文字', 'lines.replace'], ['匯出CSV', 'lines.exportCsv'], ['從字幕建立', 'lines.fromCues'], ['複製給角色', 'inspector.chorus']]) { await button(key).click(); await dialog.locator('h2').waitFor(); await look(name); await close(); }
  await tabs.nth(1).click(); await button('translations.remove').click(); await dialog.locator('h2').waitFor(); await look('移除語言'); await close();
  await tabs.nth(2).click(); await button('cast.remove').first().click(); await dialog.locator('h2').waitFor(); await look('刪除角色'); await close();
  await button('cast.grab').first().click(); await dialog.locator('h2').waitFor(); await look('頭像範圍'); await close();
  await tabs.nth(0).click(); await page.locator('.row input').first().fill('changed'); await look('有未存的修改');
  for (const [name, status, error] of [['遊戲執行中', 423, 'game-running'], ['別處改過', 409, 'changed'], ['沒存成功', 500, 'ENOSPC']]) {
    await page.route('**/api/projects/*', (r) => (r.request().method() === 'PUT' ? r.fulfill({ status, json: { error } }) : r.continue())); await page.locator('#save').click(); await dialog.locator('h2').waitFor(); await look(name); await close(); await page.unroute('**/api/projects/*');
  }
  await page.locator('#back').click(); await dialog.locator('h2').waitFor(); await look('離開前詢問'); await dialog.locator('.end button').nth(1).click(); await page.locator('.card').first().waitFor();
  await page.route('**/api/update{,/**}', (r) => r.fulfill({ json: r.request().url().endsWith('check') ? { supported: true, found: { version: '9.9.9', notes: 'notes' } } : { stage: 'downloading', received: 5, total: 10 } }));
  await page.goto('about:blank'); await page.goto(URL_); await dialog.locator('h2').waitFor(); await look('有新版'); await dialog.locator('.primary').click(); await dialog.locator('progress').waitFor(); await look('下載中');
  await page.unrouteAll({ behavior: 'wait' }); // 等還在處理的下載進度查詢做完，不然偶爾會出現「Route is already handled」
}

for (const [width, height] of [[1500, 900], [1000, 700], [860, 640], [768, 600], [725, 600], [640, 480]]) {
  for (const locale of REAL ? [REAL] : ['zh-TW', 'en-US']) test(`${REAL ?? (locale === 'en-US' ? '假語言' : '繁體中文')} ${width}×${height}：沒有漏掉的文字，也不超出範圍`, async () => {
    const page = await start(locale, width, height), found = [], foreign = REAL ? await foreignTo(REAL) : HAN;
    await tour(page, async (name) => {
      await page.waitForTimeout(80); if (locale !== 'zh-TW') await page.screenshot({ path: path.join(SHOTS, `${width}-${name}.png`) });
      const { left, cut } = await page.evaluate(inspect, foreign);
      if (locale !== 'zh-TW') found.push(...left.map((x) => `${name}｜沒放進語言檔：${x}`));
      found.push(...cut.map((x) => `${name}｜${x}`));
    });
    assert.equal(await page.evaluate(() => document.documentElement.lang), locale === 'en-US' ? 'en' : locale);
    await page.context().close(); assert.deepEqual([...new Set(found)], []); assert.deepEqual(page.errors, []);
  });
}

// 頂列：視窗從窄拉到寬，標題長短都試，按鈕要完整、不蓋到標題，也不能碰到視窗按鈕
for (const locale of REAL ? [REAL] : ['zh-TW', 'en-US']) test(`${REAL ?? (locale === 'en-US' ? '假語言' : '繁體中文')}：頂列在每種寬度都放得下`, async () => {
  const page = await start(locale), found = [];
  for (const title of ['Text', 'A very long project title that never fits next to all of the buttons in the title bar of this window']) {
    const file = projectFile('demo'), project = JSON.parse(await fs.readFile(file, 'utf8')); project.title = title; await fs.writeFile(file, JSON.stringify(project));
    await open(page, 'demo'); await page.locator('.row input').first().fill(`changed ${title.length}`);
    for (let width = 640; width <= 1500; width += width < 1200 ? 15 : 100) {
      await page.setViewportSize({ width, height: 700 });
      // 跨過 720 時，版面晚一兩格畫面才換成單欄。等換好再量，一直沒換好就算失敗
      await page.waitForFunction(() => document.getElementById('dock').classList.contains('free') !== matchMedia('(max-width: 720px)').matches); await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
      if ([730, 760, 865, 1000].includes(width)) await page.screenshot({ path: path.join(SHOTS, `頂列-${locale}-${width}-${title.length}.png`), clip: { x: 0, y: 0, width, height: 110 } });
      const { cut } = await page.evaluate(inspect, HAN), bar = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect(), edge = box('#window-buttons').left, h = document.getElementById('title');
        return [...document.querySelectorAll('.bar button, .bar h1, #save-state')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > edge).map((e) => `碰到視窗按鈕：${e.id}`)
          .concat([...document.querySelectorAll('.bar button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `按鈕被切：${e.id}`), h.scrollWidth > h.clientWidth + 1 && h.clientWidth < 80 ? [`標題只剩 ${h.clientWidth}px`] : []);
      });
      found.push(...[...cut, ...bar].map((x) => `${width}｜${title.length}｜${x}`));
    }
  }
  await page.evaluate(() => { window.__dnlDirty = null; }); await page.context().close(); assert.deepEqual(found, []);
});

// 真的用哪個字型，要問瀏覽器；樣式裡寫的不一定找得到
if (REAL) test(`${REAL}：文字用這種語言的字型`, async () => {
  const page = await start(REAL); await open(page); const cdp = await page.context().newCDPSession(page); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument'), used = new Set();
  for (const sel of ['#save', '#back', '#tabs [role=tab]', '#pane button', '#timeline button, .tl-bar button']) {
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: sel });
    for (const nodeId of nodeIds) for (const f of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts) used.add(f.familyName);
  }
  const want = { en: 'Segoe UI', ja: 'Noto Sans JP', ko: 'Malgun Gothic', 'zh-CN': 'Microsoft YaHei UI' }[REAL]; assert.ok(used.has(want) && used.size <= 2, `${want}：${[...used]}`); assert.ok(!used.has('Noto Sans TC'));
  await page.context().close();
});

// 使用者的內容用固定的字型：切換介面語言時，字型、寬度和畫出來的字都要一模一樣
if (REAL === 'en') test('台詞、譯文、角色名稱和標題的字型不跟著介面語言變', async () => {
  const WORDS = '直骨令今海 あのね 한국어 这个 Hello', file = projectFile('demo'), project = JSON.parse(await fs.readFile(file, 'utf8'));
  project.title = `標題${WORDS}`; project.characters[0].name = `直令${'角'}`; for (const l of project.lines) l.text = WORDS; project.lines[0].text = ''; await fs.writeFile(file, JSON.stringify(project));
  const page = await start('zh-TW'); await open(page, 'demo'); const cdp = await page.context().newCDPSession(page); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const first = page.locator('.row').nth(2); await first.locator('.num').click(); await page.evaluate(() => document.fonts.ready);
  const seen = {};
  for (const code of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    await page.locator('#settings').click(); await page.locator('#language').selectOption(code); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('dialog').open); await page.mouse.move(700, 895); await page.waitForFunction((c) => document.documentElement.lang === c, code); await page.waitForTimeout(100);
    // 在每個元素旁邊用它的字型和語言排一次，輸入框裡的字才量得到
    const at = await page.evaluate(() => [...document.querySelectorAll('.own')].filter((e) => e.checkVisibility()).map((e) => {
      const s = getComputedStyle(e), copy = document.createElement('span'), text = e.value ?? e.textContent; copy.lang = e.closest('[lang]').lang; copy.style.cssText = `position:absolute;white-space:pre;font:${s.font};word-break:${s.wordBreak}`; copy.textContent = e.tagName === 'SELECT' ? e.selectedOptions[0].text : text;
      document.body.append(copy); const width = copy.getBoundingClientRect().width; copy.remove(); return [e.tagName, e.id || e.className, copy.lang, s.font, s.wordBreak, copy.textContent, width].join('|');
    }).sort());
    const { root } = await cdp.send('DOM.getDocument'), fonts = [];
    for (const sel of ['#title', '.row .who', '.blk.own', '.lane .hd .own']) { const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); assert.ok(nodeId, sel); fonts.push([sel, (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((f) => `${f.familyName} ${f.glyphCount}`).sort()]); }
    // 台詞在畫面上的位置會跟著介面的高度差零點幾個像素，所以複製一份放到固定的位置再比
    await page.evaluate(() => { const box = document.createElement('div'); box.id = 'probe'; box.style.cssText = 'position:fixed;left:0;top:60px;width:400px;height:240px;z-index:99;background:#000;display:grid;align-content:start'; for (const s of ['.blk.own', '.row .who', '.row input', '#inspector textarea.own']) { const e = document.querySelectorAll(s)[s === '#inspector textarea.own' ? 0 : 1], c = document.createElement('div'), from = getComputedStyle(e); c.className = 'own'; c.lang = e.lang; c.style.font = from.font; c.textContent = e.value ?? e.textContent; box.append(c); } document.body.append(box); });
    const shot = await page.locator('#probe').screenshot({ path: path.join(SHOTS, `台詞字型-${code}.png`) }); await page.evaluate(() => document.getElementById('probe').remove());
    seen[code] = { at, fonts, shot: shot.toString('base64') };
    // 沒有文字時的提示是介面的一部分，用介面的字型
    const empty = await page.evaluate(() => { const e = document.querySelector('.blk:not(.own)'); return e && getComputedStyle(e).fontFamily === getComputedStyle(document.body).fontFamily; }); assert.equal(empty, true, code);
  }
  console.log(JSON.stringify(seen['zh-TW'].fonts)); assert.ok(seen['zh-TW'].at.length > 20);
  for (const code of ['en', 'ja', 'ko', 'zh-CN']) { assert.deepEqual(seen[code].at, seen['zh-TW'].at, code); assert.deepEqual(seen[code].fonts, seen['zh-TW'].fonts, code); assert.ok(seen[code].shot === seen['zh-TW'].shot, `${code}：畫出來的台詞不同`); }
  await page.context().close();
});

if (!REAL) test('切換語言馬上生效，不影響還沒存的修改、選取、播放、設定和開著的對話框', async () => {
  const page = await start('zh-TW'); await open(page, 'demo');
  const use = (code) => page.evaluate((c) => { window.__settings.language = c; }, code), text = (sel) => page.locator(sel).first().textContent();
  await page.locator('.row input').nth(1).fill('unsaved change'); await page.locator('.row .num').nth(0).click(); await page.locator('.row .num').nth(1).click({ modifiers: ['Control'] });
  await page.evaluate(() => { document.getElementById('pane').scrollTop = 40; }); await page.locator('#play').click(); await page.waitForTimeout(300);
  const now = () => page.evaluate(() => ({ dirty: window.__dnlDirty(), selected: [...document.querySelectorAll('.blk.on')].map((e) => e.dataset.id), text: document.querySelectorAll('.row input')[1].value, scroll: document.getElementById('pane').scrollTop, undo: document.getElementById('undo').disabled, video: document.getElementById('video').paused, settings: { ...window.__settings, language: '' } }));
  const was = await now(); assert.equal(was.dirty, true); assert.equal(was.selected.length, 2); assert.equal(was.video, false);
  const clock = await text('#clock');
  await use('en'); await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.match(await text('#save'), /^\[/); assert.match(await page.locator('#play').getAttribute('title'), /^\[|\[/); assert.deepEqual(await now(), was);
  await page.waitForTimeout(300); assert.ok(await text('#clock') > clock); // 還在播放
  assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /Segoe UI/);
  await use('ja'); assert.equal(await text('#save'), 'ほぞん'); assert.match(await text('#undo'), /^\[/); // 沒翻的顯示英文
  assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /^"Noto Sans JP"/);
  await use('zh-TW'); assert.equal(await text('#save'), '存檔'); assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /Noto Sans TC/);
  // 對話框裡已經顯示的說明也要跟著變
  await page.locator('#play').click(); await page.locator('#settings').click(); await page.locator('#dialog .tools button').first().click(); await page.waitForFunction(() => document.querySelector('#dialog [role=status]').textContent.includes('沒有自動更新'));
  await use('en'); await page.waitForFunction(() => document.querySelector('#dialog [role=status]').textContent.startsWith('[')); assert.match(await text('#dialog h2'), /^\[/);
  assert.deepEqual((await page.evaluate(inspect, HAN)).left, []);
  // 重新開啟後記得選擇；改回空的就跟著 Windows
  await page.evaluate(() => { window.__dnlDirty = null; }); const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dnl-settings')).language); assert.equal(saved, 'en');
  // 用設定裡的選單切換，焦點留在選單上
  const menu = page.locator('#language'); assert.deepEqual(await menu.locator('option').allTextContents().then((all) => all.slice(1)), ['繁體中文', await page.evaluate(() => window.__languages.en), '日本語']); assert.equal(await menu.inputValue(), 'en');
  await menu.focus(); await menu.selectOption('ja'); assert.equal(await page.evaluate(() => `${document.documentElement.lang} ${document.activeElement.id}`), 'ja language'); assert.equal(await text('#save'), 'ほぞん');
  await menu.selectOption(''); assert.deepEqual([await page.evaluate(() => document.documentElement.lang), await text('#language option'), await text('#save')], ['zh-TW', '跟著 Windows', '存檔']);
  // 繁體中文以外的語言說明是 AI 翻譯，按鈕直接到「問題回報」
  const hint = page.locator('#settings-page .beside'), general = page.locator('#settings-general'); assert.equal(await hint.count(), 0); await menu.selectOption('en'); assert.match(await hint.textContent(), /^\[/);
  await page.locator('#settings-page .small').click(); assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-support'); assert.equal(await page.locator('#settings-support').getAttribute('aria-selected'), 'true');
  await general.click(); await use(''); assert.equal(await hint.count(), 0);
  await use('xx'); assert.equal(await menu.inputValue(), ''); assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-TW'); await use(''); assert.deepEqual(page.errors, []);
  await page.context().close();
});

if (!REAL) test('更新說明跟著介面語言：沒有這種語言用英文，再沒有就用 notes，一律純文字', async () => {
  const page = await start('ja-JP'), found = { version: '9.9.9', notes: 'plain notes', notesByLanguage: { en: 'English <b id="evil">x</b>', ja: '日本語の説明' } };
  await page.route('**/api/update/**', (r) => r.fulfill({ json: { supported: true, found } }));
  const shown = async () => { await page.goto('about:blank'); await page.goto(URL_); await page.locator('#dialog .notes').waitFor(); return page.locator('#dialog .notes').textContent(); };
  assert.equal(await shown(), '日本語の説明'); delete found.notesByLanguage.ja; assert.equal(await shown(), 'English <b id="evil">x</b>'); assert.equal(await page.locator('#evil').count(), 0);
  found.notesByLanguage = {}; assert.equal(await shown(), 'plain notes'); delete found.notesByLanguage; assert.equal(await shown(), 'plain notes');
  assert.deepEqual(page.errors, []); await page.context().close();
});
