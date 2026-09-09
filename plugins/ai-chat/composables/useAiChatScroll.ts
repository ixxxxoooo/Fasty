// @author ixxxxoooo
// AI 助手 — 消息列表滚动跟随逻辑

import type { Ref } from 'vue';
import { nextTick, ref } from 'vue';

export function useAiChatScroll(isStreaming: Ref<boolean>) {
  const chatContainer = ref<HTMLDivElement | null>(null);
  const streamingReasoningEl = ref<HTMLDivElement | null>(null);
  const followScroll = ref(true);
  const followReasoningScroll = ref(true);

  /** 判断滚动容器是否接近底部 */
  function isNearBottom(): boolean {
    const el = chatContainer.value;
    if (!el)
      return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  /** 判断思考区是否接近底部 */
  function isReasoningNearBottom(): boolean {
    const el = streamingReasoningEl.value;
    if (!el)
      return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 30;
  }

  /** 思考区滚动处理（用户手动上翻 → 暂停思考区跟随） */
  function handleReasoningScroll() {
    if (isStreaming.value) {
      followReasoningScroll.value = isReasoningNearBottom();
    }
  }

  /** 滚动到底部（force=true 无视跟随标记） */
  function scrollToBottom(force = false) {
    if (!force && !followScroll.value && !followReasoningScroll.value)
      return;
    nextTick(() => {
      if (force || followScroll.value) {
        const el = chatContainer.value;
        if (el)
          el.scrollTop = el.scrollHeight;
      }
      if (force || followReasoningScroll.value) {
        const r = streamingReasoningEl.value;
        if (r)
          r.scrollTop = r.scrollHeight;
      }
    });
  }

  /** 流式滚动过程中用户手动上翻 → 暂停跟随 */
  function handleScroll() {
    if (isStreaming.value) {
      followScroll.value = isNearBottom();
    }
  }

  /** 点击"回到底部"按钮 */
  function jumpToBottom() {
    followScroll.value = true;
    followReasoningScroll.value = true;
    scrollToBottom(true);
  }

  return {
    chatContainer,
    streamingReasoningEl,
    followScroll,
    followReasoningScroll,
    handleReasoningScroll,
    scrollToBottom,
    handleScroll,
    jumpToBottom,
  };
}
