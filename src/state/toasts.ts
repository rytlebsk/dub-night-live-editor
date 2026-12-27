import { ref } from 'vue';

let next = 0;
export const toasts = ref<{ id: number; text: string }[]>([]);

export function toast(text: string) {
  const id = next++;
  toasts.value.push({ id, text });
  setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id); }, 3500);
}
