<!-- @author ixxxxoooo -->
<!-- 词典富文本片段：按片段渲染高亮，不使用 v-html -->
<script setup lang="ts">
import type { TextSegment } from '../types';

defineProps<{
  segments: TextSegment[]
}>();
</script>

<template>
  <span class="dict-rich"><template v-for="(seg, i) in segments" :key="i"><strong v-if="seg.bold" class="dict-rich-bold">{{ seg.text }}</strong><template v-else>{{ seg.text }}</template></template></span>
</template>

<style scoped>
.dict-rich-bold {
  font-weight: var(--weight-semibold);
  color: var(--color-text-primary);
}
</style>
