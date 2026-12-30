// 語言的畫面測試：假語言和每種正式的語言同時跑，各用自己的資料夾和連接埠。用的是編譯好的 dist-ui。
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES } from '../src/i18n/locales.ts';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'languages.e2e.mjs');
const only = process.argv.slice(2), names = ['pseudo', ...Object.keys(LOCALES).filter((c) => c !== 'zh-TW')].filter((n) => !only.length || only.includes(n));
const codes = await Promise.all(names.map((name, i) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--test', '--test-reporter=spec', file], { env: { ...process.env, DNL_PART: `${9 + i}/20`, ...(name === 'pseudo' ? {} : { DNL_LANGUAGE: name }) }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('exit', (code) => { console.log(out); resolve(code ?? 1); });
})));
process.exit(codes.some(Boolean) ? 1 : 0);
