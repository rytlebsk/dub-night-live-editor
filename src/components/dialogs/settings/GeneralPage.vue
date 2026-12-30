<script setup lang="ts">
import { ref } from 'vue';
import type { Release } from '../../../lib/api';
import { AUTOSAVE_MINUTES, settings } from '../../../state/settings';
import { checkNow, openDownloads } from '../../../state/updates';

defineEmits<{ done: [found: Release] }>();
const status = ref(''), found = ref<Release | null>(null), checking = ref(false), manual = ref(false);
async function check() {
  checking.value = true; status.value = '檢查中…'; found.value = null; manual.value = false;
  const result = await checkNow();
  checking.value = false;
  if (typeof result === 'string') { status.value = result; manual.value = true; return; }
  found.value = result.found; manual.value = !result.supported;
  status.value = result.found ? `有新版 ${result.found.version}` : result.supported ? '已經是最新版' : '這一版沒有自動更新，新版請到下載頁下載';
}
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
  <div class="option">
    <label for="check-updates">自動檢查更新</label>
    <input id="check-updates" v-model="settings.checkUpdates" type="checkbox" aria-describedby="check-updates-note">
    <p id="check-updates-note">每天最多連到 GitHub 一次，看有沒有新版。不會送出你的專案或個人資料，也不會自己下載。</p>
  </div>
  <div class="tools">
    <button type="button" :disabled="checking" @click="check">現在檢查更新</button>
    <button v-if="found" type="button" class="primary" @click="$emit('done', found)">查看新版</button>
    <button v-if="manual" type="button" @click="openDownloads">開啟下載頁</button>
    <span role="status">{{ status }}</span>
  </div>
</template>
