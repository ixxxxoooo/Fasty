// @author ixxxxoooo
// 内置插件权限覆盖：插件源码调用的 fasty.* API 所需权限，必须在其 plugin.json 中声明

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { API_REGISTRY, SDK_METHODS } from '../index';

const PLUGINS_DIR = resolve(__dirname, '../../../../plugins');
const SOURCE_EXT = /\.(vue|ts)$/;
const TEST_FILE = /\.(spec|test)\.ts$/;

/** 与 Rust check_plugin_permission 保持一致的权限匹配规则 */
function hasPermission(declared: string[], required: string): boolean {
  const need = required.toLowerCase();
  return declared.some((raw) => {
    const have = raw.toLowerCase();
    return (
      have === need
      || need.startsWith(`${have}.`)
      || have.startsWith(`${need}.`)
      || (have === 'filesystem' && need.startsWith('fs.'))
    );
  });
}

function collectSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === '__tests__' || name === 'node_modules')
      return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory())
      return collectSources(full);
    return SOURCE_EXT.test(name) && !TEST_FILE.test(name) ? [full] : [];
  });
}

/** fasty 对象路径（如 browser.eval）→ 注册表方法名 */
const PATH_TO_METHOD = new Map(SDK_METHODS.map(m => [m.path, m.method]));

describe('内置插件 manifest 权限覆盖', () => {
  const pluginIds = readdirSync(PLUGINS_DIR).filter(id => statSync(join(PLUGINS_DIR, id)).isDirectory());

  for (const id of pluginIds) {
    it(`${id} 声明了其调用 API 所需的全部权限`, () => {
      const manifest = JSON.parse(readFileSync(join(PLUGINS_DIR, id, 'plugin.json'), 'utf-8')) as {
        permissions?: string[]
      };
      const declared = manifest.permissions ?? [];
      const used = new Set<string>();
      for (const file of collectSources(join(PLUGINS_DIR, id))) {
        const text = readFileSync(file, 'utf-8');
        for (const m of text.matchAll(/\bfasty\.([A-Za-z]+(?:\.[A-Za-z]+)?)\s*\(/g)) {
          const method = PATH_TO_METHOD.get(m[1]);
          if (method)
            used.add(method);
        }
      }
      const missing = [...used]
        .map(method => ({ method, permission: API_REGISTRY[method]?.permission }))
        .filter(item => item.permission && !hasPermission(declared, item.permission));
      expect(missing).toEqual([]);
    });
  }
});
