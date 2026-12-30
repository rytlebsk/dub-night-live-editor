<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { api, codeOf, updateProblem } from '../../lib/api';
import { locked } from '../../state/dialogs';
import { t } from '../../i18n';

const { version } = defineProps<{ version: string }>();
const emit = defineEmits<{ done: [problem: string | null] }>();
const received = ref(0), total = ref(0), installing = ref(false);
const percent = computed(() => (total.value ? Math.floor(received.value / total.value * 100) : 0));
let closed = false;

onMounted(async () => {
  try {
    await api.startUpdate(version);
    for (;;) {
      const now = await api.updateProgress();
      if (closed) return;
      if (now.stage === 'failed') { emit('done', updateProblem(now.error ?? '')); return; }
      if (now.stage === 'ready' && !installing.value) {
        locked.value = installing.value = true; // 從這裡開始不能關掉，也就改不到專案
        await api.installUpdate(); // 成功後視窗會關掉，由新版接手。關掉前外殼還會再確認一次，所以繼續看有沒有失敗
      }
      [received.value, total.value] = [now.received, now.total];
      await new Promise((resolve) => { setTimeout(resolve, 200); });
      if (closed) return;
    }
  } catch (e) { if (!closed) emit('done', updateProblem(codeOf(e) ?? '')); }
});
onBeforeUnmount(() => { closed = true; if (!installing.value) void api.cancelUpdate().catch(() => {}); });
</script>

<template>
  <h2>{{ t('update.progressTitle', { version }) }}</h2>
  <p role="status">{{ installing ? t('update.installing') : t('update.downloading', { percent }) }}</p>
  <progress :aria-label="t('update.progressLabel')" :value="installing ? 100 : percent" max="100" />
  <div class="end"><button type="button" :disabled="installing" @click="$emit('done', null)">{{ t('common.cancel') }}</button></div>
</template>
