// 把建好的 exe 和說明壓成 zip，放在 dist。用 npm run release 執行。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NAME = 'Dub Night Live Editor', root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { name, version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist'), folder = `${name}-${version}`, out = path.join(dist, folder), zip = path.join(dist, `${folder}-win-x64.zip`);
const exe = path.join(root, 'src-tauri/target/release', `${NAME}.exe`), bytes = await fs.readFile(exe), user = os.userInfo().username.toLowerCase();
if (['latin1', 'utf16le'].some((e) => bytes.toString('latin1').toLowerCase().includes(Buffer.from(user, e).toString('latin1')))) throw new Error('exe 裡有使用者名稱，不打包。請用 npm run build 重新編譯。');
if (bytes.includes('dnl-update-test-build')) throw new Error('這是測試更新用的 exe，來源、公鑰或版本號不是正式的，不打包。請用 npm run build 重新編譯。');
const key = (await fs.readFile(path.join(root, 'src-tauri/update-key.pub'), 'utf8')).trim();
if (key && !bytes.includes(key)) throw new Error('exe 裡的公鑰和 src-tauri/update-key.pub 不同，不打包。請用 npm run build 重新編譯。');
await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(path.join(out, NAME), { recursive: true });
await fs.copyFile(exe, path.join(out, NAME, `${NAME}.exe`));
await fs.copyFile(path.join(root, 'dev/README.txt'), path.join(out, NAME, 'README.txt'));
await fs.copyFile(path.join(root, 'LICENSE'), path.join(out, NAME, 'LICENSE.txt'));
await fs.rm(zip, { force: true });
execFileSync(path.join(process.env.WINDIR, 'System32', 'tar.exe'), ['-a', '--options', 'zip:hdrcharset=UTF-8', '-cf', zip, '-C', out, NAME], { stdio: 'inherit' });
// 自動更新下載的是單獨的 exe，要再執行 npm run sign 才能發布
await fs.copyFile(exe, path.join(dist, `${folder}-win-x64.exe`));
for (const old of [`${folder}-win-x64.exe.sig`, 'latest.json']) await fs.rm(path.join(dist, old), { force: true }); // 舊的簽章不能配新的 exe
console.log(zip);
console.log(key ? '下一步：npm run sign' : '注意：還沒有放正式公鑰，這一版不能自動更新，只能試用。');
