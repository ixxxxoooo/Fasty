<!-- @author ixxxxoooo -->
<!-- 左侧导航：智能列表 + 自定义分组 -->
<script setup lang="ts">
import type { TodoNavItem, TodoNavKey } from '../types';
import { CheckCircle2, Circle, Clock, Folder, Plus } from 'lucide-vue-next';
import { computed, ref } from 'vue';

const props = defineProps<{
  items: TodoNavItem[]
  activeNav: TodoNavKey
  creatingGroup: boolean
  newGroupName: string
}>();

const emit = defineEmits<{
  'select': [key: TodoNavKey]
  'startCreate': []
  'update:newGroupName': [value: string]
  'confirmCreate': []
  'cancelCreate': []
}>();

/** 智能列表（非分组） */
const smartItems = computed(() => props.items.filter(i => !i.isGroup));
/** 自定义分组 */
const groupItems = computed(() => props.items.filter(i => i.isGroup));

const groupNameEl = ref<HTMLInputElement | null>(null);

function focusGroupName(): void {
  groupNameEl.value?.focus();
}

defineExpose({ focusGroupName });

/** 智能列表图标 */
function smartIcon(key: TodoNavKey) {
  if (key === 'done')
    return CheckCircle2;
  if (key === 'overdue')
    return Clock;
  return Circle;
}
</script>

<template>
  <aside class="todo-sidebar">
    <div class="sidebar-section">
      <button
        v-for="item in smartItems"
        :key="item.key"
        type="button"
        class="nav-item"
        :class="{ active: activeNav === item.key, warn: item.key === 'overdue' && item.count > 0 }"
        @click="emit('select', item.key)"
      >
        <component :is="smartIcon(item.key)" :size="14" class="nav-icon" />
        <span class="nav-label">{{ item.label }}</span>
        <span class="nav-count">{{ item.count }}</span>
      </button>
    </div>

    <div class="sidebar-divider" />

    <div class="sidebar-section">
      <div class="sidebar-head">
        <span>{{ $t('todoList.lists') }}</span>
        <button type="button" class="sidebar-add" :title="$t('todoList.newGroup')" @click="emit('startCreate')">
          <Plus :size="13" />
        </button>
      </div>

      <div v-if="creatingGroup" class="nav-create">
        <input
          ref="groupNameEl"
          :value="newGroupName"
          class="nav-create-input"
          :placeholder="$t('todoList.newGroupPlaceholder')"
          @input="emit('update:newGroupName', ($event.target as HTMLInputElement).value)"
          @keydown.enter="emit('confirmCreate')"
          @keydown.escape="emit('cancelCreate')"
        >
      </div>

      <button
        v-for="item in groupItems"
        :key="item.key"
        type="button"
        class="nav-item"
        :class="{ active: activeNav === item.key }"
        @click="emit('select', item.key)"
      >
        <Folder :size="14" class="nav-icon" />
        <span class="nav-label">{{ item.label }}</span>
        <span class="nav-count">{{ item.count }}</span>
      </button>
    </div>
  </aside>
</template>
