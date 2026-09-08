<!-- @author ixxxxoooo -->
<!-- 微信读书风格章节目录抽屉 -->
<script setup lang="ts">
import type { Chapter } from '../types';
import { ArrowUpDown, BookOpen, Search, X } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{
  visible: boolean
  chapters: Chapter[]
  currentIndex: number
  bookTitle: string
}>();

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', index: number): void
}>();

const { t } = useI18n();
const searchKey = ref('');
const isDescending = ref(false);
const activeItemRef = ref<HTMLElement | null>(null);

/** 过滤与排序后的章节目录 */
const displayChapters = computed(() => {
  let list = props.chapters.map((chap, originalIndex) => ({
    ...chap,
    originalIndex,
  }));

  if (searchKey.value.trim()) {
    const q = searchKey.value.trim().toLowerCase();
    list = list.filter(item => item.title.toLowerCase().includes(q));
  }

  if (isDescending.value) {
    list.reverse();
  }

  return list;
});

/** 目录打开时自动定位滚动到当前章节 */
watch(
  () => props.visible,
  (val) => {
    if (val) {
      searchKey.value = '';
      nextTick(() => {
        activeItemRef.value?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }
  },
);

function handleSelect(index: number) {
  emit('select', index);
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer-fade">
      <div v-if="visible" class="toc-backdrop" @click="emit('close')">
        <div class="toc-drawer" @click.stop>
          <!-- 抽屉头部 -->
          <div class="toc-header">
            <div class="toc-title-box">
              <BookOpen :size="16" class="toc-icon" />
              <div class="toc-title-text text-truncate">
                {{ bookTitle }}
              </div>
            </div>
            <button class="toc-close-btn" :title="t('common.close')" @click="emit('close')">
              <X :size="16" />
            </button>
          </div>

          <!-- 搜索与正倒序切换 -->
          <div class="toc-toolbar">
            <div class="toc-search-bar">
              <Search :size="13" class="search-icon" />
              <input
                v-model="searchKey"
                type="text"
                :placeholder="t('novelReader.searchChapterPlaceholder')"
                class="search-input"
              >
            </div>
            <button
              class="toc-sort-btn"
              :class="{ active: isDescending }"
              :title="isDescending ? t('novelReader.sortAsc') : t('novelReader.sortDesc')"
              @click="isDescending = !isDescending"
            >
              <ArrowUpDown :size="13" />
              <span>{{ isDescending ? t('novelReader.desc') : t('novelReader.asc') }}</span>
            </button>
          </div>

          <!-- 统计信息 -->
          <div class="toc-info">
            <span>{{ t('novelReader.totalChapters', { count: chapters.length }) }}</span>
            <span v-if="searchKey"> · {{ t('novelReader.matchedChapters', { count: displayChapters.length }) }}</span>
          </div>

          <!-- 章节列表 -->
          <div class="toc-list-container">
            <div
              v-for="item in displayChapters"
              :key="item.originalIndex"
              :ref="
                (el) => {
                  if (item.originalIndex === currentIndex) activeItemRef = el as HTMLElement;
                }
              "
              class="toc-item"
              :class="{ active: item.originalIndex === currentIndex }"
              @click="handleSelect(item.originalIndex)"
            >
              <div class="toc-item-title text-truncate">
                {{ item.title }}
              </div>
              <div class="toc-item-meta">
                <span v-if="item.cached" class="cached-dot" :title="t('novelReader.cached')" />
                <span v-if="item.wordCount" class="word-count">{{ Math.round(item.wordCount / 1000) }}k字</span>
              </div>
            </div>

            <div v-if="displayChapters.length === 0" class="toc-empty">
              {{ t('novelReader.noChapterMatch') }}
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.toc-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(4px);
  z-index: 1000;
  display: flex;
  justify-content: flex-start;
}

.toc-drawer {
  width: 320px;
  height: 100%;
  background: var(--color-bg-primary);
  border-right: 1px solid var(--color-border-light);
  box-shadow: 4px 0 24px rgba(0, 0, 0, 0.15);
  display: flex;
  flex-direction: column;
  animation: slideInLeft 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes slideInLeft {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(0);
  }
}

.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 0.2s ease;
}

.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}

.toc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--color-border-light);
}

.toc-title-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.toc-icon {
  color: var(--color-accent);
  flex-shrink: 0;
}

.toc-title-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.toc-close-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.12s;
}

.toc-close-btn:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}

.toc-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-light);
}

.toc-search-bar {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  border: none;
  background: transparent;
  outline: none;
  font-size: 12px;
  color: var(--color-text-primary);
}

.toc-sort-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
  font-size: 11px;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.12s;
}

.toc-sort-btn:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}

.toc-sort-btn.active {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.toc-info {
  padding: 6px 16px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
}

.toc-list-container {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px;
}

.toc-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--radius-md);
  font-size: 13px;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.12s;
}

.toc-item:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}

.toc-item.active {
  background: rgba(0, 122, 255, 0.1);
  color: var(--color-accent);
  font-weight: 600;
}

.toc-item-title {
  flex: 1;
  min-width: 0;
}

.toc-item-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.cached-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34c759;
}

.word-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.toc-empty {
  padding: 30px;
  text-align: center;
  font-size: 12px;
  color: var(--color-text-tertiary);
}
</style>
