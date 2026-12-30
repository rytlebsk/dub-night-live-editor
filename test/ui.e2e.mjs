import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import nodeTest, { after, before, beforeEach, afterEach } from 'node:test';
import { chromium } from 'playwright-core';
import { BACKUPS, IDS, projectFile, reset } from '../dev/backend.mjs';

const URL_ = process.env.DNL_URL;
// run-ui.mjs 會同時開幾份，每份只跑輪到自己的測試
const [part, parts] = (process.env.DNL_PART ?? '0/1').split('/').map(Number);
let turn = 0;
const test = (name, fn) => { if (turn++ % parts === part) nodeTest(name, fn); };
let browser, page, errors;
before(async () => { browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }); });
after(() => browser.close());
beforeEach(async () => {
  await reset();
  page = await (await browser.newContext({ locale: 'zh-TW', viewport: { width: 1500, height: 900 }, acceptDownloads: true })).newPage();
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
});
afterEach(async () => { const seen = errors; await page.context().close(); assert.deepEqual(seen, []); });

/* ---------- 小工具 ---------- */
const open = async (key = 'demo') => { await page.goto(`${URL_}#${IDS[key]}`); await page.locator('.blk').first().waitFor(); };
const disk = async (key = 'demo') => JSON.parse(await fs.readFile(projectFile(key), 'utf8'));
const blk = (id) => page.locator(`.blk[data-id="${id}"]`);
const row = (id) => page.locator(`.row[data-id="${id}"]`);
const time = async (id) => (await blk(id).getAttribute('title')).split('\n').at(-1);
const laneOf = (id) => blk(id).evaluate((el) => el.closest('.lane').dataset.char);
const on = () => page.locator('.blk.on').evaluateAll((els) => els.map((e) => e.dataset.id).sort());
const count = () => page.locator('.blk').count();
const clock = async () => { await page.waitForTimeout(50); return page.locator('#clock').textContent(); }; // 時鐘跟著畫面更新
const secs = async () => { const [m, s] = (await clock()).split(':'); return m * 60 + Number(s); };
const key = (k) => page.keyboard.press(k);
const toast = (text) => page.locator('#toasts div', { hasText: text }).last().waitFor({ timeout: 3000 });
const dlg = (name) => page.locator('#dialog').getByRole('button', { name, exact: true });
const insp = page_ => page_.locator('#inspector');
const until = async (fn, want, ms = 3000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (typeof want === 'function' ? want(v) : v === want) return v; await page.waitForTimeout(30); } while (Date.now() < end); assert.fail(`等不到，最後是 ${JSON.stringify(v)}`); };
const seekTo = async (ms) => { // 點波形列
  const r = await page.locator('.lane.top canvas').boundingBox();
  const scale = await blk('l1').evaluate((el) => el.getBoundingClientRect().width / 1.8);
  await page.mouse.click(r.x + ms / 1000 * scale, r.y + 45);
};
const box = (id) => blk(id).boundingBox();
const drag = async (from, to, opts = {}) => {
  if (opts.key) await page.keyboard.down(opts.key);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
  await opts.during?.();
  await page.mouse.up();
  if (opts.key) await page.keyboard.up(opts.key);
};
const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
// 遊戲可能真的在執行，這時按「仍要存檔」
const save = async () => {
  await key('Control+s');
  const done = page.locator('#toasts div', { hasText: '已存檔' }).last(), force = dlg('仍要存檔');
  await done.or(force).first().waitFor();
  if (await force.isVisible()) await force.click();
  await done.waitFor();
  await page.waitForFunction(() => !window.__dnlDirty()); // 上一次的「已存檔」可能還在畫面上，要等這一次真的存完
};
const chooseFile = async (button, file, n = 0) => { const c = page.waitForEvent('filechooser'); await page.getByRole('button', { name: button, exact: true }).nth(n).click(); await (await c).setFiles(file); };
const downloaded = async (act) => { const d = page.waitForEvent('download'); await act(); const f = await d; return { name: f.suggestedFilename(), text: await fs.readFile(await f.path(), 'utf8') }; };
const tab = (name) => page.locator('#tabs').getByRole('tab', { name }).click();

/* ---------- 專案清單 ---------- */
test('專案清單：卡片、開啟、回清單', async () => {
  await page.goto(URL_);
  const card = page.locator('.card', { hasText: '測試專案' });
  await card.waitFor();
  assert.equal(await page.locator('.card').count(), 3);
  assert.match(await card.textContent(), /0:40，11 句編輯於/);
  assert.match(await page.locator('.card', { hasText: '各種狀況' }).textContent(), /已發布/);
  assert.equal(await card.locator('.dots i').count(), 3);
  await until(() => card.locator('span.pic').count(), 1); // 沒有縮圖
  await card.click();
  await blk('l1').waitFor();
  assert.equal(new URL(page.url()).hash, `#${IDS.demo}`);
  assert.equal(await page.title(), '測試專案');
  await page.locator('#back').click();
  await card.waitFor();
  assert.equal(await page.title(), 'Dub Night Live 專案編輯器');
});
test('打不開的專案：回清單並提示；壞掉的專案卡片停用', async () => {
  await fs.writeFile(projectFile('rich'), '{');
  await page.goto(`${URL_}#nope`);
  await toast('找不到這個專案');
  const bad = page.locator('.card', { hasText: '無法開啟：project.json 不是有效的 JSON' });
  await bad.waitFor();
  assert.ok(await bad.isDisabled());
});
test('伺服器出錯：顯示原因並可以再試', async () => {
  await page.route('**/api/projects', (r) => r.abort());
  await page.goto(URL_);
  await page.getByText('無法讀取專案').waitFor();
  await page.unroute('**/api/projects');
  await page.getByRole('button', { name: '再試一次' }).click();
  await page.locator('.card').first().waitFor();
});

/* ---------- 播放 ---------- */
test('播放：空白鍵、暫停、方向鍵、字幕、目前列、混音與速度', async () => {
  await open(); await page.waitForTimeout(600);
  await key(' '); await until(secs, (v) => v > 0.5);
  assert.equal(await page.locator('#play').textContent(), '暫停');
  const video = await page.locator('#video').evaluate((v) => ({ paused: v.paused, t: v.currentTime }));
  assert.equal(video.paused, false);
  await page.locator('#mix').selectOption('vocals'); await page.locator('#rate').selectOption('0.5');
  const a = await secs(); await page.waitForTimeout(1000); const b = await secs();
  assert.ok(b - a > 0.3 && b - a < 0.75, `半速：${b - a}`);
  assert.equal(await page.locator('#video').evaluate((v) => v.playbackRate), 0.5);
  await page.locator('#rate').evaluate((el) => el.blur());
  await key(' '); await until(() => page.locator('#play').textContent(), '播放');
  await seekTo(5500);
  assert.match(await page.locator('#caption').textContent(), /阿藍還有三分鐘/);
  assert.match(await row('l2').getAttribute('class'), /now/);
  const t = await secs(); await key('ArrowRight'); await until(async () => Math.round((await secs() - t) * 10), 1);
  await key('Shift+ArrowLeft'); await until(async () => Math.round((await secs() - t) * 10), -9);
  await seekTo(35000);
  assert.match(await page.locator('#caption').textContent(), /小桃、阿藍、檸檬一起唱！/);
});
test('播放選取的台詞與循環', async () => {
  await open(); await page.waitForTimeout(600);
  await row('l1').locator('.who').click(); await key('Enter');
  await until(secs, 3); // 停在結尾
  assert.equal(await page.locator('#play').textContent(), '播放');
  await page.locator('#loop').check(); await page.locator('#loop').evaluate((el) => el.blur());
  await key(' '); await until(secs, (v) => v > 2.7 && v < 3); await until(secs, (v) => v < 1.6);
  await key(' ');
});
// 記下每次播放的聲音：從第幾秒開始、多長、播放速率，以及實際的音高
const spy = () => page.addInitScript(() => {
  window.__starts = [];
  const { start } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (when, offset) {
    window.__starts.push({ offset, duration: this.buffer.duration, speed: this.playbackRate.value, channels: this.buffer.numberOfChannels });
    return start.call(this, when, offset);
  };
});
const starts = () => page.evaluate(() => window.__starts.splice(0));
test('變速：播放拉長後的聲音，選取範圍、循環、切換聲音的位置正確', async () => {
  await spy(); await open(); await page.waitForTimeout(600);
  await page.locator('#rate').selectOption('0.5'); await page.locator('#rate').evaluate((el) => el.blur());
  await row('l2').locator('.who').click(); await key('Enter');
  const [a, b] = await until(starts, (v) => v.length === 2); // 5.2 – 7.0 秒
  for (const s of [a, b]) { assert.ok(Math.abs(s.offset - 10.4) < 0.001, `${s.offset}`); assert.equal(s.speed, 1); assert.ok(Math.abs(s.duration - 80) < 0.3, `${s.duration}`); }
  await until(secs, (v) => v > 5.4 && v < 6); assert.equal(await page.locator('#video').evaluate((v) => v.playbackRate), 0.5);
  await page.locator('#mix').selectOption('backing'); const [m, ...more] = await until(starts, (v) => v.length > 0); assert.equal(more.length, 0);
  assert.ok(m.offset / 2 > 5.4 && m.offset / 2 < 7); await until(() => page.locator('#play').textContent(), '播放', 6000); assert.equal(await clock(), '0:07.000'); // 切換後仍停在選取範圍的結尾
  await page.locator('#mix').evaluate((el) => el.blur()); await page.locator('#loop').check(); await page.locator('#loop').evaluate((el) => el.blur()); await starts();
  await key('Enter'); await page.waitForTimeout(4200); const again = await starts(); assert.equal(again.length, 2); assert.ok(again.every((s) => Math.abs(s.offset - 10.4) < 0.001)); // 循環回到開頭
  await key(' '); await until(() => page.locator('#play').textContent(), '播放');
  await page.locator('#rate').selectOption('1'); await page.locator('#rate').evaluate((el) => el.blur()); await key('Enter'); const [n] = await until(starts, (v) => v.length > 0);
  assert.ok(Math.abs(n.offset - 5.2) < 0.001 && Math.abs(n.duration - 40) < 0.3, JSON.stringify(n)); await key(' '); // 1× 直接用原本的聲音
});
test('變速準備中：顯示狀態、可以編輯、再按取消、改速度、換專案', async () => {
  await page.addInitScript(() => { // 讓背景計算慢一點，才看得到準備中
    const { postMessage } = Worker.prototype; window.__jobs = 0;
    Worker.prototype.postMessage = function (...args) { window.__jobs++; setTimeout(() => { try { postMessage.apply(this, args); } catch { /* 已經取消 */ } }, 900); };
  });
  await spy(); await open(); await page.waitForTimeout(600); const label = () => page.locator('#play').textContent(), jobs = () => page.evaluate(() => window.__jobs);
  const speed = async (v) => { await page.locator('#rate').selectOption(v); await page.locator('#rate').evaluate((el) => el.blur()); };
  await speed('0.5'); await key(' '); await until(label, '準備中…'); await key(' '); await until(label, '播放'); await page.waitForTimeout(1300); assert.equal(await label(), '播放'); assert.equal((await starts()).length, 0);
  await key(' '); await until(label, '暫停'); assert.equal(await jobs(), 1); await key(' '); await starts(); // 剛才算好的直接用
  await speed('0.75'); await key(' '); await until(label, '準備中…'); await key('n'); await until(count, 12); await key('Escape'); await speed('0.5'); assert.equal(await label(), '準備中…');
  const [s] = await until(starts, (v) => v.length === 2, 4000); assert.ok(Math.abs(s.duration - 80) < 0.3, `${s.duration}`); await key(' ');
  await speed('0.75'); await key(' '); await until(label, '準備中…'); await speed('1'); await until(label, '暫停'); await starts(); await page.waitForTimeout(1200); assert.equal((await starts()).length, 0); await key(' ');
  await key('Control+s'); await page.waitForTimeout(300); if (await dlg('仍要存檔').isVisible()) await dlg('仍要存檔').click(); await until(() => page.locator('#save-state').textContent(), '已存檔');
  await speed('0.5'); await key(' '); await until(label, '準備中…'); await page.locator('#back').click(); await page.locator('.card', { hasText: '各種狀況' }).click(); await blk('l1').waitFor(); await page.waitForTimeout(1500);
  assert.equal(await label(), '播放'); assert.equal((await starts()).length, 0); assert.equal(await page.locator('#rate').inputValue(), '0.5');
});
test('聲音載入失敗時提示，仍可編輯', async () => {
  await page.route('**/vocals.ogg', (r) => r.fulfill({ status: 404, body: '' }));
  await open(); await toast('聲音載入失敗'); assert.equal(await count(), 11);
});

/* ---------- 快捷鍵 ---------- */
test('N 新增、文字輸入、Delete、復原重做', async () => {
  await open(); await seekTo(8000); await key('n');
  await until(count, 12);
  await page.keyboard.type('新的一句');
  assert.equal(await insp(page).locator('textarea').inputValue(), '新的一句');
  assert.match(await insp(page).textContent(), /4 \/ 300/);
  await key('Escape'); await key('Delete'); await toast('已刪除 1 句'); assert.equal(await count(), 11);
  await key('Control+z'); await until(count, 12);
  await key('Control+z'); await until(async () => (await blk('l1').count()) && (await page.locator('.blk', { hasText: '沒有文字' }).count()), 1);
  await key('Control+z'); await until(count, 11);
  assert.ok(await page.locator('#undo').isDisabled());
  await key('Control+y'); await key('Control+Shift+z'); await until(() => page.locator('.blk', { hasText: '新的一句' }).count(), 1);
  assert.match(await page.title(), /^● /);
});
test('S 切開、M 合併', async () => {
  await open(); await seekTo(2100); await key('Escape'); await key('s'); await until(count, 12);
  assert.equal((await on()).length, 1);
  assert.equal((await time('l1')).split(' ')[0], '0:01.200');
  await blk('l1').click({ modifiers: ['Control'] }); await key('m'); await until(count, 11);
  assert.equal(await time('l1'), '0:01.200 – 0:03.000');
  await key('m'); await toast('要選取同一個角色的兩句以上才能合併');
  await seekTo(4000); await key('s'); await toast('播放點不在台詞上');
});
test('[ ] 對齊播放點、Alt+方向鍵平移、數字鍵指定角色', async () => {
  await open(); await row('l1').locator('.who').click();
  await seekTo(1700); // 點波形列不會取消選取
  assert.deepEqual(await on(), ['l1']);
  const at = await clock(); await key('['); await until(async () => (await time('l1')).split(' – ')[0], at);
  await key('Shift+ArrowRight'); const end = await clock(); await key(']'); await until(async () => (await time('l1')).split(' – ')[1], end);
  const before = await time('l1'); await key('Alt+ArrowRight'); await key('Alt+ArrowRight'); await key('Alt+ArrowLeft');
  assert.notEqual(await time('l1'), before); await key('Control+z'); await until(() => time('l1'), before); // 連按併成一步
  await key('3'); await until(() => laneOf('l1'), 'c3');
  await key('Control+a'); assert.equal((await on()).length, 11);
  await key('Escape'); assert.equal((await on()).length, 0); await key('['); await toast('請先選取台詞');
});
test(', . 調整結尾、Shift+, . 調整開頭：單選多選、按住連續、一步復原', async () => {
  await open(); await key(','); await toast('請先選取台詞');
  await pick('l1', 'l2'); const [a, b] = [await span('l1'), await span('l2')], both = async () => [await span('l1'), await span('l2')];
  await key(','); await key(','); await key('.'); assert.deepEqual(await both(), [[a[0], a[1] - 10], [b[0], b[1] - 10]]);
  await key('Control+z'); assert.deepEqual(await both(), [a, b]); // 連按併成一步
  await page.keyboard.down('Shift'); for (let i = 0; i < 5; i++) await page.keyboard.down('>'); await page.keyboard.up('>'); await key('<'); await page.keyboard.up('Shift');
  assert.deepEqual(await both(), [[a[0] + 40, a[1]], [b[0] + 40, b[1]]]); await key('Control+z'); assert.deepEqual(await both(), [a, b]);
  await row('l1').locator('.who').click(); for (let i = 0; i < 200; i++) await key(','); assert.deepEqual(await both(), [[a[0], a[0] + 100], b]);
  await row('l1').locator('input').focus(); await page.keyboard.type(',.<>'); assert.deepEqual(await span('l1'), [a[0], a[0] + 100]); // 打字時不觸發
});
test('Ctrl+D 往下複製、Ctrl+Shift+D 再製、Ctrl+↑↓ 換角色', async () => {
  await open(); await row('l1').locator('.who').click();
  await key('Control+d'); await until(count, 12); await key('Control+d'); await until(count, 13);
  assert.equal((await on()).length, 3);
  await key('Control+d'); await toast('所有角色都已經有這句了');
  await key('Control+z'); await key('Control+z'); await until(count, 11);
  await row('l2').locator('.who').click();
  await key('Control+ArrowUp'); await until(() => laneOf('l2'), 'c1');
  await key('Control+ArrowUp'); await toast('已經在最上面的角色');
  await key('Control+ArrowDown'); await key('Control+ArrowDown'); await until(() => laneOf('l2'), 'c3');
  await key('Control+ArrowDown'); await toast('已經在最下面的角色');
  await key('Control+Shift+d'); await until(count, 12);
  assert.match(await blk((await on())[0]).getAttribute('title'), /還有三分鐘\n0:07\.000 – 0:08\.800/);
});
test('↑↓ 選台詞、? 說明、對話框開著時快捷鍵停用', async () => {
  await open(); await key('ArrowDown'); assert.deepEqual(await on(), ['l1']); await key('ArrowDown'); assert.deepEqual(await on(), ['l2']);
  assert.equal(await clock(), '0:05.200');
  await key('ArrowUp'); assert.deepEqual(await on(), ['l1']);
  await key('?'); await page.locator('#dialog dl.keys').waitFor(); assert.equal(await page.locator('#dialog .keys dt').count(), 39); assert.equal(await page.locator('#dialog').getByRole('tab', { selected: true }).textContent(), '快捷鍵');
  await key('Delete'); await key('Escape'); await until(() => page.locator('#dialog').evaluate((d) => d.open), false); assert.equal(await count(), 11);
});

