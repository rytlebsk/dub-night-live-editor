import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../dev/server.js';

const ID = '11111111-2222-3333-4444-555555555555';
const original = {
  id: ID, title: '舊標題', language: 'ja', durationMs: 5000, video: 'video.webm', futureField: { keep: true },
  characters: [{ id: 'c1', name: '甲', color: '#ffd76a' }],
  lines: [{ id: 'l1', start_ms: 0, end_ms: 1000, character: 'c1', text: '哈囉', unknown: 7 }], editedAt: 1,
  workshopId: '999',
};

async function setup(t, game = { on: false }, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dnl-test-'));
  const projectsDir = path.join(root, 'editor-projects'), backupsDir = path.join(root, 'backups');
  await fs.mkdir(path.join(projectsDir, ID), { recursive: true });
  const file = path.join(projectsDir, ID, 'project.json');
  await fs.writeFile(file, JSON.stringify(original, null, 2));
  await fs.writeFile(path.join(projectsDir, ID, 'video.webm'), '0123456789');
  await fs.writeFile(path.join(root, 'secret.json'), 'secret');
  const server = createServer({ projectsDir, backupsDir, isGameRunning: async () => game.on, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.closeAllConnections(); server.close(); await fs.rm(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (method, url, body, headers = { 'X-DNL-Editor': '1' }) => {
    const r = await fetch(base + url, { method, headers, body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  return { root, file, backupsDir, base, send, port: server.address().port, disk: async () => JSON.parse(await fs.readFile(file, 'utf8')) };
}

test('存檔：改得到可編輯欄位，保留其他欄位，並留下備份', async (t) => {
  const s = await setup(t);
  const { data } = await s.send('GET', `/api/projects/${ID}`);
  const project = { ...data.project, title: '新標題', video: '../../evil', workshopId: undefined };
  const saved = await s.send('PUT', `/api/projects/${ID}`, { base: data.hash, project });
  assert.equal(saved.status, 200);
  const disk = await s.disk();
  assert.equal(disk.title, '新標題');
  assert.equal(disk.video, 'video.webm');
  assert.equal(disk.workshopId, '999');
  assert.deepEqual(disk.futureField, { keep: true });
  assert.equal(disk.lines[0].unknown, 7);
  const [name] = await fs.readdir(path.join(s.backupsDir, ID));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(s.backupsDir, ID, name), 'utf8')), original);
  assert.deepEqual((await fs.readdir(path.dirname(s.file))).filter((f) => f.endsWith('.tmp')), []);
});

test('存檔：外部改過、遊戲開著、資料壞掉都不會寫入', async (t) => {
  const game = { on: false };
  const s = await setup(t, game);
  const { data } = await s.send('GET', `/api/projects/${ID}`);
  const put = (extra) => s.send('PUT', `/api/projects/${ID}`, { base: data.hash, project: data.project, ...extra });
  assert.equal((await put({ base: 'stale' })).status, 409);
  assert.equal((await put({ project: { ...data.project, characters: [] } })).status, 400);
  assert.equal((await put({ project: undefined })).status, 400);
  game.on = true;
  assert.equal((await put()).data.error, 'game-running');
  assert.deepEqual(await s.disk(), original);
  assert.equal((await put({ force: true })).status, 200);
});

// 連續存檔用：存一次、列出備份的標題（由舊到新）
async function saver(s) {
  let { hash, project } = (await s.send('GET', `/api/projects/${ID}`)).data;
  const put = async (title, extra) => { const r = await s.send('PUT', `/api/projects/${ID}`, { base: hash, project: { ...project, title }, ...extra }); if (r.status === 200) hash = r.data.hash; return r; };
  const kept = async () => (await s.send('GET', `/api/projects/${ID}/backups`)).data.map((b) => b.title).reverse();
  const reload = async () => { ({ hash, project } = (await s.send('GET', `/api/projects/${ID}`)).data); };
  return { put, kept, reload };
}
test('自動存檔：連續多次只備份一次，手動存的和外面改的版本一定有備份', async (t) => {
  const s = await setup(t), { put, kept, reload } = await saver(s);
  for (let i = 1; i <= 120; i++) assert.equal((await put(`自動${i}`, { auto: true })).status, 200);
  assert.deepEqual(await kept(), ['舊標題']); assert.equal((await s.disk()).title, '自動120');
  await put('手動', {}); assert.deepEqual(await kept(), ['舊標題', '自動120']);
  await put('自動a', { auto: true }); await put('自動b', { auto: true }); assert.deepEqual(await kept(), ['舊標題', '自動120', '手動']);
  await fs.writeFile(s.file, JSON.stringify({ ...await s.disk(), title: '遊戲改的' }, null, 2));
  assert.equal((await put('自動c', { auto: true })).status, 409); assert.equal((await s.disk()).title, '遊戲改的');
  await reload(); await put('自動d', { auto: true }); assert.deepEqual(await kept(), ['舊標題', '自動120', '手動', '遊戲改的']);
});
test('自動存檔：隔一段時間會再備份；寫入失敗不會重複備份同一版', async (t) => {
  const s = await setup(t, undefined, { autoBackupMs: 60 }), { put, kept } = await saver(s);
  await put('自動1', { auto: true }); await new Promise((r) => { setTimeout(r, 90); }); await put('自動2', { auto: true }); assert.deepEqual(await kept(), ['舊標題', '自動1']);
  await put('手動', {}); const temp = `${s.file}.dnl-editor.tmp`; await fs.mkdir(temp); // 擋住寫入
  for (let i = 0; i < 5; i++) assert.equal((await put('寫不進去', { auto: true })).status, 500);
  assert.deepEqual(await kept(), ['舊標題', '自動1', '自動2', '手動']); await fs.rmdir(temp);
  await fs.rm(path.join(s.backupsDir, ID), { recursive: true }); await put('自動3', { auto: true }); assert.deepEqual(await kept(), ['手動']); // 備份被刪掉就再留一份
});
test('自動存檔：遊戲開著時不寫入，帶 force 也不行', async (t) => {
  const s = await setup(t, { on: true }), { put, kept } = await saver(s);
  for (const extra of [{ auto: true }, { auto: true, force: true }]) assert.equal((await put('自動', extra)).data.error, 'game-running');
  assert.deepEqual(await s.disk(), original); assert.deepEqual(await kept(), []);
});

test('兩個分頁同時存檔，只有一個成功', async (t) => {
  const s = await setup(t);
  const { data } = await s.send('GET', `/api/projects/${ID}`);
  const all = await Promise.all(['A', 'B'].map((title) => s.send('PUT', `/api/projects/${ID}`, { base: data.hash, project: { ...data.project, title } })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409]);
});

test('還原備份：內容回來，工作坊編號不會被舊備份蓋掉', async (t) => {
  const s = await setup(t);
  const first = (await s.send('GET', `/api/projects/${ID}`)).data;
  await s.send('PUT', `/api/projects/${ID}`, { base: first.hash, project: { ...first.project, title: '改壞了', lines: [] } });
  await fs.writeFile(s.file, JSON.stringify({ ...await s.disk(), workshopId: '12345' }, null, 2));
  const now = (await s.send('GET', `/api/projects/${ID}`)).data;
  const list = (await s.send('GET', `/api/projects/${ID}/backups`)).data;
  assert.equal(list.length, 1);
  assert.equal((await s.send('POST', `/api/projects/${ID}/backups/${list[0].name}/restore`, { base: now.hash })).status, 200);
  const disk = await s.disk();
  assert.deepEqual([disk.title, disk.lines.length, disk.workshopId], ['舊標題', 1, '12345']);
});

test('影音支援分段讀取', async (t) => {
  const s = await setup(t);
  const get = (range) => fetch(`${s.base}/media/${ID}/video.webm`, { headers: range ? { Range: range } : {} });
  const part = await get('bytes=2-4');
  assert.deepEqual([part.status, part.headers.get('content-range'), await part.text()], [206, 'bytes 2-4/10', '234']);
  assert.equal(await (await get('bytes=-3')).text(), '789');
  assert.equal((await get('bytes=50-')).status, 416);
  assert.equal(await (await get()).text(), '0123456789');
});

test('不能讀到專案以外的檔案，也不接受外站請求', async (t) => {
  const s = await setup(t);
  for (const url of ['/media/..%2F..%2Fx/video.webm', `/media/${ID}/..%2F..%2F..%2Fsecret.json`, `/media/${ID}/project.json`, `/api/projects/${ID}/backups/..%2Fx.json`]) {
    assert.ok((await fetch(s.base + url)).status >= 400, url);
  }
  assert.equal((await s.send('PUT', `/api/projects/${ID}`, {}, {})).status, 403);
  const status = await new Promise((resolve) => http.get({ port: s.port, host: '127.0.0.1', path: '/api/projects', headers: { Host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(status, 403);
});

test('頭像只收 PNG', async (t) => {
  const s = await setup(t);
  assert.equal((await s.send('POST', `/api/projects/${ID}/portrait`, Buffer.from('<svg>'))).status, 400);
  const ok = await s.send('POST', `/api/projects/${ID}/portrait`, Buffer.from('89504e470d0a1a0a00', 'hex'));
  assert.match(ok.data.file, /^portraits\/p-\d+\.png$/);
});
