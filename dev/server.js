// Dub Night Live 專案編輯器的本機伺服器。只聽 127.0.0.1，不需要安裝任何套件。
import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { overlay, structureErrors } from '../src/core/core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), UI = process.env.DNL_UI ?? path.join(ROOT, 'dist-ui'); // 語言測試用另外編譯的畫面
const KEEP_BACKUPS = 100;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webm': 'video/webm', '.mp4': 'video/mp4', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

class HttpError extends Error {
  constructor(status, code, detail) { super(code); this.status = status; this.code = code; this.detail = detail; }
}

// 只回傳代碼，說明由畫面依語言顯示
const problemOf = (e) => ({ error: e.code ?? 'server', detail: e.detail ?? e.errno });

const hashOf = (text) => createHash('sha256').update(text).digest('hex');
const exists = (file) => fs.access(file).then(() => true, () => false);

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'too-large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

let gameCache = { at: 0, value: false };
function gameRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  if (Date.now() - gameCache.at < 2000) return Promise.resolve(gameCache.value);
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Dub Night Live.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) => {
      gameCache = { at: Date.now(), value: !err && out.toLowerCase().includes('dub night live.exe') };
      resolve(gameCache.value);
    });
  });
}

// 紀錄的檔案、大小上限和內容清理只在 Rust 版，這裡只留在記憶體，給畫面測試用
export function createServer({ projectsDir, backupsDir, isGameRunning = gameRunning, autoBackupMs = 600000 }) {
  let log = '';
  const dirOf = (id) => {
    if (!/^[\w-]{1,64}$/.test(id)) throw new HttpError(400, 'bad-id');
    return path.join(projectsDir, id);
  };

  async function load(id) {
    let text;
    try { text = await fs.readFile(path.join(dirOf(id), 'project.json'), 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') throw new HttpError(404, 'not-found'); throw e; }
    try { return { text, project: JSON.parse(text), hash: hashOf(text) }; }
    catch { throw new HttpError(422, 'broken'); }
  }

  async function backup(id, text) {
    const dir = path.join(backupsDir, id);
    await fs.mkdir(dir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await fs.writeFile(path.join(dir, name), text);
    const all = (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) await fs.unlink(path.join(dir, old));
    return path.join(dir, name);
  }

  // 先備份再寫暫存檔、最後改名，寫到一半斷電也不會留下半個 project.json。
  // 同一個專案的寫入排隊進行，兩個分頁同時存檔時，後到的會看到版本已變。
  const queues = new Map();
  // 每個專案最近一次備份的時間、內容和檔案，以及自動存檔最後寫入的版本
  const notes = new Map();
  function store(id, edited, { base, force, auto }) {
    const job = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const errors = structureErrors(edited);
      if (errors.length) throw new HttpError(400, 'invalid', errors.slice(0, 3));
      const disk = await load(id);
      if (disk.hash !== base) throw new HttpError(409, 'changed');
      const forced = force === true && auto !== true; // 自動存檔不能強制寫入
      if (!forced && await isGameRunning()) throw new HttpError(423, 'game-running');
      const project = { ...overlay(disk.project, edited), editedAt: Date.now() };
      const text = JSON.stringify(project, null, 2);
      // 自動存檔很頻繁，每次都備份會把舊備份擠掉。要覆蓋的是自動存檔自己剛寫的、而且不久前備份過，
      // 或是同一個版本已經備份過（上次寫入失敗），才略過；手動存的和遊戲改的版本一定會備份。
      let note = notes.get(id);
      const recent = note && disk.hash === note.written && performance.now() - note.at < autoBackupMs;
      if (!(auto === true && (recent || (note?.hash === disk.hash && await exists(note.file))))) {
        note = { file: await backup(id, disk.text), hash: disk.hash, at: performance.now(), written: null };
        notes.set(id, note);
      }
      const file = path.join(dirOf(id), 'project.json');
      await fs.writeFile(`${file}.dnl-editor.tmp`, text);
      await fs.rename(`${file}.dnl-editor.tmp`, file);
      const hash = hashOf(text);
      note.written = auto === true ? hash : null;
      return { project, hash };
    });
    queues.set(id, job);
    return job;
  }

  async function list() {
    const entries = await fs.readdir(projectsDir, { withFileTypes: true }).catch(() => []);
    const out = [];
    for (const e of entries) {
      if (!e.isDirectory() || !/^[\w-]{1,64}$/.test(e.name)) continue;
      try {
        const { project: p } = await load(e.name);
        out.push({
          id: e.name, title: p.title, durationMs: p.durationMs, lines: p.lines.length, editedAt: p.editedAt,
          characters: p.characters.map(({ name, color }) => ({ name, color })), workshopId: p.workshopId,
        });
      } catch (err) {
        if (err.code !== 'not-found') out.push({ id: e.name, title: e.name, problem: err instanceof TypeError ? { error: 'incomplete' } : problemOf(err) });
      }
    }
    return out.sort((a, b) => (b.editedAt ?? 0) - (a.editedAt ?? 0));
  }

  async function sendFile(req, res, file, cache = 'no-cache') {
    const stat = await fs.stat(file).catch(() => null);
    if (!stat?.isFile()) throw new HttpError(404, 'no-file');
    const head = {
      'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff',
    };
    let start = 0, end = stat.size - 1, status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
      else start = Math.max(0, stat.size - Number(range[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
      status = 206;
      head['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    head['Content-Length'] = Math.max(0, end - start + 1);
    res.writeHead(status, head);
    if (req.method === 'HEAD' || stat.size === 0) return res.end();
    const stream = createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  async function thumb(id) {
    const { project } = await load(id);
    const wanted = [
      path.join(projectsDir, '..', 'thumbs', `edit-${id}-at-${project.thumbnailMs}.jpg`),
      path.join(dirOf(id), 'workshop-preview.jpg'),
      path.join(projectsDir, '..', 'thumbs', `editor-test-${id}.jpg`),
    ];
    for (const file of wanted) if (await exists(file)) return file;
    throw new HttpError(404, 'no-thumb');
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const json = (data) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    const body = async (limit = 5e6) => {
      try { return JSON.parse((await readBody(req, limit)).toString('utf8')); }
      catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'bad-json'); }
    };
    const is = (method, ...shape) => (req.method === method || (method === 'GET' && req.method === 'HEAD'))
      && parts.length === shape.length && shape.every((s, i) => s === null || s === parts[i]);

    if (is('GET', 'api', 'status')) return json({ projectsDir, found: await exists(projectsDir), gameRunning: await isGameRunning() });
    if (is('GET', 'api', 'about')) return json({ version: '0.0.0', windows: '10.0.0', webview2: '1.0' });
    if (is('GET', 'api', 'log')) return json({ text: log });
    if (is('POST', 'api', 'log')) { for (const e of (await body(1e6)).events ?? []) log += `${JSON.stringify(e)}\n`; return json({}); }
    if (is('DELETE', 'api', 'log')) { log = ''; return json({}); }
    if (is('GET', 'api', 'window')) return json({ maximized: false }); // 視窗按鈕只在外殼裡有作用
    if (is('POST', 'api', 'window', null)) return json({ maximized: false });
    if (is('POST', 'api', 'log', 'open') || is('POST', 'api', 'ready')) return json({});
    if (is('POST', 'api', 'update', 'check')) return json({ supported: false, found: null }); // 更新只在 Rust 版，畫面測試自己攔下這些請求
    if (is('GET', 'api', 'projects')) return json(await list());
    if (is('GET', 'api', 'projects', null)) { const { project, hash } = await load(parts[2]); return json({ project, hash }); }
    if (is('PUT', 'api', 'projects', null)) { const b = await body(); return json(await store(parts[2], b.project, b)); }
    if (is('GET', 'api', 'projects', null, 'thumb')) return sendFile(req, res, await thumb(parts[2]));
    if (is('POST', 'api', 'projects', null, 'portrait')) {
      await load(parts[2]);
      const png = await readBody(req, 8e6);
      if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new HttpError(400, 'not-png');
      const dir = path.join(dirOf(parts[2]), 'portraits');
      await fs.mkdir(dir, { recursive: true });
      const name = `p-${Date.now()}.png`;
      await fs.writeFile(path.join(dir, name), png, { flag: 'wx' });
      return json({ file: `portraits/${name}` });
    }
    if (is('GET', 'api', 'projects', null, 'backups')) {
      dirOf(parts[2]);
      const dir = path.join(backupsDir, parts[2]);
      const names = (await fs.readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).sort().reverse();
      const out = [];
      for (const name of names) {
        try {
          const p = JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));
          out.push({ name, editedAt: p.editedAt, title: p.title, lines: p.lines.length, characters: p.characters.length });
        } catch { /* 壞掉的備份不列出 */ }
      }
      return json(out);
    }
    if (is('POST', 'api', 'projects', null, 'backups', null, 'restore')) {
      dirOf(parts[2]);
      if (!/^[\w-]+\.json$/.test(parts[4])) throw new HttpError(400, 'bad-name');
      const text = await fs.readFile(path.join(backupsDir, parts[2], parts[4]), 'utf8').catch(() => { throw new HttpError(404, 'no-backup'); });
      const b = await body();
      let project;
      try { project = JSON.parse(text); } catch { throw new HttpError(500, 'broken-backup'); }
      return json(await store(parts[2], project, { base: b.base, force: b.force }));
    }
    if (req.method === 'GET' && parts[0] === 'media' && (parts.length === 3 || (parts.length === 4 && parts[2] === 'portraits'))) {
      const name = parts.at(-1);
      if (!/^[\w-][\w.-]*\.(webm|mp4|ogg|opus|wav|png|jpe?g|webp)$/i.test(name)) throw new HttpError(404, 'no-file');
      return sendFile(req, res, path.join(dirOf(parts[1]), ...parts.slice(2)));
    }
    if (is('GET')) return sendFile(req, res, path.join(UI, 'index.html'));
    if (req.method === 'GET' && (parts.length === 1 || (parts.length === 2 && parts[0] === 'assets')) && /^[\w-]+\.(js|css|png)$/.test(parts.at(-1))) return sendFile(req, res, path.join(UI, ...parts));
    throw new HttpError(404, 'no-route');
  }

  return http.createServer(async (req, res) => {
    try {
      // 擋掉其他網站透過瀏覽器偷打這個伺服器（DNS rebinding 與跨站請求）。
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) throw new HttpError(403, 'host');
      if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-dnl-editor'] !== '1') throw new HttpError(403, 'origin');
      await route(req, res);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (!(e instanceof HttpError)) console.error(e);
      res.writeHead(e.status ?? (e instanceof URIError ? 400 : 500), { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(problemOf(e)));
    }
  });
}

function main() {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const projectsDir = path.resolve(arg('--projects') ?? path.join(process.env.APPDATA ?? '', 'dub-night-live', 'editor-projects'));
  const backupsDir = path.resolve(arg('--backups') ?? path.join(ROOT, 'backups'));
  const server = createServer({ projectsDir, backupsDir });
  let port = Number(arg('--port') ?? 5178);
  const last = port + 10;
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && port < last) server.listen(++port, '127.0.0.1');
    else { console.error(`無法啟動：${e.message}`); process.exit(1); }
  });
  server.on('listening', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log(`Dub Night Live 專案編輯器：${url}\n專案資料夾：${projectsDir}\n備份資料夾：${backupsDir}\n\n關閉這個視窗就會停止編輯器。`);
    if (!process.argv.includes('--no-open') && process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], { windowsHide: true });
  });
  // 由桌面啟動程式帶起時，啟動程式一結束（輸入管線關閉）就收尾：處理完進行中的存檔再退出。
  if (process.argv.includes('--with-parent')) {
    process.stdin.resume().on('end', () => {
      server.close(() => process.exit(0));
      server.closeIdleConnections();
      setTimeout(() => process.exit(0), 5000).unref();
    });
  }
  server.listen(port, '127.0.0.1');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
