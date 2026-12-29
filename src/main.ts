import { createApp } from 'vue';
import App from './App.vue';
import { dirty } from './state/editor';
import './style.css';

// 外殼關視窗前會問這個
declare global { interface Window { __dnlDirty?: () => boolean } }
window.__dnlDirty = () => dirty.value;
window.addEventListener('beforeunload', (e) => { if (dirty.value) e.preventDefault(); });
window.addEventListener('hashchange', () => location.reload());

createApp(App).mount('#app');

// 圖片和反白的文字不能拖出去
window.addEventListener('dragstart', (e) => e.preventDefault());
