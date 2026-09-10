import { expect, it } from 'vitest';
// @author ixxxxoooo
import { defineComponent, h } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import PluginErrorBoundary from '../PluginErrorBoundary.vue';

it('offers recovery after a child fails and remounts it on retry', async () => {
  let fail = true;
  const Child = defineComponent({
    setup() {
      if (fail)
        throw new Error('test failure');
      return () => h('span', 'recovered');
    },
  });
  const wrapper = mountWithI18n(PluginErrorBoundary, { slots: { default: () => h(Child) } });
  await wrapper.vm.$nextTick();
  expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  fail = false;
  await wrapper.find('button').trigger('click');
  expect(wrapper.text()).toContain('recovered');
  wrapper.unmount();
});
