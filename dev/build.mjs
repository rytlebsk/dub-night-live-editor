// 編譯 exe。測試更新用的版本見 test/update.py：環境變數 DNL_UPDATE_BASE、DNL_UPDATE_KEY 換掉來源和公鑰，DNL_VERSION 換版本。
// Rust 會把原始碼的完整路徑寫進程式，這裡把家目錄和專案路徑換掉，免得公開使用者名稱。
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const flags = [`--remap-path-prefix=${os.homedir()}=~`, `--remap-path-prefix=${path.resolve(root)}=.`];
const env = { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') };
const { status } = spawnSync(process.execPath, [path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'), 'build', '--no-bundle', ...(process.env.DNL_VERSION ? ['--config', JSON.stringify({ version: process.env.DNL_VERSION })] : []), '--', '-j', '8'], { cwd: root, env, stdio: 'inherit' });
process.exit(status ?? 1);
