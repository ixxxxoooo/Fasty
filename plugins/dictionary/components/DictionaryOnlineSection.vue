<!-- @author ixxxxoooo -->
<!-- 词典在线增强区：有道释义 / 柯林斯 / 双语例句 / 词组近义 / 英英词源 -->
<script setup lang="ts">
import type { OnlineState } from '../composables/useDictionaryOnline';
import type { OnlineDetail } from '../types';
import { computed, ref, watch } from 'vue';
import DictionaryRichText from './DictionaryRichText.vue';

type TabId = 'meaning' | 'collins' | 'sentences' | 'more' | 'english';

const props = defineProps<{
  detail: OnlineDetail | null
  state: OnlineState
}>();

const emit = defineEmits<{
  retry: []
  lookup: [word: string]
}>();

const activeTab = ref<TabId>('meaning');

/** 仅展示有数据的标签页 */
const tabs = computed<TabId[]>(() => {
  const d = props.detail;
  if (!d)
    return [];
  const list: TabId[] = [];
  if (d.meanings.length || d.examTags.length || d.webTranslations.length || d.wordForms.length)
    list.push('meaning');
  if (d.collins.length)
    list.push('collins');
  if (d.sentences.length)
    list.push('sentences');
  if (d.phrases.length || d.synonyms.length || d.related.length || d.etymology)
    list.push('more');
  if (d.english.length)
    list.push('english');
  return list;
});

// 词条或数据变化后，若当前标签已不存在则回到第一个
watch(tabs, (list) => {
  if (!list.includes(activeTab.value))
    activeTab.value = list[0] ?? 'meaning';
});
</script>

<template>
  <section v-if="state !== 'idle'" class="dict-online">
    <div v-if="state === 'loading'" class="dict-online-status">
      {{ $t('dictionary.online.loading') }}
    </div>
    <div v-else-if="state === 'error'" class="dict-online-status">
      <span>{{ $t('dictionary.online.error') }}</span>
      <button class="dict-online-retry" @click="emit('retry')">
        {{ $t('dictionary.online.retry') }}
      </button>
    </div>
    <div v-else-if="state === 'empty'" class="dict-online-status">
      {{ $t('dictionary.online.empty') }}
    </div>

    <template v-else-if="detail">
      <div class="dict-online-tabs">
        <button
          v-for="id in tabs"
          :key="id"
          class="dict-online-tab"
          :class="{ active: activeTab === id }"
          @click="activeTab = id"
        >
          {{ $t(`dictionary.online.tab.${id}`) }}
        </button>
      </div>

      <div v-if="activeTab === 'meaning'" class="dict-online-body">
        <div v-if="detail.examTags.length" class="dict-online-chips">
          <span v-for="tag in detail.examTags" :key="tag" class="dict-online-chip exam">{{ tag }}</span>
        </div>
        <div v-for="m in detail.meanings" :key="`${m.pos}-${m.text}`" class="dict-online-row">
          <span v-if="m.pos" class="dict-online-label">{{ m.pos }}</span>
          <span class="selectable-text">{{ m.text }}</span>
        </div>
        <div v-if="detail.wordForms.length" class="dict-online-chips">
          <span v-for="f in detail.wordForms" :key="`${f.name}-${f.value}`" class="dict-online-chip">{{ f.name }} {{ f.value }}</span>
        </div>
        <div v-if="detail.webTranslations.length" class="dict-online-row">
          <span class="dict-online-label">{{ $t('dictionary.online.web') }}</span>
          <span class="selectable-text">{{ detail.webTranslations.join('；') }}</span>
        </div>
      </div>

      <div v-else-if="activeTab === 'collins'" class="dict-online-body">
        <div v-for="(s, i) in detail.collins" :key="`${i}-${s.pos}`" class="dict-online-card">
          <div class="dict-online-en selectable-text">
            <span v-if="s.posTip || s.pos" class="dict-online-label">{{ s.posTip || s.pos }}</span>
            <DictionaryRichText :segments="s.definition" />
          </div>
          <div v-for="(ex, j) in s.examples" :key="j" class="dict-online-sub">
            <div class="dict-online-en selectable-text">
              {{ ex.en }}
            </div>
            <div class="dict-online-zh selectable-text">
              {{ ex.zh }}
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="activeTab === 'sentences'" class="dict-online-body">
        <div v-for="(s, i) in detail.sentences" :key="i" class="dict-online-card">
          <div class="dict-online-en selectable-text">
            <DictionaryRichText :segments="s.segments" />
          </div>
          <div class="dict-online-zh selectable-text">
            {{ s.translation }}
          </div>
        </div>
      </div>

      <div v-else-if="activeTab === 'more'" class="dict-online-body">
        <div v-if="detail.phrases.length" class="dict-online-body">
          <span class="dict-online-label">{{ $t('dictionary.online.phrases') }}</span>
          <div v-for="p in detail.phrases" :key="p.phrase" class="dict-online-row">
            <button class="dict-online-chip" @click="emit('lookup', p.phrase)">
              {{ p.phrase }}
            </button>
            <span class="selectable-text">{{ p.translation }}</span>
          </div>
        </div>
        <div v-if="detail.synonyms.length" class="dict-online-body">
          <span class="dict-online-label">{{ $t('dictionary.online.synonyms') }}</span>
          <div v-for="g in detail.synonyms" :key="`${g.pos}-${g.translation}`" class="dict-online-row">
            <span class="dict-online-label">{{ g.pos }}</span>
            <span class="dict-online-chips">
              <button v-for="w in g.words" :key="w" class="dict-online-chip" @click="emit('lookup', w)">{{ w }}</button>
            </span>
          </div>
        </div>
        <div v-if="detail.related.length" class="dict-online-body">
          <span class="dict-online-label">{{ $t('dictionary.online.related') }}</span>
          <div v-for="r in detail.related" :key="`${r.pos}-${r.word}`" class="dict-online-row">
            <span class="dict-online-label">{{ r.pos }}</span>
            <button class="dict-online-chip" @click="emit('lookup', r.word)">
              {{ r.word }}
            </button>
            <span class="selectable-text">{{ r.translation }}</span>
          </div>
        </div>
        <div v-if="detail.etymology" class="dict-online-body">
          <span class="dict-online-label">{{ $t('dictionary.online.etymology') }}</span>
          <p class="dict-online-etym selectable-text">
            {{ detail.etymology }}
          </p>
        </div>
      </div>

      <div v-else class="dict-online-body">
        <div v-for="(s, i) in detail.english" :key="i" class="dict-online-card">
          <div class="dict-online-en selectable-text">
            <span v-if="s.pos" class="dict-online-label">{{ s.pos }}</span>
            {{ s.definition }}
          </div>
          <div v-for="ex in s.examples" :key="ex" class="dict-online-zh selectable-text">
            {{ ex }}
          </div>
        </div>
      </div>

      <p class="dict-online-source">
        {{ $t('dictionary.online.source') }}
      </p>
    </template>
  </section>
</template>

<style scoped>
@import './DictionaryOnlineSection.css';
@import './dictionaryShared.css';
</style>
