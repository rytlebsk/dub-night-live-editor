import { ref, shallowRef, type Component } from 'vue';
import ConfirmDialog from '../components/dialogs/ConfirmDialog.vue';
import { t } from '../i18n';

export interface Action<T = unknown> { label: string; value: T | null; primary?: boolean; focus?: boolean }
interface OpenDialog { key: number; component: Component; props: Record<string, unknown>; resolve: (value: unknown) => void }

let next = 0;
export const current = shallowRef<OpenDialog | null>(null);
// 鎖住時，目前的對話框只能由它自己的 emit('done') 關掉
export const locked = ref(false);

// 打開一個對話框元件，回傳它 emit('done') 的值；按 Esc 或取消回傳 null。
export function openDialog<T>(component: Component, props: Record<string, unknown> = {}): Promise<T | null> {
  return new Promise((resolve) => {
    locked.value = false;
    current.value = { key: next++, component, props, resolve: resolve as (value: unknown) => void };
  });
}

export const CANCEL: Action<never> = { get label() { return t('common.cancel'); }, value: null };
export const ask = <T = never>(title: string, text: string, actions: Action<T>[] = [{ label: t('common.close'), value: null }]) =>
  openDialog<T>(ConfirmDialog, { title, text, actions });
