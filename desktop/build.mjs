// 產生可攜式應用資料夾：node desktop/build.mjs [--zip]。輸出在 dist。
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NAME = 'Dub Night Live 編輯器';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
const dist = path.join(root, 'dist'), out = path.join(dist, NAME), app = path.join(out, 'app');
const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(app, { recursive: true });
for (const f of ['server.js', 'package.json', 'public', 'LICENSE']) await fs.cp(path.join(root, f), path.join(app, f), { recursive: true });
await fs.copyFile(process.execPath, path.join(app, 'node.exe'));
await fs.copyFile(path.join(here, 'node-LICENSE.txt'), path.join(app, 'node-LICENSE.txt'));
await fs.copyFile(path.join(here, '說明.txt'), path.join(out, '說明.txt'));
const exe = path.join(here, 'launcher.exe');
execFileSync(csc, ['/nologo', '/target:winexe', '/optimize', '/codepage:65001', '/r:System.Windows.Forms.dll', `/win32icon:${path.join(here, 'icon.ico')}`, `/out:${exe}`, path.join(here, 'launcher.cs')], { stdio: 'inherit' });
await fs.copyFile(exe, path.join(out, `${NAME}.exe`));
await fs.rm(exe);
console.log(out);

if (process.argv.includes('--zip')) {
  const { name, version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const zip = path.join(dist, `${name}-${version}-win-x64.zip`);
  await fs.rm(zip, { force: true });
  execFileSync(path.join(process.env.WINDIR, 'System32', 'tar.exe'), ['-a', '--options', 'zip:hdrcharset=UTF-8', '-cf', zip, '-C', dist, NAME], { stdio: 'inherit' });
  console.log(zip);
}
