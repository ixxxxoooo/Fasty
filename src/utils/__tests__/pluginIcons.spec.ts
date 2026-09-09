import fs from 'node:fs';
import path from 'node:path';
import { Puzzle, ScanText } from 'lucide-vue-next';
// @author ixxxxoooo
// ! 插件图标映射测试 — 确保各插件所声明的图标均能正常解析为专属图标，杜绝 fallback 到 Puzzle
import { describe, expect, it } from 'vitest';
import { getPluginIconComponent, pluginIconMap } from '../pluginIcons';

describe('pluginIcons', () => {
  it('应正确解析 scan-text 为 ScanText 图标组件', () => {
    const icon = getPluginIconComponent('scan-text');
    expect(icon).toBe(ScanText);
    expect(icon).not.toBe(Puzzle);
  });

  it('未知图标安全回退到 Puzzle 图标', () => {
    const icon = getPluginIconComponent('completely-unknown-icon-name');
    expect(icon).toBe(Puzzle);
  });

  it('所有已内置插件声明的 icon 字段均已在 pluginIconMap 中注册', () => {
    const pluginsDir = path.resolve(__dirname, '../../../plugins');
    if (!fs.existsSync(pluginsDir))
      return;

    const dirs = fs.readdirSync(pluginsDir);
    const missingIcons: string[] = [];

    for (const dir of dirs) {
      const pluginJsonPath = path.join(pluginsDir, dir, 'plugin.json');
      if (fs.existsSync(pluginJsonPath)) {
        const manifest = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf-8'));
        if (manifest.icon && !pluginIconMap[manifest.icon]) {
          missingIcons.push(`${dir} (manifest.icon: ${manifest.icon})`);
        }
        if (Array.isArray(manifest.features)) {
          for (const feature of manifest.features) {
            if (feature.icon && !pluginIconMap[feature.icon]) {
              missingIcons.push(`${dir}.${feature.code} (feature.icon: ${feature.icon})`);
            }
          }
        }
      }
    }

    expect(missingIcons, `存在未注册的插件图标: ${missingIcons.join(', ')}`).toEqual([]);
  });
});