// 自訂快捷鍵
const bind = (id) => page.locator(`#dialog dd[data-command="${id}"]`);
const keysShown = (id) => bind(id).locator('button.key:not(.none, .recording)').allTextContents();
const openSettings = async () => { await page.locator('#settings').click(); await page.locator('#dialog .settings').waitFor(); };
const openKeys = async () => { await openSettings(); await page.locator('#dialog').getByRole('tab', { name: '快捷鍵' }).click(); await page.locator('#dialog dl.keys').waitFor(); };
const autosave = async (set) => { await openSettings(); const el = page.locator('#autosave'); if (set !== undefined) await el.selectOption(set); const v = await el.inputValue(); await closeDialog(); return v; };
const closeDialog = async () => { await dlg('關閉').click(); await until(() => page.locator('#dialog').evaluate((d) => d.open), false); };
test('設定：每頁大小一樣、鍵盤換頁、立刻生效並記住；專案清單也能開', async () => {
  await page.goto(URL_); await page.locator('.card').first().waitFor(); assert.equal(await autosave('10'), '10'); assert.equal(await page.locator('.card').count(), 3);
  await open(); assert.equal(await page.locator('header #autosave, #help').count(), 0); assert.equal(await page.locator('#settings').getAttribute('title'), 'Ctrl+,');
  const tabs = page.locator('#dialog').getByRole('tab'), now = () => page.locator('#dialog [aria-selected=true]').textContent(), size = () => page.locator('#dialog').boundingBox();
  await row('l1').locator('input').focus(); await key('Control+,'); await page.locator('#autosave').waitFor(); assert.equal(await page.locator('#autosave').inputValue(), '10'); // 打字時也能開
  assert.equal(await now(), '一般'); const s = await size(); assert.ok(await tabs.first().evaluate((el) => el === document.activeElement));
  await key('ArrowRight'); assert.equal(await now(), '快捷鍵'); assert.ok(await tabs.nth(1).evaluate((el) => el === document.activeElement)); assert.deepEqual(await size(), s);
  await page.locator('#settings-page').evaluate((el) => { el.scrollTop = 9999; }); assert.ok(await page.locator('#settings-page').evaluate((el) => el.scrollTop > 200)); assert.equal(await page.locator('#dialog').evaluate((el) => el.scrollHeight <= el.clientHeight), true);
  for (const el of [tabs.first(), dlg('關閉'), page.locator('#dialog h2')]) { const r = await el.boundingBox(); assert.ok(r.y >= s.y && r.y + r.height <= s.y + s.height); }
  await key('Home'); assert.equal(await now(), '一般'); await key('ArrowLeft'); assert.equal(await now(), '問題回報'); assert.deepEqual(await size(), s); await key('Escape'); await until(() => page.locator('#dialog').evaluate((d) => d.open), false);
  await until(() => page.locator('#dialog [role=tab]').count(), 0); await key('Escape'); await key('?'); await until(now, '快捷鍵'); await closeDialog(); // 先離開輸入框
  await page.setViewportSize({ width: 700, height: 480 }); await openKeys(); const small = await size(); assert.ok(small.y >= 0 && small.y + small.height <= 480); assert.ok(await dlg('關閉').isVisible()); await closeDialog();
});
test('紀錄：只送指令名稱，錯誤不帶專案內容；匯出、清除', async () => {
  const sent = []; page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/log')) sent.push(r.postData()); });
  await fetch(`${URL_}api/log`, { method: 'DELETE', headers: { 'X-DNL-Editor': '1' } });
  await open('rich'); await row('l1').locator('input').fill('Secret line'); await key('Escape'); await key('Control+d'); await key('Control+z'); await key('Control+z'); await key('Control+y');
  await page.evaluate(() => { window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('cannot read Secret line of "abc"') })); void Promise.reject(new Error('慢慢來 failed')); });
  await until(() => errors.length, 1); errors.length = 0; // 上面故意丟的
  const support = async () => { await key('Control+,'); await page.locator('#dialog').getByRole('tab', { name: '問題回報' }).click(); }; await support(); await page.getByText('目前版本 0.0.0').waitFor();
  const file = await downloaded(() => dlg('匯出紀錄').click()); assert.equal(file.name, 'dub-night-live-editor.log'); await page.getByText('匯出了').waitFor();
  const events = file.text.trim().split('\n').map((l) => JSON.parse(l)), names = events.filter((e) => e.type === 'command').map((e) => `${e.name}×${e.times}`);
  assert.deepEqual(names, ['copyDown×1', 'undo×2', 'redo×1', 'settings×1']);
  const bad = events.filter((e) => e.type === 'error'); assert.deepEqual(bad.map((e) => [e.kind, Object.keys(e).join()]), [['TypeError', 'type,kind,at,times'], ['Error', 'type,kind,at,times']]);
  for (const text of [...sent, file.text]) assert.doesNotMatch(text, /Secret|慢慢來|各種狀況|小桃|rich0001/);
  await dlg('清除紀錄').click(); await page.getByText('紀錄清除了').waitFor(); await dlg('匯出紀錄').click(); await page.getByText('還沒有紀錄').waitFor();
});
test('紀錄：錯誤只留種類和程式位置，沒開專案、沒引號、大小寫不同或換行的英文都不會留下', async () => {
  await fetch(`${URL_}api/log`, { method: 'DELETE', headers: { 'X-DNL-Editor': '1' } }); await page.goto(URL_); await page.locator('.card').first().waitFor();
  const thrown = async () => { await page.evaluate(() => {
    const fail = (e) => window.dispatchEvent(new ErrorEvent('error', { error: e, message: 'Uncaught My Secret Show' })); const named = new Error('x'); named.name = 'My Secret Show';
    fail(new TypeError("Cannot read properties of undefined (reading 'Secret')")); fail(new Error('MY SECRET show failed')); fail(new Error('two\n    at secretShow (secret.txt:1:2)\n    at Secret Show (index.js:1:2)')); fail(named); fail(null); fail('My Secret Show'); fail(Object.assign(new Error('secret'), { code: 'Secret Show' }));
  }); await page.evaluate(() => window.__dnlDirty()); };
  await thrown(); await open('rich'); await row('l1').locator('input').fill('My Secret Show'); await key('Escape'); await thrown();
  const text = await until(async () => (await (await fetch(`${URL_}api/log`)).json()).text, (t) => [...t.matchAll(/"type":"error".*"times":(\d+)/g)].reduce((n, m) => n + Number(m[1]), 0) === 14); assert.doesNotMatch(text, /secret|show(?!Shelf)/i);
  const seen = text.trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.type === 'error'); assert.ok(seen.every((e) => ['TypeError', 'Error'].includes(e.kind)) && seen.some((e) => e.kind === 'TypeError'));
});
test('紀錄：程式自己的錯誤有檔名和行列', async () => {
  await fetch(`${URL_}api/log`, { method: 'DELETE', headers: { 'X-DNL-Editor': '1' } });
  await page.addInitScript(() => { AudioContext.prototype.decodeAudioData = () => { throw new RangeError('My Secret Show'); }; }); await open(); await toast('聲音載入失敗');
  const real = await until(async () => { await page.evaluate(() => window.__dnlDirty?.()).catch(() => {}); return (await (await fetch(`${URL_}api/log`)).json()).text; }, (t) => /"kind":"RangeError","at":"[\w.-]+\.js:\d+:\d+/.test(t)); assert.doesNotMatch(real, /secret/i);
});
test('紀錄：寫不進去時照常編輯和存檔', async () => {
  await page.route('**/api/log', (r) => r.abort()); await open(); await row('l1').locator('input').fill('照常'); await key('Escape'); await key('Control+d'); await page.evaluate(() => window.__dnlDirty()); await save(); assert.equal((await disk()).lines[0].text, '照常');
  await key('Control+,'); await page.locator('#dialog').getByRole('tab', { name: '問題回報' }).click(); await dlg('匯出紀錄').click(); await page.getByText('沒有成功').waitFor();
});
test('回報問題：網址只有版本和系統資訊', async () => {
  await open('rich'); await page.context().route('https://github.com/**', (r) => r.fulfill({ body: 'ok' })); await key('Control+,'); await page.locator('#dialog').getByRole('tab', { name: '問題回報' }).click(); await page.getByText('目前版本').waitFor();
  const go = async (name) => { const [popup] = await Promise.all([page.waitForEvent('popup'), dlg(name).click()]); await popup.waitForURL('https://github.com/**'); const url = new URL(popup.url()); await popup.close(); return [url.pathname, Object.fromEntries(url.searchParams)]; };
  assert.deepEqual(await go('回報問題'), ['/rytlebsk/dub-night-live-editor/issues/new', { template: 'bug.yml', version: '0.0.0', system: 'Windows 10.0.0，WebView2 1.0' }]); assert.deepEqual((await go('建議功能'))[1], { template: 'feature.yml' });
});
// 假的更新後端。calls 記下畫面要求了什麼
const updates = async (o = {}) => {
  const s = { found: { version: '1.4.1', notes: '修正問題\n<b id="evil">不是粗體</b>' }, stages: [{ stage: 'downloading', received: 5, total: 10 }, { stage: 'ready' }], calls: [], ...o };
  await page.route('**/api/update{,/**}', async (r) => {
    const what = new URL(r.request().url()).pathname.slice(11).replace('/', ''), body = r.request().postDataJSON?.();
    if (what) s.calls.push(what === 'check' ? (body.auto ? 'auto' : 'check') : what === 'start' ? `start ${body.version}` : what);
    if (what === 'check' && s.offline) return r.fulfill({ status: 502, json: { error: 'offline' } });
    await r.fulfill({ json: what === 'check' ? { supported: true, found: s.found } : what === '' ? (s.stages.length > 1 ? s.stages.shift() : s.stages[0]) : {} });
  });
  return s;
};
const shelf = async () => { await page.goto('about:blank'); await page.goto(URL_); await page.locator('.card').first().waitFor(); };
const hidden = async (loc) => { await page.waitForTimeout(400); assert.equal(await loc.count(), 0); };
const offered = (v = '1.4.1') => page.locator('#dialog h2', { hasText: `有新版 ${v}` });
test('更新：開啟後在背景檢查，說明只當純文字；稍後、略過這一版', async () => {
  const s = await updates(); await shelf(); await offered().waitFor(); assert.deepEqual(s.calls, ['auto']); assert.equal(await page.locator('#evil').count(), 0); assert.equal(await page.evaluate(() => document.activeElement.textContent), '稍後'); assert.match(await page.locator('.notes').textContent(), /<b id="evil">不是粗體<\/b>/);
  await dlg('稍後').click(); await until(() => s.calls.join(), 'auto,later'); await shelf(); await offered().waitFor(); await dlg('略過這一版').click(); await until(() => s.calls.join(), 'auto,later,auto,later');
  await shelf(); await until(() => s.calls.length, 5); await hidden(offered()); // 略過後不再提，手動檢查還是看得到
  await page.locator('#settings').click(); await dlg('現在檢查更新').click(); await dlg('查看新版').click(); await offered().waitFor(); await dlg('稍後').click();
  s.found = { version: '1.4.2', notes: '' }; await shelf(); await offered('1.4.2').waitFor();
});
test('關掉對話框後馬上開下一個，不會被前一個的關閉收掉', async () => {
  await page.goto(URL_); await page.locator('.card').first().waitFor(); await page.locator('#settings').click(); await dlg('關閉').waitFor();
  await page.evaluate(() => { [...document.querySelectorAll('#dialog button')].find((b) => b.textContent === '關閉').click(); document.getElementById('settings').click(); });
  await page.waitForTimeout(200); assert.ok(await page.locator('#autosave').isVisible()); await key('Escape'); await until(() => page.locator('#dialog').evaluate((d) => d.open), false); await page.locator('#settings').click(); await closeDialog();
});
/* ---------- 視窗按鈕 ---------- */
const winButton = (name) => page.locator('#window-buttons').getByRole('button', { name, exact: true });
const windowCalls = async (state = { maximized: false }) => {
  const calls = [];
  await page.route('**/api/window{,/**}', (r) => { const what = r.request().url().split('/api/window')[1].slice(1); if (what) calls.push(what); if (what === 'maximize') state.maximized = !state.maximized; return r.fulfill({ json: state }); });
  return calls;
};
const region = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).getPropertyValue('app-region') || getComputedStyle(el).getPropertyValue('-webkit-app-region'));
test('視窗按鈕：清單、編輯、讀取失敗、對話框開著時都按得到，貼齊右上角', async () => {
  const calls = await windowCalls(); const all = async () => { calls.length = 0; for (const n of ['最小化視窗', '最大化視窗', '還原視窗', '關閉視窗']) await winButton(n).click(); await until(() => calls.join(), 'minimize,maximize,maximize,close'); };
  const corner = async () => { const r = await winButton('關閉視窗').boundingBox(); assert.deepEqual([r.x + r.width, r.y], [page.viewportSize().width, 0]); };
  await page.goto(URL_); await page.locator('.card').first().waitFor(); await all(); await corner();
  await page.setViewportSize({ width: 640, height: 480 }); await corner(); assert.ok(await page.locator('#shelf').evaluate((el) => el.scrollHeight > el.clientHeight)); // 清單自己捲，不擠到按鈕
  await page.locator('#settings').click(); await all(); await corner(); assert.ok(await page.locator('#dialog').evaluate((d) => d.open)); await key('Escape'); await all();
  await page.setViewportSize({ width: 1500, height: 900 }); await open(); await all(); await corner();
  await key('Control+,'); await dlg('關閉').waitFor(); assert.ok(await page.evaluate(() => !document.activeElement.closest('#window-buttons'))); await all(); await corner(); await closeDialog(); await all();
  await page.route('**/api/projects', (r) => r.fulfill({ status: 500, json: { error: 'internal' } })); await page.goto('about:blank'); await page.goto(URL_); await page.getByText('無法讀取專案').waitFor(); await all();
  await page.unroute('**/api/projects'); let go; await page.route('**/api/projects', (r) => { go = () => r.continue(); }); await page.goto('about:blank'); await page.goto(URL_); await until(() => !!go, true); await all(); go(); await page.locator('.card').first().waitFor();
});
test('視窗按鈕：和存檔有距離，窄視窗不重疊；Tab 不會停在上面；失去焦點時變淡', async () => {
  await windowCalls(); await open();
  for (const width of [1500, 900, 721, 720, 640]) {
    await page.setViewportSize({ width, height: 700 }); await page.waitForTimeout(100); const w = await page.locator('#window-buttons').boundingBox();
    for (const r of await page.locator('.bar button, .bar .menu, .bar h1').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))) assert.ok(r <= w.x - 16, `${width} ${r} ${w.x}`);
  }
  await page.locator('#pane').first().waitFor(); assert.equal(await page.evaluate(() => { document.getElementById('dock').scrollTop = 300; return document.getElementById('dock').scrollTop > 0 && document.querySelector('.bar').getBoundingClientRect().top; }), 0); // 單欄時頂列不會捲走
  await page.setViewportSize({ width: 1500, height: 900 }); await key('Control+,'); for (let i = 0; i < 12; i++) { await key('Tab'); assert.ok(await page.evaluate(() => !document.activeElement.closest('#window-buttons'))); } await closeDialog();
  const color = () => winButton('關閉視窗').evaluate((el) => getComputedStyle(el).color); const was = await color(); await page.evaluate(() => dispatchEvent(new Event('blur'))); await until(async () => await color() !== was, true); await page.evaluate(() => dispatchEvent(new Event('focus'))); await until(color, was);
});
test('頂列：空白處和標題可以拖曳視窗，按鈕、選單和對話框不行；選單開著時點頂列會關掉', async () => {
  await windowCalls(); await open(); const drags = async (want) => { for (const [sel, v] of Object.entries(want)) assert.equal(await region(sel), v, sel); };
  await drags({ '.bar': 'drag', '#save': 'no-drag', '#undo': 'no-drag', '#window-buttons': 'no-drag' });
  for (const height of [900, 480]) { // 對話框開著時另有一條可以拖的，而且不會蓋到對話框
    await page.setViewportSize({ width: 1000, height }); await key('Control+,'); await drags({ '.drag-strip': 'drag' }); const s = await page.locator('.drag-strip').boundingBox(), d = await page.locator('#dialog').boundingBox(), w = await page.locator('#window-buttons').boundingBox();
    assert.ok(s.y + s.height <= d.y && s.x + s.width <= w.x && s.width > 800, JSON.stringify([s, d, w])); await closeDialog(); await until(() => page.locator('.drag-strip').count(), 0);
  }
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.locator('#layout').click(); await drags({ '.bar': 'no-drag' }); await page.locator('#title').click(); await hidden(page.locator('.menu-list')); await drags({ '.bar': 'drag' });
  await page.getByRole('button', { name: '← 專案' }).click(); await page.locator('.card').first().waitFor(); await drags({ '.bar': 'drag' });
});
test('更新：編輯到一半不跳出來，回到專案清單才問；關掉自動檢查就不連線', async () => {
  const s = await updates(); await open(); await until(() => s.calls.join(), 'auto'); await hidden(offered()); await page.getByRole('button', { name: '← 專案' }).click(); await offered().waitFor(); await dlg('稍後').click();
  await page.locator('#settings').click(); await page.getByLabel('自動檢查更新').uncheck(); await closeDialog(); s.calls.length = 0; await shelf(); await page.waitForTimeout(300); assert.deepEqual(s.calls, []);
});
test('更新：查不到時不打擾，手動檢查才說明；最新版；沒有自動更新的版本', async () => {
  const s = await updates({ offline: true }); await shelf(); await until(() => s.calls.join(), 'auto'); await hidden(page.locator('#dialog h2')); assert.equal(await page.locator('#toasts div').count(), 0);
  await page.locator('#settings').click(); await dlg('現在檢查更新').click(); await page.getByText('連不上 GitHub').waitFor(); assert.ok(await dlg('開啟下載頁').isVisible());
  s.offline = false; s.found = null; await dlg('現在檢查更新').click(); await page.getByText('已經是最新版').waitFor(); assert.equal(await dlg('開啟下載頁').count(), 0);
  await page.unroute('**/api/update{,/**}'); await dlg('現在檢查更新').click(); await page.getByText('這一版沒有自動更新').waitFor(); await page.context().route('https://github.com/**', (r) => r.fulfill({ body: 'ok' }));
  const [popup] = await Promise.all([page.waitForEvent('popup'), dlg('開啟下載頁').click()]); await popup.waitForURL('https://github.com/rytlebsk/dub-night-live-editor/releases/latest');
});
test('更新：按了才下載，好了就換版；取消和失敗都能繼續用', async () => {
  const s = await updates({ stages: [{ stage: 'downloading', received: 5, total: 10 }] }); await shelf(); await dlg('更新並重開').click(); await page.getByText('下載中，50%').waitFor(); await dlg('取消').click(); await until(() => s.calls.join(), 'auto,updateNow,start 1.4.1,cancel'.replace('updateNow,', ''));
  s.stages = [{ stage: 'failed', error: 'bad-signature' }]; await shelf(); await dlg('更新並重開').click(); await page.getByText('沒有通過驗證').waitFor(); await dlg('關閉').last().click(); await page.locator('.card').first().click(); await page.locator('.blk').first().waitFor(); assert.ok(!s.calls.includes('install'));
  s.stages = [{ stage: 'ready' }]; await shelf(); await dlg('更新並重開').click(); await page.getByText('正在換成新版').waitFor(); assert.equal(s.calls.at(-1), 'install'); assert.ok(await dlg('取消').isDisabled());
});
test('更新：有未存的修改先問，取消就不更新；存檔後才開始下載', async () => {
  const s = await updates({ found: null }); await open(); s.found = { version: '1.4.1', notes: '' }; await row('l1').locator('input').fill('更新前改的'); await key('Escape');
  const go = async () => { await key('Control+,'); await dlg('現在檢查更新').click(); await dlg('查看新版').click(); await dlg('更新並重開').click(); await page.getByText('要先存檔再更新嗎').waitFor(); };
  await go(); await dlg('取消').click(); await page.waitForTimeout(200); assert.ok(!s.calls.some((c) => c.startsWith('start'))); assert.notEqual((await disk()).lines[0].text, '更新前改的'); assert.equal(await row('l1').locator('input').inputValue(), '更新前改的');
  await go(); await dlg('存檔').last().click(); await page.getByText('正在換成新版').waitFor(); assert.equal((await disk()).lines[0].text, '更新前改的'); assert.equal(s.calls.at(-1), 'install');
});
test('更新：換版中按 Esc 關不掉，也改不到專案；沒換成就說明原因並繼續編輯', async () => {
  const s = await updates({ found: null }); await open(); s.found = { version: '1.4.1', notes: '' }; s.stages = [{ stage: 'ready' }];
  await key('Control+,'); await dlg('現在檢查更新').click(); await dlg('查看新版').click(); await dlg('更新並重開').click(); const busy = page.getByText('正在換成新版'); await busy.waitFor(); await until(() => s.calls.includes('install'), true);
  const text = await row('l1').locator('input').inputValue(); for (let i = 0; i < 4; i++) { await key('Escape'); await page.waitForTimeout(60); } assert.ok(await busy.isVisible());
  await page.evaluate(() => document.getElementById('dialog').close()); await page.waitForTimeout(100); assert.ok(await busy.isVisible()); // 不管怎麼關掉的，都會再打開
  const r = await blk('l2').boundingBox(); await page.mouse.dblclick(r.x + r.width + 30, r.y + 10); await drag(mid(r), { x: mid(r).x + 80, y: mid(r).y }); await row('l1').locator('input').evaluate((el) => el.focus()); await page.keyboard.type('偷改'); for (const k of ['n', 'Delete', 'Control+d', 'Control+z']) await key(k);
  assert.deepEqual([await count(), await row('l1').locator('input').inputValue(), await page.evaluate(() => window.__dnlDirty())], [11, text, false]);
  s.stages = [{ stage: 'failed', error: 'unsaved' }]; await page.getByText('更新前專案又有修改').waitFor(); await dlg('關閉').click(); await row('l1').locator('input').fill('照常編輯'); await key('Escape'); assert.equal(await page.evaluate(() => window.__dnlDirty()), true);
});
test('更新：關視窗前再確認時，只有使用者沒同意過的修改才算；按了不存檔的不算', async () => {
  const s = await updates({ found: null }); s.stages = [{ stage: 'ready' }]; await open(); s.found = { version: '1.4.1', notes: '' }; const changed = () => page.evaluate(() => window.__dnlChanged());
  await row('l1').locator('input').fill('不要存'); await key('Escape'); await key('Control+,'); await dlg('現在檢查更新').click(); await dlg('查看新版').click(); await dlg('更新並重開').click(); await dlg('不存檔').click(); await page.getByText('正在換成新版').waitFor();
  assert.deepEqual([await changed(), await page.evaluate(() => window.__dnlDirty())], [false, true]);
  await row('l1').locator('input').evaluate((el) => { el.value = '之後改的'; el.dispatchEvent(new Event('input', { bubbles: true })); }); assert.equal(await changed(), true);
});
test('更新：更新完的提示；新版開不起來換回後說明，之後不再自動提那一版', async () => {
  const about = (update) => page.route('**/api/about', (r) => r.fulfill({ json: { version: '1.4.0', windows: '10', webview2: '1', update } })); const s = await updates({ found: null });
  await about({ outcome: 'done', version: '' }); await shelf(); await page.getByText('已經更新到新版').waitFor(); await page.unroute('**/api/about');
  s.found = { version: '1.4.1', notes: '' }; await about({ outcome: 'failed', version: '1.4.1' }); await shelf(); await page.getByText('新版 1.4.1 沒有順利開啟').waitFor(); await dlg('關閉').click(); await until(() => s.calls.length, 2); await hidden(offered());
});
test('新增台詞後直接輸入文字：開和關 × 按 N、按鈕、點兩下', async () => {
  await open(); await page.waitForTimeout(600); const c2 = await page.locator('.lane[data-char="c2"]').boundingBox(), l2 = await box('l2');
  const ways = { N: () => key('n'), 按鈕: () => page.locator('#add').click(), 點兩下: async () => { await page.waitForTimeout(450); await page.mouse.dblclick(l2.x - 60, c2.y + 15); } };
  const typing = () => page.evaluate(() => document.activeElement === document.querySelector('#inspector textarea')), clean = async () => { await key('Escape'); await key('Escape'); while (await count() > 11) await key('Control+z'); };
  for (const [name, add] of Object.entries(ways)) { await showing('檢視欄', false); await page.locator('#layout').evaluate((el) => el.blur()); await add(); await until(count, 12); assert.ok(await until(typing, true), name); assert.ok('inspector' in await rects()); await clean(); }
  await openSettings(); assert.ok(await page.locator('#type-after-add').isChecked()); await page.getByText('新增台詞後直接輸入文字').click(); assert.ok(!await page.locator('#type-after-add').isChecked()); await closeDialog();
  await page.goto('about:blank'); await open(); await page.waitForTimeout(600); // 重開後沿用
  await showing('檢視欄', false); await page.locator('#layout').evaluate((el) => el.blur()); await tab('角色');
  for (const [name, add] of Object.entries(ways)) {
    await add(); await until(count, 12); const first = await on(); assert.equal(first.length, 1); assert.ok(!['l1', 'l2'].includes(first[0]));
    if (name !== '點兩下') { await add(); await until(count, 13); assert.notDeepEqual(await on(), first); }
    await page.waitForTimeout(60); assert.equal(await page.evaluate(() => document.activeElement === document.body), true, name); assert.ok(!('inspector' in await rects())); assert.equal(await page.locator('#tabs [aria-selected=true]').textContent(), '角色 3');
    const n = await count(); await key(' '); await until(() => page.locator('#play').textContent(), '暫停'); await key(' '); assert.equal(await count(), n); await clean();
  }
});
test('只有輸入框能反白：其他文字拖曳、點兩下、Ctrl+A 都選不到，圖片拖不走', async () => {
  const picked = () => page.evaluate(() => String(getSelection())), sweep = async (loc) => { const b = await loc.boundingBox(); assert.ok(b); await page.mouse.move(b.x + 1, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2 + 1, { steps: 4 }); await page.mouse.up(); assert.equal(await picked(), ''); };
  const never = async (loc) => { await sweep(loc); await loc.dblclick(); assert.equal(await picked(), ''); await loc.click({ clickCount: 3 }); assert.equal(await picked(), ''); };
  await page.goto(URL_); await page.locator('.card').first().waitFor(); await never(page.locator('#shelf h1')); await never(page.locator('#shelf .page > p').first()); await key('Control+a'); assert.equal(await picked(), '');
  await open(); await page.waitForTimeout(400); await blk('l1').click();
  for (const s of ['#title', '#save-state', '#clock', '#caption', '.row .who', '#inspector h2', '.dock-title', '.lane .hd']) { const loc = page.locator(s).first(); if ((await loc.boundingBox())?.height) await never(loc); }
  await blk('l1').click(); await key('Delete'); await sweep(page.locator('#toasts div').last()); await key('Control+z');
  await openSettings(); await never(page.locator('#dialog h2')); await never(page.locator('#autosave-note')); await closeDialog();
  // 輸入框裡照常
  const input = row('l1').locator('input'), range = (loc) => loc.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)), all = await input.inputValue();
  await input.click(); await key('Control+a'); assert.equal(await range(input), all); await key('End'); assert.equal(await range(input), ''); await input.dblclick(); assert.ok((await range(input)).length > 0); await key('End');
  const b = await input.boundingBox(); await drag({ x: b.x + 9, y: b.y + b.height / 2 }, { x: b.x + 120, y: b.y + b.height / 2 }); assert.equal(await range(input), all);
  const area = insp(page).locator('textarea'); await area.click(); await key('Control+a'); assert.equal(await range(area), all); await key('Escape'); await key('Control+a'); assert.equal((await on()).length, 11); assert.equal(await picked(), '');
  assert.equal(await page.evaluate(() => { const img = document.createElement('img'); document.body.append(img); const go = img.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true })); img.remove(); return go; }), false);
});
test('舊的自訂按鍵保留；已經用掉 Ctrl+, 的人，設定讓出來', async () => {
  await page.goto(URL_); await page.evaluate(() => localStorage.setItem('dnl-settings', JSON.stringify({ version: 1, keys: { add: ['Ctrl+,'], help: ['F1'] } }))); await page.goto('about:blank');
  await open(); assert.equal(await page.locator('#settings').getAttribute('title'), null); await key('Control+,'); await until(count, 12); await key('Escape'); await key('F1'); await page.locator('#dialog dl.keys').waitFor(); assert.deepEqual([await keysShown('add'), await keysShown('settings')], [['Ctrl+,'], []]);
});
test('自訂快捷鍵：修改、提示跟著變、重開後仍有效、恢復預設', async () => {
  await open(); assert.equal(await page.locator('#add').getAttribute('title'), 'N'); assert.equal(await page.locator('#redo').getAttribute('title'), 'Ctrl+Y、Ctrl+Shift+Z');
  await openKeys(); assert.deepEqual(await keysShown('help'), ['Shift+/']); assert.deepEqual(await keysShown('startEarlier'), ['Shift+,']);
  await bind('add').locator('.key').first().click(); await key('s'); // S 是切開
  await page.locator('#dialog .clash').getByText('目前是「在播放點切開台詞」').waitFor(); assert.deepEqual([await keysShown('add'), await keysShown('split')], [['N'], ['S']]);
  await page.locator('#dialog .clash').getByRole('button', { name: '取消' }).click(); assert.deepEqual([await keysShown('add'), await keysShown('split')], [['N'], ['S']]);
  await bind('add').locator('.key').first().click(); await key('Control+Alt+k'); assert.deepEqual(await keysShown('add'), ['Ctrl+Alt+K']);
  await closeDialog(); await key('n'); await page.waitForTimeout(80); assert.equal(await count(), 11); await key('Control+Alt+k'); await until(count, 12);
  assert.equal(await page.locator('#add').getAttribute('title'), 'Ctrl+Alt+K'); await key('Control+z'); await key('Escape'); await key('Control+z'); await until(count, 11);
  await page.goto('about:blank'); await open(); await key('Control+Alt+k'); await until(count, 12); await key('Escape'); await key('Control+z'); await until(count, 11);
  await openKeys(); await bind('split').getByRole('button', { name: '新增按鍵' }).click(); await key('n'); assert.deepEqual(await keysShown('split'), ['S', 'N']); // N 已經空出來
  await bind('add').getByRole('button', { name: '恢復預設' }).click(); await page.locator('#dialog .clash').getByRole('button', { name: '改給這個' }).click();
  assert.deepEqual([await keysShown('add'), await keysShown('split')], [['N'], ['S']]);
  await bind('duplicate').getByRole('button', { name: '清除' }).click(); assert.deepEqual(await keysShown('duplicate'), []);
  await closeDialog(); await row('l1').locator('.who').click(); await key('Control+Shift+d'); await page.waitForTimeout(80); assert.equal(await count(), 11); // 不會變成 Ctrl+D
  await openKeys(); await page.locator('#dialog').getByRole('button', { name: '全部恢復預設' }).click(); assert.deepEqual(await keysShown('duplicate'), ['Ctrl+Shift+D']);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('dnl-settings')).keys), {});
});
test('錄製快捷鍵：不觸發原本的指令，Esc 取消，Enter 和空白鍵可以指定', async () => {
  await open(); await row('l1').locator('.who').click(); await openKeys();
  const isOpen = () => page.locator('#dialog').evaluate((d) => d.open);
  await bind('merge').locator('.key').first().click(); await key('Escape'); assert.ok(await isOpen()); assert.deepEqual(await keysShown('merge'), ['M']);
  await bind('merge').locator('.key').first().click(); await key('Delete'); await page.locator('#dialog .clash').waitFor(); assert.equal(await count(), 11);
  await page.locator('#dialog .clash').getByRole('button', { name: '取消' }).click();
  await bind('merge').locator('.key').first().click(); await key('Shift'); await key('Tab'); await page.getByText('這個鍵不能指定').waitFor(); await key('Shift+Enter'); assert.deepEqual(await keysShown('merge'), ['Shift+Enter']);
  await bind('playSelection').locator('.key').first().click(); await key(' '); await page.locator('#dialog .clash').getByRole('button', { name: '改給這個' }).click(); assert.deepEqual([await keysShown('playSelection'), await keysShown('play')], [['空白鍵'], []]);
  await key('Escape'); await until(isOpen, false); assert.deepEqual(await on(), ['l1']);
});
test('錄製快捷鍵：即時顯示按住的鍵；點別處、切換視窗、換頁都取消；整欄能點', async () => {
  await open(); await openKeys(); const cell = (id) => bind(id).locator('.key').first(), rec = page.locator('#dialog .recording'), text = () => rec.textContent();
  await cell('merge').scrollIntoViewIfNeeded(); const dd = await bind('merge').boundingBox(), k = await cell('merge').boundingBox(); assert.ok(k.width > dd.width * 0.5); // 不是小按鈕
  await page.mouse.click(k.x + k.width - 4, k.y + 4); assert.equal(await text(), '請按下按鍵…'); assert.equal(await rec.count(), 1);
  await page.keyboard.down('Control'); assert.equal(await text(), 'Ctrl+…'); await page.keyboard.down('Shift'); assert.equal(await text(), 'Ctrl+Shift+…'); await page.keyboard.up('Control'); assert.equal(await text(), 'Shift+…'); await page.keyboard.up('Shift'); assert.equal(await text(), '請按下按鍵…');
  await page.keyboard.down('Alt'); await page.keyboard.down('Shift'); assert.equal(await text(), 'Alt+Shift+…'); await key('m'); await page.keyboard.up('Shift'); await page.keyboard.up('Alt'); assert.equal(await rec.count(), 0); assert.deepEqual(await keysShown('merge'), ['Alt+Shift+M']);
  for (const away of [() => page.locator('#dialog h2').click(), () => page.evaluate(() => window.dispatchEvent(new Event('blur'))), () => page.locator('#dialog').getByRole('tab', { name: '一般' }).click().then(() => page.locator('#dialog').getByRole('tab', { name: '快捷鍵' }).click()), () => cell('merge').click()]) {
    await cell('merge').click(); assert.equal(await rec.count(), 1); await away(); assert.equal(await rec.count(), 0); await key('q'); assert.deepEqual(await keysShown('merge'), ['Alt+Shift+M']);
  }
  await cell('merge').click(); await cell('split').click(); assert.equal(await rec.count(), 1); await key('q'); assert.deepEqual([await keysShown('merge'), await keysShown('split')], [['Alt+Shift+M'], ['Q']]); // 換一格錄製
  await bind('split').getByRole('button', { name: '新增按鍵' }).click(); assert.equal(await rec.count(), 1); await key('Escape'); assert.deepEqual(await keysShown('split'), ['Q']);
  await bind('split').getByRole('button', { name: '清除' }).click(); assert.equal(await cell('split').textContent(), '未設定'); await cell('split').click(); await key('w'); assert.deepEqual(await keysShown('split'), ['W']);
  // 最下面看得到的那一列衝突時，說明會捲進來
  await page.locator('#settings-page').evaluate((el) => { el.scrollTop = 0; const row = el.querySelector('[data-command="add"]').getBoundingClientRect(), r = el.getBoundingClientRect(); el.scrollTop = row.bottom - r.bottom + 2; });
  const low = await cell('add').boundingBox(); await page.mouse.click(low.x + 20, low.y + 10); await key('w'); const tip = page.locator('#dialog .clash'), view = await page.locator('#settings-page').boundingBox();
  const t = await tip.boundingBox(); assert.ok(t.y + t.height <= view.y + view.height + 1, `${t.y + t.height} ${view.y + view.height}`); await tip.getByRole('button', { name: '取消' }).click();
  await cell('split').focus(); await key('Enter'); assert.equal(await rec.count(), 1); await key('Enter'); await page.locator('#dialog .clash').getByRole('button', { name: '取消' }).click(); assert.deepEqual(await keysShown('split'), ['W']); // 只用鍵盤也能錄
});
test('錄製快捷鍵：取消後說明一起消失，恢復預設的說明留著', async () => {
  await open(); await openKeys(); const cell = (id) => bind(id).locator('.key').first(), tip = page.locator('#dialog .clash'), rec = page.locator('#dialog .recording');
  const cancels = { Esc: () => key('Escape'), 點別處: () => page.locator('#dialog h2').click(), 切換視窗: () => page.evaluate(() => window.dispatchEvent(new Event('blur'))), 再點一次: () => cell('play').click() };
  for (const [name, cancel] of Object.entries(cancels)) { await cell('play').click(); await key('Tab'); await tip.getByText('這個鍵不能指定').waitFor(); assert.equal(await rec.count(), 1); await cancel(); assert.equal(await rec.count(), 0, name); assert.equal(await tip.count(), 0, name); assert.deepEqual(await keysShown('play'), ['空白鍵']); }
  // 說明消失會讓下面的列往上移，點下面的欄位仍要一次就點到
  await cell('play').click(); await key('Tab'); await tip.waitFor(); const b = await cell('playSelection').boundingBox(); await page.mouse.move(b.x + 20, b.y + b.height - 3); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
  assert.equal(await tip.count(), 0); assert.equal(await bind('playSelection').locator('.recording').count(), 1); await key('Escape');
  await page.locator('#dialog').getByRole('button', { name: '全部恢復預設' }).click(); const all = page.locator('#dialog').getByText('全部恢復成預設的快捷鍵了'); await all.waitFor(); await page.locator('#dialog h2').click(); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); assert.equal(await all.count(), 1);
});
test('錄製快捷鍵：點捲軸取消時，說明也一起消失', async () => {
  const shown = await chromium.launch({ channel: 'msedge', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const p = await (await shown.newContext({ viewport: { width: 1200, height: 700 } })).newPage(); await p.goto(`${URL_}#${IDS.demo}`); await p.locator('.blk').first().waitFor();
    await p.keyboard.press('Shift+?'); await p.locator('#dialog [data-command=play] .key').click(); await p.keyboard.press('Tab'); await p.locator('#dialog .clash').waitFor();
    const r = await p.locator('#settings-page').evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.right - 4, y: b.bottom - 60, bar: el.offsetWidth - el.clientWidth }; }); assert.ok(r.bar > 5);
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up(); assert.deepEqual([await p.locator('#dialog .clash').count(), await p.locator('#dialog .recording').count()], [0, 0]);
  } finally { await shown.close(); }
});
test('錄製快捷鍵：中文輸入法開著時看實體按鍵，讀不到的會說明', async () => {
  await open(); await openKeys(); const press = (o) => page.evaluate((v) => { const { keyCode, ...init } = v, e = new KeyboardEvent(v.type ?? 'keydown', { bubbles: true, cancelable: true, ...init }); if (keyCode) Object.defineProperty(e, 'keyCode', { value: keyCode }); document.activeElement.dispatchEvent(e); }, o);
  const rec = page.locator('#dialog .recording'), start = () => bind('merge').locator('.key').first().click();
  for (const [o, want] of [[{ key: 'Process', code: 'KeyJ', keyCode: 229 }, 'J'], [{ key: 'j', code: 'KeyK', keyCode: 229, ctrlKey: true, shiftKey: true }, 'Ctrl+Shift+K'], [{ key: 'ㄓ', code: 'Digit5', altKey: true }, 'Alt+5'], [{ key: '，', code: 'Comma', altKey: true }, 'Alt+,'], [{ key: 'Process', code: 'F6' }, 'F6']]) { await start(); await press(o); assert.deepEqual(await keysShown('merge'), [want]); }
  await start(); await press({ key: 'Process', code: 'ShiftLeft', keyCode: 229 }); assert.equal(await rec.textContent(), 'Shift+…');
  await press({ key: 'Process', code: '', keyCode: 229 }); await page.locator('#dialog .clash', { hasText: '讀不到這個鍵' }).waitFor(); assert.equal(await rec.count(), 1);
  await press({ key: 'Process', code: 'Tab', keyCode: 229 }); await page.locator('#dialog .clash', { hasText: '這個鍵不能指定' }).waitFor(); await press({ key: 'Process', code: 'Escape', keyCode: 229 }); assert.equal(await rec.count(), 0); assert.ok(await page.locator('#dialog').evaluate((d) => d.open)); assert.deepEqual(await keysShown('merge'), ['F6']);
});
test('自訂快捷鍵：打字時單鍵不觸發，含 Ctrl 的才觸發；輸入法組字時不觸發', async () => {
  await open(); await openKeys(); await bind('save').getByRole('button', { name: '新增按鍵' }).click(); await key('q'); await bind('copyDown').locator('.key').first().click(); await key('F2'); await closeDialog();
  await row('l1').locator('input').fill(''); await page.keyboard.type('qQ,<?n'); assert.equal(await row('l1').locator('input').inputValue(), 'qQ,<?n'); assert.equal(await count(), 11);
  await key('F2'); await until(count, 12);
  await key('Escape'); await page.evaluate(() => { for (const o of [{ key: 'n', isComposing: true }, { key: 'Process', keyCode: 229 }, { key: 'n', keyCode: 229 }]) window.dispatchEvent(new KeyboardEvent('keydown', o)); }); assert.equal(await count(), 12);
});
test('設定壞掉或有不認得的值時，那一項用預設值', async () => {
  for (const raw of ['{', '5', '{"keys":5}', '{"autosave":2,"keys":{"add":["Escape"],"split":"K","merge":["K"],"nope":["N"],"undo":["n"]},"later":{"x":1}}']) {
    await page.goto(URL_); await page.evaluate((v) => localStorage.setItem('dnl-settings', v), raw); await page.goto('about:blank');
    await open(); await key('n'); await until(count, 12); assert.equal(await page.locator('#undo').getAttribute('title'), 'Ctrl+Z'); assert.equal(await autosave(), '3');
  }
  await key('Escape'); await openKeys(); assert.deepEqual(await keysShown('merge'), ['K']); await bind('merge').getByRole('button', { name: '恢復預設' }).click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('dnl-settings')).later), { x: 1 }); // 新版的項目原樣留著
});

