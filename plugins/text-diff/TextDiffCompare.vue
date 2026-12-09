<!-- @author ixxxxoooo -->
<!-- 文本对比 — 左右并排对齐视图：变更块内的删除行与新增行同位对齐，修改行内高亮真正变化的片段 -->
<script setup lang="ts">
import type { SideRow } from './diffAlign';

defineProps<{
  rows: SideRow[]
}>();
</script>

<template>
  <div class="sd">
    <div class="sd-top">
      <span>{{ $t('textDiff.original') }}</span>
      <span>{{ $t('textDiff.modified') }}</span>
    </div>
    <div class="sd-body selectable">
      <div v-for="row in rows" :key="row.id" class="sd-row" :class="`is-${row.kind}`">
        <div class="sd-cell sd-left" :class="{ 'is-void': row.left === null }">
          <i>{{ row.leftNo }}</i>
          <code v-if="row.leftParts">{{ row.leftParts.pre }}<mark v-if="row.leftParts.mid">{{ row.leftParts.mid }}</mark>{{ row.leftParts.post }}</code>
          <code v-else>{{ row.left }}</code>
        </div>
        <div class="sd-cell sd-right" :class="{ 'is-void': row.right === null }">
          <i>{{ row.rightNo }}</i>
          <code v-if="row.rightParts">{{ row.rightParts.pre }}<mark v-if="row.rightParts.mid">{{ row.rightParts.mid }}</mark>{{ row.rightParts.post }}</code>
          <code v-else>{{ row.right }}</code>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sd {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}

.sd-top {
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex-shrink: 0;
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-text-tertiary);
  letter-spacing: var(--tracking-wide);
  border-bottom: 0.5px solid var(--color-separator);
}

.sd-top span {
  padding: var(--space-3) var(--space-6);
}

.sd-top span + span {
  border-left: 0.5px solid var(--color-separator);
}

.sd-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--space-2) 0;
}

.sd-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.sd-cell {
  display: grid;
  grid-template-columns: 36px 1fr;
  min-width: 0;
  line-height: var(--leading-relaxed);
}

.sd-right {
  border-left: 0.5px solid var(--color-separator);
}

.sd-cell i {
  padding-right: var(--space-4);
  text-align: right;
  font-style: normal;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  user-select: none;
}

.sd-cell code {
  min-width: 0;
  padding-right: var(--space-5);
  white-space: pre-wrap;
  word-break: break-all;
}

/* 对侧没有对应行：斜纹占位 */
.sd-cell.is-void {
  background: repeating-linear-gradient(135deg, transparent 0 6px, var(--color-fill-hover) 6px 7px);
}

.is-del .sd-left,
.is-mod .sd-left {
  background: color-mix(in srgb, var(--color-error) 13%, transparent);
}

.is-add .sd-right,
.is-mod .sd-right {
  background: color-mix(in srgb, var(--color-success) 14%, transparent);
}

.is-del .sd-left i,
.is-mod .sd-left i {
  color: var(--color-error);
}

.is-add .sd-right i,
.is-mod .sd-right i {
  color: var(--color-success);
}

.sd-left mark {
  background: color-mix(in srgb, var(--color-error) 34%, transparent);
  color: inherit;
  border-radius: var(--radius-sm);
}

.sd-right mark {
  background: color-mix(in srgb, var(--color-success) 38%, transparent);
  color: inherit;
  border-radius: var(--radius-sm);
}
</style>
