<!-- @author ixxxxoooo -->
<!-- 插件图标：同一字形按「设置 > 外观 > 图标风格」呈现为 极简扁平 / 现代鲜明 / 原生质感，色相取自插件分类 -->
<script setup lang="ts">
import type { IconStyle } from '@/utils/appearance';
import { computed } from 'vue';
import { getPluginHue } from '@/utils/pluginHue';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const props = withDefaults(
  defineProps<{
    /** lucide 图标名（见 pluginIcons.ts） */
    icon: string
    /** 插件 ID，用于取分类色相；为空使用中性色 */
    pluginId?: string | null
    /** 图标方块边长（px） */
    size?: number
    /** 落在强调色选中行上：使用前景色，保证对比度 */
    onAccent?: boolean
    /** 强制指定风格（用于设置页预览）；缺省跟随全局外观设置 */
    variant?: IconStyle
  }>(),
  { pluginId: null, size: 32, onAccent: false, variant: undefined },
);

/** 字形占图标方块的比例 */
const GLYPH_RATIO = 0.58;

const glyph = computed(() => getPluginIconComponent(props.icon || 'puzzle'));
const glyphSize = computed(() => Math.round(props.size * GLYPH_RATIO));
const tileStyle = computed(() => ({
  '--picon-size': `${props.size}px`,
  '--picon-h': String(getPluginHue(props.pluginId)),
}));
</script>

<template>
  <span
    class="plugin-icon"
    :class="{ 'is-on-accent': onAccent }"
    :data-ist="variant"
    :style="tileStyle"
    aria-hidden="true"
  >
    <component :is="glyph" :size="glyphSize" />
  </span>
</template>

<style scoped>
.plugin-icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: var(--picon-size);
  height: var(--picon-size);
  transition:
    background var(--duration-normal) var(--ease-standard),
    color var(--duration-normal) var(--ease-standard),
    box-shadow var(--duration-normal) var(--ease-standard);
}

/* 极简扁平（默认） */
:root[data-icons='minimal'] .plugin-icon:not([data-ist]),
.plugin-icon[data-ist='minimal'],
.plugin-icon:not([data-ist]) {
  border-radius: calc(var(--picon-size) * var(--picon-minimal-radius));
  background: transparent;
  color: var(--color-text-primary);
  box-shadow: var(--picon-minimal-ring);
}
:root[data-icons='minimal'] .plugin-icon:not([data-ist]) svg,
.plugin-icon[data-ist='minimal'] svg,
.plugin-icon:not([data-ist]) svg {
  stroke-width: var(--picon-minimal-stroke);
}

/* 现代鲜明 */
:root[data-icons='vivid'] .plugin-icon:not([data-ist]),
.plugin-icon[data-ist='vivid'] {
  border-radius: calc(var(--picon-size) * var(--picon-vivid-radius));
  background: color-mix(
    in srgb,
    hsl(var(--picon-h) var(--picon-vivid-sat) 55%) var(--picon-vivid-bg-mix),
    var(--color-bg-primary)
  );
  color: color-mix(
    in srgb,
    hsl(var(--picon-h) var(--picon-vivid-sat) 48%) var(--picon-vivid-fg-mix),
    var(--color-text-primary)
  );
  box-shadow: none;
}
:root[data-icons='vivid'] .plugin-icon:not([data-ist]) svg,
.plugin-icon[data-ist='vivid'] svg {
  stroke-width: var(--picon-vivid-stroke);
}

/* 原生质感 */
:root[data-icons='native'] .plugin-icon:not([data-ist]),
.plugin-icon[data-ist='native'] {
  border-radius: calc(var(--picon-size) * var(--picon-native-radius));
  background: linear-gradient(
    160deg,
    hsl(var(--picon-h) var(--picon-native-sat-top) var(--picon-native-light-top)),
    hsl(
      calc(var(--picon-h) + var(--picon-native-hue-shift)) var(--picon-native-sat-bottom)
        var(--picon-native-light-bottom)
    )
  );
  color: var(--color-on-accent);
  box-shadow: var(--picon-native-shadow);
}
:root[data-icons='native'] .plugin-icon:not([data-ist]) svg,
.plugin-icon[data-ist='native'] svg {
  stroke-width: var(--picon-native-stroke);
  filter: var(--picon-native-glyph-shadow);
}

/* 强调色选中行：三种风格统一为「半透明前景底 + 前景字形」 */
:root .plugin-icon.is-on-accent:not([data-ist]) {
  background: color-mix(in srgb, var(--color-on-accent) 20%, transparent);
  color: var(--color-on-accent);
  box-shadow: none;
}
:root .plugin-icon.is-on-accent:not([data-ist]) svg {
  filter: none;
}
</style>
