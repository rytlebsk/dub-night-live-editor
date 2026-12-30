import { t } from '../i18n';

// 選檔案。使用者按取消時不會有結果，和原版一樣什麼都不做。
export function pickFile(accept: string, use: (file: File) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.addEventListener('change', () => { const file = input.files?.[0]; if (file) use(file); });
  input.click();
}

export function downloadText(text: string, title: string, suffix: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || t('files.untitled')}${suffix}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
