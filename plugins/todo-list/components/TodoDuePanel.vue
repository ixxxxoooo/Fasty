<!-- @author ixxxxoooo -->
<!-- 提醒设置面板：快捷时间、提前提醒、自定义、稍后提醒 -->
<script setup lang="ts">
import type { TodoItem } from '../types';

defineProps<{
  item: TodoItem
  customDue: string
  selectedRemindBefore: number
  duePresets: Array<{ key: string, label: string, offset: number }>
  remindBeforeOptions: Array<{ key: string, ms: number, label: string }>
  snoozeOptions: Array<{ key: string, ms: number, label: string }>
}>();

const emit = defineEmits<{
  'update:customDue': [value: string]
  'setOffset': [offset: number]
  'setToday': []
  'setTomorrow': []
  'applyCustom': []
  'setRemindBefore': [ms: number]
  'snooze': [ms: number]
  'clear': []
}>();
</script>

<template>
  <div class="due-panel">
    <div class="due-section-label">
      {{ $t('todoList.quickDue') }}
    </div>
    <div class="due-presets">
      <button
        v-for="p in duePresets"
        :key="p.key"
        type="button"
        class="due-preset-btn"
        @click="emit('setOffset', p.offset)"
      >
        {{ p.label }}
      </button>
      <button type="button" class="due-preset-btn" @click="emit('setToday')">
        {{ $t('todoList.today6pm') }}
      </button>
      <button type="button" class="due-preset-btn" @click="emit('setTomorrow')">
        {{ $t('todoList.tomorrow9am') }}
      </button>
    </div>

    <div class="due-section-label">
      {{ $t('todoList.remindBefore') }}
    </div>
    <div class="due-presets">
      <button
        v-for="opt in remindBeforeOptions"
        :key="opt.key"
        type="button"
        class="due-preset-btn"
        :class="{ active: selectedRemindBefore === opt.ms }"
        @click="emit('setRemindBefore', opt.ms)"
      >
        {{ opt.label }}
      </button>
    </div>

    <div class="due-custom">
      <input
        :value="customDue"
        type="datetime-local"
        class="due-input"
        @input="emit('update:customDue', ($event.target as HTMLInputElement).value)"
      >
      <button type="button" class="mini-btn primary" @click="emit('applyCustom')">
        {{ $t('todoList.customDue') }}
      </button>
      <button type="button" class="mini-btn danger" @click="emit('clear')">
        {{ $t('todoList.clearDue') }}
      </button>
    </div>

    <template v-if="item.dueAt || item.remindAt">
      <div class="due-section-label">
        {{ $t('todoList.snooze') }}
      </div>
      <div class="due-presets">
        <button
          v-for="opt in snoozeOptions"
          :key="opt.key"
          type="button"
          class="due-preset-btn snooze"
          @click="emit('snooze', opt.ms)"
        >
          {{ opt.label }}
        </button>
      </div>
    </template>
  </div>
</template>
