#!/usr/bin/env npx tsx
// @author ixxxxoooo
/**
 * fasty-sdk.js 自动生成脚本
 *
 * 从 api-registry.ts 的 SDK_METHODS 元数据自动生成 fasty-sdk.js，
 * 确保 SDK 方法列表与注册表保持同步。
 *
 * 用法: npx tsx scripts/gen-sdk.ts
 */

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORWARDED_EVENTS, SDK_METHODS } from '../src/services/api-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

/**
 * 生成嵌套对象的方法定义代码
 * 将扁平的 SDK_METHODS 列表组织为嵌套结构（db.put → db: { put: ... }）
 */
function generateMethodDefinitions(): string {
  // 按 path 的第一段分组（db.put → group "db"，shellBeep → group ""）
  const groups = new Map<string, Array<{ leafName: string, method: string, params: string[] }>>();

  for (const meta of SDK_METHODS) {
    const dotIdx = meta.path.indexOf('.');
    if (dotIdx > -1) {
      const groupName = meta.path.slice(0, dotIdx);
      const leafName = meta.path.slice(dotIdx + 1);
      if (!groups.has(groupName))
        groups.set(groupName, []);
      groups.get(groupName)!.push({ leafName, method: meta.method, params: meta.params });
    }
    else {
      // 顶层方法
      if (!groups.has(''))
        groups.set('', []);
      groups.get('')!.push({ leafName: meta.path, method: meta.method, params: meta.params });
    }
  }

  const lines: string[] = [];

  // 先输出嵌套组（db, clipboard, fs, tools）
  for (const [groupName, methods] of groups) {
    if (!groupName)
      continue; // 顶层方法后面处理

    lines.push(`    // ─── ${groupName} ───`);
    lines.push(`    ${groupName}: {`);
    for (const m of methods) {
      const paramList = m.params.join(', ');
      const argsList = m.params.length > 0 ? m.params.join(', ') : '';
      lines.push(`      ${m.leafName}: function (${paramList}) { return callApi('${m.method}', [${argsList}]); },`);
    }
    lines.push(`    },`);
    lines.push('');
  }

  // 再输出顶层方法
  const topLevel = groups.get('') ?? [];
  let lastCategory = '';
  for (const m of topLevel) {
    // 按方法名推断分类，添加注释分隔
    const category = inferCategory(m.method);
    if (category !== lastCategory) {
      lines.push(`    // ─── ${category} ───`);
      lastCategory = category;
    }
    const paramList = m.params.join(', ');
    const argsList = m.params.length > 0 ? m.params.join(', ') : '';
    lines.push(`    ${m.leafName}: function (${paramList}) { return callApi('${m.method}', [${argsList}]); },`);
  }

  return lines.join('\n');
}

/** 根据方法名推断所属分类（用于生成注释） */
function inferCategory(method: string): string {
  if (method.startsWith('shell.') || method === 'shellBeep' || method === 'showNotification')
    return 'Shell / 系统';
  if (
    method.startsWith('get')
    && (method.includes('Path')
      || method.includes('Icon')
      || method.includes('Platform')
      || method.includes('Version')
      || method.includes('Browser')
      || method.includes('Folder'))
  ) {
    return 'Shell / 系统';
  }
  if (
    method.includes('Window')
    || method.includes('Dialog')
    || method.includes('DarkMode')
    || method === 'isDarkMode'
    || method === 'setExpendHeight'
  ) {
    return '窗口';
  }
  if (method.startsWith('paste') || method === 'typeString')
    return '输入';
  if (
    method.includes('Display')
    || method.includes('Cursor')
    || method.includes('screen')
    || method === 'getCursorPosition'
  ) {
    return '屏幕';
  }
  if (method === 'startDrag')
    return '拖拽';
  if (
    method.includes('http')
    || method.includes('exec')
    || method.includes('spawn')
    || method.includes('kill')
    || method === 'httpRequest'
  ) {
    return 'HTTP / 进程';
  }
  if (method === 'redirect' || method.includes('Feature'))
    return '插件间通信';
  if (method.includes('SubInput') || method.includes('subInput'))
    return '子输入框';
  if (method.includes('Background') || method.includes('background'))
    return '后台任务';
  return '其他';
}

/**
 * 将 kebab-case 事件名转换为 on* 监听方法名
 * 例：plugin-enter → onPluginEnter，clipboard-change → onClipboardChanged
 * @param eventName 事件名（kebab-case）
 */
function eventToListenerName(eventName: string): string {
  // 带命名空间的事件（如 fasty:window-shown）仅取冒号后的片段生成方法名
  const baseName = eventName.includes(':') ? eventName.split(':').pop()! : eventName;
  const camel = baseName
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `on${camel}`;
}

/**
 * 从 FORWARDED_EVENTS 自动生成事件监听方法列表
 */
function generateEventListeners(): string {
  return FORWARDED_EVENTS.map(
    event =>
      `    ${eventToListenerName(event)}: function (callback) { return addEventListener('${event}', callback); },`,
  ).join('\n');
}

/**
 * 生成完整的 fasty-sdk.js 内容
 */
