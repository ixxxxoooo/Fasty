<!-- @author ixxxxoooo -->
<!-- 迷你走势线 — 将价格序列画成折线（对应原型 .stk 行内的 sparkline） -->
<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  points: number[]
  /** 线条颜色（CSS 值，通常为 var(--color-*)） */
  color: string
}>();

const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 28;
/** 上下留白，避免线条贴边被裁切 */
const PADDING = 3;

/** 折线坐标串；少于 2 个点不绘制 */
const path = computed(() => {
  const pts = props.points;
  if (pts.length < 2)
    return '';
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const step = VIEW_WIDTH / (pts.length - 1);
  return pts
    .map((v, i) => {
      const x = (i * step).toFixed(1);
      const y = (PADDING + (1 - (v - min) / span) * (VIEW_HEIGHT - PADDING * 2)).toFixed(1);
      return `${x},${y}`;
    })
    .join(' ');
});
</script>

<template>
  <svg class="sparkline" :viewBox="`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`" preserveAspectRatio="none" aria-hidden="true">
    <polyline
      v-if="path"
      :points="path"
      fill="none"
      :stroke="color"
      stroke-width="1.5"
      stroke-linejoin="round"
      stroke-linecap="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>

<style scoped>
.sparkline {
  width: 100%;
  height: 28px;
}
</style>
