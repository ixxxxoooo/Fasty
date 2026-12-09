// @author ixxxxoooo
// 复制反馈 — 写入剪贴板并在固定时长内标记「已复制」状态，卸载自动清理

import type { Ref } from 'vue';
import { ref } from 'vue';
import { useScopedTimeout } from '@/composables/useScopedTimeout';
import { fasty } from '@/services/fasty-api';
import { COPY_FEEDBACK_DURATION_MS } from '@/utils/constants';

export interface CopyFeedback {
  /** 当前处于「已复制」状态的字段标识；空字符串表示无 */
  copiedField: Ref<string>
  /** 复制文本并标记字段，COPY_FEEDBACK_DURATION_MS 后自动复位 */
  copyText: (text: string, field: string) => void
}

/**
 * 创建复制反馈状态
 *
 * @param durationMs 反馈显示时长，默认 COPY_FEEDBACK_DURATION_MS
 */
export function useCopyFeedback(durationMs: number = COPY_FEEDBACK_DURATION_MS): CopyFeedback {
  const copiedField = ref('');
  const timeout = useScopedTimeout();

  function copyText(text: string, field: string): void {
    fasty.clipboard.write(text);
    copiedField.value = field;
    timeout.schedule(() => {
      copiedField.value = '';
    }, durationMs);
  }

  return { copiedField, copyText };
}
