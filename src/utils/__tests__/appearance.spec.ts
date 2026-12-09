// @author ixxxxoooo
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyIconStyle,
  applyMotion,
  DEFAULT_ICON_STYLE,
  DEFAULT_MOTION,
  isIconStyle,
  isMotionMode,
} from '../appearance';
import { applyBootThemeEarly, readBootUiCache, writeBootUiCache } from '../bootCache';
import { DEFAULT_PLUGIN_HUE, getPluginHue } from '../pluginHue';

describe('appearance', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.icons;
    delete document.documentElement.dataset.motion;
    document.documentElement.removeAttribute('data-switching');
  });

  it('默认值：极简扁平 + 丰富动画', () => {
    expect(DEFAULT_ICON_STYLE).toBe('minimal');
    expect(DEFAULT_MOTION).toBe('rich');
  });

  it('类型守卫只接受合法取值', () => {
    expect(isIconStyle('vivid')).toBe(true);
    expect(isIconStyle('neon')).toBe(false);
    expect(isMotionMode('off')).toBe(true);
    expect(isMotionMode('wild')).toBe(false);
  });

  it('写入 data-icons / data-motion', () => {
    applyIconStyle('native', false);
    applyMotion('subtle', false);
    expect(document.documentElement.dataset.icons).toBe('native');
    expect(document.documentElement.dataset.motion).toBe('subtle');
  });

  it('切换时冻结过渡（data-switching），取值未变化时不冻结', () => {
    applyMotion('rich', false);
    applyMotion('rich');
    expect(document.documentElement.hasAttribute('data-switching')).toBe(false);
    applyMotion('off');
    expect(document.documentElement.hasAttribute('data-switching')).toBe(true);
  });

  it('启动缓存：无缓存使用默认值，有缓存优先', () => {
    applyBootThemeEarly();
    expect(document.documentElement.dataset.icons).toBe('minimal');
    expect(document.documentElement.dataset.motion).toBe('rich');
    writeBootUiCache({ iconStyle: 'vivid', motion: 'off' });
    expect(readBootUiCache().iconStyle).toBe('vivid');
    applyBootThemeEarly();
    expect(document.documentElement.dataset.icons).toBe('vivid');
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('插件色相：同分类相近，未知插件为中性色', () => {
    expect(getPluginHue('json-formatter')).toBe(245);
    expect(getPluginHue('text-diff')).toBe(249);
    expect(getPluginHue('unknown')).toBe(DEFAULT_PLUGIN_HUE);
    expect(getPluginHue(null)).toBe(DEFAULT_PLUGIN_HUE);
  });
});
