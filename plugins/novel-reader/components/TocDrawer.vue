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
            <span>{{ t('novelReader.totalChapters', { n: chapters.length }) }}</span>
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
                <span v-if="item.wordCount" class="word-count">{{
                  t('novelReader.wordCountK', { n: Math.round(item.wordCount / 1000) })
                }}</span>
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
@import './TocDrawer.css';
</style>
