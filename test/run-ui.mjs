// 畫面的端對端測試：node test/run-ui.mjs [dist|dev] [份數]。用 headless Edge 操作，專案是 test/demo 的複本。
// 預設分成 4 份同時跑；dev 只有一個 Vite，所以只跑一份。
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../dev/backend.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), dev = process.argv[2] === 'dev';
const parts = dev ? 1 : Number(process.argv[3] ?? 4);
const servers = dev ? [await start(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js')], '127.0.0.1:5321/')] : [];

function run(part, port) {
  const env = { ...process.env, DNL_PART: `${part}/${parts}`, DNL_URL: `http://127.0.0.1:${dev ? 5321 : port}/` };
  const child = spawn(process.execPath, ['--test', '--test-reporter=spec', path.join(root, 'test/ui.e2e.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  return new Promise((resolve) => { child.on('exit', (code) => { console.log(out); resolve(code ?? 1); }); }); // 一份跑完再一起印，才不會混在一起
}
const jobs = [];
for (let part = 0; part < parts; part++) {
  process.env.DNL_PART = `${part}/${parts}`; // backend.mjs 載入時決定這一份的資料夾和連接埠
  const { PORT, startBackend } = await import(`../dev/backend.mjs?part=${part}`);
  servers.push(await startBackend());
  jobs.push(run(part, PORT));
}
const codes = await Promise.all(jobs);
for (const s of servers) { s.removeAllListeners('exit'); s.kill(); }
const failed = codes.filter(Boolean).length;
console.log(failed ? `${parts} 份裡有 ${failed} 份失敗` : `${parts} 份全部通過`);
process.exit(failed ? 1 : 0);
