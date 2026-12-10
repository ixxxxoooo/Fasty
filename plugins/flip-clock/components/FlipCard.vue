<!-- @author ixxxxoooo -->
<!-- 经典复古 3D 机械翻页卡片组件 -->
<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 当前显示的字符/数字 */
    value: string
    /** 尺寸: 'mini' | 'normal' | 'large' */
    size?: 'mini' | 'normal' | 'large'
  }>(),
  {
    size: 'normal',
  },
);

const currentVal = ref(props.value);
const prevVal = ref(props.value);
const isFlipping = ref(false);
let flipTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.value,
  (newVal, oldVal) => {
    if (newVal === currentVal.value)
      return;
    prevVal.value = oldVal !== undefined ? oldVal : currentVal.value;
    currentVal.value = newVal;

    if (flipTimer)
      clearTimeout(flipTimer);
    isFlipping.value = false;

    // 强制触发 DOM 重新执行动画
    requestAnimationFrame(() => {
      isFlipping.value = true;
      flipTimer = setTimeout(() => {
        isFlipping.value = false;
        prevVal.value = currentVal.value;
      }, 520);
    });
  },
);

onUnmounted(() => {
  if (flipTimer)
    clearTimeout(flipTimer);
});
</script>

<template>
  <div class="flip-card-unit" :class="[`size-${size}`]">
    <!-- 1. 底层静止卡片：新数字的上半页（翻完后露出的新数字） -->
    <div class="card-leaf top top-back">
      <span class="digit-text">{{ currentVal }}</span>
    </div>

    <!-- 2. 底层静止卡片：旧数字的下半页（等待新下半页翻下覆盖） -->
    <div class="card-leaf bottom bottom-back">
      <span class="digit-text">{{ isFlipping ? prevVal : currentVal }}</span>
    </div>

    <!-- 3. 动态翻转卡片：旧数字的上半页，从 0deg 向下翻折到 -90deg -->
    <div v-if="isFlipping" class="card-leaf top top-front anim-flip-down">
      <span class="digit-text">{{ prevVal }}</span>
      <div class="shadow-overlay top-shadow" />
    </div>

    <!-- 4. 动态翻转卡片：新数字的下半页，从 90deg 翻转展开到 0deg -->
    <div v-if="isFlipping" class="card-leaf bottom bottom-front anim-flip-up">
      <span class="digit-text">{{ currentVal }}</span>
      <div class="shadow-overlay bottom-shadow" />
    </div>

    <!-- 中间水平分割缝与复古五金铰链 -->
    <div class="card-hinge hinge-left" />
    <div class="card-split-line" />
    <div class="card-hinge hinge-right" />
  </div>
</template>

<style scoped>
.flip-card-unit {
  position: relative;
  border-radius: var(--flip-radius, 8px);
  perspective: 500px;
  background: var(--flip-card-bg, #1e1e20);
  box-shadow: var(
    --flip-card-shadow,
    0 10px 25px -4px rgba(0, 0, 0, 0.45),
    0 4px 8px -2px rgba(0, 0, 0, 0.3),
    inset 0 1px 1px rgba(255, 255, 255, 0.12),
    inset 0 -1px 2px rgba(0, 0, 0, 0.6)
  );
  user-select: none;
}

/* 尺寸配置 */
.flip-card-unit.size-large {
  width: 90px;
  height: 120px;
  font-size: 88px;
}

.flip-card-unit.size-normal {
  width: 68px;
  height: 94px;
  font-size: 68px;
}

.flip-card-unit.size-mini {
  width: 46px;
  height: 64px;
  font-size: 46px;
}

/* 翻页叶片通用样式 */
.card-leaf {
  position: absolute;
  left: 0;
  width: 100%;
  height: 50%;
  overflow: hidden;
  background: inherit;
  box-sizing: border-box;
}

/* 上半页 */
.card-leaf.top {
  top: 0;
  border-top-left-radius: inherit;
  border-top-right-radius: inherit;
  transform-origin: 50% 100%;
  background:
    var(--flip-top-overlay, linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 0%, rgba(0, 0, 0, 0.25) 100%)),
    var(--flip-card-bg, #1e1e20);
  border-bottom: 1px solid var(--flip-split-color, rgba(0, 0, 0, 0.6));
}

/* 下半页 */
.card-leaf.bottom {
  bottom: 0;
  border-bottom-left-radius: inherit;
  border-bottom-right-radius: inherit;
  transform-origin: 50% 0%;
  background:
    var(--flip-bottom-overlay, linear-gradient(to bottom, rgba(0, 0, 0, 0.15) 0%, rgba(255, 255, 255, 0.03) 100%)),
    var(--flip-card-bg, #1e1e20);
}

/* 数字文本容器：上下半截对齐核心魔法 */
.digit-text {
  position: absolute;
  left: 0;
  width: 100%;
  height: 200%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family:
    'Bebas Neue',
    'Impact',
    -apple-system,
    BlinkMacSystemFont,
    'Helvetica Neue',
    sans-serif;
  font-weight: 700;
  color: var(--flip-text-color, #f0f0f2);
  letter-spacing: -1px;
  line-height: 1;
  text-shadow: var(--flip-text-shadow, 0 2px 4px rgba(0, 0, 0, 0.4));
}

.card-leaf.top .digit-text {
  top: 0;
}

.card-leaf.bottom .digit-text {
  top: -100%;
}

/* 中间缝隙与铰链设计 */
.card-split-line {
  position: absolute;
  top: 50%;
  left: 0;
  width: 100%;
  height: 1px;
  background: var(--flip-split-color, rgba(0, 0, 0, 0.75));
  box-shadow: 0 1px 0 var(--flip-split-light, rgba(255, 255, 255, 0.08));
  z-index: 10;
  transform: translateY(-50%);
}

.card-hinge {
  position: absolute;
  top: 50%;
  width: 3px;
  height: 6px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 1px;
  z-index: 12;
  transform: translateY(-50%);
  box-shadow: inset 0 0 1px rgba(0, 0, 0, 0.8);
}

.hinge-left {
  left: 0;
}

.hinge-right {
  right: 0;
}

/* 翻页阴影遮罩 */
.shadow-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.top-shadow {
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.8) 100%);
  opacity: 0;
  animation: topShadow 0.5s ease-in forwards;
}

.bottom-shadow {
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.8) 0%, rgba(0, 0, 0, 0) 100%);
  opacity: 1;
  animation: bottomShadow 0.5s ease-out forwards;
}

/* 3D 翻页动画曲线 */
.top-front.anim-flip-down {
  z-index: 5;
  backface-visibility: hidden;
  animation: flipTop 0.26s cubic-bezier(0.42, 0, 1, 1) forwards;
}

.bottom-front.anim-flip-up {
  z-index: 6;
  backface-visibility: hidden;
  animation: flipBottom 0.26s 0.25s cubic-bezier(0, 0, 0.58, 1) forwards;
  transform: rotateX(90deg);
}

@keyframes flipTop {
  0% {
    transform: rotateX(0deg);
  }
  100% {
    transform: rotateX(-90deg);
  }
}

@keyframes flipBottom {
  0% {
    transform: rotateX(90deg);
  }
  100% {
    transform: rotateX(0deg);
  }
}

@keyframes topShadow {
  0% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}

@keyframes bottomShadow {
  0% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
</style>
