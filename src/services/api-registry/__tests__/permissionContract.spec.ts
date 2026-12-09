// @author ixxxxoooo
// 权限契约：每个 API 要么声明 permission，要么显式列入公开白名单

import { describe, expect, it } from 'vitest';
import { API_REGISTRY } from '../index';
import { PUBLIC_API_METHODS } from '../publicApis';

describe('api-registry 权限契约', () => {
  const unlabeled = Object.entries(API_REGISTRY)
    .filter(([, def]) => !def.permission)
    .map(([method]) => method)
    .sort();

  it('无权限声明的 API 必须在公开白名单内', () => {
    const missing = unlabeled.filter(method => !PUBLIC_API_METHODS.includes(method));
    expect(missing).toEqual([]);
  });

  it('公开白名单不得包含已声明权限或已不存在的 API', () => {
    const stale = PUBLIC_API_METHODS.filter(method => !unlabeled.includes(method));
    expect(stale).toEqual([]);
  });

  it('白名单不得出现重复项', () => {
    expect(new Set(PUBLIC_API_METHODS).size).toBe(PUBLIC_API_METHODS.length);
  });

  it('敏感能力必须带权限声明', () => {
    const mustBeProtected = [
      'settings.get',
      'settings.set',
      'typeString',
      'browser.eval',
      'readCurrentBrowserUrl',
      'sysmon.getProcesses',
      'fs.readFile',
      'execCommand',
    ];
    for (const method of mustBeProtected) expect(API_REGISTRY[method]?.permission, method).toBeTruthy();
  });
});
