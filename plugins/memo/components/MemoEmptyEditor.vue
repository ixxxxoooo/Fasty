<!-- @author ixxxxoooo -->
<!-- 未选中备忘录时的空状态占位 -->
<script setup lang="ts">
import { FileText, PanelLeftOpen } from 'lucide-vue-next';

defineProps<{
  isSidebarCollapsed: boolean
}>();

const emit = defineEmits<{
  toggleSidebar: []
}>();
</script>

<template>
  <div class="empty-editor">
    <button
      v-if="isSidebarCollapsed"
      class="ghost-btn expand-btn-floating"
      :title="$t('memo.expandSidebar')"
      @click="emit('toggleSidebar')"
    >
      <PanelLeftOpen :size="15" />
    </button>
    <FileText :size="36" class="empty-icon" />
    <p>{{ $t('memo.selectOrCreate') }}</p>
  </div>
</template>
