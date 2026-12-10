<!-- @author ixxxxoooo -->
<!-- 开关 — 对齐原型 .toggle：胶囊轨道 + 弹性滑块，随设计方向变形 -->
<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 开关状态（v-model） */
    modelValue: boolean
    disabled?: boolean
  }>(),
  { disabled: false },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>();

function onChange(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).checked);
}
</script>

<template>
  <label class="app-switch" :class="{ disabled }">
    <input type="checkbox" role="switch" :checked="modelValue" :disabled="disabled" @change="onChange">
    <i />
  </label>
</template>

<style scoped>
.app-switch {
  position: relative;
  flex-shrink: 0;
  width: 38px;
  height: 22px;
  cursor: pointer;
}
.app-switch.disabled {
  opacity: var(--opacity-disabled);
  cursor: not-allowed;
}
.app-switch input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: inherit;
}
.app-switch i {
  position: absolute;
  inset: 0;
  border-radius: var(--radius-pill);
  background: var(--color-fill-hover);
  box-shadow: inset 0 0 0 0.5px var(--color-separator);
  transition:
    background-color var(--duration-normal) var(--ease-standard),
    box-shadow var(--duration-normal) var(--ease-standard);
}
.app-switch i::before {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-btn-primary-fg);
  box-shadow: var(--shadow-sm);
  transition: transform var(--duration-slow) var(--ease-spring);
}
.app-switch:active i::before {
  width: 21px;
}
.app-switch input:checked + i {
  background: var(--color-accent);
  box-shadow: none;
}
.app-switch input:checked + i::before {
  transform: translateX(16px);
}
.app-switch:active input:checked + i::before {
  transform: translateX(13px);
}
.app-switch input:focus-visible + i {
  outline: 2px solid var(--color-accent-soft);
  outline-offset: 2px;
}
:root[data-design='minimal'] .app-switch i {
  border-radius: var(--radius-sm);
}
:root[data-design='minimal'] .app-switch i::before {
  border-radius: calc(var(--radius-sm) - 2px);
}
</style>
