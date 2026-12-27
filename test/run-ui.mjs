// 畫面的端對端測試：node test/run-ui.mjs [dist|dev]。用 headless Edge 操作，專案是 test/demo 的複本。
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, startBackend } from '../dev/backend.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), dev = process.argv[2] === 'dev';
const servers = [await startBackend()];
if (dev) servers.push(await start(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js')], '127.0.0.1:5321/'));
const child = spawn(process.execPath, ['--test', '--test-reporter=spec', path.join(root, 'test/ui.e2e.mjs')], { stdio: 'inherit', env: { ...process.env, DNL_URL: `http://127.0.0.1:${dev ? 5321 : 5311}/` } });
child.on('exit', (code) => { for (const s of servers) { s.removeAllListeners('exit'); s.kill(); } process.exit(code ?? 1); });
