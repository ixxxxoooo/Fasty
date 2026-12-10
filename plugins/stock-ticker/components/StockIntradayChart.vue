<!-- @author ixxxxoooo -->
<!-- 分时图 — 横轴为完整交易日（9:30–15:00），纵轴以昨收为中轴上下对称，虚线为昨收基准 -->
<script setup lang="ts">
import type { IntradaySeries } from '../types';
import { computed } from 'vue';
import { INTRADAY_SLOT_COUNT } from '../constants';

const props = defineProps<{
  series?: IntradaySeries
  /** 昨收价，作为纵轴中线 */
  preClose: number
  /** 线条颜色（CSS 值，通常为 var(--color-*)） */
  color: string
}>();

/** 横轴为槽位数，使 viewBox 宽度与数据同单位 */
const VIEW_WIDTH = INTRADAY_SLOT_COUNT - 1;
const VIEW_HEIGHT = 28;
/** 上下留白，避免线条贴边被裁切 */
const PADDING = 2;
/** 纵轴最小半幅（占昨收比例），避免几乎无波动时被过度放大 */
const MIN_HALF_RANGE_RATIO = 0.002;

const MID_Y = VIEW_HEIGHT / 2;

/** 价格 → y 坐标：昨收居中，上涨在上、下跌在下 */
function toY(price: number, halfRange: number): number {
  const usable = MID_Y - PADDING;
  return MID_Y - ((price - props.preClose) / halfRange) * usable;
}

/** 折线点串与面积点串（面积闭合到昨收中线） */
const shape = computed(() => {
  const points = props.series?.points ?? [];
  if (points.length < 2 || props.preClose <= 0)
    return null;
  const maxDev = Math.max(...points.map(p => Math.abs(p.price - props.preClose)));
  const halfRange = Math.max(maxDev, props.preClose * MIN_HALF_RANGE_RATIO);
  const coords = points.map(p => `${p.slot},${toY(p.price, halfRange).toFixed(2)}`);
  const first = points[0].slot;
  const last = points[points.length - 1].slot;
  return {
    line: coords.join(' '),
    area: `${first},${MID_Y} ${coords.join(' ')} ${last},${MID_Y}`,
  };
});
</script>

<template>
  <svg class="intraday" :viewBox="`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`" preserveAspectRatio="none" aria-hidden="true">
    <line class="baseline" x1="0" :y1="MID_Y" :x2="VIEW_WIDTH" :y2="MID_Y" vector-effect="non-scaling-stroke" />
    <template v-if="shape">
      <polygon :points="shape.area" :fill="color" fill-opacity="0.1" />
      <polyline
        :points="shape.line"
        fill="none"
        :stroke="color"
        stroke-width="1.25"
        stroke-linejoin="round"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      />
    </template>
  </svg>
</template>

<style scoped>
.intraday {
  width: 100%;
  height: 28px;
}
.baseline {
  stroke: var(--color-border);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}
</style>
