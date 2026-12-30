<script setup lang="ts">
import { ref } from 'vue';
import type { Character } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

const { characters } = defineProps<{ count: number; characters: Character[] }>();
const emit = defineEmits<{ done: [ids: string[] | null] }>();
const picked = ref<string[]>([]);
const actions: Action<'all' | 'some'>[] = [CANCEL, { label: t('chorusDialog.all'), value: 'all' }, { label: t('chorusDialog.some'), value: 'some', primary: true }];
const pick = (how: 'all' | 'some' | null) => emit('done', how && characters.map((c) => c.id).filter((id) => how === 'all' || picked.value.includes(id)));
</script>

<template>
  <DialogFrame :title="t('chorusDialog.title', { count })" :actions="actions" @pick="pick">
    <p>{{ t('chorusDialog.text') }}</p>
    <div>
      <div v-for="c in characters" :key="c.id">
        <label class="check"><input v-model="picked" type="checkbox" :value="c.id"><i :style="{ width: '10px', height: '10px', borderRadius: '50%', background: c.color }" /><span v-bind="OWN">{{ c.name }}</span></label>
      </div>
    </div>
  </DialogFrame>
</template>