/* ---------- 時間軸 ---------- */
test('拖曳：移動、吸附、換角色、Alt 不吸附、整組', async () => {
  await open();
  const b = await box('l1'), scale = b.width / 1.8;
  await drag(mid(b), { x: mid(b).x + 2.15 * scale, y: mid(b).y }, { during: async () => assert.ok(await page.locator('#snapline').isVisible()) });
  assert.equal(await time('l1'), '0:03.400 – 0:05.200'); // 結尾貼到 l2 開頭
  assert.ok(await page.locator('#snapline').isHidden());
  await key('Control+z'); await until(() => time('l1'), '0:01.200 – 0:03.000');
  await drag(mid(b), { x: mid(b).x + 2.15 * scale, y: mid(b).y }, { key: 'Alt' });
  assert.notEqual(await time('l1'), '0:03.400 – 0:05.200'); assert.notEqual(await time('l1'), '0:01.200 – 0:03.000');
  await key('Control+z');
  const l2 = await box('l2'); await drag(mid(b), { x: mid(b).x + 40, y: mid(l2).y }); assert.equal(await laneOf('l1'), 'c2');
  await key('Control+z'); await until(() => laneOf('l1'), 'c1');
  await row('l1').locator('.who').click(); await row('l2').locator('.who').click({ modifiers: ['Control'] });
  await drag(mid(b), { x: 5, y: mid(b).y }); // 撞到開頭一起停
  assert.equal(await time('l1'), '0:00.000 – 0:01.800'); assert.equal(await time('l2'), '0:04.000 – 0:05.800');
});
test('拖兩端改長度，最短 0.1 秒', async () => {
  await open(); const b = await box('l1'), y = mid(b).y;
  await drag({ x: b.x + b.width - 3, y }, { x: b.x + b.width + 17, y });
  assert.match(await time('l1'), /^0:01\.200 – 0:03\.[1-9]/);
  await drag({ x: b.x + 3, y }, { x: b.x + 400, y }); const [s, e] = (await time('l1')).split(' – ').map((t) => Number(t.slice(2)));
  assert.equal(Math.round((e - s) * 1000), 100);
});
const pick = async (...ids) => { for (const [i, id] of ids.entries()) await row(id).locator('.who').click(i ? { modifiers: ['Control'] } : {}); };
const span = async (id) => (await time(id)).split(' – ').map((t) => { const [m, s] = t.split(':'); return Math.round((m * 60 + Number(s)) * 1000); });
test('多選拖兩端：一起移動、整組停住、往回恢復、一步復原', async () => {
  await open(); await pick('l1', 'l2'); const ids = ['l1', 'l2', 'l3'], was = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await span(id)])));
  const b = await box('l1'), y = mid(b).y, right = b.x + b.width - 3, scale = b.width / 1.8;
  await page.keyboard.down('Alt'); await page.mouse.move(right, y); await page.mouse.down();
  await page.mouse.move(right - scale, y, { steps: 5 });
  for (const id of ['l1', 'l2']) { const [s, e] = await span(id); assert.equal(s, was[id][0]); assert.ok(Math.abs(e - was[id][1] + 1000) < 30, `${id} ${e}`); }
  await page.mouse.move(right - 9 * scale, y, { steps: 5 });
  const cut = Math.min(...['l1', 'l2'].map((id) => was[id][1] - was[id][0] - 100));
  for (const id of ['l1', 'l2']) assert.deepEqual(await span(id), [was[id][0], was[id][1] - cut]);
  await page.mouse.move(right, y, { steps: 5 }); for (const id of ids) assert.deepEqual(await span(id), was[id]);
  await page.mouse.move(right + 20, y, { steps: 3 }); await page.mouse.up(); await page.keyboard.up('Alt');
  assert.deepEqual(await on(), ['l1', 'l2']); assert.deepEqual(await span('l3'), was.l3);
  const grown = (await span('l1'))[1] - was.l1[1]; assert.ok(grown > 0); assert.equal((await span('l2'))[1] - was.l2[1], grown);
  await key('Control+z'); for (const id of ids) assert.deepEqual(await span(id), was[id]); assert.ok(await page.locator('#undo').isDisabled());
  const l3 = await box('l3'); await drag({ x: l3.x + 3, y: mid(l3).y }, { x: l3.x + 20, y: mid(l3).y }, { key: 'Alt' }); // 沒選取的只改自己
  assert.deepEqual([await span('l1'), await span('l2')], [was.l1, was.l2]); assert.ok((await span('l3'))[0] > was.l3[0]);
});
test('多選上下拖：保持相對位置，到邊界停住', async () => {
  await open(); await pick('l1', 'l2'); assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c1', 'c2']);
  const b = await box('l1'), at = mid(b), l2 = mid(await box('l2')), bottom = await page.locator('.lane[data-char="c3"]').boundingBox();
  await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + 6, l2.y, { steps: 4 });
  assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c2', 'c3']);
  await page.mouse.move(at.x + 6, bottom.y + bottom.height + 20, { steps: 4 }); assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c2', 'c3']);
  await page.mouse.move(at.x + 6, (await page.locator('.lane.top').boundingBox()).y + 5, { steps: 4 }); assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c1', 'c2']);
  await page.mouse.move(at.x + 6, l2.y, { steps: 4 }); await page.mouse.up(); assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c2', 'c3']);
  await key('Control+z'); assert.deepEqual([await laneOf('l1'), await laneOf('l2')], ['c1', 'c2']); assert.ok(await page.locator('#undo').isDisabled());
});
test('合唱記號：拖走一句換角色就拆開，復原後恢復；沒動過的專案存檔後台詞和翻譯不變', async () => {
  await open('rich'); const was = await disk('rich'); await tab('專案資訊'); await page.locator('#pane').getByLabel('標題').fill('只改標題'); await save();
  const now = await disk('rich'); assert.deepEqual([now.title, now.lines, now.translations], ['只改標題', was.lines, was.translations]);
  await open(); const marks = async () => { await save(); return (await disk()).lines.filter((l) => l.text === '等等我們！' && l.together).length; };
  await blk('l1').click(); await key('Control+d'); assert.equal(await marks(), 2);
  await page.locator('.lane[data-char=c2] .blk.on').click(); const from = mid(await page.locator('.lane[data-char=c2] .blk.on').boundingBox()), to = mid(await page.locator('.lane[data-char=c1]').boundingBox());
  await drag(from, { x: from.x + 60, y: to.y }); assert.equal(await marks(), 0);
  await key('Control+z'); assert.equal(await marks(), 2);
});
test('多選：[ ] 各自對齊並略過太短的，檢視欄調整開頭結尾', async () => {
  await open(); const [a, b] = [await span('l1'), await span('l2')];
  await pick('l1', 'l2'); await seekTo(6000); await key('['); await toast('略過 1 句');
  assert.deepEqual(await span('l1'), a); assert.ok(Math.abs((await span('l2'))[0] - 6000) < 60);
  await key('Control+z'); await key(']'); const ends = [(await span('l1'))[1], (await span('l2'))[1]]; assert.equal(ends[0], ends[1]); assert.ok(Math.abs(ends[0] - 6000) < 60);
  await key('Control+z'); const i = insp(page);
  await i.getByLabel('開頭毫秒數').fill('50'); await i.getByRole('button', { name: '開頭延後' }).click(); await i.getByRole('button', { name: '結尾提早' }).click();
  assert.deepEqual([await span('l1'), await span('l2')], [[a[0] + 50, a[1] - 100], [b[0] + 50, b[1] - 100]]);
  await i.getByLabel('結尾毫秒數').fill('99999'); await i.getByRole('button', { name: '結尾提早' }).click(); assert.equal((await span('l1'))[1] - (await span('l1'))[0], 100);
});
test('點擊和播放點：只有波形和 Alt+點會移動播放點', async () => {
  await open(); await page.waitForTimeout(600); const pickOnly = async (want, at) => { assert.deepEqual(await on(), want); assert.equal(await clock(), at); };
  await seekTo(8000); const at = await clock(); assert.notEqual(at, '0:00.000');
  await blk('l1').click(); await pickOnly(['l1'], at); await row('l2').locator('.who').click(); await pickOnly(['l2'], at); await row('l3').locator('input').click(); await pickOnly(['l3'], at);
  await blk('l1').click({ modifiers: ['Control'] }); await pickOnly(['l1', 'l3'], at); await row('l2').locator('.who').click({ modifiers: ['Control'] }); await pickOnly(['l1', 'l2', 'l3'], at);
  await blk('l2').click(); await pickOnly(['l2'], at); await row('l4').locator('.who').click({ modifiers: ['Shift'] }); await pickOnly(['l2', 'l3', 'l4'], at);
  const cue = await page.locator('.cue').first().boundingBox(); await page.mouse.click(mid(cue).x, mid(cue).y); await page.mouse.click(cue.x + 300, mid(cue).y); await pickOnly(['l2', 'l3', 'l4'], at); // 字幕列沒有作用
  const wave = await page.locator('.lane.top canvas').boundingBox(); await drag({ x: wave.x + 100, y: wave.y + 40 }, { x: wave.x + 300, y: wave.y + 40 }); assert.deepEqual(await on(), ['l2', 'l3', 'l4']); const moved = await clock(); assert.notEqual(moved, at);
  const l2 = await box('l2'), empty = { x: l2.x - 60, y: mid(l2).y }; await drag(empty, { x: empty.x - 40, y: empty.y }); await pickOnly([], moved); // 軌道空白處只取消選取
  await blk('l1').click(); await page.mouse.click(empty.x, (await page.locator('.lane[data-char="c3"]').boundingBox()).y + 100); await pickOnly([], moved);
  await blk('l2').click({ modifiers: ['Alt'] }); await pickOnly(['l2'], '0:05.200'); await row('l3').locator('.who').click({ modifiers: ['Alt'] }); await pickOnly(['l3'], '0:09.200'); await row('l1').locator('input').click({ modifiers: ['Alt'] }); await pickOnly(['l1'], '0:01.200');
  await pick('l1', 'l2'); await blk('l2').click({ modifiers: ['Alt'] }); await pickOnly(['l2'], '0:05.200'); // 多選時收成那一句
  await key('n'); await until(count, 12); await key('Escape'); await key('Control+z'); await until(count, 11); // 放開 Alt 後快捷鍵照常
  await row('l3').locator('input').click(); await key('ArrowDown'); await pickOnly(['l4'], '0:13.200'); await key('Enter'); await pickOnly(['l5'], '0:17.200'); await key('Escape'); await key('ArrowUp'); await pickOnly(['l4'], '0:13.200'); // 鍵盤照舊會跳
});
test('Alt 拖曳不算 Alt+點擊；播放中 Alt+點會跳、直接點不會', async () => {
  await open(); await page.waitForTimeout(600); const b = await box('l2');
  await drag(mid(b), { x: mid(b).x + 30, y: mid(b).y }, { key: 'Alt' }); assert.equal(await clock(), '0:00.000'); assert.notEqual(await time('l2'), '0:05.200 – 0:07.000'); await key('Control+z');
  await page.keyboard.down('Alt'); await page.mouse.move(mid(b).x, mid(b).y); await page.mouse.down(); await page.mouse.move(mid(b).x + 30, mid(b).y, { steps: 3 }); await page.mouse.move(mid(b).x, mid(b).y, { steps: 3 }); await page.mouse.up(); await page.keyboard.up('Alt');
  assert.equal(await clock(), '0:00.000'); assert.equal(await time('l2'), '0:05.200 – 0:07.000'); // 拖出去又拖回來也算拖曳
  await key(' '); await until(secs, (v) => v > 0.3); await blk('l4').click(); assert.ok(await secs() < 3); assert.deepEqual(await on(), ['l4']);
  await blk('l3').click({ modifiers: ['Alt'] }); await until(secs, (v) => v > 9.3 && v < 11); assert.equal(await page.locator('#play').textContent(), '暫停'); await row('l2').locator('.who').click({ modifiers: ['Alt'] }); await until(secs, (v) => v > 5.3 && v < 7); await key(' ');
});
test('點選、Ctrl 多選、Shift 範圍、點空白取消、點兩下新增', async () => {
  await open(); await blk('l1').click(); assert.deepEqual(await on(), ['l1']); assert.equal(await clock(), '0:00.000'); // 只選取
  await blk('l3').click({ modifiers: ['Shift'] }); assert.deepEqual(await on(), ['l1', 'l2', 'l3']);
  await blk('l2').click({ modifiers: ['Control'] }); assert.deepEqual(await on(), ['l1', 'l3']);
  const b = await box('l2'), x = b.x - 40, y = mid(b).y;
  await page.mouse.click(x, y); assert.equal((await on()).length, 0);
  await page.waitForTimeout(450); await page.mouse.dblclick(x, y); await until(count, 12);
  assert.equal(await laneOf((await on())[0]), 'c2');
  assert.ok(await insp(page).locator('textarea').evaluate((el) => el === document.activeElement));
});
test('縮放：滑桿、Ctrl+滾輪、顯示全長；波形有畫出來', async () => {
  await open(); await page.waitForTimeout(600); const w0 = (await box('l1')).width;
  const ink = await page.locator('.lane.top canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, c.height * 0.5, c.width, 10).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  assert.ok(ink > 1000, `波形像素 ${ink}`);
  const b = await box('l5'), x = mid(b).x; await page.mouse.move(x, b.y);
  await page.keyboard.down('Control'); for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200); await page.keyboard.up('Control');
  await until(async () => (await box('l1')).width, (w) => w > w0 * 3);
  await until(async () => mid(await box('l5')).x - x, (d) => Math.abs(d) < 10); // 以滑鼠為中心
  assert.ok(Number(await page.locator('#zoom').inputValue()) > 10);
  await page.locator('#fit').click(); await until(async () => Math.abs((await box('l1')).width - w0) < 0.5, true);
  await page.locator('#zoom').fill('100'); await until(async () => Math.round((await box('l1')).width), 720);
});

