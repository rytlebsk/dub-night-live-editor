<script setup lang="ts">
import { computed, ref } from 'vue';
import { isEventCue, type Character, type Cue } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

type Mode = 'add' | 'replace';
const { cues, characters, canReplace } = defineProps<{ title: string; cues: readonly Cue[]; characters: Character[]; canReplace: boolean }>();
const emit = defineEmits<{ done: [answer: { mode: Mode; character: string; skipEvents: boolean } | null] }>();
const character = ref(characters[0]!.id), skipEvents = ref(true);
const events = computed(() => cues.filter((c) => isEventCue(c.text)).length);
const actions: Action<Mode>[] = [CANCEL, ...(canReplace ? [{ label: '取代現有台詞', value: 'replace' as const }] : []), { label: '加入', value: 'add', primary: true }];
</script>

<template>
  <DialogFrame :title="title" :actions="actions" @pick="emit('done', $event && { mode: $event, character, skipEvents })">
    <p>共 {{ cues.length }} 條字幕。新台詞會標成草稿，方便逐句確認。</p>
    <label class="field"><span>分配給</span><select v-model="character"><option v-for="c in characters" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
    <label v-if="events" class="check"><input v-model="skipEvents" type="checkbox">略過 {{ events }} 條聲音標記，例如 (SINGING)</label>
  </DialogFrame>
</template>
