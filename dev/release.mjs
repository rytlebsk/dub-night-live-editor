// 把建好的 exe 和說明壓成 zip，放在 dist。用 npm run release 執行。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NAME = 'Dub Night Live 編輯器', root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { name, version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist'), folder = `${name}-${version}`, out = path.join(dist, folder), zip = path.join(dist, `${folder}-win-x64.zip`);
const exe = path.join(root, 'src-tauri/target/release', `${NAME}.exe`), bytes = await fs.readFile(exe), user = os.userInfo().username.toLowerCase();
if (['latin1', 'utf16le'].some((e) => bytes.toString('latin1').toLowerCase().includes(Buffer.from(user, e).toString('latin1')))) throw new Error('exe 裡有使用者名稱，不打包。請用 npm run build 重新編譯。');
await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(path.join(out, NAME), { recursive: true });
await fs.copyFile(exe, path.join(out, NAME, `${NAME}.exe`));
await fs.copyFile(path.join(root, 'dev/說明.txt'), path.join(out, NAME, '說明.txt'));
await fs.copyFile(path.join(root, 'LICENSE'), path.join(out, NAME, 'LICENSE.txt'));
await fs.rm(zip, { force: true });
execFileSync(path.join(process.env.WINDIR, 'System32', 'tar.exe'), ['-a', '--options', 'zip:hdrcharset=UTF-8', '-cf', zip, '-C', out, NAME], { stdio: 'inherit' });
console.log(zip);