// 時間軸目前的樣子。t0 是左緣的時間（秒），由台詞位置換算；wave 是波形起點和名稱欄右緣的差
const timeline = () => page.evaluate(() => {
  const el = document.getElementById('tl'), l1 = document.querySelector('.blk[data-id="l1"]'), r = el.getBoundingClientRect(), b = l1.getBoundingClientRect();
  const head = document.querySelector('.lane.top .hd').getBoundingClientRect(), cv = document.querySelector('.lane.top canvas').getBoundingClientRect();
  const scale = b.width / 1.8, state = document.getElementById('save-state').textContent;
  return { outer: el.clientWidth, inner: document.getElementById('tl-in').offsetWidth, scale, zoom: Number(document.getElementById('zoom').value), left: el.scrollLeft, max: el.scrollWidth - el.clientWidth,
    t0: 1.2 - (b.left - head.right) / scale, wave: cv.left - head.right, waveWidth: cv.width - (r.left + el.clientWidth - head.right), state, undo: !document.getElementById('undo').disabled };
});
const resize = async (width, height = 900) => { await page.setViewportSize({ width, height }); await until(async () => (await timeline()).outer, (w) => Math.abs(w - width) < 20); await page.waitForTimeout(150); return timeline(); };
const untouched = (t) => {
  assert.equal(t.state, '已存檔'); assert.equal(t.undo, false);
  assert.ok(Math.abs(t.wave) < 1 && Math.abs(t.waveWidth) < 1, `波形 ${t.wave} ${t.waveWidth}`);
  assert.ok(Math.abs(t.t0 - t.left / t.scale) < 0.05, `台詞 ${t.t0}，捲動 ${t.left / t.scale}`);
  assert.ok(t.left <= t.max + 1);
};
test('改變視窗寬度：顯示全長時一直剛好占滿', async () => {
  await page.setViewportSize({ width: 1280, height: 900 }); await open(); await page.waitForTimeout(600);
  const saved = await disk();
  for (const width of [1280, 1920, 1280, 2560, 1000, 700, 1280]) {
    const t = await resize(width);
    assert.ok(Math.abs(t.inner - t.outer) <= 1, `${width}：外框 ${t.outer}，內容 ${t.inner}`);
    assert.equal(t.zoom, 0); assert.equal(t.left, 0); untouched(t);
  }
  assert.deepEqual(await disk(), saved);
});
test('改變視窗寬度：已放大時保持比例，太小才提高到占滿', async () => {
  await page.setViewportSize({ width: 1280, height: 900 }); await open(); await page.waitForTimeout(600);
  await page.locator('#zoom').fill('10'); await page.waitForTimeout(100);
  await page.locator('#tl').evaluate((el) => { el.scrollLeft = 200; }); await page.waitForTimeout(100);
  const a = await timeline(), wide = await resize(2560);
  assert.ok(a.inner > a.outer && a.left === 200);
  assert.ok(Math.abs(wide.inner - wide.outer) <= 1, `外框 ${wide.outer}，內容 ${wide.inner}`);
  assert.equal(wide.zoom, 0); assert.equal(wide.left, 0); untouched(wide);

  await resize(1280); await page.locator('#zoom').fill('70'); await page.waitForTimeout(100);
  await page.locator('#tl').evaluate((el) => { el.scrollLeft = 1500; }); await page.waitForTimeout(100);
  const b = await timeline();
  for (const width of [1920, 1000, 1280]) {
    const t = await resize(width);
    assert.ok(Math.abs(t.scale - b.scale) < 0.01, `比例 ${b.scale} → ${t.scale}`);
    assert.ok(Math.abs(t.t0 - b.t0) < 0.02, `左緣 ${b.t0} → ${t.t0}`);
    assert.ok(width > 1280 ? t.zoom < b.zoom : width < 1280 ? t.zoom > b.zoom : t.zoom === b.zoom, `滑桿 ${b.zoom} → ${t.zoom}`);
    untouched(t);
  }
});
test('時間軸暫時沒有寬度（縮到最小）時，恢復後維持原本的狀態', async () => {
  await page.setViewportSize({ width: 1280, height: 900 }); await open(); await page.waitForTimeout(600);
  const hide = async (width) => {
    await page.locator('.timeline').evaluate((el) => { el.style.display = 'none'; }); await page.waitForTimeout(100);
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(100);
    await page.locator('.timeline').evaluate((el) => { el.style.display = ''; }); await page.waitForTimeout(200);
    return timeline();
  };
  const full = await hide(1920);
  assert.ok(Math.abs(full.inner - full.outer) <= 1); assert.equal(full.zoom, 0); untouched(full);
  await page.locator('#zoom').fill('70'); await page.waitForTimeout(100);
  await page.locator('#tl').evaluate((el) => { el.scrollLeft = 1500; }); await page.waitForTimeout(100);
  const b = await timeline(), t = await hide(1920);
  assert.ok(Math.abs(t.scale - b.scale) < 0.01 && Math.abs(t.t0 - b.t0) < 0.02 && t.zoom === b.zoom, JSON.stringify([b, t])); untouched(t);
});
test('很短的片段：寬視窗裡的時間軸仍占滿，縮放滑桿不會讓它變窄', async () => {
  const p = await disk(); p.durationMs = 4000; p.lines = p.lines.filter((l) => l.end_ms <= 4000);
  await fs.writeFile(projectFile('demo'), JSON.stringify(p, null, 2));
  await page.setViewportSize({ width: 1280, height: 900 }); await open(); await page.waitForTimeout(600);
  await page.locator('#zoom').fill('100'); await resize(2560); await page.locator('#zoom').fill('50'); await page.waitForTimeout(100);
  const t = await timeline(); assert.ok(Math.abs(t.inner - t.outer) <= 1, `外框 ${t.outer}，內容 ${t.inner}`); untouched(t);
  assert.equal(t.zoom, 0); await page.locator('#fit').click(); assert.equal((await timeline()).zoom, 0);
});
const under = (x) => page.evaluate((px) => { // 滑鼠下的時間（秒），由 l1 的位置換算
  const b = document.querySelector('.blk[data-id="l1"]').getBoundingClientRect(); return 1.2 + (px - b.left) / (b.width / 1.8);
}, x);
test('滾輪：波形和軌道上縮放、Shift 左右捲、名稱欄上下捲', async () => {
  await page.setViewportSize({ width: 1500, height: 520 }); await open(); await page.waitForTimeout(600);
  const tl = page.locator('#tl'), view = await tl.boundingBox(), left = () => tl.evaluate((el) => el.scrollLeft), wide = async () => (await box('l1')).width;
  const wave = await page.locator('.lane.top canvas').boundingBox();
  for (const [x, y] of [[view.x + 900, wave.y + 30], [view.x + 700, mid(await box('l2')).y]]) {
    await page.mouse.move(x, y); const w = await wide(), at = await under(x);
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
    await until(wide, (v) => v > w * 2.5); assert.ok(Math.abs(await under(x) - at) < 0.05, `${at} → ${await under(x)}`);
    await page.mouse.wheel(0, 100); await until(async () => (await under(x)) - at, (d) => Math.abs(d) < 0.05);
  }
  const from = await left(), w = await wide();
  await page.keyboard.down('Shift'); await page.mouse.wheel(0, 100); await page.keyboard.up('Shift'); await until(left, (v) => Math.abs(v - from - 100) < 2);
  await page.mouse.wheel(-60, 0); await until(left, (v) => Math.abs(v - from - 40) < 2); assert.equal(await wide(), w);
  await page.mouse.move(view.x + 40, mid(await box('l2')).y); await page.mouse.wheel(0, 60); await until(() => tl.evaluate((el) => el.scrollTop), (v) => v > 0); assert.equal(await wide(), w);
  // 以「行」計算的滾輪和像素的一格差不多
  const by = (deltaY, deltaMode) => tl.evaluate((el, o) => { const before = document.querySelector('.blk').offsetWidth; el.dispatchEvent(new WheelEvent('wheel', { ...o, clientX: 700, bubbles: true, cancelable: true })); return new Promise((r) => { setTimeout(() => r(document.querySelector('.blk').offsetWidth / before), 50); }); }, { deltaY, deltaMode });
  const px = await by(100, 0), line = await by(3, 1); assert.ok(px < 0.85 && Math.abs(px - line) < 0.03, `${px} ${line}`);
});
test('連續滾輪縮放：從顯示全長放到最大再縮回，滑鼠下的時間點不累積偏移', async () => {
  await open(); await page.waitForTimeout(600); const tl = page.locator('#tl'), view = await tl.boundingBox(), off = [];
  // 由內容總寬換算，台詞太窄會放大量測誤差。片段長 40 秒
  const look = (x) => page.evaluate((px) => { const el = document.getElementById('tl'), head = document.querySelector('.lane.top .hd').offsetWidth, pps = (document.getElementById('tl-in').getBoundingClientRect().width - head - 16) / 40; return { pps, t: (px - el.getBoundingClientRect().left + el.scrollLeft - head) / pps }; }, x);
  for (const x of [view.x + 611, view.x + 903]) {
    await page.locator('#fit').click(); await page.mouse.move(x, view.y + 40); const from = await look(x);
    for (const dy of [-30, 30]) for (let i = 0; i < (dy < 0 ? 60 : 15); i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(12); const { pps, t } = await look(x); off.push(Math.abs(t - from.t) * pps); }
    assert.ok((await look(x)).pps > from.pps * 2);
  }
  assert.ok(Math.max(...off) <= 1.2, `最多偏 ${Math.max(...off)}px`);
  // 捲動後以新的時間點為準
  await tl.evaluate((el) => { el.scrollLeft += 150; }); const x = view.x + 903, now = await look(x); await page.mouse.wheel(0, -30); await page.waitForTimeout(60); const next = await look(x); assert.ok(next.pps > now.pps && Math.abs(next.t - now.t) * next.pps <= 1.2);
});
test('刪除提示的按鍵跟著設定，沒有按鍵就不寫', async () => {
  const say = async (keys, want) => {
    await page.goto(URL_); await page.evaluate((k) => localStorage.setItem('dnl-settings', JSON.stringify({ version: 1, keys: k })), keys); await page.reload(); await open();
    await blk('l1').click(); await key('Delete'); await toast('已刪除 1 句'); assert.equal(await page.locator('#toasts div').last().textContent(), want); await page.goto('about:blank').catch(() => {});
  };
  await say({}, '已刪除 1 句，按 Ctrl+Z 復原'); await say({ undo: ['Alt+U'] }, '已刪除 1 句，按 Alt+U 復原'); await say({ undo: [] }, '已刪除 1 句');
});
test('拖曳台詞途中滾輪縮放、捲動：台詞留在游標下，放開後位置正確', async () => {
  await open(); await page.waitForTimeout(600); const b = await box('l1'), to = { x: mid(b).x + 300, y: mid(b).y };
  await page.keyboard.down('Alt'); await page.mouse.move(mid(b).x, mid(b).y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 });
  const center = async () => mid(await box('l1')).x;
  assert.ok(Math.abs(await center() - to.x) < 2);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await until(async () => (await box('l1')).width, (w) => w > b.width * 2.5); await until(async () => Math.abs(await center() - to.x) < 3, true);
  const zoomed = await time('l1');
  await page.locator('#tl').evaluate((el) => { el.scrollLeft += 200; }); await until(() => time('l1'), (t) => t !== zoomed); await until(async () => Math.abs(await center() - to.x) < 3, true);
  const last = await time('l1'); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(100);
  assert.equal(await time('l1'), last); assert.ok(Math.abs(await center() - to.x) < 3);
  await key('Control+z'); await until(() => time('l1'), '0:01.200 – 0:03.000'); assert.ok(await page.locator('#undo').isDisabled());
});
test('顯示縮放 100%、125%、150%、175%：顯示全長時不會出現橫捲軸', async () => {
  // 要用真的縮放參數和看得到的捲軸，模擬的 deviceScaleFactor 不會有小數寬度
  await Promise.all([1, 1.25, 1.5, 1.75].map(async (factor) => {
    const shown = await chromium.launch({ channel: 'msedge', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: [`--force-device-scale-factor=${factor}`] });
    try {
      const p = await (await shown.newContext({ viewport: null })).newPage();
      await p.goto(`${URL_}#${IDS.demo}`); await p.locator('.blk').first().waitFor();
      const cdp = await p.context().newCDPSession(p), { windowId } = await cdp.send('Browser.getWindowForTarget'), bad = [];
      for (const height of [900, 420]) for (let width = 1200; width < 1212; width++) { // 矮的視窗會有直捲軸
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width, height } });
        const look = () => p.locator('#tl').evaluate((el) => { el.scrollLeft = 99; const x = el.scrollLeft; el.scrollLeft = 0; return { w: outerWidth, h: outerHeight, x, bar: el.offsetHeight - el.clientHeight, gap: el.clientWidth - document.getElementById('tl-in').getBoundingClientRect().width }; });
        // 視窗到了新的大小，而且連續 4 次量到的都一樣才判斷；3 秒都穩定不下來也算失敗
        let r, same = 0; for (const end = Date.now() + 3000; same < 4 && Date.now() < end;) {
          await p.waitForTimeout(50); const now = await look(), there = Math.abs(now.w - width) <= 1 && Math.abs(now.h - height) <= 1;
          same = !there ? 0 : JSON.stringify(now) === JSON.stringify(r) ? same + 1 : 1; r = now;
        }
        if (same < 4 || r.x || r.bar || r.gap > 2) bad.push([factor, width, height, same, r]);
      }
      assert.deepEqual(bad, []);
    } finally { await shown.close(); }
  }));
});

