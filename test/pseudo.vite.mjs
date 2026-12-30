// 只給 test/languages.e2e.mjs 用的畫面：英文換成假語言，另外有一個只翻了一句的語言。正式的程式不會有這些。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';
import base from '../vite.config.ts';
import { pseudo } from './pseudo.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const zh = JSON.parse(fs.readFileSync(at('../src/i18n/zh-TW.json'), 'utf8'));
export default mergeConfig(base, {
  build: { outDir: at('../.test/languages-ui'), emptyOutDir: true },
  plugins: [{
    name: 'pseudo', enforce: 'pre',
    load: (id) => (/[\\/]i18n[\\/]locales\.ts$/.test(id) ? `export const LOCALES = ${JSON.stringify({ 'zh-TW': zh, en: pseudo(zh), ja: { 'language.name': '日本語', 'common.save': 'ほぞん' } })};
setTimeout(() => import('../state/settings.ts').then((m) => { window.__settings = m.settings; }));
window.__languages = Object.fromEntries(Object.entries(LOCALES).map(([code, m]) => [code, m['language.name']]));
window.__words = LOCALES[navigator.language === 'zh-TW' ? 'zh-TW' : 'en'];` : undefined),
  }],
});
