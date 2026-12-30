<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { isCombo, labelOf, modifiersOf, recorded } from '../../../lib/keys';
import { commandIds, commandName, defaultsOf, isCustom, keysOf, ownerOf, resetKeys, setKeys, type CommandId } from '../../../state/commands';
import { t } from '../../../i18n';

const TRANSLATING = ['next', 'newLine', 'arrows', 'leave'] as const;
const MOUSE = ['waveform', 'line', 'altLine', 'lane', 'drag', 'noSnap', 'wheel', 'shiftWheel', 'ctrlClick', 'shiftClick', 'bar', 'panel'] as const;

// 正在錄製的位置：指令和它的第幾個按鍵（等於按鍵數量時是新增）
const recording = ref<{ id: CommandId; at: number } | null>(null);
const held = ref<string[]>([]); // 錄製中按住的 Ctrl、Alt、Shift
const clash = ref<{ id: CommandId; keys: string[]; taken: { key: string; by: CommandId }[] } | null>(null);
const note = ref<{ id: CommandId | null; text: 'keys.resetDone' | 'keys.unreadable' | 'keys.notAllowed' } | null>(null);
const prompt = computed(() => (held.value.length ? `${held.value.join('+')}+…` : t('keys.waiting')));

// 說明出現在那一列下面，最下面的列要捲一下才看得到
watch([clash, note], () => document.querySelector('#settings-page [role=alert]')?.scrollIntoView({ block: 'nearest' }), { flush: 'post' });

const isRecording = (id: CommandId, at: number) => recording.value?.id === id && recording.value.at === at;
// 一列裡的欄位：每個按鍵一格，沒有按鍵或正在新增時多一格
const slots = (id: CommandId) => Math.max(1, keysOf(id).length + Number(isRecording(id, keysOf(id).length)));
const textOf = (id: CommandId, at: number) => { const key = keysOf(id)[at]; return isRecording(id, at) ? prompt.value : key ? labelOf(key) : t('keys.none'); };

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
function resetAll() { stop(); clash.value = null; note.value = { id: null, text: 'keys.resetDone' }; resetKeys(); }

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
  if (!combo) { note.value = { id: now.id, text: 'keys.unreadable' }; return; }
  if (!isCombo(combo)) { note.value = { id: now.id, text: 'keys.notAllowed' }; return; }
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
    <p>{{ t('keys.intro') }}</p>
    <button type="button" @click="resetAll">{{ t('keys.resetAll') }}</button>
  </div>
  <p v-if="note && !note.id" role="status">{{ t(note.text) }}</p>
  <dl class="keys">
    <template v-for="id in commandIds" :key="id">
      <dt>{{ commandName(id) }}</dt>
      <dd :data-command="id">
        <button
          v-for="(_, at) in slots(id)" :key="at" type="button" class="key" :class="{ recording: isRecording(id, at), none: !keysOf(id)[at] }"
          :title="t('keys.change')" :aria-label="t('keys.keyLabel', { command: commandName(id), key: textOf(id, at) })" @click="record(id, at)"
        >{{ textOf(id, at) }}</button>
        <button type="button" class="quiet" :title="t('keys.addMore')" :aria-label="t('keys.addLabel', { command: commandName(id) })" :disabled="!keysOf(id).length" @click="record(id, keysOf(id).length)">＋</button>
        <button type="button" class="quiet" :aria-label="t('keys.clearLabel', { command: commandName(id) })" :disabled="!keysOf(id).length" @click="propose(id, [])">{{ t('keys.clear') }}</button>
        <button type="button" class="quiet" :aria-label="t('keys.resetLabel', { command: commandName(id) })" :disabled="!isCustom(id)" @click="propose(id, [...defaultsOf(id)])">{{ t('keys.reset') }}</button>
      </dd>
      <dd v-if="clash?.id === id" class="clash" role="alert">
        <span v-for="taken in clash.taken" :key="taken.key">{{ t('keys.taken', { key: labelOf(taken.key), command: commandName(taken.by) }) }}</span>
        <button type="button" class="primary" @click="takeOver">{{ t('keys.takeOver') }}</button>
        <button type="button" @click="clash = null">{{ t('common.cancel') }}</button>
      </dd>
      <dd v-if="note?.id === id" class="clash" role="alert">{{ t(note.text) }}</dd>
    </template>
  </dl>
  <h3>{{ t('keys.translatingTitle') }}</h3>
  <dl class="mouse"><template v-for="id in TRANSLATING" :key="id"><dt>{{ t(`keys.translating.${id}.key`) }}</dt><dd>{{ t(`keys.translating.${id}.text`) }}</dd></template></dl>
  <h3>{{ t('keys.mouseTitle') }}</h3>
  <dl class="mouse"><template v-for="id in MOUSE" :key="id"><dt>{{ t(`keys.mouse.${id}.key`) }}</dt><dd>{{ t(`keys.mouse.${id}.text`) }}</dd></template></dl>
</template>
