<script setup lang="ts" generic="T">
import type { Action } from '../../state/dialogs';

defineProps<{ title: string; actions: Action<T>[] }>();
defineEmits<{ pick: [value: T | null] }>();
</script>

<template>
  <h2>{{ title }}</h2>
  <slot />
  <div class="end">
    <button v-for="a in actions" :key="a.label" type="button" :class="{ primary: a.primary }" :autofocus="a.focus" @click="$emit('pick', a.value)">{{ a.label }}</button>
  </div>
</template>
