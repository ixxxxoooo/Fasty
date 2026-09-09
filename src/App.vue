<!-- @author ixxxxoooo -->
<!-- Fasty 根组件 — 窗口容器 + 全局主题 + 跨窗口导航 -->
<script setup lang="ts">
import AppContextMenu from '@/components/common/AppContextMenu.vue';
import { useAppBootstrap } from '@/composables/useAppBootstrap';
import { routeCoverVisible } from '@/utils/routeCover';

const { isPin, isBareShell } = useAppBootstrap();
</script>

<template>
  <div class="app-wrapper" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
    <div class="app-container" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
      <!-- KeepAlive 缓存 Launcher，返回首页时不重挂载，减少进出插件闪白 -->
      <router-view v-slot="{ Component, route: r }">
        <KeepAlive :include="['LauncherView']">
          <component :is="Component" :key="r.path.startsWith('/plugin/') ? `plugin:${r.params.pluginId}` : r.path" />
        </KeepAlive>
      </router-view>
      <!-- 与窗口同色的遮罩：盖住进入/退出插件时的中间空帧 -->
      <div v-show="routeCoverVisible" class="route-cover" aria-hidden="true" />
    </div>
    <!-- macOS 原生风格全局上下文菜单 -->
    <AppContextMenu />
  </div>
</template>

<style scoped>
.app-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  position: relative;
}

.app-container {
  width: 100%;
  height: 100%;
  /* 完全不透明实色打底 — 不再使用 color-mix/backdrop-filter
   * 之前 97% 不透明 + backdrop-filter:blur 会让 HudWindow 毛玻璃渗透出蓝色渐变
   * 且在窗口 show 的首帧（WebView 尚未合成）暴露系统毛玻璃导致闪白/闪蓝 */
  background: var(--color-bg-primary);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--color-border-light);
  border-radius: var(--radius-xl);
  position: relative;
}

.app-container.is-pin,
.app-container.is-bare {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border: none;
  border-radius: 0;
}

/* 路由切换遮罩：实色铺满，与容器同色，视觉上连续无闪 */
.route-cover {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: var(--color-bg-primary);
  border-radius: inherit;
  pointer-events: none;
}
</style>
