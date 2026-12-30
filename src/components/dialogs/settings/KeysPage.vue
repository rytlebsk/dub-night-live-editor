<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { isCombo, labelOf, modifiersOf, recorded } from '../../../lib/keys';
import { command, commandIds, defaultsOf, isCustom, keysOf, ownerOf, resetKeys, setKeys, type CommandId } from '../../../state/commands';

const MOUSE = [
  ['點波形', '移動播放點，可以拖曳'], ['點台詞', '只選取，播放點不動'], ['Alt+點台詞', '選取並跳到台詞開頭，播放中也可以'],
  ['點角色列空白處', '取消選取；點兩下新增台詞'], ['拖曳台詞', '移動、換角色；拖兩端改長度。選取多句時一起調整'], ['拖曳時按住 Alt', '暫時不吸附'],
  ['滾輪', '縮放時間軸；在左側角色名稱上是上下捲動'], ['Shift+滾輪', '左右捲動時間軸'], ['Ctrl+點選', '加選或取消一句'], ['Shift+點選', '選一整段'],
  ['拖面板之間的線', '調整大小，點兩下恢復預設；線在焦點時可以用方向鍵'], ['拖面板標題', '移到別的面板旁邊，放在中間是對調，拖到視窗邊緣會占滿那一側；按 Esc 取消'],
];
const TRANSLATING = [['Enter', '到下一句'], ['Shift+Enter', '換行'], ['↑、↓', '到上一句或下一句；譯文有好幾行時，先在裡面移動'], ['Esc', '離開輸入框，回到一般快捷鍵']];

// 正在錄製的位置：指令和它的第幾個按鍵（等於按鍵數量時是新增）
const recording = ref<{ id: CommandId; at: number } | null>(null);
const held = ref<string[]>([]); // 錄製中按住的 Ctrl、Alt、Shift
const clash = ref<{ id: CommandId; keys: string[]; taken: { key: string; by: CommandId }[] } | null>(null);
const note = ref<{ id: CommandId | null; text: string } | null>(null);
const prompt = computed(() => (held.value.length ? `${held.value.join('+')}+…` : '請按下按鍵…'));

// 說明出現在那一列下面，最下面的列要捲一下才看得到
watch([clash, note], () => document.querySelector('#settings-page [role=alert]')?.scrollIntoView({ block: 'nearest' }), { flush: 'post' });

const isRecording = (id: CommandId, at: number) => recording.value?.id === id && recording.value.at === at;
// 一列裡的欄位：每個按鍵一格，沒有按鍵或正在新增時多一格
const slots = (id: CommandId) => Math.max(1, keysOf(id).length + Number(isRecording(id, keysOf(id).length)));
const textOf = (id: CommandId, at: number) => { const key = keysOf(id)[at]; return isRecording(id, at) ? prompt.value : key ? labelOf(key) : '未設定'; };

function stop() { recording.value = null; held.value = []; }
const dropNote = () => { if (!recording.value && note.value?.id) note.value = null; }; // 某一列的說明跟著錄製一起結束
function cancel() { stop(); dropNote(); }
function record(id: CommandId, at: number) {
  const again = isRecording(id, at);
  stop(); clash.value = null; note.value = null;
  if (!again) recording.value = { id, at };
}
function propose(id: CommandId, keys: string[]) {
  stop(); note.value = null;
  const taken = keys.flatMap((key) => { const by = ownerOf(key); return by && by !== id ? [{ key, by }] : []; });
  if (taken.length) clash.value = { id, keys, taken }; else { clash.value = null; setKeys(id, keys); }
}
function takeOver() { const { id, keys } = clash.value!; clash.value = null; setKeys(id, keys); }
function resetAll() { stop(); clash.value = null; note.value = { id: null, text: '全部恢復成預設的快捷鍵了' }; resetKeys(); }

