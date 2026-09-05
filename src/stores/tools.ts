// @author ygw
import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useToolsStore = defineStore('tools', () => {
  const currentToolId = ref<string | null>(null);
  const input = ref('');
  const output = ref('');
  const error = ref<string | null>(null);
  const isLoading = ref(false);
  const indent = ref(2);

  /** 重置工具状态 */
  function reset() {
    input.value = '';
    output.value = '';
    error.value = null;
    isLoading.value = false;
  }

  /**
   * 设置当前工具
   * @param toolId 工具 ID
   */
  function setTool(toolId: string) {
    currentToolId.value = toolId;
    reset();
  }

  return {
    currentToolId,
    input,
    output,
    error,
    isLoading,
    indent,
    reset,
    setTool,
  };
});
