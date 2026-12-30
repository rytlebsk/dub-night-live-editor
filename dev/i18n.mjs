// 從 zh-TW.json 產生 src/i18n/keys.ts：每個項目的名稱和要填的變數，給型別檢查用。npm run build:ui 會先執行。
import fs from 'node:fs';

const at = (name) => new URL(`../src/i18n/${name}`, import.meta.url);
const all = JSON.parse(fs.readFileSync(at('zh-TW.json'), 'utf8'));
const lines = Object.entries(all).map(([key, text]) => `  ${JSON.stringify(key)}: ${[...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => `'${m[1]}'`))].join(' | ') || 'never'};`);
fs.writeFileSync(at('keys.ts'), `// 由 dev/i18n.mjs 產生，不要直接修改\nexport interface Keys {\n${lines.join('\n')}\n}\n`);
