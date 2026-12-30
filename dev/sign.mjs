// 替打包好的 exe 簽名，並產生 latest.json：npm run sign。要先跑過 npm run release。
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { KEY_FILE, PUBLIC_FILE, askPassword, root, signer, stop } from './signing.mjs';

const { name, version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const dist = process.env.DNL_DIST ?? path.join(root, 'dist'), exe = path.join(dist, `${name}-${version}-win-x64.exe`), sig = `${exe}.sig`;
const read = (file, missing) => fs.readFile(file).catch(() => stop(missing));

const bytes = await read(exe, `找不到 ${exe}\n請先執行 npm run release。`);
const key = (await read(PUBLIC_FILE, '找不到公鑰。')).toString('utf8').trim();
if (!key) stop('還沒有公鑰。請先執行 npm run key，再重新執行 npm run release。');
if (!bytes.includes(key)) stop('這個 exe 裡沒有目前的公鑰，簽了也不能更新。請重新執行 npm run release。');
await read(KEY_FILE, `找不到私鑰：${KEY_FILE}\n換過電腦的話，請把備份放回這個位置。`);
const [first, ...notes] = (await read(path.join(root, 'dev', '更新內容.txt'), '找不到 dev/更新內容.txt。')).toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
if (first.trim() !== version) stop(`dev/更新內容.txt 的第一行是 ${first.trim()}，和這次的版本 ${version} 不同，請先更新內容。`);

await fs.rm(sig, { force: true });
if (!signer(['sign', '-f', KEY_FILE, '--app-version', version, exe], await askPassword(`替 ${version} 簽名。密碼：`))) stop('簽名沒有成功，請確認密碼。');
const text = Buffer.from(await fs.readFile(sig, 'utf8'), 'base64').toString('utf8');
if (!verify(text)) { await fs.rm(sig, { force: true }); stop('簽章和編輯器裡的公鑰不符，可能用錯了私鑰。簽章已經刪掉。'); }
await fs.writeFile(sig, text);
await fs.writeFile(path.join(dist, 'latest.json'), `${JSON.stringify({ version, notes: notes.join('\n').trim() }, null, 2)}\n`);
console.log(`\n簽好了，也確認過編輯器認得這個簽章。發布時一起上傳：\n  ${name}-${version}-win-x64.zip\n  ${path.basename(exe)}\n  ${path.basename(sig)}\n  latest.json`);

// 和編輯器做一樣的檢查：檔案的簽章，以及包含版本的說明
function verify(minisig) {
  const lines = minisig.trim().split(/\r?\n/), pub = Buffer.from(key, 'base64'), s = Buffer.from(lines[1], 'base64');
  const publicKey = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub.subarray(10)]), format: 'der', type: 'spki' });
  const comment = lines[2].replace(/^trusted comment: /, ''), hash = crypto.createHash('blake2b512').update(bytes).digest();
  return s.subarray(0, 2).toString() === 'ED' && s.subarray(2, 10).equals(pub.subarray(2, 10)) && comment.split('\t').includes(`version:${version}`)
    && crypto.verify(null, hash, publicKey, s.subarray(10)) && crypto.verify(null, Buffer.concat([s.subarray(10), Buffer.from(comment)]), publicKey, Buffer.from(lines[3], 'base64'));
}
