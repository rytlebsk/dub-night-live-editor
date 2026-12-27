<script setup lang="ts">
import type { Backup } from '../../lib/api';
import DialogFrame from './DialogFrame.vue';

defineProps<{ list: Backup[] }>();
defineEmits<{ done: [value: Backup | null] }>();
</script>

<template>
  <DialogFrame title="備份" :actions="[{ label: '關閉', value: null }]" @pick="$emit('done', null)">
    <p v-if="!list.length">還沒有備份。第一次存檔時會自動建立。</p>
    <template v-else>
      <p>每次存檔前會自動備份，最多保留 100 份。還原時，目前存檔的版本也會先備份。</p>
      <div>
        <div v-for="b in list" :key="b.name" class="old">
          <div>{{ new Date(b.editedAt).toLocaleString('zh-TW') }}<div class="dim">{{ b.lines }} 句，{{ b.characters }} 個角色</div></div>
          <button @click="$emit('done', b)">還原</button>
        </div>
      </div>
    </template>
  </DialogFrame>
</template>
