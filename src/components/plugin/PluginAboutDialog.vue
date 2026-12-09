<!-- @author ixxxxoooo -->
<!-- 插件信息「关于」弹窗 — 展示插件图标、名称、版本、作者、描述、类型、权限 -->
<script setup lang="ts">
import type { PluginInfo } from '@/types';
import { Package, Shield, X } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const props = defineProps<{
  /** 是否显示 */
  visible: boolean
  /** 插件信息 */
  plugin: PluginInfo | null
}>();

const emit = defineEmits<{
  (e: 'close'): void
}>();

const { t } = useI18n();

/** 插件图标组件 */
const iconComponent = computed(() => {
  if (!props.plugin?.icon)
    return null;
  return getPluginIconComponent(props.plugin.icon);
});

/** 插件类型文本 */
const pluginType = computed(() => {
  if (!props.plugin)
    return '';
  return props.plugin.builtin ? t('pluginAbout.builtin') : t('pluginAbout.thirdParty');
});

/** 权限列表 */
const permissionList = computed(() => {
  if (!props.plugin?.permissions?.length)
    return [];
  return props.plugin.permissions;
});

/** 点击遮罩层关闭 */
function onOverlayClick(e: MouseEvent) {
  if ((e.target as HTMLElement).classList.contains('plugin-about-overlay')) {
    emit('close');
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && plugin" class="plugin-about-overlay" @click="onOverlayClick">
      <div class="plugin-about-dialog">
        <!-- 关闭按钮 -->
        <button class="plugin-about-close" @click="emit('close')">
          <X :size="14" />
        </button>

        <!-- 图标 + 名称 -->
        <div class="plugin-about-header">
          <div class="plugin-about-icon">
            <component :is="iconComponent" v-if="iconComponent" :size="32" />
            <Package v-else :size="32" />
          </div>
          <h2 class="plugin-about-name">
            {{ plugin.name }}
          </h2>
        </div>

        <!-- 元信息表 -->
        <div class="plugin-about-meta">
          <div class="plugin-about-row">
            <span class="plugin-about-label">{{ t('pluginAbout.version') }}</span>
            <span class="plugin-about-value">{{ plugin.version || '1.0.0' }}</span>
          </div>
          <div class="plugin-about-row">
            <span class="plugin-about-label">{{ t('pluginAbout.author') }}</span>
            <span class="plugin-about-value">{{ plugin.author || t('common.unknown') }}</span>
          </div>
          <div class="plugin-about-row">
            <span class="plugin-about-label">{{ t('pluginAbout.type') }}</span>
            <span class="plugin-about-value">{{ pluginType }}</span>
          </div>
        </div>

        <!-- 描述 -->
        <p v-if="plugin.description" class="plugin-about-desc">
          {{ plugin.description }}
        </p>

        <!-- 权限 -->
        <div v-if="permissionList.length" class="plugin-about-permissions">
          <div class="plugin-about-perm-title">
            <Shield :size="14" />
            <span>{{ t('pluginAbout.permissions') }}</span>
          </div>
          <div class="plugin-about-perm-list">
            <span v-for="perm in permissionList" :key="perm" class="plugin-about-perm-tag">
              {{ perm }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style>
.plugin-about-overlay {
  position: fixed;
  inset: 0;
  z-index: 10001;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  animation: plugin-about-fade var(--duration-normal) ease;
}

@keyframes plugin-about-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.plugin-about-dialog {
  position: relative;
  width: 320px;
  max-width: 90vw;
  padding: 24px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.2);
  animation: plugin-about-dialog-in var(--duration-slow) ease;
}

@keyframes plugin-about-dialog-in {
  from {
    opacity: 0;
    transform: scale(0.95) translateY(8px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.plugin-about-close {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.plugin-about-close:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.plugin-about-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.plugin-about-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--color-accent) 10%, var(--color-bg-secondary));
  color: var(--color-accent);
}

.plugin-about-name {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
  text-align: center;
  margin: 0;
}

.plugin-about-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.plugin-about-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--text-base);
}

.plugin-about-label {
  color: var(--color-text-secondary);
}

.plugin-about-value {
  color: var(--color-text-primary);
  font-weight: 500;
}

.plugin-about-desc {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.6;
  margin: 0 0 16px;
  text-align: center;
}

.plugin-about-permissions {
  padding-top: 12px;
  border-top: 1px solid var(--color-border-light, var(--color-border));
}

.plugin-about-perm-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
  margin-bottom: 8px;
}

.plugin-about-perm-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.plugin-about-perm-tag {
  padding: 2px 8px;
  font-size: var(--text-xs);
  border-radius: var(--radius-sm, 4px);
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}
</style>
