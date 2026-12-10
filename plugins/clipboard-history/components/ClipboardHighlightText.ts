// @author ixxxxoooo
// 剪贴板历史 — 带搜索关键字高亮的文本（用 <mark> 渲染，不使用 v-html，也不会引入多余空白）

import type { PropType, VNodeChild } from 'vue';
import { createTextVNode, defineComponent, h } from 'vue';
import { splitByQuery } from '../clipboardHighlight';

export default defineComponent({
  name: 'ClipboardHighlightText',
  props: {
    text: { type: String, required: true },
    query: { type: String as PropType<string>, default: '' },
  },
  setup(props) {
    return (): VNodeChild =>
      splitByQuery(props.text, props.query).map(seg =>
        seg.hit ? h('mark', { key: seg.start, class: 'pl-mark' }, seg.text) : createTextVNode(seg.text),
      );
  },
});
