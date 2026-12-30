// 游標是不是在多行輸入框的第一行（-1）或最後一行（1）。自動換行也算一行，所以照同樣的寬度排一次來量。
export function onEdgeLine(el: HTMLTextAreaElement, side: -1 | 1): boolean {
  if (el.selectionStart !== el.selectionEnd) return false;
  const from = getComputedStyle(el), copy = document.createElement('div'), mark = document.createElement('span');
  for (const key of ['font', 'letterSpacing', 'lineHeight', 'wordBreak', 'overflowWrap', 'tabSize'] as const) copy.style[key] = from[key];
  copy.lang = el.lang; // 換行和字型也看語言
  Object.assign(copy.style, {
    position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap',
    width: `${el.clientWidth - parseFloat(from.paddingLeft) - parseFloat(from.paddingRight)}px`,
  });
  document.body.append(copy);
  const lineAt = (at: number) => { copy.replaceChildren(el.value.slice(0, at), mark, `${el.value.slice(at)}\u200b`); return mark.offsetTop; };
  const same = lineAt(el.selectionStart) === lineAt(side < 0 ? 0 : el.value.length);
  copy.remove();
  return same;
}
