<script setup lang="ts">
import { AUTOSAVE_MINUTES, settings } from '../../../state/settings';
</script>

<template>
  <div class="option">
    <label for="autosave">自動存檔</label>
    <select id="autosave" v-model="settings.autosave" aria-describedby="autosave-note">
      <option v-for="n in AUTOSAVE_MINUTES" :key="n" :value="n">{{ n ? `${n} 分鐘` : '關閉' }}</option>
    </select>
    <p id="autosave-note">有修改時，每隔這段時間存一次。遊戲執行中會暫停。</p>
  </div>
  <div class="option">
    <label for="type-after-add">新增台詞後直接輸入文字</label>
    <input id="type-after-add" v-model="settings.typeAfterAdd" type="checkbox" aria-describedby="type-after-add-note">
    <p id="type-after-add-note">新增後，游標會跳到檢視欄的文字框。關掉的話只會選取新台詞，可以連續新增或直接播放。</p>
  </div>
</template>
