import { createApp } from 'vue';
import App from './App.vue';
import { recordError, sendLog } from './lib/log';
import { dirty } from './state/editor';
import { changedSinceAgreed } from './state/updates';
import './style.css';

// 外殼關視窗前會問這個
declare global { interface Window { __dnlDirty?: () => boolean; __dnlChanged?: () => boolean } }
window.__dnlDirty = () => { void sendLog(); return dirty.value; };
window.__dnlChanged = () => { void sendLog(); return changedSinceAgreed(); }; // 更新前最後一次確認
window.addEventListener('beforeunload', (e) => { if (dirty.value) e.preventDefault(); });
window.addEventListener('hashchange', () => location.reload());

// ResizeObserver 的提示是瀏覽器延後一個畫面更新，不是錯誤
window.addEventListener('error', (e) => { if (!e.message.startsWith('ResizeObserver')) recordError(e.error ?? e.message); });
window.addEventListener('unhandledrejection', (e) => recordError(e.reason));
const app = createApp(App);
app.config.errorHandler = (e) => { recordError(e); console.error(e); };
app.mount('#app');

// 圖片和反白的文字不能拖出去
window.addEventListener('dragstart', (e) => e.preventDefault());
