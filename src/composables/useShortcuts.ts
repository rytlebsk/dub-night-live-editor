import { onMounted, onUnmounted } from 'vue';
import { candidates, comboOf, worksWhileTyping } from '../lib/keys';
import { command, isDefaultKey, ownerOf } from '../state/commands';
import { current } from '../state/dialogs';

// 回傳這個按鍵要做的事；undefined 代表交給瀏覽器
function actionFor(e: KeyboardEvent): (() => unknown) | undefined {
  const combo = comboOf(e);
  if (!combo) return;
  const used = candidates(combo, isDefaultKey).find(ownerOf), id = used && ownerOf(used);
  const found = id ? command(id) : undefined;

  const el = document.activeElement as HTMLElement | null;
  if (el?.matches('textarea, select, input:not([type=checkbox]):not([type=range])')) {
    if (e.key === 'Escape') el.blur();
    return found?.typing && worksWhileTyping(combo) ? found.run : undefined;
  }
  // 按鈕、勾選框和滑桿自己要用的鍵；標為打字時能用的照樣優先
  if (!(found?.typing && worksWhileTyping(combo))) {
    if (el?.matches('button, input') && (e.key === ' ' || e.key === 'Enter')) return;
    if (el?.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
  }
  return found?.run;
}

export function useShortcuts() {
  const onKeydown = (e: KeyboardEvent) => {
    if (current.value || e.isComposing || e.keyCode === 229) return; // 229：輸入法正在處理這個鍵
    const act = actionFor(e);
    if (!act) return;
    e.preventDefault();
    act();
  };
  onMounted(() => window.addEventListener('keydown', onKeydown));
  onUnmounted(() => window.removeEventListener('keydown', onKeydown));
}
