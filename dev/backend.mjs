// 開發用後端：從 test/demo 複製專案到 .test，再用 dev/server.js 開在 5311（可以用環境變數 DNL_PORT 換）。絕不碰真實專案。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = 'demo0001-0000-4000-8000-000000000001';
// DNL_PART 是 n/份數：畫面測試同時開幾份時，各用自己的資料夾和連接埠
const part = Number((process.env.DNL_PART ?? '0').split('/')[0]), HOME = path.join(ROOT, '.test', ...(part ? [`part-${part}`] : []));
export const PORT = Number(process.env.DNL_PORT ?? 5311) + part, PROJECTS = path.join(HOME, 'editor-projects'), BACKUPS = path.join(HOME, 'backups');
export const IDS = { demo: DEMO, rich: 'rich0001', big: 'big00300' };

const demoFile = path.join(ROOT, 'test', 'demo', 'project.json');
const variants = {
  demo: (p) => p,
  // 有字幕、翻譯、效果、重疊、草稿的專案，用來對照各種畫面
  rich: (p) => ({
    ...p, title: '各種狀況', workshopId: '123', tags: ['anime', 'music'], customTags: ['合唱'], editedAt: p.editedAt - 1000,
    subtitles: [{ start_ms: 1000, end_ms: 2800, text: 'Wait for us!' }, { start_ms: 5000, end_ms: 6800, text: '(MUSIC)' }, { start_ms: 9000, end_ms: 10800, text: 'Take your time' }],
    translations: { ja: { l1: { text: '待ってよ！', src: '等等我們！' } } },
    lines: [
      ...p.lines.map((l) => (l.id === 'l1' ? { ...l, emotion: '著急', fade_in_ms: 300, fx: [{ tool: 'reverb', params: { level: 0.5, size: 0.3 } }, { tool: 'pan', params: { position: 0.2 } }, { tool: 'pitch', params: { shift: 0.7 } }] } : l)),
      { id: 'x1', start_ms: 2500, end_ms: 4000, character: 'c1', text: '重疊的一句', draft: true },
      { id: 'x2', start_ms: 12000, end_ms: 12200, character: 'c2', text: '' },
    ],
  }),
  big: (p) => ({
    ...p, title: '三百句', editedAt: p.editedAt - 2000,
    lines: Array.from({ length: 300 }, (_, i) => ({ id: `b${i}`, start_ms: i * 130, end_ms: i * 130 + 380, character: p.characters[i % 3].id, text: `第 ${i + 1} 句台詞`, draft: false })),
  }),
};

export const projectFile = (key) => path.join(PROJECTS, IDS[key], 'project.json');
export async function reset() {
  const p = JSON.parse(await fs.readFile(demoFile, 'utf8'));
  await fs.rm(BACKUPS, { recursive: true, force: true });
  for (const [key, make] of Object.entries(variants)) await fs.writeFile(projectFile(key), JSON.stringify({ ...make(structuredClone(p)), id: IDS[key] }, null, 2));
}

const portFree = (port) => new Promise((resolve) => { const s = net.createServer().on('error', () => resolve(false)); s.listen(port, '127.0.0.1', () => s.close(() => resolve(true))); });
export async function startBackend() {
  if (!await portFree(PORT)) { console.error(`連接埠 ${PORT} 已經有程式在用，可能是另一個測試還在跑。可以等它結束，或設定環境變數 DNL_PORT 換一個，例如 5411。`); process.exit(1); }
  for (const id of Object.values(IDS)) await fs.cp(path.dirname(demoFile), path.join(PROJECTS, id), { recursive: true });
  await reset();
  return start(process.execPath, [path.join(ROOT, 'dev', 'server.js'), '--no-open', '--port', String(PORT), '--projects', PROJECTS, '--backups', BACKUPS], `127.0.0.1:${PORT}/`);
}

// 等到程式印出網址才算啟動完成
export function start(command, args, ready) {
  const child = spawn(command, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => { out += d; if (out.replace(/\x1b\[[\d;]*m/g, '').includes(ready)) { clearTimeout(timer); resolve(child); } });
    child.on('exit', (code) => reject(new Error(`${args[0]} 結束了（${code}）：${out}`)));
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${args[0]} 沒有啟動在 ${ready}：${out}`)); }, 20000);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) { await startBackend(); console.log('後端：', `http://127.0.0.1:${PORT}/`, '專案：', PROJECTS); }
