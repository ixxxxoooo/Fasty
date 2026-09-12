<!-- @author ixxxxoooo -->
<!-- 空状态占位 -->
<script setup lang="ts">
import { CheckSquare, Search } from 'lucide-vue-next';

defineProps<{
  filter: 'all' | 'done' | 'overdue'
  hasSearch: boolean
}>();
</script>

<template>
  <div class="empty">
    <Search v-if="hasSearch" :size="28" class="empty-icon" />
    <CheckSquare v-else :size="28" class="empty-icon" />
    <p class="empty-title">
      <template v-if="hasSearch">
        {{ $t('todoList.noMatch') }}
      </template>
      <template v-else-if="filter === 'done'">
        {{ $t('todoList.noDone') }}
      </template>
      <template v-else-if="filter === 'overdue'">
        {{ $t('todoList.noOverdue') }}
      </template>
      <template v-else>
        {{ $t('todoList.emptyHint') }}
      </template>
    </p>
    <p v-if="!hasSearch && filter === 'all'" class="empty-sub">
      {{ $t('todoList.emptySubHint') }}
    </p>
  </div>
</template>