function generateSdkContent(): string {
  const methodDefs = generateMethodDefinitions();
  const eventDefs = generateEventListeners();

  return `/**
 * Fasty 插件 SDK v2.1.0 — 自动生成，请勿手动编辑
 * @author ixxxxoooo
 * @generated 由 scripts/gen-sdk.ts 从 api-registry.ts 自动生成
 *
 * 第三方插件通过此 SDK 与 Fasty 宿主应用通信。
 * 所有 API 调用通过 postMessage 桥接到 Tauri 后端。
 * 完整对齐内置 Vue 插件的 fasty-api.ts 能力。
 *
 * 使用方式：
 *   <script src="fasty-sdk.js"></script>
 *   <script>
 *     // window.fasty 自动可用
 *     fasty.db.get('key').then(val => console.log(val));
 *   </script>
 */
;(function () {
  'use strict';

  // 防止重复加载
  if (window.fasty && window.fasty._initialized) return;

  var _requestId = 0;
  /** 待处理的请求回调 { id: { resolve, reject } } */
  var _pendingRequests = {};
  /** 事件监听器 { eventName: [callback, ...] } */
  var _eventListeners = {};

  /**
   * 生成唯一请求 ID
   * @returns {string} 唯一 ID
   */
  function nextId() {
    return 'req_' + (++_requestId) + '_' + Date.now();
  }

  /**
   * 向宿主应用发送 API 调用请求
   * @param {string} method API 方法名（如 "db.get"）
   * @param {Array} args 参数数组
   * @returns {Promise<any>} 调用结果
   */
  function callApi(method, args) {
    return new Promise(function (resolve, reject) {
      var id = nextId();
      _pendingRequests[id] = { resolve: resolve, reject: reject };

      window.parent.postMessage({
        type: 'fasty-api-call',
        id: id,
        method: method,
        args: args || [],
      }, '*');

      // 30 秒超时
      setTimeout(function () {
        if (_pendingRequests[id]) {
          delete _pendingRequests[id];
          reject(new Error('API 调用超时: ' + method));
        }
      }, 30000);
    });
  }

  /**
   * 注册事件监听
   * @param {string} event 事件名
   * @param {Function} callback 回调函数
   * @returns {Function} 取消监听函数
   */
  function addEventListener(event, callback) {
    if (!_eventListeners[event]) {
      _eventListeners[event] = [];
    }
    _eventListeners[event].push(callback);

    return function () {
      var idx = _eventListeners[event].indexOf(callback);
      if (idx > -1) _eventListeners[event].splice(idx, 1);
    };
  }

  /**
   * 处理来自宿主应用的消息
   */
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;

    // 处理 API 响应
    if (data.type === 'fasty-api-response' && data.id) {
      var pending = _pendingRequests[data.id];
      if (pending) {
        delete _pendingRequests[data.id];
        if (data.success) {
          pending.resolve(data.data);
        } else {
          pending.reject(new Error(data.error || '未知错误'));
        }
      }
      return;
    }

    // 处理事件广播
    if (data.type === 'fasty-event' && data.event) {
      var listeners = _eventListeners[data.event];
      if (listeners) {
        listeners.forEach(function (cb) {
          try { cb(data.payload); } catch (e) { console.error('[fasty-sdk] 事件处理异常:', e); }
        });
      }
    }
  });

  // ─────────────────────── 构建 fasty 对象（自动生成） ───────────────────────

  var fasty = {
    _initialized: true,

    // ═══ 以下方法由 gen-sdk.ts 从 api-registry.ts 自动生成 ═══

${methodDefs}

    // ─── 子输入框特殊方法（setSubInput 需 callApi + addEventListener） ───
    setSubInput: function (onChange, placeholder, isFocus) {
      callApi('setSubInput', [placeholder, isFocus]);
      if (typeof onChange === 'function') {
        return addEventListener('sub-input-change', onChange);
      }
      return function () {};
    },

    // ─── AI 流式对话特殊方法 ───
    // chatStream 通过独立 requestId 事件通道实现流式推送
    // SDK 注册流式事件监听，bridge 将 Tauri Channel 事件转发为 fasty-event
    // 需重写 ai 对象使 chatStream 挂在 ai 命名空间下
    _aiChatStream: function (options, onChunk) {
      var streamId = 'ai_stream_' + (++_requestId) + '_' + Date.now();
      var unlisten = null;
      var resolved = false;

      // 监听流式事件
      if (typeof onChunk === 'function') {
        unlisten = addEventListener(streamId, function (chunk) {
          onChunk(chunk);
          if (chunk && (chunk.type === 'done' || chunk.type === 'error')) {
            if (unlisten) unlisten();
          }
        });
      }

      var promise = callApi('ai.chatStream', [options, streamId]);
      promise.abort = function () {
        promise.then(function (requestId) {
          if (requestId) callApi('ai.abort', [requestId]);
        });
        if (unlisten) unlisten();
      };

      return promise;
    },

    // ─── 事件监听 API（自动生成） ───
${eventDefs}
  };

  // 将 AI chatStream 挂载到 ai 命名空间（覆盖自动生成的占位）
  if (fasty.ai) {
    fasty.ai.chatStream = fasty._aiChatStream;
  }
  delete fasty._aiChatStream;

  // 挂载到全局
  window.fasty = fasty;

  // 通知宿主应用 SDK 已就绪
  window.parent.postMessage({ type: 'fasty-plugin-ready' }, '*');
})();
`;
}

// ─────────────────────── 主程序 ───────────────────────

const sdkContent = generateSdkContent();

// 同步到 public/fasty-sdk.js —— 供第三方插件开发者打包引用与测试
const publicSdkPath = resolve(ROOT, 'public/fasty-sdk.js');
writeFileSync(publicSdkPath, sdkContent, 'utf-8');
console.log(`✅ 已生成 ${publicSdkPath}`);
console.log(`   方法数: ${SDK_METHODS.length} 个（从注册表自动派生）`);
console.log(`   转发事件: ${FORWARDED_EVENTS.length} 个`);

console.log('🎉 SDK 生成完成！');
