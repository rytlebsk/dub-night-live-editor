<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { comboOf, isCombo, labelOf } from '../../lib/keys';
import { command, commandIds, defaultsOf, isCustom, keysOf, ownerOf, resetKeys, setKeys, type CommandId } from '../../state/commands';
import DialogFrame from './DialogFrame.vue';

defineEmits<{ done: [value: null] }>();
const MOUSE = [
  ['點波形', '移動播放點，可以拖曳'], ['點台詞', '只選取，播放點不動'], ['Alt+點台詞', '選取並跳到台詞開頭，播放中也可以'],
  ['點角色列空白處', '取消選取；點兩下新增台詞'], ['拖曳台詞', '移動、換角色；拖兩端改長度。選取多句時一起調整'], ['拖曳時按住 Alt', '暫時不吸附'],
  ['滾輪', '縮放時間軸；在左側角色名稱上是上下捲動'], ['Shift+滾輪', '左右捲動時間軸'], ['Ctrl+點選', '加選或取消一句'], ['Shift+點選', '選一整段'],
  ['拖面板之間的線', '調整大小，點兩下恢復預設；線在焦點時可以用方向鍵'], ['拖面板標題', '移到別的面板旁邊，放在中間是對調，拖到視窗邊緣會占滿那一側；按 Esc 取消'],
];

// 正在錄製的位置：指令和它的第幾個按鍵（等於按鍵數量時是新增）
const recording = ref<{ id: CommandId; at: number } | null>(null);
const clash = ref<{ id: CommandId; keys: string[]; taken: { key: string; by: CommandId }[] } | null>(null);
const note = ref('');

const isRecording = (id: CommandId, at: number) => recording.value?.id === id && recording.value.at === at;
function record(id: CommandId, at: number) { clash.value = null; note.value = ''; recording.value = isRecording(id, at) ? null : { id, at }; }

function propose(id: CommandId, keys: string[]) {
  recording.value = null; note.value = '';
  const taken = keys.flatMap((key) => { const by = ownerOf(key); return by && by !== id ? [{ key, by }] : []; });
  if (taken.length) clash.value = { id, keys, taken }; else { clash.value = null; setKeys(id, keys); }
}
function takeOver() { const { id, keys } = clash.value!; clash.value = null; setKeys(id, keys); }
function resetAll() { recording.value = clash.value = null; note.value = '全部恢復成預設的快捷鍵了'; resetKeys(); }

// 錄製時先攔下所有按鍵：Esc 才不會關掉視窗，空白鍵和 Enter 也不會按到按鈕
function onKey(e: KeyboardEvent) {
  const now = recording.value;
  if (!now) return;
  e.preventDefault(); e.stopPropagation();
  if (e.type === 'keyup' || e.repeat || e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Escape') { recording.value = null; return; }
  const combo = comboOf(e);
  if (/^(?:Control|Alt|AltGraph|Shift|Meta)$/.test(e.key)) return; // 等後面的鍵
  if (!combo || !isCombo(combo)) { note.value = '這個鍵不能指定，請換一個'; return; }
  const keys = [...keysOf(now.id)];
  keys[now.at] = combo;
  propose(now.id, [...new Set(keys)]);
}
onMounted(() => { for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, onKey, true); });
onBeforeUnmount(() => { for (const type of ['keydown', 'keyup'] as const) window.removeEventListener(type, onKey, true); });
</script>

<template>
  <DialogFrame title="快捷鍵" :actions="[{ label: '關閉', value: null }]" @pick="$emit('done', null)">
    <p class="dim">點按鍵再按下新的組合就能修改，按 Esc 取消。</p>
    <p v-if="note" role="status">{{ note }}</p>
    <dl class="keys">
      <template v-for="id in commandIds" :key="id">
        <dt>{{ command(id).name }}</dt>
        <dd :data-command="id">
          <button v-for="(key, at) in keysOf(id)" :key="at" type="button" class="key" :aria-pressed="isRecording(id, at)" @click="record(id, at)">{{ isRecording(id, at) ? '請按新的按鍵…' : labelOf(key) }}</button>
          <button type="button" class="quiet key" :aria-pressed="isRecording(id, keysOf(id).length)" :aria-label="`${command(id).name}：新增按鍵`" @click="record(id, keysOf(id).length)">{{ isRecording(id, keysOf(id).length) ? '請按新的按鍵…' : '＋' }}</button>
          <span class="grow" />
          <button v-if="keysOf(id).length" type="button" class="quiet" :aria-label="`${command(id).name}：清除`" @click="propose(id, [])">清除</button>
          <button v-if="isCustom(id)" type="button" class="quiet" :aria-label="`${command(id).name}：恢復預設`" @click="propose(id, [...defaultsOf(id)])">預設</button>
        </dd>
        <dd v-if="clash?.id === id" class="clash" role="alert">
          <span v-for="t in clash.taken" :key="t.key">「{{ labelOf(t.key) }}」目前是「{{ command(t.by).name }}」。</span>
          <button type="button" class="primary" @click="takeOver">改給「{{ command(id).name }}」</button>
          <button type="button" @click="clash = null">取消</button>
        </dd>
      </template>
    </dl>
    <h3>滑鼠</h3>
    <dl class="mouse"><template v-for="[key, text] in MOUSE" :key="key"><dt>{{ key }}</dt><dd>{{ text }}</dd></template></dl>
    <button type="button" class="reset" @click="resetAll">全部恢復預設</button>
  </DialogFrame>
</template>
