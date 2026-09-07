/**
 * @author ixxxxoooo
 * 字数统计插件 — 核心逻辑与文本多维特征分析
 * 通过 window.fasty (fasty-sdk.js) 与宿主应用交互
 */
;(function () {
  'use strict';

  // DOM 元素引用
  var inputEl = document.getElementById('input');
  var charCountEl = document.getElementById('charCount');
  var charNoSpaceEl = document.getElementById('charNoSpace');
  var wordCountEl = document.getElementById('wordCount');
  var lineCountEl = document.getElementById('lineCount');
  var cnCountEl = document.getElementById('cnCount');
  var enCountEl = document.getElementById('enCount');
  var paragraphCountEl = document.getElementById('paragraphCount');
  var punctCountEl = document.getElementById('punctCount');
  var numberCountEl = document.getElementById('numberCount');
  var readingTimeEl = document.getElementById('readingTime');
  var speechTimeEl = document.getElementById('speechTime');
  var charBriefEl = document.getElementById('charBrief');

  var selectionBadge = document.getElementById('selectionBadge');
  var selectionText = document.getElementById('selectionText');

  var btnSample = document.getElementById('btnSample');
  var btnPaste = document.getElementById('btnPaste');
  var btnClear = document.getElementById('btnClear');
  var btnCopy = document.getElementById('btnCopy');
  var copyBtnText = document.getElementById('copyBtnText');
  var iconCopy = btnCopy.querySelector('.icon-copy');
  var iconCheck = btnCopy.querySelector('.icon-check');
  var toastEl = document.getElementById('toast');

  var toastTimer = null;
  var copyResetTimer = null;

  // 示范文本
  var SAMPLE_TEXT =
    'Fasty 是一款轻量、极速且功能强大的现代化 macOS 原生桌面效率助手。\n\n' +
    'It seamlessly combines a spotlight launcher, clipboard manager, and smart quick tools with zero latency. ' +
    '不仅支持全键盘流驱动，还内置了 AI 对话、屏幕截图与双语互译能力，让桌面工作更专注自然！';

  /**
   * 多维文本分析算法
   * @param {string} text 待分析文本
   * @returns {Object} 包含各项统计指标的对象
   */
  function analyze(text) {
    if (!text) {
      return {
        chars: 0,
        charsNoSpace: 0,
        words: 0,
        lines: 0,
        paragraphs: 0,
        cnChars: 0,
        enWords: 0,
        punctuations: 0,
        numbers: 0,
        readingSeconds: 0,
        speechSeconds: 0,
      };
    }

    var chars = text.length;
    var charsNoSpace = text.replace(/\s/g, '').length;
    var lines = text.split('\n').length;

    // 有效段落数（排除纯空行）
    var paragraphs = text
      .split('\n')
      .map(function (p) { return p.trim(); })
      .filter(function (p) { return p.length > 0; }).length;

    // 中文字符（CJK 统一汉字扩展）
    var cnMatches = text.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g);
    var cnChars = cnMatches ? cnMatches.length : 0;

    // 英文单词（支持连字符及首字母缩写）
    var enMatches = text.match(/\b[a-zA-Z]+(?:[''-][a-zA-Z]+)*\b/g);
    var enWords = enMatches ? enMatches.length : 0;

    // 总字词数 = 英文单词 + 中文字符
    var totalWords = enWords + cnChars;

    // 中英文标点符号统计
    var punctMatches = text.match(/[，。！？；：、“”‘’（）《》【】…—～,.!?;:'"()<>\[\]{}`~\\\/@#$%^&*+=|_-]/g);
    var punctuations = punctMatches ? punctMatches.length : 0;

    // 数字字符统计
    var numberMatches = text.match(/[0-9]/g);
    var numbers = numberMatches ? numberMatches.length : 0;

    // 预估阅读耗时（中文 ~350 字/分，英文 ~200 词/分）
    var readingMinutes = (cnChars / 350) + (enWords / 200);
    var readingSeconds = Math.round(readingMinutes * 60);

    // 预估朗读/演讲耗时（~180 字/分）
    var speechMinutes = (cnChars / 180) + (enWords / 130);
    var speechSeconds = Math.round(speechMinutes * 60);

    return {
      chars: chars,
      charsNoSpace: charsNoSpace,
      words: totalWords,
      lines: lines,
      paragraphs: paragraphs,
      cnChars: cnChars,
      enWords: enWords,
      punctuations: punctuations,
      numbers: numbers,
      readingSeconds: readingSeconds,
      speechSeconds: speechSeconds,
    };
  }

  /** 格式化耗时展示 */
  function formatDuration(seconds) {
    if (seconds <= 0) return '0 秒';
    if (seconds < 60) return seconds + ' 秒';
    var mins = Math.floor(seconds / 60);
    var secs = seconds % 60;
    return secs > 0 ? mins + ' 分 ' + secs + ' 秒' : mins + ' 分钟';
  }

  /** 刷新统计数据与 UI 渲染 */
  function updateStats() {
    var fullStats = analyze(inputEl.value);

    charCountEl.textContent = fullStats.chars.toLocaleString();
    charNoSpaceEl.textContent = fullStats.charsNoSpace.toLocaleString();
    wordCountEl.textContent = fullStats.words.toLocaleString();
    lineCountEl.textContent = fullStats.lines.toLocaleString();
    cnCountEl.textContent = fullStats.cnChars.toLocaleString();
    enCountEl.textContent = fullStats.enWords.toLocaleString();
    paragraphCountEl.textContent = fullStats.paragraphs.toLocaleString();
    punctCountEl.textContent = fullStats.punctuations.toLocaleString();
    numberCountEl.textContent = fullStats.numbers.toLocaleString();

    readingTimeEl.textContent = formatDuration(fullStats.readingSeconds);
    speechTimeEl.textContent = formatDuration(fullStats.speechSeconds);

    charBriefEl.textContent = fullStats.chars.toLocaleString() + ' 字';

    updateSelectionStats();
  }

  /** 更新选中文本局部统计 */
  function updateSelectionStats() {
    var start = inputEl.selectionStart;
    var end = inputEl.selectionEnd;

    if (start !== end && inputEl.value) {
      var selectedContent = inputEl.value.substring(start, end);
      var selStats = analyze(selectedContent);
      selectionText.textContent = '已选 ' + selStats.chars + ' 字符 · ' + selStats.words + ' 词';
      selectionBadge.classList.remove('hidden');
    } else {
      selectionBadge.classList.add('hidden');
    }
  }

  /** 原生 macOS Toast 提示 */
  function showToast(msg) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    // 强制触发 reflow 产生淡入上移动效
    void toastEl.offsetWidth;
    toastEl.classList.add('show');

    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
      toastTimer = setTimeout(function () {
        toastEl.classList.add('hidden');
      }, 250);
    }, 1600);
  }

  // 监听输入及选区变动
  inputEl.addEventListener('input', updateStats);
  inputEl.addEventListener('select', updateSelectionStats);
  inputEl.addEventListener('keyup', updateSelectionStats);
  inputEl.addEventListener('mouseup', updateSelectionStats);

  // 示例体验按钮
  btnSample.addEventListener('click', function () {
    inputEl.value = SAMPLE_TEXT;
    updateStats();
    inputEl.focus();
    showToast('已填入示范文稿');
  });

  // 从剪贴板粘贴按钮
  btnPaste.addEventListener('click', function () {
    if (window.fasty && fasty.clipboard) {
      fasty.clipboard.getHistory(1).then(function (entries) {
        if (entries && entries.length > 0 && entries[0].content_type === 'text') {
          inputEl.value = entries[0].content;
          updateStats();
          inputEl.focus();
          showToast('已从剪贴板粘贴');
        } else {
          showToast('剪贴板暂无文本内容');
        }
      }).catch(function (err) {
        showToast('读取剪贴板失败: ' + (err.message || err));
      });
    } else {
      // 备选尝试原生 Clipboard API
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (text) {
          if (text) {
            inputEl.value = text;
            updateStats();
            inputEl.focus();
            showToast('已从剪贴板粘贴');
          } else {
            showToast('剪贴板暂无内容');
          }
        }).catch(function () {
          showToast('无法访问系统剪贴板');
        });
      }
    }
  });

  // 清空文本
  btnClear.addEventListener('click', function () {
    if (!inputEl.value) return;
    inputEl.value = '';
    updateStats();
    inputEl.focus();
    showToast('已清空');
  });

  /** 复制统计报告 */
  function copyReport() {
    var stats = analyze(inputEl.value);
    var report = [
      '【文本统计分析报告】',
      '────────────────────',
      '中文字数：' + stats.cnChars,
      '英文单词：' + stats.enWords,
      '总字词数：' + stats.words + ' 词',
      '总字符数：' + stats.chars + '（不含空格：' + stats.charsNoSpace + '）',
      '有效段落：' + stats.paragraphs + ' 段 / 总行数：' + stats.lines + ' 行',
      '标点符号：' + stats.punctuations + ' 个 / 数字字符：' + stats.numbers + ' 个',
      '预估耗时：阅读约 ' + formatDuration(stats.readingSeconds) + ' · 朗读约 ' + formatDuration(stats.speechSeconds),
      '────────────────────',
      '由 Fasty 字数统计生成',
    ].join('\n');

    var doSuccess = function () {
      btnCopy.classList.add('copied');
      iconCopy.classList.add('hidden');
      iconCheck.classList.remove('hidden');
      copyBtnText.textContent = '已复制';

      if (copyResetTimer) clearTimeout(copyResetTimer);
      copyResetTimer = setTimeout(function () {
        btnCopy.classList.remove('copied');
        iconCopy.classList.remove('hidden');
        iconCheck.classList.add('hidden');
        copyBtnText.textContent = '复制报告';
      }, 1800);

      showToast('统计报告已复制到剪贴板');
    };

    if (window.fasty && fasty.clipboard && fasty.clipboard.write) {
      fasty.clipboard.write(report).then(doSuccess).catch(function () {
        showToast('复制失败');
      });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(report).then(doSuccess).catch(function () {
        showToast('复制失败');
      });
    }
  }

  btnCopy.addEventListener('click', copyReport);

  // 全局键盘快捷键：Cmd+Enter 复制报告，Cmd+K 清空
  window.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      copyReport();
    } else if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      inputEl.value = '';
      updateStats();
      showToast('已清空');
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

  // 初始化主题检测与监听
  if (window.fasty) {
    if (fasty.isDarkMode) {
      fasty.isDarkMode().then(applyTheme).catch(function () {});
    }
    if (fasty.onThemeChanged) {
      fasty.onThemeChanged(function (theme) {
        applyTheme(theme === 'dark');
      });
    }
    // 监听插件启动入参（超级面板 / 划词 / 内容匹配带入文本）
    if (fasty.onPluginEnter) {
      fasty.onPluginEnter(function (payload) {
        if (!payload) return;
        var initialText = '';
        // 标准 PluginEnterAction.payload
        if (typeof payload.payload === 'string') {
          initialText = payload.payload;
        } else if (typeof payload.text === 'string') {
          initialText = payload.text;
        } else if (typeof payload.initialContent === 'string') {
          initialText = payload.initialContent;
        } else if (payload.command) {
          // 兼容旧版 command.data
          if (typeof payload.command === 'string') {
            // 仅 feature code，无文本
          } else if (typeof payload.command.data === 'string') {
            initialText = payload.command.data;
          } else if (payload.command.data && typeof payload.command.data.text === 'string') {
            initialText = payload.command.data.text;
          }
        }
        if (initialText) {
          inputEl.value = initialText;
          updateStats();
        }
      });
    }
  }

  // 初始加载一次
  updateStats();
})();
