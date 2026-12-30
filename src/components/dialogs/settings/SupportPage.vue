<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, messageOf, type About } from '../../../lib/api';
import { downloadText } from '../../../lib/files';
import { sendLog } from '../../../lib/log';

const ISSUES = 'https://github.com/rytlebsk/dub-night-live-editor/issues/new';
const about = ref<About | null>(null), note = ref('');
onMounted(async () => { about.value = await api.about().catch(() => null); });

const system = (a: About) => `Windows ${a.windows}，WebView2 ${a.webview2}`;
// 網址只帶版本和系統資訊，其他由使用者自己填
function report(template: 'bug' | 'feature') {
  const url = new URL(ISSUES);
  url.searchParams.set('template', `${template}.yml`);
  if (template === 'bug' && about.value) { url.searchParams.set('version', about.value.version); url.searchParams.set('system', system(about.value)); }
  window.open(url.href, '_blank', 'noopener');
}
async function act(job: () => Promise<string>) {
  note.value = '';
  await sendLog(); // 剛做的事也要在紀錄裡
  try { note.value = await job(); } catch (e) { note.value = `沒有成功：${messageOf(e)}`; }
}
const openFolder = () => act(async () => { await api.openLog(); return ''; });
const clear = () => act(async () => { await api.clearLog(); return '紀錄清除了'; });
const save = () => act(async () => {
  const { text } = await api.readLog();
  if (!text) return '還沒有紀錄';
  downloadText(text, 'dub-night-live-editor', '.log');
  return '匯出了。附上之前，可以先用記事本打開看看';
});
</script>

<template>
  <div class="support">
    <h3>回報問題</h3>
    <p class="dim">會用瀏覽器打開 GitHub 的新問題頁，並填好版本和系統資訊。需要 GitHub 帳號，送出前都可以修改。</p>
    <div class="tools">
      <button type="button" class="primary" @click="report('bug')">回報問題</button>
      <button type="button" @click="report('feature')">建議功能</button>
    </div>
    <p v-if="about" class="dim">目前版本 {{ about.version }}（{{ system(about) }}）</p>
    <h3>紀錄</h3>
    <p class="dim">紀錄只存在這台電腦，不會自動上傳。裡面有版本、開啟和存檔的結果、用過的指令和錯誤，沒有台詞、翻譯、專案和角色名稱，也沒有你的使用者名稱。回報問題時附上，會比較容易找到原因。</p>
    <div class="tools">
      <button type="button" @click="save">匯出紀錄</button>
      <button type="button" @click="openFolder">開啟紀錄資料夾</button>
      <button type="button" @click="clear">清除紀錄</button>
    </div>
    <p v-if="note" role="status">{{ note }}</p>
  </div>
</template>
