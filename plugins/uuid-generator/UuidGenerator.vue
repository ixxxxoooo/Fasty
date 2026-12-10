<!-- @author ixxxxoooo -->
<!-- UUID 生成器 — 批量生成 UUID v4，数量分段 + 大写 / 去连字符开关，点击行内按钮复制（对齐原型） -->
<script setup lang="ts">
import { Check, Copy, RefreshCw } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import AppSwitch from '@/components/common/AppSwitch.vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';

/** 可选的生成数量 */
const COUNT_OPTIONS = [1, 5, 10, 20] as const;

const pluginData = inject<Record<string, string>>('pluginData', {});
const { copiedField, copyText } = useCopyFeedback();

const count = ref<number>(5);
const uppercase = ref(false);
const plain = ref(false);
/** 原始（带连字符、小写）UUID 列表；展示格式由开关实时派生，切换开关不会重新生成 */
const rawList = ref<string[]>([]);

/** 展示用列表：按开关派生，避免模板内调用函数 */
const displayList = computed(() =>
  rawList.value.map((raw) => {
    const text = plain.value ? raw.replace(/-/g, '') : raw;
    return { key: raw, text: uppercase.value ? text.toUpperCase() : text };
  }),
);

/** 生成 UUID v4 */
function generateUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** 重新生成一批 UUID */
function generate(): void {
  rawList.value = Array.from({ length: count.value }, generateUuid);
}

function copyAll(): void {
  void copyText(displayList.value.map(item => item.text).join('\n'), 'all');
}

watch(count, generate);
watch(
  displayList,
  (list) => {
    pluginData.content = list.map(item => item.text).join('\n');
  },
  { immediate: true },
);

onMounted(generate);
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <div class="pl-seg" role="group" :title="$t('uuid.count')">
        <button v-for="n in COUNT_OPTIONS" :key="n" type="button" :class="{ on: count === n }" @click="count = n">
          {{ n }}
        </button>
      </div>
      <label class="pl-opt"><AppSwitch v-model="uppercase" /><span>{{ $t('uuid.uppercase') }}</span></label>
      <label class="pl-opt"><AppSwitch v-model="plain" /><span>{{ $t('uuid.removeHyphens') }}</span></label>
      <button type="button" class="pl-btn primary" @click="generate">
        <RefreshCw :size="14" />
        {{ $t('uuid.regenerate') }}
      </button>
      <button type="button" class="pl-btn" :disabled="!displayList.length" @click="copyAll">
        <Check v-if="copiedField === 'all'" :size="14" />
        {{ $t('uuid.copyAll') }}
      </button>
    </div>

    <div class="pl-pad">
      <div class="pl-list">
        <div v-for="(item, i) in displayList" :key="item.key" class="pl-item">
          <span class="pl-idx">{{ i + 1 }}</span>
          <code>{{ item.text }}</code>
          <button
            type="button"
            class="pl-ibtn"
            :class="{ ok: copiedField === `${i}` }"
            :title="$t('uuid.copy')"
            @click="copyText(item.text, `${i}`)"
          >
            <Check v-if="copiedField === `${i}`" :size="14" />
            <Copy v-else :size="14" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
