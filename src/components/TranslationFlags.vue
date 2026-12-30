<script setup lang="ts">
import { computed } from 'vue';
import { LIMITS, tooLongToSay, type Line } from '../core/core.js';
import { entryOf, keep } from '../state/translations';
import { t } from '../i18n';

const { lines, code } = defineProps<{ lines: Line[]; code: string }>();
const changed = computed(() => lines.map((l) => ({ line: l, entry: entryOf(l, code) })).find(({ line, entry }) => entry?.text.trim() && entry.src !== line.text)?.entry);
const long = computed(() => lines.some((l) => tooLongToSay(entryOf(l, code)?.text ?? '', l)));
const over = computed(() => lines.some((l) => (entryOf(l, code)?.text.length ?? 0) > LIMITS.translation));
</script>

<template>
  <div v-if="changed || long || over" class="flags">
    <template v-if="changed">
      <span :title="t('translations.flagChangedOld', { text: changed.src })">{{ t('translations.flagChanged') }}</span>
      <button type="button" :title="t('translations.keepHint')" @click.stop="keep(code, lines)" @dblclick.stop>{{ t('translations.keep') }}</button>
    </template>
    <span v-if="over">{{ t('translations.flagOver', { max: LIMITS.translation }) }}</span>
    <span v-if="long">{{ t('translations.flagTooLong') }}</span>
  </div>
</template>
