<script setup lang="ts">
import DialogFrame from './DialogFrame.vue';

defineEmits<{ done: [value: null] }>();
const KEYS = [
  ['空白鍵', '播放或暫停'], ['Enter', '播放選取的台詞'], ['← →', '移動播放點 0.1 秒，加 Shift 為 1 秒'], ['↑ ↓', '選上一句或下一句'],
  ['N', '在播放點新增台詞'], ['S', '在播放點切開台詞'], ['M', '合併選取的台詞，每個角色各合成一句'], ['[ ]', '把開始或結束設成播放點'],
  ['Alt + ← →', '選取的台詞平移 10 毫秒'], [', .', '選取的台詞結尾提早、延後 10 毫秒'], ['Shift + , .', '選取的台詞開頭提早、延後 10 毫秒'], ['1 – 8', '指定角色'], ['Ctrl + ↑ ↓', '選取的台詞移到上一個或下一個角色'],
  ['Ctrl+D', '同一句往下複製給下一個角色，可以連按'], ['Ctrl+Shift+D', '同一個角色往後再製一份'], ['Ctrl+A', '全選台詞'],
  ['Delete', '刪除選取的台詞'], ['Ctrl+Z / Ctrl+Y', '復原、重做'], ['Ctrl+S', '存檔'],
  ['時間軸點兩下', '新增台詞'], ['拖曳台詞', '移動、換角色；拖兩端改長度'], ['拖曳時按住 Alt', '暫時不吸附'],
];
</script>

<template>
  <DialogFrame title="快捷鍵" :actions="[{ label: '關閉', value: null }]" @pick="$emit('done', null)">
    <dl><template v-for="[key, text] in KEYS" :key="key"><dt>{{ key }}</dt><dd>{{ text }}</dd></template></dl>
  </DialogFrame>
</template>