// 錄製時先攔下所有按鍵：Esc 才不會關掉視窗，空白鍵和 Enter 也不會按到按鈕
function onKey(e: KeyboardEvent) {
  const now = recording.value;
  if (!now) return;
  e.preventDefault(); e.stopPropagation();
  held.value = modifiersOf(e);
  if (e.type === 'keyup' || e.repeat) return;
  const combo = recorded(e);
  if (combo === 'modifier') return; // 等後面的鍵
  if (combo === 'Escape' || e.key === 'Escape') return cancel();
  if (!combo) { note.value = { id: now.id, text: '讀不到這個鍵。請換一個，或先把輸入法切換成英文' }; return; }
  if (!isCombo(combo)) { note.value = { id: now.id, text: '這個鍵不能指定，請換一個' }; return; }
  const keys = [...keysOf(now.id)];
  keys[now.at] = combo;
  propose(now.id, [...new Set(keys)]);
}
// 點別的地方或切換視窗就取消；點錄製中的那一格由它自己的 click 處理。
// 說明等到 click 才收，不然按下時下面的列往上移，就點不到原本要點的
// 捲軸不會有 click，直接收
const onPointer = (e: PointerEvent) => {
  const el = e.target as Element;
  if (el.closest('.recording')) return;
  if (el.matches('dialog, #settings-page') && (e.offsetX >= el.clientWidth || e.offsetY >= el.clientHeight)) cancel(); else stop();
};
onMounted(() => {
  for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, onKey, true);
  window.addEventListener('pointerdown', onPointer, true); window.addEventListener('click', dropNote); window.addEventListener('blur', cancel);
});
onBeforeUnmount(() => {
  for (const type of ['keydown', 'keyup'] as const) window.removeEventListener(type, onKey, true);
  window.removeEventListener('pointerdown', onPointer, true); window.removeEventListener('click', dropNote); window.removeEventListener('blur', cancel);
});
</script>

<template>
  <div class="keys-top">
    <p>點一下按鍵欄位，再直接按下想用的按鍵。按 Esc 取消。</p>
    <button type="button" @click="resetAll">全部恢復預設</button>
  </div>
  <p v-if="note && !note.id" role="status">{{ note.text }}</p>
  <dl class="keys">
    <template v-for="id in commandIds" :key="id">
      <dt>{{ command(id).name }}</dt>
      <dd :data-command="id">
        <button
          v-for="(_, at) in slots(id)" :key="at" type="button" class="key" :class="{ recording: isRecording(id, at), none: !keysOf(id)[at] }"
          title="點一下，再按下新的按鍵" :aria-label="`${command(id).name}：${textOf(id, at)}`" @click="record(id, at)"
        >{{ textOf(id, at) }}</button>
        <button type="button" class="quiet" title="再加一個按鍵" :aria-label="`${command(id).name}：新增按鍵`" :disabled="!keysOf(id).length" @click="record(id, keysOf(id).length)">＋</button>
        <button type="button" class="quiet" :aria-label="`${command(id).name}：清除`" :disabled="!keysOf(id).length" @click="propose(id, [])">清除</button>
        <button type="button" class="quiet" :aria-label="`${command(id).name}：恢復預設`" :disabled="!isCustom(id)" @click="propose(id, [...defaultsOf(id)])">預設</button>
      </dd>
      <dd v-if="clash?.id === id" class="clash" role="alert">
        <span v-for="t in clash.taken" :key="t.key">「{{ labelOf(t.key) }}」目前是「{{ command(t.by).name }}」在用。</span>
        <button type="button" class="primary" @click="takeOver">改給這個</button>
        <button type="button" @click="clash = null">取消</button>
      </dd>
      <dd v-if="note?.id === id" class="clash" role="alert">{{ note.text }}</dd>
    </template>
  </dl>
  <h3>填翻譯時</h3>
  <dl class="mouse"><template v-for="[key, text] in TRANSLATING" :key="key"><dt>{{ key }}</dt><dd>{{ text }}</dd></template></dl>
  <h3>滑鼠</h3>
  <dl class="mouse"><template v-for="[key, text] in MOUSE" :key="key"><dt>{{ key }}</dt><dd>{{ text }}</dd></template></dl>
</template>
