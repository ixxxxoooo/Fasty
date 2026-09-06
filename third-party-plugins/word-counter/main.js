/**
 * 字数统计插件 — 主逻辑
 * 通过 window.fasty (fasty-sdk.js) 与宿主应用交互
 */
;(function () {
  'use strict';

  var inputEl = document.getElementById('input');
  var charCountEl = document.getElementById('charCount');
  var charNoSpaceEl = document.getElementById('charNoSpace');
  var wordCountEl = document.getElementById('wordCount');
  var lineCountEl = document.getElementById('lineCount');
  var cnCountEl = document.getElementById('cnCount');
  var enCountEl = document.getElementById('enCount');
  var toastEl = document.getElementById('toast');

  /**
   * 统计文本信息
   * @param {string} text 待统计文本
   * @returns {Object} 统计结果
   */
  function analyze(text) {
    var chars = text.length;
    var charsNoSpace = text.replace(/\s/g, '').length;
    var lines = text ? text.split('\n').length : 0;

    // 中文字符（CJK 统一汉字区）
    var cnMatches = text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
    var cnChars = cnMatches ? cnMatches.length : 0;

    // 英文单词（连续字母序列）
    var enMatches = text.match(/[a-zA-Z]+/g);
    var enWords = enMatches ? enMatches.length : 0;

    // 总单词数 = 英文单词 + 中文字符（每个汉字算一个词）
    var totalWords = enWords + cnChars;

    return {
      chars: chars,
      charsNoSpace: charsNoSpace,
      words: totalWords,
      lines: lines,
      cnChars: cnChars,
      enWords: enWords,
    };
  }

  /** 更新 UI 显示 */
  function updateStats() {
    var stats = analyze(inputEl.value);
    charCountEl.textContent = stats.chars;
    charNoSpaceEl.textContent = stats.charsNoSpace;
    wordCountEl.textContent = stats.words;
    lineCountEl.textContent = stats.lines;
    cnCountEl.textContent = stats.cnChars;
    enCountEl.textContent = stats.enWords;
  }

  /** 显示 Toast 提示 */
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    toastEl.classList.add('show');
    setTimeout(function () {
      toastEl.classList.remove('show');
      setTimeout(function () { toastEl.classList.add('hidden'); }, 200);
    }, 1500);
  }

  // 输入实时统计
  inputEl.addEventListener('input', updateStats);

  // 从剪贴板粘贴按钮
  document.getElementById('btnPaste').addEventListener('click', function () {
    if (window.fasty) {
      fasty.clipboard.getHistory(1).then(function (entries) {
        if (entries && entries.length > 0 && entries[0].content_type === 'text') {
          inputEl.value = entries[0].content;
          updateStats();
          showToast('已从剪贴板粘贴');
        } else {
          showToast('剪贴板无文本内容');
        }
      }).catch(function (err) {
        showToast('读取失败: ' + err.message);
      });
    }
  });

  // 清空按钮
  document.getElementById('btnClear').addEventListener('click', function () {
    inputEl.value = '';
    updateStats();
  });

  // 复制统计结果
  document.getElementById('btnCopy').addEventListener('click', function () {
    var stats = analyze(inputEl.value);
    var result = [
      '字符数: ' + stats.chars,
      '不含空格: ' + stats.charsNoSpace,
      '单词数: ' + stats.words,
      '行数: ' + stats.lines,
      '中文字数: ' + stats.cnChars,
      '英文单词: ' + stats.enWords,
    ].join('\n');

    if (window.fasty) {
      fasty.clipboard.write(result).then(function () {
        showToast('统计结果已复制');
      }).catch(function () {
        showToast('复制失败');
      });
    }
  });

  // ─── 主题适配 ───
  function applyTheme(isDark) {
    if (isDark) {
      document.body.classList.add('dark');
    } else {
      document.body.classList.remove('dark');
    }
  }

  // 初始化：检测当前主题
  if (window.fasty) {
    fasty.isDarkMode().then(applyTheme).catch(function () {});
    fasty.onThemeChanged(function (theme) {
      applyTheme(theme === 'dark');
    });
  }

  // 初始化统计
  updateStats();
})();
