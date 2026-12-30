// 產生更新簽章用的金鑰，只需要做一次：npm run key。
import fs from 'node:fs/promises';
import path from 'node:path';
import { KEY_FILE, PUBLIC_FILE, askPassword, root, signer, stop } from './signing.mjs';

const exists = (file) => fs.access(file).then(() => true, () => false);
if (!path.relative(root, KEY_FILE).startsWith('..') && !path.isAbsolute(path.relative(root, KEY_FILE))) stop('私鑰不能放在專案資料夾裡。');
if (await exists(KEY_FILE)) stop(`已經有金鑰了：${KEY_FILE}\n換掉它的話，已經安裝的編輯器就不能再自動更新，所以這裡不會覆蓋。`);

console.log(`私鑰會放在：${KEY_FILE}\n請設定密碼，至少 8 個字。忘記的話沒有辦法找回。\n`);
const password = await askPassword('密碼：');
if (password.length < 8) stop('密碼太短，沒有產生金鑰。');
if (await askPassword('再輸入一次：') !== password) stop('兩次的密碼不同，沒有產生金鑰。');

await fs.mkdir(path.dirname(KEY_FILE), { recursive: true });
if (!signer(['generate', '--ci', '-w', KEY_FILE], password) || !await exists(KEY_FILE)) stop('沒有產生成功。');
// 確認真的有密碼保護，而且用這個密碼簽得了
const probe = `${KEY_FILE}.test`;
await fs.writeFile(probe, 'test');
const locked = !signer(['sign', '-f', KEY_FILE, probe], ''), works = signer(['sign', '-f', KEY_FILE, probe], password);
for (const file of [probe, `${probe}.sig`]) await fs.rm(file, { force: true });
if (!locked || !works) {
  for (const file of [KEY_FILE, `${KEY_FILE}.pub`]) await fs.rm(file, { force: true });
  stop('產生的金鑰沒有通過檢查，已經刪掉。請再試一次。');
}
const text = Buffer.from(await fs.readFile(`${KEY_FILE}.pub`, 'utf8'), 'base64').toString('utf8');
await fs.writeFile(PUBLIC_FILE, text.trim().split(/\r?\n/).at(-1));
console.log(`\n好了。\n私鑰：${KEY_FILE}（不要給任何人，現在就備份）\n公鑰已經放進：${PUBLIC_FILE}（可以公開）`);