/* ---------- 面板版面 ---------- */
const panel = (id) => page.locator(`.dock-panel[data-panel="${id}"]`);
const rects = () => page.locator('.dock-panel').evaluateAll((els) => Object.fromEntries(els.filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.panel, { x: r.x, y: r.y, width: r.width, height: r.height }]; })));
const layout = () => page.evaluate(() => JSON.parse(localStorage.getItem('dnl-settings') ?? '{}').layout ?? null);
const bar = (n) => page.locator('.dock-bar').nth(n); // 預設版面：0 時間軸上緣、1 影片右側、2 檢視欄左側
const at = (r, fx, fy) => ({ x: r.x + r.width * fx, y: r.y + r.height * fy });
const carry = async (id, target, fx, fy, opts) => drag(at(await panel(id).locator('.dock-title').boundingBox(), 0.3, 0.5), at((await rects())[target], fx, fy), opts);
const showing = async (name, yes) => { await page.locator('#layout').click(); await page.locator('.menu-list').getByLabel(name).setChecked(yes); await page.locator('#layout').click(); };
const fills = async () => { await page.waitForTimeout(150); const t = await timeline(); assert.ok(Math.abs(t.inner - t.outer) <= 1, `外框 ${t.outer}，內容 ${t.inner}`); assert.equal(t.zoom, 0); untouched(t); return t; };
const close = (a, b, d = 2) => assert.ok(Math.abs(a - b) <= d, `${a} ${b}`);

