/**
 * Fasty 插件 SDK v2.1.0 — 自动生成，请勿手动编辑
 * @author ixxxxoooo
 * @generated 由 scripts/gen-sdk.ts 从 api-registry/ 自动生成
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

    // ═══ 以下方法由 gen-sdk.ts 从 api-registry/ 自动生成 ═══

    // ─── db ───
    db: {
      put: function (key, value) { return callApi('db.put', [key, value]); },
      get: function (key) { return callApi('db.get', [key]); },
      remove: function (key) { return callApi('db.remove', [key]); },
      list: function (prefix) { return callApi('db.list', [prefix]); },
      clear: function () { return callApi('db.clear', []); },
    },

    // ─── clipboard ───
    clipboard: {
      getHistory: function (limit, contentType) { return callApi('clipboard.getHistory', [limit, contentType]); },
      getFavorites: function (limit) { return callApi('clipboard.getFavorites', [limit]); },
      write: function (content) { return callApi('clipboard.write', [content]); },
      search: function (query, limit) { return callApi('clipboard.search', [query, limit]); },
      add: function (content, contentType) { return callApi('clipboard.add', [content, contentType]); },
      remove: function (id) { return callApi('clipboard.remove', [id]); },
      clear: function () { return callApi('clipboard.clear', []); },
      togglePin: function (id) { return callApi('clipboard.togglePin', [id]); },
      toggleFavorite: function (id) { return callApi('clipboard.toggleFavorite', [id]); },
      copyImageData: function (data) { return callApi('clipboard.copyImageData', [data]); },
      writeImageFile: function (path) { return callApi('clipboard.writeImageFile', [path]); },
      readImage: function () { return callApi('clipboard.readImage', []); },
    },

    // ─── fs ───
    fs: {
      readFile: function (path) { return callApi('fs.readFile', [path]); },
      writeFile: function (path, content) { return callApi('fs.writeFile', [path, content]); },
      readDir: function (path) { return callApi('fs.readDir', [path]); },
      fileExists: function (path) { return callApi('fs.fileExists', [path]); },
      fileMetadata: function (path) { return callApi('fs.fileMetadata', [path]); },
      rename: function (from, to) { return callApi('fs.rename', [from, to]); },
      copy: function (from, to) { return callApi('fs.copy', [from, to]); },
      delete: function (path) { return callApi('fs.delete', [path]); },
      mkdir: function (path, recursive) { return callApi('fs.mkdir', [path, recursive]); },
      writeBinary: function (path, base64Data) { return callApi('fs.writeBinary', [path, base64Data]); },
    },

    // ─── reminders ───
    reminders: {
      schedule: function (id, fireAt, title, body) { return callApi('reminders.schedule', [id, fireAt, title, body]); },
      cancel: function (id) { return callApi('reminders.cancel', [id]); },
      list: function () { return callApi('reminders.list', []); },
    },

    // ─── tools ───
    tools: {
      formatJson: function (input, indent) { return callApi('tools.formatJson', [input, indent]); },
      base64Encode: function (input) { return callApi('tools.base64Encode', [input]); },
      base64Decode: function (input) { return callApi('tools.base64Decode', [input]); },
      computeHash: function (input, algorithm) { return callApi('tools.computeHash', [input, algorithm]); },
      dictLookup: function (word) { return callApi('tools.dictLookup', [word]); },
      dictSearch: function (query, limit) { return callApi('tools.dictSearch', [query, limit]); },
      convertUnits: function (text) { return callApi('tools.convertUnits', [text]); },
      unitCatalog: function () { return callApi('tools.unitCatalog', []); },
      convertAll: function (category, from, value) { return callApi('tools.convertAll', [category, from, value]); },
      minifyJson: function (input) { return callApi('tools.minifyJson', [input]); },
      calculate: function (expression) { return callApi('tools.calculate', [expression]); },
      translateText: function (text, from, to) { return callApi('tools.translateText', [text, from, to]); },
    },

    // ─── tts ───
    tts: {
      speak: function (text, rate, voice) { return callApi('tts.speak', [text, rate, voice]); },
      stop: function () { return callApi('tts.stop', []); },
      getVoices: function () { return callApi('tts.getVoices', []); },
    },

    // ─── ocr ───
    ocr: {
      recognize: function (imagePath, languages) { return callApi('ocr.recognize', [imagePath, languages]); },
    },

    // ─── ws ───
    ws: {
      connect: function (url) { return callApi('ws.connect', [url]); },
      send: function (id, message) { return callApi('ws.send', [id, message]); },
      close: function (id) { return callApi('ws.close', [id]); },
    },

    // ─── sse ───
    sse: {
      connect: function (url, headers) { return callApi('sse.connect', [url, headers]); },
      close: function (id) { return callApi('sse.close', [id]); },
    },

    // ─── download ───
    download: {
      file: function (url, savePath, headers) { return callApi('download.file', [url, savePath, headers]); },
      pause: function (id) { return callApi('download.pause', [id]); },
      resume: function (id) { return callApi('download.resume', [id]); },
      cancel: function (id) { return callApi('download.cancel', [id]); },
    },

    // ─── speedTest ───
    speedTest: {
      download: function (url, durationMs) { return callApi('speedTest.download', [url, durationMs]); },
      upload: function (url, durationMs) { return callApi('speedTest.upload', [url, durationMs]); },
    },

    // ─── image ───
    image: {
      store: function (bytes) { return callApi('image.store', [bytes]); },
      copyFile: function (path) { return callApi('image.copyFile', [path]); },
      saveFile: function (source, destination) { return callApi('image.saveFile', [source, destination]); },
      getInfo: function (path) { return callApi('image.getInfo', [path]); },
      resize: function (inputPath, outputPath, width, height, maintainAspect) { return callApi('image.resize', [inputPath, outputPath, width, height, maintainAspect]); },
      crop: function (inputPath, outputPath, x, y, width, height) { return callApi('image.crop', [inputPath, outputPath, x, y, width, height]); },
      rotate: function (inputPath, outputPath, degrees) { return callApi('image.rotate', [inputPath, outputPath, degrees]); },
      flip: function (inputPath, outputPath, horizontal) { return callApi('image.flip', [inputPath, outputPath, horizontal]); },
      convert: function (inputPath, outputPath, quality) { return callApi('image.convert', [inputPath, outputPath, quality]); },
      watermark: function (inputPath, outputPath, text, position, opacity) { return callApi('image.watermark', [inputPath, outputPath, text, position, opacity]); },
      adjust: function (inputPath, outputPath, brightness, contrast) { return callApi('image.adjust', [inputPath, outputPath, brightness, contrast]); },
      blur: function (inputPath, outputPath, sigma) { return callApi('image.blur', [inputPath, outputPath, sigma]); },
      grayscale: function (inputPath, outputPath) { return callApi('image.grayscale', [inputPath, outputPath]); },
      getDimensions: function (path) { return callApi('image.getDimensions', [path]); },
    },

    // ─── browser ───
    browser: {
      open: function (url, options) { return callApi('browser.open', [url, options]); },
      navigate: function (id, url) { return callApi('browser.navigate', [id, url]); },
      close: function (id) { return callApi('browser.close', [id]); },
      setSize: function (id, width, height) { return callApi('browser.setSize', [id, width, height]); },
      eval: function (id, script) { return callApi('browser.eval', [id, script]); },
      show: function (id) { return callApi('browser.show', [id]); },
      hide: function (id) { return callApi('browser.hide', [id]); },
      list: function () { return callApi('browser.list', []); },
      setAlwaysOnTop: function (id, flag) { return callApi('browser.setAlwaysOnTop', [id, flag]); },
    },

    // ─── pluginPerf ───
    pluginPerf: {
      getSnapshot: function () { return callApi('pluginPerf.getSnapshot', []); },
      listWindows: function () { return callApi('pluginPerf.listWindows', []); },
      closeWindow: function (label) { return callApi('pluginPerf.closeWindow', [label]); },
    },

    // ─── ai ───
    ai: {
      chat: function (options) { return callApi('ai.chat', [options]); },
      getModels: function () { return callApi('ai.getModels', []); },
      getConfig: function () { return callApi('ai.getConfig', []); },
      abort: function (requestId) { return callApi('ai.abort', [requestId]); },
      imageGenerate: function (prompt, size) { return callApi('ai.imageGenerate', [prompt, size]); },
    },

    // ─── sysmon ───
    sysmon: {
      getSystemInfo: function () { return callApi('sysmon.getSystemInfo', []); },
      getProcesses: function (sortBy, limit) { return callApi('sysmon.getProcesses', [sortBy, limit]); },
      scanPorts: function (start, end) { return callApi('sysmon.scanPorts', [start, end]); },
      queryPort: function (port) { return callApi('sysmon.queryPort', [port]); },
      getListeningPorts: function () { return callApi('sysmon.getListeningPorts', []); },
      getLocalIps: function () { return callApi('sysmon.getLocalIps', []); },
      queryPublicIp: function () { return callApi('sysmon.queryPublicIp', []); },
      queryIp: function (ip) { return callApi('sysmon.queryIp', [ip]); },
    },

    // ─── screenshot ───
    screenshot: {
      captureArea: function (present) { return callApi('screenshot.captureArea', [present]); },
      captureFullscreen: function (present) { return callApi('screenshot.captureFullscreen', [present]); },
      captureWindow: function (present) { return callApi('screenshot.captureWindow', [present]); },
      getHistory: function (limit) { return callApi('screenshot.getHistory', [limit]); },
      pruneHistory: function (days) { return callApi('screenshot.pruneHistory', [days]); },
      delete: function (id) { return callApi('screenshot.delete', [id]); },
      annotateImage: function (path, outputPath) { return callApi('screenshot.annotateImage', [path, outputPath]); },
    },

    // ─── webQuick ───
    webQuick: {
      sync: function () { return callApi('webQuick.sync', []); },
      run: function (featureId, query) { return callApi('webQuick.run', [featureId, query]); },
    },

    // ─── systemControl ───
    systemControl: {
      sync: function () { return callApi('systemControl.sync', []); },
      openAutomationSettings: function () { return callApi('systemControl.openAutomationSettings', []); },
    },

    // ─── settings ───
    settings: {
      get: function (key) { return callApi('settings.get', [key]); },
      set: function (key, value) { return callApi('settings.set', [key, value]); },
    },

    // ─── Shell / 系统 ───
    shellOpenPath: function (path) { return callApi('shell.openPath', [path]); },
    shellOpenUrl: function (url) { return callApi('shell.openUrl', [url]); },
    shellShowInFolder: function (path) { return callApi('shell.showInFolder', [path]); },
    shellTrashItem: function (path) { return callApi('shell.trashItem', [path]); },
    shellBeep: function () { return callApi('shellBeep', []); },
    showNotification: function (title, body) { return callApi('showNotification', [title, body]); },
    getPath: function (name) { return callApi('getPath', [name]); },
    getFileIcon: function (path) { return callApi('getFileIcon', [path]); },
    getPlatform: function () { return callApi('getPlatform', []); },
    getAppVersion: function () { return callApi('getAppVersion', []); },
    // ─── 其他 ───
    readCurrentFolderPath: function () { return callApi('readCurrentFolderPath', []); },
    readCurrentBrowserUrl: function () { return callApi('readCurrentBrowserUrl', []); },
    pinImage: function (options) { return callApi('pinImage', [options]); },
    closeImagePin: function (id) { return callApi('closeImagePin', [id]); },
    // ─── 窗口 ───
    showMainWindow: function () { return callApi('showMainWindow', []); },
    hideMainWindow: function () { return callApi('hideMainWindow', []); },
    setWindowSize: function (width, height) { return callApi('setWindowSize', [width, height]); },
    setWindowAlwaysOnTop: function (flag) { return callApi('setWindowAlwaysOnTop', [flag]); },
    getWindowType: function () { return callApi('getWindowType', []); },
    showOpenDialog: function (options) { return callApi('showOpenDialog', [options]); },
    showSaveDialog: function (options) { return callApi('showSaveDialog', [options]); },
    isDarkMode: function () { return callApi('isDarkMode', []); },
    setExpendHeight: function (height) { return callApi('setExpendHeight', [height]); },
    // ─── 输入 ───
    pasteText: function (text) { return callApi('pasteText', [text]); },
    pasteFile: function (path) { return callApi('pasteFile', [path]); },
    typeString: function (text) { return callApi('typeString', [text]); },
    // ─── 其他 ───
    simulatePaste: function (delayMs) { return callApi('simulatePaste', [delayMs]); },
    getAccessibilityStatus: function () { return callApi('getAccessibilityStatus', []); },
    requestAccessibilityPermission: function () { return callApi('requestAccessibilityPermission', []); },
    // ─── 屏幕 ───
    getPrimaryDisplay: function () { return callApi('getPrimaryDisplay', []); },
    getAllDisplays: function () { return callApi('getAllDisplays', []); },
    getCursorPosition: function () { return callApi('getCursorPosition', []); },
    screenCapture: function (savePath) { return callApi('screenCapture', [savePath]); },
    screenColorPick: function () { return callApi('screenColorPick', []); },
    // ─── 拖拽 ───
    startDrag: function (paths) { return callApi('startDrag', [paths]); },
    // ─── HTTP / 进程 ───
    httpRequest: function (options) { return callApi('httpRequest', [options]); },
    execCommand: function (cmd, args) { return callApi('execCommand', [cmd, args]); },
    spawnProcess: function (cmd, args) { return callApi('spawnProcess', [cmd, args]); },
    killProcess: function (pid) { return callApi('killProcess', [pid]); },
    // ─── 插件间通信 ───
    redirect: function (target, payload) { return callApi('redirect', [target, payload]); },
    setFeature: function (feature) { return callApi('setFeature', [feature]); },
    removeFeature: function (code) { return callApi('removeFeature', [code]); },
    // ─── 子输入框 ───
    removeSubInput: function () { return callApi('removeSubInput', []); },
    setSubInputValue: function (text) { return callApi('setSubInputValue', [text]); },
    subInputFocus: function () { return callApi('subInputFocus', []); },
    subInputBlur: function () { return callApi('subInputBlur', []); },
    subInputSelect: function () { return callApi('subInputSelect', []); },
    // ─── 后台任务 ───
    registerBackgroundTask: function (taskName, intervalMs, command) { return callApi('registerBackgroundTask', [taskName, intervalMs, command]); },
    startBackgroundTasks: function () { return callApi('startBackgroundTasks', []); },
    stopBackgroundTasks: function () { return callApi('stopBackgroundTasks', []); },
    // ─── 其他 ───
    getDiskInfo: function () { return callApi('getDiskInfo', []); },
    getBatteryInfo: function () { return callApi('getBatteryInfo', []); },
    showNotificationWithId: function (title, body, notificationId) { return callApi('showNotificationWithId', [title, body, notificationId]); },
    registerGlobalShortcut: function (shortcut, callbackId) { return callApi('registerGlobalShortcut', [shortcut, callbackId]); },
    unregisterGlobalShortcut: function (shortcut) { return callApi('unregisterGlobalShortcut', [shortcut]); },
    streamCommand: function (cmd, args) { return callApi('streamCommand', [cmd, args]); },
    streamCommandKill: function (id) { return callApi('streamCommandKill', [id]); },
    // ─── HTTP / 进程 ───
    executeMainHide: function (commandName) { return callApi('plugin.executeMainHide', [commandName]); },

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
    onThemeChanged: function (callback) { return addEventListener('theme-changed', callback); },
    onPluginEnter: function (callback) { return addEventListener('plugin-enter', callback); },
    onPluginOut: function (callback) { return addEventListener('plugin-out', callback); },
    onPluginDetach: function (callback) { return addEventListener('plugin-detach', callback); },
    onClipboardChange: function (callback) { return addEventListener('clipboard-change', callback); },
    onPluginRedirect: function (callback) { return addEventListener('plugin-redirect', callback); },
    onSubInputChange: function (callback) { return addEventListener('sub-input-change', callback); },
    onBackgroundTaskTick: function (callback) { return addEventListener('background-task-tick', callback); },
    onNotificationClick: function (callback) { return addEventListener('notification-click', callback); },
    onReminderFired: function (callback) { return addEventListener('reminder-fired', callback); },
    onPluginShortcutTriggered: function (callback) { return addEventListener('plugin-shortcut-triggered', callback); },
    onWsMessage: function (callback) { return addEventListener('ws-message', callback); },
    onSseEvent: function (callback) { return addEventListener('sse-event', callback); },
    onStreamCommand: function (callback) { return addEventListener('stream-command', callback); },
    onDownloadProgress: function (callback) { return addEventListener('download-progress', callback); },
    onSpeedTestProgress: function (callback) { return addEventListener('speed-test-progress', callback); },
    onWindowShown: function (callback) { return addEventListener('fasty:window-shown', callback); },
    onSettingChanged: function (callback) { return addEventListener('setting-changed', callback); },
    onScreenshotHistoryUpdated: function (callback) { return addEventListener('screenshot-history-updated', callback); },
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
