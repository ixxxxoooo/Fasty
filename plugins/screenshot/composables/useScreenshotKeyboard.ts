// @author ixxxxoooo
// 截图历史列表键盘导航

import type { ScreenshotKeyboardDeps } from './useScreenshotHistory';

export function useScreenshotKeyboard(deps: ScreenshotKeyboardDeps) {
  const { history, selectedIdx, previewRecord, selectAndPreview, deleteRecord, annotateRecord } = deps;

  function onKeyDown(e: KeyboardEvent): void {
    if (!history.value.length)
      return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = selectedIdx.value < history.value.length - 1 ? selectedIdx.value + 1 : 0;
      selectAndPreview(next);
    }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = selectedIdx.value > 0 ? selectedIdx.value - 1 : history.value.length - 1;
      selectAndPreview(prev);
    }
    else if (e.key === 'Enter' && previewRecord.value) {
      void annotateRecord(previewRecord.value);
    }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (previewRecord.value) {
        const fakeEvent = { stopPropagation: () => {} } as Event;
        void deleteRecord(previewRecord.value.id, fakeEvent);
      }
    }
  }

  return { onKeyDown };
}
