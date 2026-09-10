// @author ixxxxoooo
// 转换器按需加载；切换笔记前固定 HTML 快照，避免延迟任务读到下一张笔记。
import type Turndown from 'turndown';
import { createDeferredTask } from './deferredTask';
import { logger } from './logger';

interface HtmlSource {
  getHTML: () => string
}
interface MarkdownQueue<T extends object> {
  schedule: (note: T, source: HtmlSource) => void
  flush: () => void
  dispose: () => void
}
export function createDeferredMarkdown<T extends object>(
  apply: (note: T, markdown: string) => void,
  load: () => Promise<Pick<Turndown, 'turndown'>> = async () => {
    const { default: Converter } = await import('turndown');
    return new Converter({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  },
): MarkdownQueue<T> {
  const pending = new Map<T, HtmlSource>();
  let converter: Pick<Turndown, 'turndown'> | undefined;
  let disposed = false;
  function convert(): void {
    if (!converter)
      return;
    for (const [note, source] of pending) {
      try {
        const markdown = converter.turndown(source.getHTML());
        pending.delete(note);
        apply(note, markdown);
      }
      catch (error: unknown) {
        logger.error('notes', 'Markdown 转换失败', error);
      }
    }
  }
  const task = createDeferredTask(convert);
  void load()
    .then((loaded) => {
      converter = loaded;
      convert();
    })
    .catch((error: unknown) => logger.error('notes', 'Markdown 转换器加载失败', error));
  function flush(): void {
    // 未完成加载时仍需读取 HTML，后续编辑器切换或销毁不能改变这份内容。
    if (!converter) {
      for (const [note, source] of pending) {
        const html = source.getHTML();
        pending.set(note, { getHTML: () => html });
      }
    }
    task.cancel();
    convert();
  }
  return {
    schedule(note, source) {
      if (disposed)
        return;
      pending.set(note, source);
      task.schedule();
    },
    flush,
    dispose() {
      disposed = true;
      flush();
    },
  };
}
