// 小工具：建立元素、對話框、提示、呼叫伺服器。使用者的文字一律用 textContent 放進頁面。
export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'color') el.style.setProperty('--c', v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value' || k === 'checked' || k === 'indeterminate') continue;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k === 'cls' ? 'class' : k, v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  for (const k of ['value', 'checked', 'indeterminate']) if (props[k] !== undefined) el[k] = props[k];
  return el;
}

export function toast(text) {
  const el = h('div', {}, text);
  $('toasts').append(el);
  setTimeout(() => el.remove(), 3500);
}

// 回傳按下的按鈕值；按 Esc 或取消回傳 null。
export function ask(title, body, actions = [{ label: '關閉', value: null }]) {
  const dlg = $('dialog');
  return new Promise((resolve) => {
    let result = null;
    dlg.replaceChildren(h('h2', {}, title), ...[body].flat().map((b) => (typeof b === 'string' ? h('p', {}, b) : b)),
      h('div', { cls: 'end' }, actions.map((a) => h('button', {
        type: 'button', cls: a.primary ? 'primary' : '', onclick: () => { result = a.value; dlg.close(); },
      }, a.label))));
    dlg.addEventListener('close', () => resolve(result), { once: true });
    dlg.showModal();
  });
}

export async function api(method, url, body) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch(url, { method, headers: { 'X-DNL-Editor': '1' }, body: body === undefined || raw ? body : JSON.stringify(body) });
  } catch { throw Object.assign(new Error('連不上編輯器的伺服器，請確認它的視窗還開著'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? `錯誤 ${res.status}`), { code: data.error });
  return data;
}

// 重建區塊時保留捲動位置與鍵盤焦點
export function rebuild(box, nodes) {
  const key = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const top = box.scrollTop;
  box.replaceChildren(...nodes);
  box.scrollTop = top;
  if (key) box.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
