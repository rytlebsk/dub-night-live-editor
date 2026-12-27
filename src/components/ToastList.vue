<script setup lang="ts">
import { toasts } from '../state/toasts';
</script>

<template>
  <div id="toasts" role="status" aria-live="polite">
    <div v-for="t in toasts" :key="t.id">{{ t.text }}</div>
  </div>
</template>
