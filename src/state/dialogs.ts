import { shallowRef, type Component } from 'vue';
import ConfirmDialog from '../components/dialogs/ConfirmDialog.vue';

export interface Action<T = unknown> { label: string; value: T | null; primary?: boolean; focus?: boolean }
interface OpenDialog { key: number; component: Component; props: Record<string, unknown>; resolve: (value: unknown) => void }

let next = 0;
export const current = shallowRef<OpenDialog | null>(null);

// 打開一個對話框元件，回傳它 emit('done') 的值；按 Esc 或取消回傳 null。
export function openDialog<T>(component: Component, props: Record<string, unknown> = {}): Promise<T | null> {
  return new Promise((resolve) => {
    current.value = { key: next++, component, props, resolve: resolve as (value: unknown) => void };
  });
}

export const CANCEL: Action<never> = { label: '取消', value: null };
export const ask = <T = never>(title: string, text: string, actions: Action<T>[] = [{ label: '關閉', value: null }]) =>
  openDialog<T>(ConfirmDialog, { title, text, actions });