test('版面：預設和原本一樣，沒調整就不記；面板一直是同一個元素', async () => {
  await open(); let r = await rects(); close(r.stage.width, 540); close(r.inspector.width, 280); close(r.timeline.height, 360); close(r.timeline.width, 1500); assert.equal((await layout())?.tree ?? null, null);
  await page.setViewportSize({ width: 1000, height: 900 }); await until(async () => Math.round((await rects()).stage.width), 380); r = await rects(); assert.equal(r.inspector.x, 0); close(r.stage.height, r.inspector.height); await fills();
});
test('版面：播放中拖分隔線、移動面板，影片繼續播，焦點、文字、捲動、選取和復原都不變', async () => {
  await page.setViewportSize({ width: 1500, height: 620 }); await open(); await page.waitForTimeout(600);
  await page.evaluate(() => { window.kept = [...document.querySelectorAll('#video, #pane, #tl, #inspector, .dock-panel')]; window.paused = 0; document.getElementById('video').addEventListener('pause', () => window.paused++); });
  const input = row('l2').locator('input'); await key(' '); await until(secs, (v) => v > 0.3);
  await input.click(); await key('End'); await page.keyboard.type('嗎'); await key('ArrowLeft'); await key('ArrowLeft');
  await page.locator('#pane').evaluate((el) => { el.scrollTop = 40; }); await page.waitForTimeout(60);
  const look = () => page.evaluate(() => ({ same: window.kept.every((e) => e.isConnected), paused: window.paused, scroll: document.getElementById('pane').scrollTop, value: document.activeElement.value, caret: document.activeElement.selectionStart, sel: String(getSelection()), stop: document.getElementById('video').paused }));
  const first = await look(), saved = await time('l2'); assert.equal(first.value, '還有三分鐘嗎'); assert.equal(first.caret, 4); assert.equal(first.stop, false);
  const b = mid(await bar(1).boundingBox()), before = await rects(); let t = await secs();
  await drag(b, { x: b.x + 120, y: b.y }, { during: async () => { close((await rects()).stage.width, before.stage.width + 120); assert.equal(await layout().then((l) => l?.tree ?? null), null); } });
  assert.deepEqual(await look(), first); close((await rects()).stage.width, before.stage.width + 120);
  await carry('inspector', 'stage', 0.1, 0.5); assert.deepEqual(await look(), first); assert.equal((await rects()).inspector.x, 0);
  await carry('stage', 'timeline', 0.5, 0.5); assert.deepEqual(await look(), first); // 對調
  await until(secs, (v) => v > t + 0.5); assert.ok(await page.locator('#video').evaluate((v, s) => Math.abs(v.currentTime - s) < 0.5, await secs())); assert.equal(await page.locator('#play').textContent(), '暫停');
  assert.deepEqual(await on(), ['l2']); assert.equal(await time('l2'), saved); assert.equal(await count(), 11);
  await key('Escape'); await key(' '); await key('Control+z'); assert.equal(await input.inputValue(), '還有三分鐘'); assert.ok(await page.locator('#undo').isDisabled());
});
test('版面：時間軸放到側邊變窄仍占滿，能點、拖、縮放，重開後沿用', async () => {
  await open(); await page.waitForTimeout(600); await carry('timeline', 'side', 0.95, 0.5);
  let r = await rects(); assert.ok(r.timeline.width < 340 && r.timeline.x > r.side.x && r.timeline.height > 800, JSON.stringify(r.timeline)); await fills();
  const cut = await page.evaluate(() => [...document.querySelectorAll('.tl-bar > :not(.grow)')].filter((e) => { const a = e.getBoundingClientRect(), b = e.closest('.dock-panel').getBoundingClientRect(); return a.right > b.right + 1 || a.width < 20; }).length); assert.equal(cut, 0);
  assert.ok((await page.locator('.lane .hd').nth(2).boundingBox()).width >= 80);
  await seekTo(20000); assert.ok(Math.abs(await secs() - 20) < 0.3);
  const b = await box('l1'), was = await time('l1'); await drag(mid(b), { x: mid(b).x + 40, y: mid(await box('l2')).y }, { key: 'Alt' }); assert.equal(await laneOf('l1'), 'c2'); assert.notEqual(await time('l1'), was); await key('Control+z');
  await page.locator('#zoom').fill('60'); await page.locator('#tl').evaluate((el) => { el.scrollLeft = 900; }); await page.waitForTimeout(100); const z = await timeline();
  await page.locator('#zoom').evaluate((el) => el.blur()); await carry('timeline', 'stage', 0.5, 0.05); await page.waitForTimeout(150); const y = await timeline(); close(y.scale, z.scale, 0.01); close(y.t0, z.t0 + (y.wave - z.wave), 0.05); untouched(y);
  r = await rects(); await page.reload(); await blk('l1').waitFor(); await page.waitForTimeout(400); assert.deepEqual(await rects(), r); await fills();
  await page.setViewportSize({ width: 1900, height: 1000 }); await page.waitForTimeout(150); const keep = await layout(); await page.setViewportSize({ width: 760, height: 480 }); await fills(); assert.deepEqual(await layout(), keep);
  await page.setViewportSize({ width: 1500, height: 900 }); await until(async () => JSON.stringify(await rects()), JSON.stringify(r)); // 縮小再放大會恢復
});
test('版面：落點提示、Esc 取消、拖曳中快捷鍵和打字不作用、點標題沒有作用', async () => {
  await open(); await blk('l1').click(); await row('l1').locator('input').focus(); const before = await rects(), text = await row('l1').locator('input').inputValue();
  await carry('stage', 'inspector', 0.5, 0.5, { during: async () => { assert.equal(await page.locator('.dock-drop').textContent(), '和檢視欄對調'); await page.keyboard.type('nS'); await key('Delete'); await key('Escape'); assert.equal(await page.locator('.dock-drop').count(), 0); } });
  assert.deepEqual(await rects(), before); assert.deepEqual(await on(), ['l1']); assert.equal(await count(), 11); assert.equal(await row('l1').locator('input').inputValue(), text);
  await carry('stage', 'side', 0.5, 0.95, { during: async () => {
    assert.equal(await page.locator('.dock-drop').textContent(), '放到清單的下方'); const hint_ = await page.locator('.dock-drop').boundingBox(); await page.mouse.up(); const now = (await rects()).stage; for (const k of ['x', 'y', 'width', 'height']) close(now[k], hint_[k], 1); // 提示就是落下的位置
  } });
  await page.locator('#layout').click(); assert.ok(await page.locator('.menu-list button').evaluate((el) => el.getBoundingClientRect().right < el.parentElement.getBoundingClientRect().right)); await page.getByRole('button', { name: '恢復預設版面' }).click(); assert.deepEqual(await rects(), before); await page.locator('#layout').click();
  await panel('side').locator('.dock-title').click(); await carry('side', 'side', 0.5, 0.5); await carry('side', 'inspector', 0.02, 0.5); assert.equal((await layout()).tree, null); // 沒有改變位置
  const b = mid(await bar(0).boundingBox()); await drag(b, { x: b.x, y: b.y - 80 }, { during: async () => { close((await rects()).timeline.height, before.timeline.height + 80); await key('Escape'); } }); assert.deepEqual(await rects(), before); assert.equal((await layout()).tree, null);
});
test('版面：拖到視窗邊緣占滿那一側，提示就是落點；只靠拖曳能排回預設', async () => {
  await open(); await page.waitForTimeout(400); const before = await rects(), dock = await page.locator('#dock').boundingBox();
  const edge = async (id, fx, fy, text) => carryTo(id, { x: dock.x + (fx === 0 ? 8 : fx === 1 ? dock.width - 8 : dock.width * fx), y: dock.y + (fy === 0 ? 8 : fy === 1 ? dock.height - 8 : dock.height * fy) }, text);
  const carryTo = async (id, to, text) => { let shown; await drag(at(await panel(id).locator('.dock-title').boundingBox(), 0.3, 0.5), to, { during: async () => { const tip = page.locator('.dock-drop'); if (!text) return assert.equal(await tip.count(), 0); assert.equal(await tip.textContent(), text); shown = await tip.boundingBox(); } }); if (text) { const r = (await rects())[id]; for (const k of ['x', 'y', 'width', 'height']) close(r[k], shown[k], 1); } };
  const t = await panel('side').locator('.dock-title').boundingBox(); await drag(at(t, 0.3, 0.5), at(t, 0.6, 0.5)); assert.deepEqual(await rects(), before); // 沿著上緣的標題拖一小段不會改版面
  await edge('timeline', 0.6, 1); assert.deepEqual(await rects(), before); assert.equal((await layout())?.tree ?? null, null); // 已經在下方
  await edge('timeline', 1, 0.5, '放到整個右側'); let r = await rects(); close(r.timeline.height, dock.height); assert.ok(r.timeline.width < 700); await fills();
  await edge('stage', 0.5, 1, '放到整個下方'); r = await rects(); close(r.stage.width, 1500); await edge('inspector', 0.7, 0, '放到整個上方'); await edge('side', 0, 0.5, '放到整個左側'); r = await rects(); close(r.side.height, dock.height); assert.equal(r.side.x, 0);
  await showing('檢視欄', false); await edge('timeline', 0.1, 0, '放到整個上方'); close((await rects()).timeline.height, 360); await showing('檢視欄', true); assert.equal(Object.keys(await rects()).length, 4);
  await edge('timeline', 0.5, 1, '放到整個下方'); await carry('side', 'stage', 0.95, 0.5); await carry('inspector', 'side', 0.95, 0.5); r = await rects(); await fills();
  for (const k of ['x', 'y', 'width', 'height']) close(r.timeline[k], before.timeline[k]); assert.ok(r.stage.x === 0 && r.stage.x < r.side.x && r.side.x < r.inspector.x && r.stage.y === r.side.y && r.side.y === r.inspector.y);
});
test('版面：分隔線有最小尺寸、點兩下恢復、鍵盤調整不動播放點', async () => {
  await open(); const before = await rects(), b = mid(await bar(1).boundingBox());
  await drag(b, { x: 5, y: b.y }); close((await rects()).stage.width, 240); let c = mid(await bar(1).boundingBox()); await drag(c, { x: 1495, y: c.y }); assert.ok((await rects()).side.width >= 279 && (await rects()).inspector.width >= 219);
  c = mid(await bar(1).boundingBox()); await page.mouse.dblclick(c.x, c.y); close((await rects()).stage.width, before.stage.width);
  await bar(1).focus(); const w = (await rects()).stage.width; await key('ArrowRight'); await key('ArrowRight'); close((await rects()).stage.width, w + 20); await key('Shift+ArrowLeft'); close((await rects()).stage.width, w - 30); await key('Enter'); close((await rects()).stage.width, before.stage.width);
  await bar(0).focus(); await key('ArrowUp'); close((await rects()).timeline.height, before.timeline.height + 10); assert.equal(await clock(), '0:00.000'); assert.deepEqual(await on(), []);
});
test('版面：隱藏影片聲音照播；隱藏的面板需要時會打開；至少留一個', async () => {
  await page.setViewportSize({ width: 1500, height: 620 }); await open(); await page.waitForTimeout(600); const full_ = await rects();
  await page.locator('#pane').evaluate((el) => { el.scrollTop = 50; }); 
  await showing('影片', false); assert.ok(!('stage' in await rects())); await page.locator('#layout').evaluate((el) => el.blur()); await key(' '); await until(secs, (v) => v > 0.8); assert.equal(await page.locator('#video').evaluate((v) => v.paused), false); await key(' ');
  await page.locator('#zoom').fill('50'); await page.waitForTimeout(80); await page.locator('#tl').evaluate((el) => { el.scrollLeft = 300; }); await page.waitForTimeout(80);
  await showing('清單', false); await showing('時間軸', false); await page.locator('#layout').click(); assert.ok(await page.locator('.menu-list').getByLabel('檢視欄').isDisabled()); assert.deepEqual(Object.keys(await rects()), ['inspector']); await key('Escape'); assert.equal(await page.locator('.menu-list').count(), 0);
  await showing('時間軸', true); await showing('清單', true); assert.equal(await page.locator('#pane').evaluate((el) => el.scrollTop), 50); assert.equal(await page.locator('#tl').evaluate((el) => el.scrollLeft), 300);
  await showing('檢視欄', false); await showing('清單', false); await page.locator('#layout').evaluate((el) => el.blur()); await key('n'); await until(count, 12); assert.ok('inspector' in await rects()); assert.ok(await insp(page).locator('textarea').evaluate((el) => el === document.activeElement)); await page.keyboard.type('新'); assert.equal(await insp(page).locator('textarea').inputValue(), '新');
  await key('Escape'); await key('ArrowDown'); await key('Control+d'); await key('Delete'); await key('Control+z');
  await showing('清單', true); await tab('檢查'); await showing('檢視欄', false); await page.locator('.finding button').first().click(); await tab('角色'); await page.getByRole('button', { name: '從畫面擷取頭像' }).first().click(); await page.locator('#dialog .crop').waitFor(); // 影片藏著也能擷取
  await key('Escape'); await page.locator('#layout').click(); await page.getByRole('button', { name: '恢復預設版面' }).click(); assert.deepEqual(await rects(), full_);
});
test('版面：隱藏的面板裡沒有任何東西看得見，再打開後恢復；播放線捲到名稱欄底下時不顯示', async () => {
  await open(); await page.waitForTimeout(400); await seekTo(8000); await blk('l1').click();
  const seen = (id) => panel(id).evaluate((el) => [el, ...el.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility === 'visible'; }).map((e) => e.id || e.className || e.tagName));
  const line = () => page.locator('#head').evaluate((e) => getComputedStyle(e).visibility);
  assert.equal(await line(), 'visible');
  for (const [id, name] of [['stage', '影片'], ['side', '清單'], ['inspector', '檢視欄'], ['timeline', '時間軸']]) {
    const before = await seen(id); assert.ok(before.length > 5);
    await showing(name, false); assert.deepEqual(await seen(id), [], name);
    if (id === 'timeline') { await page.locator('#layout').evaluate((el) => el.blur()); const t = await secs(); await key(' '); await until(secs, (v) => v > t + 0.3); assert.deepEqual(await seen(id), []); await key(' '); }
    await showing(name, true); assert.deepEqual(await seen(id), before, name);
  }
  await page.locator('#zoom').fill('60'); await page.locator('#tl').evaluate((el) => { el.scrollLeft = el.scrollWidth; }); await until(line, 'hidden');
  await showing('時間軸', false); await showing('時間軸', true); assert.equal(await line(), 'hidden'); await page.locator('#fit').click(); await until(line, 'visible');
});
test('版面：720 以下用單欄，不套用也不改掉調整過的版面', async () => {
  await open(); await showing('檢視欄', false); await carry('timeline', 'side', 0.95, 0.5); const r = await rects(), keep = await layout();
  await page.setViewportSize({ width: 700, height: 900 }); await until(async () => Object.keys(await rects()).length, 4); const s = await rects(); for (const id of ['stage', 'side', 'inspector', 'timeline']) close(s[id].width, 700, 16); assert.ok(s.stage.y < s.side.y && s.side.y < s.inspector.y && s.inspector.y < s.timeline.y); close(s.timeline.height, 320);
  assert.equal(await page.locator('.dock-title:visible, .dock-bar, #layout').count(), 0); await fills(); await page.locator('#add').click(); await until(count, 12); assert.deepEqual(await layout(), keep);
  await page.setViewportSize({ width: 1500, height: 900 }); await until(async () => JSON.stringify(await rects()), JSON.stringify(r)); await page.waitForTimeout(150); const t = await timeline(); assert.ok(Math.abs(t.inner - t.outer) <= 1 && t.zoom === 0);
});
test('版面設定壞掉時用預設版面，其他設定保留', async () => {
  for (const bad of [{ tree: { dir: 'row', ratio: 0.5, a: 'stage', b: 'side' }, hidden: [] }, { tree: null, hidden: ['stage', 'side', 'inspector', 'timeline'] }, 'x']) {
    await page.goto(URL_); await page.evaluate((l) => localStorage.setItem('dnl-settings', JSON.stringify({ version: 1, autosave: 5, layout: l })), bad); await page.reload(); await open(); close((await rects()).stage.width, 540); assert.equal(await autosave(), '5'); await page.goto('about:blank').catch(() => {});
  }
});

/* ---------- 清單與檢視欄 ---------- */
test('清單打字：游標不跳、Enter 與方向鍵換列、打字併成一步復原', async () => {
  await open(); const input = row('l1').locator('input'); await input.click(); await input.press('Home');
  await page.keyboard.type('喂喂', { delay: 40 }); assert.equal(await input.inputValue(), '喂喂等等我們！');
  assert.equal(await input.evaluate((el) => el.selectionStart), 2);
  await key('Enter'); assert.deepEqual(await on(), ['l2']); await key('ArrowUp'); assert.deepEqual(await on(), ['l1']);
  await key('Escape'); await key('Control+z'); await until(() => input.inputValue(), '等等我們！');
});
test('檢視欄：時間、角色、旗標、情緒、淡入淡出、刪除', async () => {
  await open(); await row('l1').locator('.who').click(); const i = insp(page), start = i.getByLabel('開始時間');
  await start.fill('0:01.5'); await start.press('Tab'); assert.equal(await start.inputValue(), '0:01.500');
  await start.fill('亂打'); await start.press('Tab'); await toast('時間格式像'); assert.equal(await start.inputValue(), '0:01.500');
  await i.getByLabel('結束延後 10 毫秒').click(); await until(() => time('l1'), '0:01.500 – 0:03.010');
  assert.match(await i.textContent(), /長度 1\.510 秒/);
  await i.getByLabel('草稿').check(); assert.match(await blk('l1').getAttribute('class'), /draft/);
  await i.locator('select').first().selectOption('c2'); assert.equal(await laneOf('l1'), 'c2'); assert.equal(await i.getByLabel('草稿').isChecked(), false);
  await i.getByLabel('擬音，不是對白').check(); await i.getByLabel('合唱，保留原本的人聲').check();
  await i.getByLabel('情緒提示').fill('生氣'); await i.getByLabel('淡入（秒）').fill('0.3'); await i.getByLabel('淡入（秒）').press('Tab');
  await i.getByLabel('淡出（秒）').fill('99'); await i.getByLabel('淡出（秒）').press('Tab'); assert.equal(await i.getByLabel('淡出（秒）').inputValue(), '1.51');
  await i.getByLabel('淡入（秒）').fill('x'); await i.getByLabel('淡入（秒）').press('Tab'); await toast('請輸入秒數');
  await save(); const l = (await disk()).lines.find((x) => x.id === 'l1');
  assert.deepEqual({ ...l }, { id: 'l1', start_ms: 1500, end_ms: 3010, character: 'c2', text: '等等我們！', draft: false, kind: 'sfx', chorus: true, emotion: '生氣', fade_in_ms: 300, fade_out_ms: 1510 });
  await i.getByRole('button', { name: '刪除' }).click(); assert.equal(await count(), 10);
});
test('多選檢視欄：各句不同、部分勾選、整組平移、合併', async () => {
  await open(); await row('l1').locator('.who').click(); await row('l4').locator('.who').click({ modifiers: ['Control'] }); const i = insp(page);
  await i.getByLabel('草稿').check(); await row('l2').locator('.who').click({ modifiers: ['Control'] });
  assert.ok(await i.getByLabel('草稿').evaluate((el) => el.indeterminate)); assert.equal(await i.locator('select').first().inputValue(), '');
  await i.getByLabel('平移毫秒數').fill('250'); await i.getByRole('button', { name: '延後', exact: true }).click(); await until(() => time('l1'), '0:01.450 – 0:03.250');
  assert.equal(await i.getByLabel('平移毫秒數').inputValue(), '250');
  await i.getByRole('button', { name: '合併' }).click(); await until(count, 10); assert.match(await blk('l1').textContent(), /等等我們！ 一起回家吧/);
});
test('聲音效果：加入、調整、移除、上限、套用第一句', async () => {
  await open(); await row('l1').locator('.who').click(); const i = insp(page), add = i.getByLabel('加入效果');
  await add.selectOption('reverb'); await add.selectOption('pan'); assert.equal(await i.locator('.fx').count(), 2); assert.equal(await add.inputValue(), '');
  await i.locator('.fx').nth(1).locator('input').fill('0.2'); assert.match(await i.locator('.fx').nth(1).textContent(), /左60/);
  await row('l2').locator('.who').click({ modifiers: ['Control'] }); await i.getByText('選取的台詞效果不同。').waitFor();
  await i.getByRole('button', { name: '全部套用第一句的效果' }).click(); assert.equal(await i.locator('.fx').count(), 2);
  await i.locator('.fx').first().getByRole('button', { name: '移除' }).click(); assert.equal(await i.locator('.fx').count(), 1);
  for (let n = 0; n < 5; n++) await add.selectOption('echo'); assert.equal(await add.count(), 0);
  await save(); const p = await disk(); assert.equal(p.lines[1].fx.length, 6); assert.deepEqual(p.lines[0].fx[0], { tool: 'pan', params: { position: 0.2 } });
});
test('複製給角色（合唱）', async () => {
  await open(); await row('l1').locator('.who').click(); const go = () => insp(page).getByRole('button', { name: '複製給角色…' }).click();
  await go(); await page.locator('#dialog').getByLabel('檸檬').check(); await dlg('複製給勾選的角色').click(); await toast('新增了 1 句'); assert.equal(await count(), 12);
  await go(); await dlg('所有角色').click(); await toast('新增了 1 句'); assert.equal(await count(), 13);
  await save(); const marks = (await disk()).lines.filter((l) => l.text === '等等我們！').map((l) => l.together); assert.equal(marks.length, 3); assert.ok(marks[0] && new Set(marks).size === 1); // 遊戲認得出是同一組
  await go(); await key('Escape'); await until(() => page.locator('#dialog').evaluate((d) => d.open), false); assert.equal(await count(), 13);
});

