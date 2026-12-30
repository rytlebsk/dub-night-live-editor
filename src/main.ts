import { createApp } from 'vue';
import App from './App.vue';
import { hideFromLog, recordError, sendLog } from './lib/log';
import { dirty, state } from './state/editor';
import './style.css';

// 外殼關視窗前會問這個
declare global { interface Window { __dnlDirty?: () => boolean } }
window.__dnlDirty = () => { void sendLog(); return dirty.value; };
window.addEventListener('beforeunload', (e) => { if (dirty.value) e.preventDefault(); });
window.addEventListener('hashchange', () => location.reload());

// 錯誤寫進本機紀錄，專案裡的文字先拿掉
hideFromLog(() => {
  const p = state.project;
  if (!p) return [];
  const texts = [p.title, p.description, p.credits, ...(p.customTags ?? []), ...p.characters.map((c) => c.name), ...p.lines.flatMap((l) => [l.text, l.emotion]),
    ...(p.subtitles ?? []).map((c) => c.text), ...Object.values(p.translations ?? {}).flatMap((byId) => Object.values(byId).map((t) => t.text))];
  return texts.flatMap((t) => (t ? [t, t.trim()] : []));
});
// ResizeObserver 的提示是瀏覽器延後一個畫面更新，不是錯誤
window.addEventListener('error', (e) => { if (!e.message.startsWith('ResizeObserver')) recordError(e.error ?? e.message); });
window.addEventListener('unhandledrejection', (e) => recordError(e.reason));
const app = createApp(App);
app.config.errorHandler = (e) => { recordError(e); console.error(e); };
app.mount('#app');

// 圖片和反白的文字不能拖出去
window.addEventListener('dragstart', (e) => e.preventDefault());
