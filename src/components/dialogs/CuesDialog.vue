<script setup lang="ts">
import { computed, ref } from 'vue';
import { isEventCue, type Character, type Cue } from '../../core/core.js';
import { CANCEL, type Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';
import { t } from '../../i18n';
import { OWN } from '../../lib/own';

type Mode = 'add' | 'replace';
const { cues, characters, canReplace } = defineProps<{ title: string; cues: readonly Cue[]; characters: Character[]; canReplace: boolean }>();
const emit = defineEmits<{ done: [answer: { mode: Mode; character: string; skipEvents: boolean } | null] }>();
const character = ref(characters[0]!.id), skipEvents = ref(true);
const events = computed(() => cues.filter((c) => isEventCue(c.text)).length);
const actions: Action<Mode>[] = [CANCEL, ...(canReplace ? [{ label: t('cuesDialog.replace'), value: 'replace' as const }] : []), { label: t('cuesDialog.add'), value: 'add', primary: true }];
</script>

<template>
  <DialogFrame :title="title" :actions="actions" @pick="emit('done', $event && { mode: $event, character, skipEvents })">
    <p>{{ t('cuesDialog.text', { count: cues.length }) }}</p>
    <label class="field"><span>{{ t('cuesDialog.assignTo') }}</span><select v-bind="OWN" v-model="character"><option v-for="c in characters" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
    <label v-if="events" class="check"><input v-model="skipEvents" type="checkbox">{{ t('cuesDialog.skipEvents', { count: events }) }}</label>
  </DialogFrame>
</template>
