// 更新簽章用的金鑰。私鑰放在專案外，密碼每次由使用者輸入，不寫進檔案、參數或畫面。
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEY_FILE = process.env.DNL_SIGNING_KEY ?? path.join(os.homedir(), 'dnl-signing', 'dnl-update.key');
export const PUBLIC_FILE = process.env.DNL_PUBLIC_KEY ?? path.join(root, 'src-tauri', 'update-key.pub');

let piped;
export async function askPassword(question) {
  process.stdout.write(question);
  if (!process.stdin.isTTY) { // 測試時從管線讀
    piped ??= readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();
    const { value } = await piped.next(); process.stdout.write('\n');
    return value ?? '';
  }
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    let text = '';
    const read = (part) => {
      for (const c of part) {
        if (c === '\x03') { process.stdout.write('\n'); process.exit(1); }
        if (c === '\r' || c === '\n') { process.stdin.off('data', read); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); resolve(text); return; }
        if (c === '\b' || c === '\x7f') { if (text) { text = text.slice(0, -1); process.stdout.write('\b \b'); } } else if (c >= ' ') { text += c; process.stdout.write('*'); }
      }
    };
    process.stdin.on('data', read);
  });
}

// 密碼從管線交給簽章工具，不出現在指令列，別的程式和系統紀錄都看不到
export function signer(args, password) {
  const code = `import { run } from '@tauri-apps/cli'; import { text } from 'node:stream/consumers'; await run(['signer', ...JSON.parse(await text(process.stdin))], 'tauri');`;
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (name.startsWith('TAURI_')) delete env[name];
  const [what, ...rest] = args;
  const input = JSON.stringify([what, '-p', password, ...rest]);
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, env, input, encoding: 'utf8' }).status === 0;
}
export const stop = (text) => { console.error(`\n${text}`); process.exit(1); };