/* ---------- 其他分頁 ---------- */
test('角色：改名、顏色、排序、新增上限、刪除與轉移', async () => {
  await open(); await tab('角色'); const cast = page.locator('.cast');
  await cast.first().getByLabel('角色名稱').fill('桃子'); assert.equal(await page.locator('.lane[data-char=c1] .hd').textContent(), '桃子');
  await cast.first().locator('input[type=color]').fill('#00ff00'); assert.equal(await blk('l1').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(0, 255, 0)');
  await page.getByRole('button', { name: '往下移' }).first().click(); assert.equal(await cast.nth(1).getByLabel('角色名稱').inputValue(), '桃子');
  assert.ok(await cast.nth(1).evaluate((el) => el.contains(document.activeElement) && document.activeElement.textContent === '↓'));
  await cast.nth(1).getByRole('button', { name: '4 句' }).click(); assert.equal((await on()).length, 4);
  for (let n = 0; n < 13; n++) await page.getByRole('button', { name: '新增角色' }).click();
  assert.ok(await page.getByRole('button', { name: '最多 16 個角色' }).isDisabled()); assert.equal(new Set(await page.locator('.lane[data-char] .hd i').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))).size, 16);
  await cast.last().getByRole('button', { name: '刪除' }).click(); assert.equal(await cast.count(), 15);
  await cast.nth(1).getByRole('button', { name: '刪除' }).click(); await page.locator('#dialog').getByLabel('台詞改給').selectOption('c3'); await dlg('轉移台詞並刪除角色').click();
  await until(() => laneOf('l1'), 'c3'); assert.equal(await count(), 11);
  await cast.first().getByRole('button', { name: '刪除' }).click(); await dlg('連台詞一起刪除').click(); await until(count, 7);
});
test('頭像：擷取畫面、上傳圖片', async () => {
  await open(); await tab('角色'); await until(() => page.locator('#video').evaluate((v) => v.videoWidth), (w) => w > 0);
  await page.getByRole('button', { name: '從畫面擷取頭像' }).first().click(); const crop = page.locator('.crop'); await crop.waitFor();
  const r = await crop.boundingBox(); await page.mouse.click(r.x + r.width - 2, r.y + 2);
  const f = await crop.locator('div').boundingBox(); assert.ok(Math.abs(f.x + f.width - r.x - r.width) < 2 && Math.abs(f.y - r.y) < 2, '貼齊右上角');
  await page.locator('#dialog').getByLabel('範圍大小').last().fill('30'); await dlg('使用這個範圍').click(); await page.locator('img.face').waitFor();
  assert.equal(await until(() => page.locator('img.face').first().evaluate((i) => i.naturalWidth), (w) => w > 0), 512);
  await chooseFile('上傳圖片', 'public/icon.png', 1); await crop.waitFor(); await dlg('使用這個範圍').click(); await until(() => page.locator('img.face').count(), 2);
  await save(); assert.match((await disk()).characters[0].portrait, /^portraits\/p-\d+\.png$/);
});
test('專案資訊：欄位、分類上限、自訂標籤、封面', async () => {
  await open(); await tab('專案資訊'); const pane = page.locator('#pane');
  await pane.getByLabel('標題').fill('新標題'); assert.equal(await page.locator('#title').textContent(), '新標題');
  await pane.getByLabel('說明').fill('說明文字'); await pane.getByLabel('製作者').fill('我'); await pane.getByLabel('台詞語言').selectOption('ja'); await pane.getByLabel('年齡分級').selectOption('16+');
  for (const t of ['動畫', '音樂', '電影', '卡通', '迷因']) await pane.getByRole('button', { name: t, exact: true }).click();
  assert.ok(await pane.getByRole('button', { name: '遊戲', exact: true }).isDisabled()); await pane.getByRole('button', { name: '卡通', exact: true }).click();
  const tag = pane.getByPlaceholder('輸入後按 Enter'); await tag.fill('#My Tag'); await tag.press('Enter'); await pane.getByLabel('移除標籤 my-tag').waitFor(); assert.equal(await tag.inputValue(), '');
  await tag.fill('!'); await tag.press('Enter'); await toast('標籤只能用'); await tag.fill('my-tag'); await tag.press('Enter'); await toast('已經有這個標籤');
  await seekTo(5000); const at = await clock(); await pane.getByRole('button', { name: '用目前畫面當封面' }).click(); await pane.getByRole('button', { name: `跳到 ${at}` }).waitFor();
  await save(); const p = await disk();
  assert.deepEqual([p.title, p.description, p.credits, p.language, p.languagePicked, p.ageRating, p.tags, p.customTags], ['新標題', '說明文字', '我', 'ja', true, '16+', ['anime', 'music', 'movies', 'memes'], ['my-tag']]);
});
test('檢查：數量、選取、前往', async () => {
  await open('rich'); await tab('檢查'); await page.locator('.finding.fail').first().waitFor();
  await page.locator('.finding', { hasText: '沒有文字' }).getByRole('button', { name: '選取' }).click(); await until(async () => (await on()).join(), 'x2'); assert.ok(await row('x2').isVisible());
  await tab('檢查'); await page.locator('.finding', { hasText: '沒有頭像' }).getByRole('button', { name: '前往' }).click(); await page.locator('.cast').first().waitFor();
});

/* ---------- 翻譯 ---------- */
const trow = (id) => page.locator(`.row.translation[data-id="${id}"]`), cell = (id) => trow(id).locator('textarea');
const addLang = (code) => page.getByLabel('新增翻譯語言').selectOption(code), langs = () => page.getByLabel('翻譯語言', { exact: true });
const by = (name) => page.locator('.filters button', { hasText: name }), focusedRow = () => page.evaluate(() => document.activeElement.closest('.row')?.dataset.id);
const shownRows = () => page.locator('.row.translation').evaluateAll((els) => els.map((e) => e.dataset.id));

test('翻譯：新增、切換、移除語言，移除要確認而且能復原', async () => {
  await open(); await tab('翻譯'); await page.getByText('還沒有翻譯').waitFor(); assert.equal(await langs().count(), 0);
  assert.equal(await page.getByLabel('新增翻譯語言').locator('option').count(), 32); // 32 種去掉原文，加上提示
  await addLang('ja'); assert.equal((await langs().locator('option:checked').textContent()).trim(), '日文 0 / 11'); await page.getByText('全部翻完才會隨片段發布').waitFor();
  await cell('l1').fill('待ってよ！'); await addLang('en'); assert.match(await langs().locator('option:checked').textContent(), /英文 0 \/ 11/); assert.equal(await cell('l1').inputValue(), '');
  await langs().selectOption('ja'); assert.equal(await cell('l1').inputValue(), '待ってよ！');
  const remove = page.getByRole('button', { name: '移除這個語言' }); await remove.click(); await page.getByText('會刪掉日文的 1 句譯文').waitFor(); await dlg('取消').click(); assert.equal(await cell('l1').inputValue(), '待ってよ！');
  await remove.click(); await dlg('移除').click(); await until(async () => (await langs().locator('option:checked').textContent()).includes('英文'), true); await key('Control+z'); await langs().selectOption('ja'); assert.equal(await cell('l1').inputValue(), '待ってよ！');
  await save(); assert.deepEqual((await disk()).translations, { ja: { l1: { text: '待ってよ！', src: '等等我們！' } }, en: {} });
});
test('翻譯：合唱一列，填一次套用整組；譯文不同時分開，輸入途中不合併', async () => {
  await open(); await tab('翻譯'); await addLang('ja'); assert.equal((await shownRows()).length, 9); assert.equal(await trow('l9').locator('.who').textContent(), '小桃、阿藍、檸檬');
  await cell('l9').click(); assert.deepEqual(await on(), ['l10', 'l11', 'l9']); await page.keyboard.type('歌おう'); await save(); const ja = (await disk()).translations.ja; assert.deepEqual([ja.l9, ja.l10, ja.l11], Array(3).fill({ text: '歌おう', src: '一起唱！' }));
  await blk('l10').click(); await insp(page).getByText('合唱 3 句一起改').waitFor(); await insp(page).getByLabel('日文翻譯').fill('歌うよ'); assert.equal(await cell('l9').inputValue(), '歌うよ');
  const p = await disk(); p.translations.ja.l10.text = '別'; await fs.writeFile(projectFile('demo'), JSON.stringify(p)); await key('Escape'); page.once('dialog', (d) => d.accept()); await page.goto('about:blank'); await open(); await tab('翻譯');
  assert.equal((await shownRows()).length, 10); await cell('l10').click(); await key('Control+a'); await page.keyboard.type('歌おう'); assert.equal(await focusedRow(), 'l10'); await page.keyboard.type('よ'); assert.equal(await cell('l9').inputValue(), '歌おう'); // 途中剛好相同，另一列不受影響
  await key('Backspace'); await key('Escape'); await until(async () => (await shownRows()).length, 9);
});
test('翻譯：鍵盤、輸入法、選取和播放點', async () => {
  await open(); await tab('翻譯'); await addLang('ja'); await trow('l2').locator('.num').click(); assert.deepEqual(await on(), ['l2']); assert.equal(await secs(), 0);
  await trow('l2').locator('.num').click({ modifiers: ['Alt'] }); await until(secs, 5.2); assert.match(await trow('l2').getAttribute('class'), /now/);
  await cell('l1').click(); await page.keyboard.type('一'); await key('Shift+Enter'); await page.keyboard.type('二'); assert.equal(await cell('l1').inputValue(), '一\n二');
  await key('ArrowUp'); assert.equal(await focusedRow(), 'l1'); await key('ArrowDown'); assert.equal(await focusedRow(), 'l1'); await key('ArrowDown'); assert.equal(await focusedRow(), 'l2'); await until(secs, 5.2);
  await key('Enter'); assert.equal(await focusedRow(), 'l3'); assert.deepEqual(await on(), ['l3']); await key('ArrowUp'); await key('ArrowUp'); assert.equal(await focusedRow(), 'l1');
  for (const init of [{ isComposing: true }, { keyCode: 229 }]) { const kept = await page.evaluate((more) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...more })), init); assert.ok(kept); assert.equal(await focusedRow(), 'l1'); }
  await cell('l9').click(); await key('Enter'); assert.equal(await focusedRow(), 'l9'); assert.equal(await cell('l9').inputValue(), ''); // 最後一列
  await trow('l3').locator('.who').click(); await trow('l9').locator('.who').click({ modifiers: ['Control'] }); assert.deepEqual(await on(), ['l10', 'l11', 'l3', 'l9']); await trow('l9').locator('.who').click({ modifiers: ['Control'] }); assert.deepEqual(await on(), ['l3']);
  await trow('l5').locator('.who').click({ modifiers: ['Shift'] }); assert.deepEqual(await on(), ['l3', 'l4', 'l5']);
  await blk('l11').click(); await until(() => trow('l9').evaluate((el) => { const a = el.getBoundingClientRect(), b = document.getElementById('pane').getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }), true);
});
test('翻譯：篩選；剛填好的不會消失；原文已變更可以保留；打字是一步復原', async () => {
  await open('rich'); await tab('翻譯'); assert.equal(await by('全部').textContent(), '全部 13'); assert.equal(await by('未翻').textContent(), '未翻 12');
  await by('未翻').click(); const before = await shownRows(); assert.ok(!before.includes('l1')); await cell('l2').click(); await page.keyboard.type('あと三分', { delay: 30 }); assert.equal(await by('未翻').textContent(), '未翻 11'); assert.equal(await focusedRow(), 'l2');
  await key('Enter'); assert.deepEqual(await shownRows(), before); await key('Escape'); await by('未翻').click(); assert.ok(!(await shownRows()).includes('l2'));
  await key('Control+z'); assert.equal(await by('未翻').textContent(), '未翻 12'); await key('Control+y'); assert.equal(await by('未翻').textContent(), '未翻 11');
  await tab('台詞'); await row('l1').locator('input').fill('等一下！'); await key('Escape'); await tab('檢查'); await page.locator('.finding', { hasText: '日文翻譯有 1 句的原文已變更' }).getByRole('button', { name: '前往' }).click();
  assert.deepEqual(await shownRows(), ['l1']); assert.equal(await by('原文已變更').getAttribute('aria-pressed'), 'true'); await trow('l1').getByRole('button', { name: '保留目前翻譯' }).click(); assert.equal(await by('原文已變更').textContent(), '原文已變更 0');
  assert.deepEqual(await shownRows(), ['l1']); await cell('l1').fill('あ'.repeat(60)); await trow('l1').getByText('太長，可能來不及唸').waitFor(); await by('過長').click(); assert.deepEqual(await shownRows(), ['l1']);
  await save(); assert.equal((await disk('rich')).translations.ja.l1.src, '等一下！');
});
test('翻譯：超過 500 字的舊譯文不會被截掉，會提示；可以縮短、復原，不能加長', async () => {
  const p = await disk(), old = `${'x'.repeat(300)}${'y'.repeat(299)}Z`; p.translations = { en: { l1: { text: old, src: '等等我們！' } } }; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  const warning = '超過 500 字，遊戲發布時會截掉後面'; await open(); await tab('翻譯'); await trow('l1').getByText(warning).waitFor(); await blk('l1').click(); await insp(page).getByText(warning).waitFor();
  for (const box of [cell('l1'), insp(page).getByLabel('英文翻譯')]) {
    const now = () => box.inputValue(); await box.click(); await key('Control+Home'); await key('Delete'); assert.equal(await now(), old.slice(1)); await page.keyboard.type('加長'); assert.equal(await now(), `加${old.slice(1)}`); // 最多回到開始編輯時的長度
    await key('Control+Home'); await key('Shift+ArrowRight'); await page.keyboard.type('換'); assert.equal(await now(), `換${old.slice(1)}`); // 換掉一個字可以
    for (let i = 0; i < 3; i++) await key('Control+z'); assert.equal(await now(), old); await key('Escape'); await until(async () => (await page.locator('header').first().textContent()).includes('還沒存檔'), false); // 內容和檔案完全相同
  }
  await cell('l1').click(); await key('Control+Home'); for (let i = 0; i < 100; i++) await key('Shift+ArrowRight'); await key('Delete'); assert.equal((await cell('l1').inputValue()).length, 500); assert.equal(await page.getByText(warning).count(), 0);
  await key('Control+z'); assert.equal((await cell('l1').inputValue()).length, 600); await key('Control+y'); assert.equal((await cell('l1').inputValue()).length, 500); await save(); assert.equal((await disk()).translations.en.l1.text.length, 500); // 復原、重做後，存的和看到的一樣
  await key('Escape'); await cell('l1').click(); await key('Control+Home'); // 離開後上限變回 500
  await page.keyboard.type('多'); assert.equal((await cell('l1').inputValue()).length, 500); await cell('l2').fill('短'); await cell('l2').press('End'); await page.keyboard.insertText('長'.repeat(600)); assert.equal((await cell('l2').inputValue()).length, 500);
});
test('翻譯：快滿 500 字時用輸入法選字，不會吃掉後面的字', async () => {
  await open('rich'); await tab('翻譯'); const cdp = await page.context().newCDPSession(page), full = `不${'a'.repeat(490)}TAIL56789`;
  await cell('l2').fill(full.slice(1)); await key('Control+Home'); for (const text of ['ㄅ', 'ㄅㄨ', 'ㄅㄨˋ', '不怕貓']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await cdp.send('Input.insertText', { text: '不怕貓' }); await until(() => cell('l2').inputValue(), full); await key('Escape'); await save(); assert.ok(JSON.stringify((await disk('rich')).translations).includes(full));
});
test('翻譯：超過 500 字的舊譯文，選幾個字用輸入法換掉，不會少字；離開後才縮小上限', async () => {
  const p = await disk(), old = `abc${'x'.repeat(596)}Z`; p.translations = { en: { l1: { text: old, src: '等等我們！' } } }; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  await open(); await tab('翻譯'); await blk('l1').click(); const cdp = await page.context().newCDPSession(page);
  for (const [i, box] of [cell('l1'), insp(page).getByLabel('英文翻譯')].entries()) {
    const word = ['不怕貓', '等一下'][i]; await box.click(); await key('Control+Home'); for (let n = 0; n < 3; n++) await key('Shift+ArrowRight');
    for (const text of ['ㄅ', 'ㄅㄨ', 'ㄅㄨˋ', word]) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await cdp.send('Input.insertText', { text: word });
    await until(() => box.inputValue(), word + old.slice(3)); await key('Escape'); await save(); assert.equal((await disk()).translations.en.l1.text, word + old.slice(3));
  }
  await cell('l1').click(); await key('Control+Home'); await key('Delete'); await key('Delete'); await key('Escape'); await cell('l1').click(); await key('Control+Home'); await page.keyboard.type('多'); assert.equal((await cell('l1').inputValue()).length, 598);
});
test('翻譯：超過 500 字的合唱譯文，只選其中一句後從翻譯頁用輸入法取代，不會少字', async () => {
  const p = await disk(), old = `${'x'.repeat(599)}Z`; p.translations = { en: Object.fromEntries(['l9', 'l10', 'l11'].map((id) => [id, { text: old, src: '一起唱！' }])) }; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  await open(); await tab('翻譯'); await blk('l9').click(); const cdp = await page.context().newCDPSession(page), box = cell('l9'), word = '不怕貓咪'; await box.click(); assert.equal((await on()).length, 3);
  await key('Control+Home'); for (let n = 0; n < 12; n++) await key('Shift+ArrowRight');
  for (const text of ['ㄅ', 'ㄅㄨ', 'ㄅㄨˋ', word]) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await cdp.send('Input.insertText', { text: word });
  await until(() => box.inputValue(), word + old.slice(12)); await key('Escape'); await save(); for (const id of ['l9', 'l10', 'l11']) assert.equal((await disk()).translations.en[id].text, word + old.slice(12));
});
test('翻譯：在檢視欄改英文時，日文的列不合併，也不會跑進篩選', async () => {
  const p = await disk(), tr = (texts) => Object.fromEntries(texts.map((t, i) => [`l${i + 9}`, { text: t, src: '一起唱！' }])); p.translations = { ja: tr(['一', '二', '三']), en: tr(['sing', 'sing', 'sing']) }; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  await open(); await tab('翻譯'); assert.equal((await shownRows()).length, 11); await blk('l9').click(); const notes = () => insp(page).getByText('合唱 3 句一起改').count(); assert.equal(await notes(), 1);
  await insp(page).getByLabel('英文翻譯').click(); assert.deepEqual([(await shownRows()).length, await notes()], [11, 1]); await insp(page).getByLabel('英文翻譯').fill('sing!'); assert.equal((await shownRows()).length, 11);
  await by('未翻').click(); assert.equal((await shownRows()).length, 8); for (const name of ['英文翻譯', '日文翻譯']) { await insp(page).getByLabel(name).click(); assert.equal((await shownRows()).length, 8, name); }
  await save(); const now = (await disk()).translations; assert.deepEqual([now.ja, now.en.l10.text], [p.translations.ja, 'sing!']);
});
test('翻譯：全部翻完的說明；清單外的語言照樣顯示；檢視欄選多句時沒有翻譯', async () => {
  const p = await disk(); p.translations = { xx: Object.fromEntries(p.lines.map((l) => [l.id, { text: 'ok', src: l.text }])), 'zh-hant': {} }; p.language = 'zh-TW'; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  await open(); await tab('翻譯'); assert.deepEqual(await langs().locator('option').allTextContents(), ['xx 11 / 11']); await page.getByText('全部翻完了，發布時會隨片段提供').waitFor();
  await blk('l1').click(); assert.equal(await insp(page).getByLabel('xx翻譯').inputValue(), 'ok'); await blk('l2').click({ modifiers: ['Control'] }); assert.equal(await insp(page).getByLabel('xx翻譯').count(), 0);
  await tab('檢查'); assert.equal(await page.locator('.finding', { hasText: '翻譯' }).count(), 0);
});
test('翻譯：窄面板上下排，縮放 125% 和 150% 都沒有橫向捲動', async () => {
  const p = await disk(); p.lines[1].text = '很長'.repeat(60); await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  for (const factor of [1, 1.25, 1.5]) for (const width of [1500, 900, 640]) {
    const small = await (await browser.newContext({ viewport: { width: Math.round(width / factor), height: 700 }, deviceScaleFactor: factor })).newPage(); await small.goto(`${URL_}#${IDS.demo}`); await small.locator('.blk').first().waitFor();
    await small.getByRole('tab', { name: '翻譯' }).click(); await small.getByLabel('新增翻譯語言').selectOption('ja'); await small.locator('.row.translation textarea').first().fill('long'.repeat(40));
    const r = await small.evaluate(() => { const pane = document.getElementById('pane'), a = document.querySelector('.row.translation .source').getBoundingClientRect(), b = document.querySelector('.row.translation textarea').getBoundingClientRect(); return { over: pane.scrollWidth - pane.clientWidth, stacked: b.top >= a.bottom - 1, w: b.width, pane: document.querySelector('.translations').clientWidth }; });
    assert.ok(r.over <= 0 && r.w > 120 && r.stacked === r.pane <= 500, JSON.stringify({ factor, width, ...r })); await small.context().close();
  }
});
test('翻譯：300 句、3 和 16 個角色，打字順暢', async () => {
  for (const roles of [3, 8, 16]) {
    const p = await disk('big'); while (p.characters.length < roles) p.characters.push({ id: `k${p.characters.length}`, name: `角色 ${p.characters.length}`, color: '#5b8cff' }); p.lines.forEach((l, i) => { l.character = p.characters[i % roles].id; });
    p.translations = Object.fromEntries(['ja', 'en', 'ko'].map((c) => [c, Object.fromEntries(p.lines.map((l) => [l.id, { text: `t ${l.text}`, src: l.text }]))])); await fs.writeFile(projectFile('big'), JSON.stringify(p));
    await page.goto('about:blank'); await open('big'); await tab('翻譯'); await cell('b5').click();
    const took = await page.evaluate(async () => { const el = document.activeElement, all = []; for (let i = 0; i < 30; i++) { const t = performance.now(); el.setRangeText('字', el.value.length, el.value.length, 'end'); el.dispatchEvent(new InputEvent('input', { bubbles: true })); await Promise.resolve(); await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); document.body.offsetHeight; all.push(performance.now() - t); } return all.sort((a, b) => a - b)[15]; });
    console.log(`300 句 ${roles} 個角色：每個字 ${took.toFixed(1)} 毫秒`); assert.ok(took < 50, `${roles}：${took}`);
  }
});

