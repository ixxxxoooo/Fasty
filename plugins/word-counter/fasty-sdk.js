/**
 * Fasty 插件 SDK v1.0.0
 * @author ygw
 *
 * 第三方插件通过此 SDK 与 Fasty 宿主应用通信。
 * 所有 API 调用通过 postMessage 桥接到 Tauri 后端。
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

  // ─────────────────────── 构建 fasty 对象 ───────────────────────

  var fasty = {
    _initialized: true,

    // ─── 数据存储 API（自动按插件 ID 隔离） ───
    db: {
      /** 存储键值对 */
      put: function (key, value) { return callApi('db.put', [key, value]); },
      /** 读取值 */
      get: function (key) { return callApi('db.get', [key]); },
      /** 删除键 */
      remove: function (key) { return callApi('db.remove', [key]); },
      /** 列出所有键（可选前缀筛选） */
      list: function (prefix) { return callApi('db.list', [prefix]); },
      /** 清空插件所有数据 */
      clear: function () { return callApi('db.clear', []); },
    },

    // ─── 剪贴板 API ───
    clipboard: {
      /** 获取剪贴板历史 (需要 clipboard.read 权限) */
      getHistory: function (limit, contentType) { return callApi('clipboard.getHistory', [limit, contentType]); },
      /** 写入系统剪贴板 (需要 clipboard.write 权限) */
      write: function (content) { return callApi('clipboard.write', [content]); },
      /** 搜索剪贴板历史 (需要 clipboard.read 权限) */
      search: function (query, limit) { return callApi('clipboard.search', [query, limit]); },
    },

    // ─── Shell / 系统 API ───
    /** 使用系统默认程序打开文件/文件夹 (需要 shell.execute 权限) */
    shellOpenPath: function (path) { return callApi('shell.openPath', [path]); },
    /** 用默认浏览器打开 URL (需要 shell.execute 权限) */
    shellOpenUrl: function (url) { return callApi('shell.openUrl', [url]); },
    /** 在 Finder 中显示文件 (需要 shell.execute 权限) */
    shellShowInFolder: function (path) { return callApi('shell.showInFolder', [path]); },
    /** 播放系统提示音 */
    shellBeep: function () { return callApi('shellBeep', []); },
    /** 弹出系统通知 */
    showNotification: function (title, body) { return callApi('showNotification', [title, body]); },

    // ─── 窗口 API ───
    /** 隐藏主窗口 */
    hideMainWindow: function () { return callApi('hideMainWindow', []); },
    /** 获取当前是否深色主题 */
    isDarkMode: function () { return callApi('isDarkMode', []); },
    /** 获取 Fasty 版本号 */
    getAppVersion: function () { return callApi('getAppVersion', []); },
    /** 获取系统平台信息 */
    getPlatform: function () { return callApi('getPlatform', []); },
    /** 获取特殊目录路径 */
    getPath: function (name) { return callApi('getPath', [name]); },

    // ─── 文件系统 API (需要 fs.read / fs.write 权限) ───
    fs: {
      readFile: function (path) { return callApi('fs.readFile', [path]); },
      writeFile: function (path, content) { return callApi('fs.writeFile', [path, content]); },
      readDir: function (path) { return callApi('fs.readDir', [path]); },
      fileExists: function (path) { return callApi('fs.fileExists', [path]); },
    },

    // ─── HTTP API (需要 network 权限) ───
    /** 发送 HTTP 请求 */
    httpRequest: function (options) { return callApi('httpRequest', [options]); },

    // ─── 进程 API (需要 shell.execute 权限) ───
    /** 执行系统命令 */
    execCommand: function (cmd, args) { return callApi('execCommand', [cmd, args]); },

    // ─── 输入 API ───
    /** 复制文本到剪贴板并粘贴 (需要 clipboard.write 权限) */
    pasteText: function (text) { return callApi('pasteText', [text]); },
    /** 模拟键盘输入 */
    typeString: function (text) { return callApi('typeString', [text]); },

    // ─── 插件间通信 ───
    /** 跳转到另一个插件 */
    redirect: function (target, payload) { return callApi('redirect', [target, payload]); },

    // ─── 屏幕 API (需要 screen 权限) ───
    /** 屏幕截图 */
    screenCapture: function (savePath) { return callApi('screenCapture', [savePath]); },
    /** 屏幕取色 */
    screenColorPick: function () { return callApi('screenColorPick', []); },

    // ─── 工具 API ───
    tools: {
      formatJson: function (input, indent) { return callApi('tools.formatJson', [input, indent]); },
      base64Encode: function (input) { return callApi('tools.base64Encode', [input]); },
      base64Decode: function (input) { return callApi('tools.base64Decode', [input]); },
      computeHash: function (input, algorithm) { return callApi('tools.computeHash', [input, algorithm]); },
    },

    // ─── 事件 API ───
    /** 监听插件进入事件 */
    onPluginEnter: function (callback) { return addEventListener('plugin-enter', callback); },
    /** 监听插件退出事件 */
    onPluginOut: function (callback) { return addEventListener('plugin-out', callback); },
    /** 监听主题变化事件 */
    onThemeChanged: function (callback) { return addEventListener('theme-changed', callback); },
    /** 监听剪贴板变化事件 */
    onClipboardChange: function (callback) { return addEventListener('clipboard-change', callback); },
  };

  // 挂载到全局
  window.fasty = fasty;

  // 通知宿主应用 SDK 已就绪
  window.parent.postMessage({ type: 'fasty-plugin-ready' }, '*');
})();
