// @author ixxxxoooo
// 四方契约：API_REGISTRY ↔ SDK_METHODS ↔ fasty 内置对象 ↔ public/fasty-sdk.js 必须保持一致

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { api } from '../../fasty-api/api-caller';
import { fasty } from '../../fasty-api/fasty-object';
import { API_REGISTRY, SDK_METHODS } from '../index';

/** 内置对象中由手写封装接管、不直接暴露 api() 的方法（需附带副作用） */
const WRAPPED_IN_FASTY = new Set(['settings.get', 'settings.set']);
/** SDK 中由 bridge 特殊处理、不在注册表里的方法 */
const SDK_ONLY_METHODS = new Set(['ai.chatStream', 'setSubInput']);

/** 递归收集对象中的全部函数叶子 */
function collectFunctions(value: unknown, acc: Set<unknown> = new Set()): Set<unknown> {
  if (typeof value === 'function') {
    acc.add(value);
  }
  else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) collectFunctions(child, acc);
  }
  return acc;
}

const SDK_SOURCE = readFileSync(resolve(__dirname, '../../../../public/fasty-sdk.js'), 'utf-8');
const SDK_CALLED = new Set([...SDK_SOURCE.matchAll(/callApi\('([^']+)'/g)].map(m => m[1]));

describe('aPI 表面一致性契约', () => {
  it('注册表与 SDK 元数据的方法集合一致', () => {
    const registry = Object.keys(API_REGISTRY).sort();
    const sdk = SDK_METHODS.map(m => m.method).sort();
    expect(sdk).toEqual(registry);
  });

  it('sDK 元数据的 path 不重复', () => {
    const paths = SDK_METHODS.map(m => m.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('内置 fasty 对象暴露了注册表中的每个 API', () => {
    const exposed = collectFunctions(fasty);
    const missing = Object.keys(API_REGISTRY)
      .filter(method => !WRAPPED_IN_FASTY.has(method))
      .filter(method => !exposed.has(api(method)));
    expect(missing).toEqual([]);
  });

  it('内置对象对设置读写提供了手写封装', () => {
    expect(typeof fasty.settings.get).toBe('function');
    expect(typeof fasty.settings.set).toBe('function');
  });

  it('public/fasty-sdk.js 包含全部注册表方法且没有多余调用', () => {
    const registry = new Set(Object.keys(API_REGISTRY));
    const missing = [...registry].filter(method => !SDK_CALLED.has(method));
    const extra = [...SDK_CALLED].filter(method => !registry.has(method) && !SDK_ONLY_METHODS.has(method));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });
});