/* ---------- 匯入匯出 ---------- */
test('SRT 匯出再匯入、從字幕建立、取代文字', async () => {
  await open('rich'); const srt = await downloaded(() => page.getByRole('button', { name: '匯出 SRT' }).click());
  assert.equal(srt.name, '各種狀況.srt'); assert.match(srt.text, /1\n00:00:01,200 --> 00:00:03,000\n小桃：等等我們！/);
  await chooseFile('匯入 SRT', { name: 'a.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:07,500 --> 00:00:08,500\n檸檬：匯入的\n') });
  await page.getByText('匯入 a.srt').waitFor(); await dlg('加入').click(); await toast('加入了 1 句'); assert.equal(await page.locator('.lane[data-char=c3] .blk', { hasText: '匯入的' }).count(), 1);
  await page.getByRole('button', { name: '從字幕建立' }).click(); await page.getByText('略過 1 條聲音標記').waitFor(); await page.locator('#dialog').getByLabel('分配給').selectOption('c2'); await dlg('取代現有台詞').click(); await toast('加入了 2 句'); assert.equal(await count(), 2);
  await page.getByRole('button', { name: '取代文字' }).click(); await page.locator('#dialog').getByLabel('尋找').fill('time'); await page.locator('#dialog').getByLabel('換成').fill('TIME'); await dlg('全部取代').click(); await toast('改了 1 句'); assert.equal(await page.locator('.blk', { hasText: 'Take your TIME' }).count(), 1);
});
test('CSV 匯出（兩種）、匯入翻譯、編碼錯誤', async () => {
  await open(); const csv = async (b) => downloaded(async () => { await page.getByRole('button', { name: '匯出 CSV' }).click(); await dlg(b).click(); });
  const all = await csv('每句一列'), grouped = await csv('合唱一列');
  assert.equal(all.name, '測試專案.lines.csv'); assert.equal(all.text.trim().split('\r\n').length, 12); assert.equal(grouped.name, '測試專案.歌詞對照.csv'); assert.equal(grouped.text.trim().split('\r\n').length, 10);
  await chooseFile('匯入 CSV', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('id,zh-TW,ja\r\nl1,改過的,待って\r\nl9,,歌おう\r\nzz,a,b\r\n') });
  await toast('台詞改了 1 句，ja 翻譯 4 句，略過 1 列對不上的'); await row('l1').locator('.who').click(); assert.equal(await insp(page).getByLabel('日文翻譯').inputValue(), '待って');
  await save(); assert.deepEqual((await disk()).translations.ja.l11, { text: '歌おう', src: '一起唱！' });
  await chooseFile('匯入 CSV', { name: 'b.csv', mimeType: 'text/csv', buffer: Buffer.from([0x69, 0x64, 0xff, 0xfe]) }); await page.getByText('檔案不是 UTF-8 編碼').waitFor(); await dlg('關閉').click();
  await chooseFile('匯入 CSV', { name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') }); await page.getByText('找不到 id 欄').waitFor(); await dlg('關閉').click();
  await chooseFile('匯入 CSV', { name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from(`id,ja\nl1,${'あ'.repeat(501)}`) }); await page.getByText('日文有 1 句譯文超過 500 字').waitFor(); await dlg('關閉').click(); assert.equal(await page.locator('#save-state').textContent(), '已存檔');
});

/* ---------- 存檔 ---------- */
test('存檔、備份與還原', async () => {
  await open(); await key('Control+s'); await toast('沒有需要存的修改');
  await row('l1').locator('input').fill('第一版'); await save(); assert.equal(await page.locator('#save-state').textContent(), '已存檔'); assert.equal((await disk()).lines[0].text, '第一版');
  assert.equal((await fs.readdir(`${BACKUPS}/${IDS.demo}`)).length, 1);
  await row('l1').locator('input').fill('沒存的'); await page.locator('#backups').click(); await page.locator('.old').getByRole('button', { name: '還原' }).click(); await dlg('放棄並還原').click();
  const force = dlg('仍要還原'), done = page.locator('#toasts div', { hasText: '已還原' }); await force.or(done).first().waitFor(); if (await force.isVisible()) await force.click(); await done.waitFor();
  assert.equal(await row('l1').locator('input').inputValue(), '等等我們！'); assert.equal((await disk()).lines[0].text, '等等我們！'); assert.ok(await page.locator('#undo').isDisabled());
});
test('遊戲執行中（423）：取消不存、仍要存檔', async () => {
  await page.route('**/api/projects/*', async (r) => (r.request().method() === 'PUT' && !r.request().postDataJSON().force
    ? r.fulfill({ status: 423, json: { error: 'game-running' } }) : r.continue()));
  await open(); await row('l1').locator('input').fill('改'); await page.locator('#save').click(); await dlg('取消').click();
  await until(() => page.locator('#save-state').textContent(), '有修改還沒存檔'); assert.equal((await disk()).lines[0].text, '等等我們！');
  await page.locator('#save').click(); await dlg('仍要存檔').click(); await toast('已存檔'); assert.equal((await disk()).lines[0].text, '改');
});
for (const [choice, text] of [['載入新版本，放棄我的修改', '別人改的'], ['用我的版本覆蓋', '我改的']]) {
  test(`衝突（409）：${choice}`, async () => {
    await open(); await row('l1').locator('input').fill('我改的');
    const p = await disk(); p.lines[0].text = '別人改的'; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
    await page.locator('#save').click(); await dlg(choice).click();
    if (text === '我改的') { const f = dlg('仍要存檔'), d = page.locator('#toasts div', { hasText: '已存檔' }); await f.or(d).first().waitFor(); if (await f.isVisible()) await f.click(); await d.waitFor(); }
    await until(() => row('l1').locator('input').inputValue(), text); await until(() => page.locator('#save-state').textContent(), '已存檔'); assert.equal((await disk()).lines[0].text, text);
  });
}
// 自動存檔。時間用假的時鐘快轉；auto 記下每次自動存檔的內容，answer 可以改掉後端的回答
const autosaves = async (answer = () => null) => {
  const sent = [];
  await page.clock.install();
  await page.route('**/api/status', (r) => { const a = answer(); return a ? r.fulfill({ json: { projectsDir: '', found: true, gameRunning: a.status === 423 } }) : r.fulfill({ json: { projectsDir: '', found: true, gameRunning: false } }); });
  await page.route('**/api/projects/*', async (r) => {
    if (r.request().method() !== 'PUT') return r.continue();
    const body = r.request().postDataJSON(); if (!body.auto) return r.continue();
    sent.push(body); const a = answer(); return a ? r.fulfill(a) : r.continue();
  });
  return sent;
};
const GAME = { status: 423, json: { error: 'game-running' } };
const status = () => page.locator('#save-state').textContent();
const forward = async (sec) => { await page.clock.fastForward(sec * 1000); await page.waitForTimeout(120); };
const gameOff = async () => !(await (await fetch(`${URL_}api/status`)).json()).gameRunning;
test('自動存檔：時間到才存，不影響復原、選取、游標和輸入中的文字', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  const sent = await autosaves(); await open(); assert.equal(await autosave(), '3');
  await forward(400); assert.equal(sent.length, 0); // 沒有修改就不存
  const input = row('l1').locator('input'); await input.focus(); await key('End'); await page.keyboard.type('甲'); await forward(170); assert.equal(sent.length, 0); assert.equal(await status(), '有修改還沒存檔');
  await key('ArrowLeft'); await forward(12); await until(status, (s) => /^已自動存檔 \d\d:\d\d$/.test(s)); assert.equal((await disk()).lines[0].text, '等等我們！甲');
  assert.equal(sent.length, 1); assert.ok(!('force' in sent[0]) || sent[0].force === false); assert.equal(await page.locator('#toasts div').count(), 0);
  assert.deepEqual(await input.evaluate((el) => [document.activeElement === el, el.selectionStart, el.value]), [true, 5, '等等我們！甲']); assert.deepEqual(await on(), ['l1']);
  assert.ok(await page.locator('#undo').isEnabled()); await key('Escape'); await key('Control+z'); assert.equal(await input.inputValue(), '等等我們！'); assert.equal(await status(), '有修改還沒存檔');
  await autosave('1'); await forward(62); await until(status, (s) => s.startsWith('已自動存檔')); assert.equal(sent.length, 2); // 改了立刻生效
  await autosave('0'); await input.fill('乙'); await forward(3600); assert.equal(sent.length, 2); assert.equal(await status(), '有修改還沒存檔');
  await page.goto('about:blank').catch(() => {});
});
test('自動存檔：剛好存檔時正在打字，復原仍是一步', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  await autosaves(); await open(); await autosave('1'); await row('l2').locator('input').fill('先改'); await page.clock.fastForward(59500);
  const input = row('l1').locator('input'); await input.focus(); await key('End');
  await until(async () => { await page.keyboard.type('一'); return (await disk()).lines[0].text; }, (s) => s.endsWith('一')); await page.keyboard.type('二'); // 一直打字，停太久會另起一步
  await key('Escape'); await key('Control+z'); assert.equal(await input.inputValue(), '等等我們！'); assert.equal(await row('l2').locator('input').inputValue(), '先改');
});
test('自動存檔：正在填翻譯時存檔，焦點和篩選不變', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  await autosaves(); await open(); await autosave('1'); await tab('翻譯'); await addLang('ja'); await by('未翻').click(); await cell('l1').click(); await page.keyboard.type('待って'); await page.clock.fastForward(61000); await until(status, (s) => s.startsWith('已自動存檔'));
  assert.equal(await focusedRow(), 'l1'); await page.keyboard.type('よ'); assert.equal(await cell('l1').inputValue(), '待ってよ'); assert.equal((await disk()).translations.ja.l1.text, '待って');
});
test('自動存檔：拖曳中、對話框開著時延後', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  const sent = await autosaves(); await open(); await row('l1').locator('input').fill('改'); await openKeys(); await forward(200); assert.equal(sent.length, 0);
  await closeDialog(); await forward(2); await until(() => sent.length, 1); await until(status, (s) => s.startsWith('已自動存檔'));
  await row('l1').locator('input').fill('再改'); const b = mid(await box('l3')); await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y, { steps: 3 }); await forward(200); assert.equal(sent.length, 1);
  await page.mouse.up(); await forward(2); await until(() => sent.length, 2);
});
test('自動存檔：拖分隔線或面板時延後', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  const sent = await autosaves(); await open(); let n = 0;
  for (const from of [bar(0), panel('stage').locator('.dock-title')]) {
    await row('l1').locator('input').fill(`改${n}`); const b = mid(await from.boundingBox()); await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x + 10, b.y + 30, { steps: 3 }); await forward(200); assert.equal(sent.length, n);
    await page.mouse.up(); await forward(2); await until(() => sent.length, ++n); await until(status, (s) => s.startsWith('已自動存檔'));
  }
});
test('自動存檔：遊戲執行中不寫入、不跳視窗，關閉後自動恢復', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  let game = true; const before = await disk(), sent = await autosaves(() => (game ? GAME : null)); await open(); await row('l1').locator('input').fill('改');
  await forward(182); await until(status, '遊戲執行中，暫停自動存檔'); await forward(600); await forward(600);
  assert.equal(sent.length, 1); assert.ok(!sent[0].force); assert.equal(await page.locator('#dialog').evaluate((d) => d.open), false); assert.deepEqual(await disk(), before);
  game = false; await forward(6); await until(status, (s) => s.startsWith('已自動存檔')); assert.equal((await disk()).lines[0].text, '改'); assert.ok(sent.every((x) => !x.force));
});
test('自動存檔：專案在別處被改過時停止，手動存檔照原本的方式處理', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  const sent = await autosaves(); await open(); await row('l1').locator('input').fill('我改的');
  const p = await disk(); p.lines[0].text = '別人改的'; await fs.writeFile(projectFile('demo'), JSON.stringify(p));
  await forward(182); await until(status, '專案在別處被改過，已停止自動存檔'); await row('l2').locator('input').fill('繼續改'); await forward(900); await forward(900); assert.equal(sent.length, 1); assert.equal((await disk()).lines[0].text, '別人改的');
  await page.locator('#save').click(); await dlg('用我的版本覆蓋').click(); await toast('已存檔'); await until(status, '已存檔'); assert.equal((await disk()).lines[0].text, '我改的');
  await row('l1').locator('input').fill('之後'); await forward(182); await until(status, (s) => s.startsWith('已自動存檔')); // 恢復自動存檔
});
test('自動存檔：其他錯誤顯示在狀態，下次時間到再試；存檔途中手動存檔不會衝突', async (t) => {
  if (!await gameOff()) return t.skip('遊戲正在執行');
  let bad = true; const sent = await autosaves(() => (bad ? { status: 500, json: { error: 'ENOSPC', detail: 112 } } : null)); await open(); await row('l1').locator('input').fill('改');
  await forward(182); await until(status, '自動存檔失敗：磁碟空間不夠'); await forward(100); assert.equal(sent.length, 1); bad = false; await forward(90); await until(status, (s) => s.startsWith('已自動存檔')); assert.equal(sent.length, 2);
  let go; const gate = new Promise((r) => { go = r; }); let slow = false;
  await page.route('**/api/projects/*', async (r) => { if (r.request().method() === 'PUT' && r.request().postDataJSON().auto) { slow = true; await gate; } return r.fallback(); });
  await row('l1').locator('input').fill('自動存這個'); await forward(182); await until(() => slow, true); await row('l1').locator('input').fill('手動存這個'); await key('Control+s'); await page.waitForTimeout(100); go();
  await toast('已存檔'); await until(status, '已存檔'); assert.equal((await disk()).lines[0].text, '手動存這個'); assert.equal(await page.locator('#dialog').evaluate((d) => d.open), false);
});
test('其他存檔錯誤會顯示原因', async () => {
  await page.route('**/api/projects/*', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
  await open(); await row('l1').locator('input').fill('改'); await page.locator('#save').click(); await page.getByText('連不上編輯器，請確認它的視窗還開著').waitFor(); await dlg('關閉').click(); assert.equal(await page.locator('#save-state').textContent(), '有修改還沒存檔');
});
test('未存離開：清單前詢問、重新整理會攔、__dnlDirty', async () => {
  await open(); assert.equal(await page.evaluate(() => window.__dnlDirty()), false);
  await row('l1').locator('input').fill('改'); assert.equal(await page.evaluate(() => window.__dnlDirty()), true);
  const asked = page.waitForEvent('dialog'); const reload = page.reload().catch(() => {}); const d = await asked; assert.equal(d.type(), 'beforeunload'); await d.dismiss(); await Promise.race([reload, page.waitForTimeout(300)]);
  await page.locator('#back').click(); await dlg('取消').click(); assert.equal(await count(), 11);
  await page.locator('#back').click(); await dlg('不存檔').click(); await page.locator('.card').first().waitFor(); assert.equal((await disk()).lines[0].text, '等等我們！');
  assert.equal(await page.evaluate(() => window.__dnlDirty()), false);
});
test('播放時時間軸跟著捲動、跳到封面、超過 200 句時擋下新增', async () => {
  await open(); await page.waitForTimeout(600); await page.locator('#zoom').fill('100'); await page.locator('#zoom').evaluate((el) => el.blur());
  await key(' '); await until(() => page.locator('#tl').evaluate((el) => el.scrollLeft), (x) => x > 300, 6000); await key(' ');
  await tab('專案資訊'); await page.getByRole('button', { name: '跳到 0:02.000' }).click(); assert.equal(await clock(), '0:02.000');
  await page.goto('about:blank'); await open('big'); assert.equal(await count(), 300); await key('n'); await toast('台詞上限是 200 句'); assert.equal(await count(), 300);
  await tab('檢查'); await page.getByText('台詞共 300 句，上限是 200 句').waitFor();
});
