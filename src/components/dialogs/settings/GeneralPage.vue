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
</template>
