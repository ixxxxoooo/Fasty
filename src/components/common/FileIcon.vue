<!-- @author ixxxxoooo -->
<!-- 文件图标组件 — 根据文件名/类型渲染 VSCode 专属真实彩色 SVG 图标 -->
<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import { getFileIcon } from '@/utils/fileIcons';

interface Props {
  name: string;
  fileType?: 'file' | 'folder' | string;
  size?: number;
}

const props = withDefaults(defineProps<Props>(), {
  fileType: 'file',
  size: 20,
});

const iconData = computed(() => getFileIcon(props.name, props.fileType));
</script>

<template>
  <Icon
    :icon="iconData"
    :width="size"
    :height="size"
    class="file-icon-svg"
  />
</template>

<style scoped>
.file-icon-svg {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: middle;
}
</style>
