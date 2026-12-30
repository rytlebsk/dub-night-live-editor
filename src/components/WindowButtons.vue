<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { api, type WindowAction } from '../lib/api';
import { current } from '../state/dialogs';
import { t } from '../i18n';

// 視窗沒有 Windows 的標題列，這三個按鈕代替它。拖曳、點兩下和右鍵選單由 CSS 的 app-region 交給系統處理。
const maximized = ref(false), active = ref(document.hasFocus());

let asking = false, again = false;
async function look() { // 最大化也可能來自 Win+方向鍵或拖到螢幕邊緣，所以大小一變就問
  if (asking) { again = true; return; }
  asking = true;
  try { maximized.value = (await api.window()).maximized; } catch { /* 下次改變大小時再問 */ }
  asking = false;
  if (again) { again = false; void look(); }
}
async function press(action: WindowAction) {
  try { maximized.value = (await api.pressWindow(action)).maximized; } catch { /* 沒按成就維持原樣 */ }
}
const focus = () => { active.value = true; }, blur = () => { active.value = false; };
onMounted(() => { void look(); addEventListener('resize', look); addEventListener('focus', focus); addEventListener('blur', blur); });
onBeforeUnmount(() => { removeEventListener('resize', look); removeEventListener('focus', focus); removeEventListener('blur', blur); });
</script>

<template>
  <!-- 對話框開著時，外面的東西都不能點也不能拖，所以按鈕搬進對話框裡，另外鋪一條可以拖的 -->
  <Teleport defer to="#dialog" :disabled="!current">
    <div v-if="current" class="drag-strip" />
    <div id="window-buttons" role="group" :aria-label="t('window.group')" :class="{ inactive: !active }">
      <button type="button" tabindex="-1" :aria-label="t('window.minimizeLabel')" :title="t('window.minimize')" @click="press('minimize')"><svg viewBox="0 0 10 10"><path d="M0 5.5h10" /></svg></button>
      <button type="button" tabindex="-1" :aria-label="maximized ? t('window.restoreLabel') : t('window.maximizeLabel')" :title="maximized ? t('window.restore') : t('window.maximize')" @click="press('maximize')">
        <svg viewBox="0 0 10 10"><path :d="maximized ? 'M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2' : 'M.5.5h9v9h-9z'" /></svg>
      </button>
      <button type="button" tabindex="-1" class="close" :aria-label="t('window.closeLabel')" :title="t('window.close')" @click="press('close')"><svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" /></svg></button>
    </div>
  </Teleport>
</template>
