<script setup lang="ts">
import type { Action } from '../../state/dialogs';
import DialogFrame from './DialogFrame.vue';

defineProps<{ title: string; text: string; actions: Action[] }>();
defineEmits<{ done: [value: unknown] }>();
</script>

<template>
  <DialogFrame :title="title" :actions="actions" @pick="$emit('done', $event)"><p>{{ text }}</p></DialogFrame>
</template>
