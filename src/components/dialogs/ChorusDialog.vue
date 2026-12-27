<script setup lang="ts">
import { ref } from 'vue';
import type { Character } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

const { characters } = defineProps<{ count: number; characters: Character[] }>();
const emit = defineEmits<{ done: [ids: string[] | null] }>();
const picked = ref<string[]>([]);
const actions: Action<'all' | 'some'>[] = [CANCEL, { label: '所有角色', value: 'all' }, { label: '複製給勾選的角色', value: 'some', primary: true }];
const pick = (how: 'all' | 'some' | null) => emit('done', how && characters.map((c) => c.id).filter((id) => how === 'all' || picked.value.includes(id)));
</script>

<template>
  <DialogFrame :title="`把 ${count} 句複製給其他角色`" :actions="actions" @pick="pick">
    <p>複製的台詞時間、文字和效果都一樣，已經有相同台詞的角色會略過。</p>
    <div>
      <div v-for="c in characters" :key="c.id">
        <label class="check"><input v-model="picked" type="checkbox" :value="c.id"><i :style="{ width: '10px', height: '10px', borderRadius: '50%', background: c.color }" />{{ c.name }}</label>
      </div>
    </div>
  </DialogFrame>
</template>
