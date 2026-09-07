// @author ixxxxoooo
/**
 * 路由切换遮罩 — 用与窗口同色的实色层盖住 Launcher↔插件 切换空帧，消除闪白
 */
import { ref } from 'vue';

/** 遮罩是否可见 */
export const routeCoverVisible = ref(false);

let coverFallbackTimer: ReturnType<typeof setTimeout> | null = null;

/** 显示遮罩（路由 beforeEach 调用） */
export function showRouteCover() {
  routeCoverVisible.value = true;
  if (coverFallbackTimer)
    clearTimeout(coverFallbackTimer);
  // 兜底：异常时不永久挡住界面
  coverFallbackTimer = setTimeout(() => {
    routeCoverVisible.value = false;
    coverFallbackTimer = null;
  }, 1200);
}

/**
 * 隐藏遮罩（目标页首帧就绪后调用）
 * 双 rAF 确保新页面已完成绘制再揭开
 */
export function hideRouteCover() {
  if (coverFallbackTimer) {
    clearTimeout(coverFallbackTimer);
    coverFallbackTimer = null;
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      routeCoverVisible.value = false;
    });
  });
}
