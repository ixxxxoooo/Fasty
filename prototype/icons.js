/* @author ixxxxoooo */
/* Fasty 原型：图标资产（应用图标 / 插件图标 / 托盘图标）。纯 SVG，随强调色、主题与设计方向联动 */
(function () {
  'use strict';
  const FP = (window.FP = window.FP || {});

  /* ═════════ 插件分类与配色 ═════════ */
  FP.CATS = {
    dev: { name: '开发工具', h: 245 },
    text: { name: '文本与知识', h: 18 },
    work: { name: '效率', h: 150 },
    sys: { name: '系统', h: 215 },
    net: { name: '网络', h: 182 },
    design: { name: '设计', h: 332 },
    ai: { name: 'AI', h: 290 },
    widget: { name: '小组件', h: 44 },
  };

  /* ═════════ 插件图标字形（24 栅格，2px 描边，圆头圆角） ═════════ */
  const G = {
    'ai-chat':
      '<path d="M21 12a8 8 0 0 1-11.8 7L4 20.5l1.4-4.6A8 8 0 1 1 21 12Z"/><path d="M9 12h.01M12.5 12h.01M16 12h.01"/>',
    'ai-portal': '<circle cx="12" cy="12" r="9"/><path d="m15.6 8.4-2 5.2-5.2 2 2-5.2Z"/>',
    'base64-codec': '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
    'batch-rename': '<path d="M4 6h9M4 12h6M4 18h9"/><path d="m14.5 16.5 5-5 2 2-5 5-3 1Z"/>',
    'calc-pad':
      '<rect x="4" y="2.5" width="16" height="19" rx="3"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18.2h.01M12 18.2h.01"/>',
    'clipboard-history':
      '<rect x="8" y="2" width="8" height="4" rx="1.2"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 10.5v3l2 1.2"/>',
    'color-compare': '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
    'desktop-pet':
      '<rect x="4.5" y="8" width="15" height="11" rx="3.5"/><path d="M12 8V4.5M12 4.5h.01M9 13h.01M15 13h.01M10 16.5h4M2.5 13v2M21.5 13v2"/>',
    dictionary:
      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5M9 7.5h7M9 11h4"/>',
    'dns-switch':
      '<rect x="3" y="3.5" width="18" height="7" rx="2.2"/><rect x="3" y="13.5" width="18" height="7" rx="2.2"/><path d="M7 7h.01M7 17h.01M12 7h5M12 17h5"/>',
    'flip-clock': '<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M3 12h18M8 5V3M16 5V3"/>',
    'hash-calculator': '<path d="M5 9h14M5 15h14M10.5 3 8.5 21M15.5 3l-2 18"/>',
    'hosts-switch':
      '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    'ip-query':
      '<path d="M12 21.5S19 15.6 19 10a7 7 0 0 0-14 0c0 5.6 7 11.5 7 11.5Z"/><circle cx="12" cy="10" r="2.5"/>',
    'json-formatter':
      '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
    'lunar-calendar':
      '<rect x="3" y="4.5" width="18" height="16.5" rx="3.5"/><path d="M3 10h18M8 2.5v4M16 2.5v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
    'markdown-preview':
      '<rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path d="M6 15V9l3 3 3-3v6M17 9v6m-2.2-2.2L17 15l2.2-2.2"/>',
    memo: '<path d="M5.5 3h10l3.5 3.5V19a2 2 0 0 1-2 2h-11.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" transform="translate(0 0)"/><path d="M9 10h6M9 14h6M9 17.5h3"/>',
    'mermaid-editor':
      '<rect x="9" y="3" width="6" height="5" rx="1.4"/><rect x="2.5" y="16" width="6" height="5" rx="1.4"/><rect x="15.5" y="16" width="6" height="5" rx="1.4"/><path d="M12 8v4M5.5 16v-4h13v4"/>',
    'novel-reader':
      '<path d="M12 6.5C10 5 7 4.4 3 4.4v14c4 0 7 .6 9 2.1 2-1.5 5-2.1 9-2.1v-14c-4 0-7 .6-9 2.1ZM12 6.5v14"/>',
    ocr: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 9h8M8 12.5h8M8 16h5"/>',
    'plugin-perf-monitor': '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    'port-scanner':
      '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.8"/><path d="M12 12 18.3 5.7"/><circle cx="12" cy="12" r=".6"/>',
    'process-manager':
      '<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1.2"/><path d="M9 1.5V5M15 1.5V5M9 19v3.5M15 19v3.5M1.5 9H5M1.5 15H5M19 9h3.5M19 15h3.5"/>',
    screenshot:
      '<path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2"/><circle cx="12" cy="12" r="3.2"/>',
    'speed-test': '<path d="M3.5 17.5a9.5 9.5 0 1 1 17 0"/><path d="m12 14 4.2-4.8"/><circle cx="12" cy="14" r="1.4"/>',
    'sql-formatter':
      '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    'sticky-notes':
      '<path d="M5.5 3h13A2.5 2.5 0 0 1 21 5.5V14l-7 7H5.5A2.5 2.5 0 0 1 3 18.5v-13A2.5 2.5 0 0 1 5.5 3Z"/><path d="M14 21v-4.5a2.5 2.5 0 0 1 2.5-2.5H21"/>',
    'stock-ticker': '<path d="M3 17.5 9 11.5l4 4L21 7.5"/><path d="M15 7.5h6v6"/>',
    'system-control': '<path d="M12 2.8v8.4"/><path d="M6.6 6.2a8.2 8.2 0 1 0 10.8 0"/>',
    'system-info':
      '<rect x="2.5" y="3.5" width="19" height="13" rx="2.6"/><path d="M8 20.5h8M12 16.5v4M7.5 12.5V10M11.5 12.5V8M15.5 12.5V9.5"/>',
    'text-diff':
      '<rect x="2.5" y="4" width="8.5" height="16" rx="2.4"/><rect x="13" y="4" width="8.5" height="16" rx="2.4"/><path d="M5.5 9h2.5M5.5 13h2.5M16 9h2.5M16 15.5h2.5"/>',
    'theme-switch': '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/>',
    'timestamp-converter':
      '<circle cx="12" cy="12" r="9"/><path d="M12 6.8V12l3.4 2"/><path d="M19.5 3.5v3.2h-3.2" opacity=".7"/>',
    'todo-list': '<path d="m3.5 6.5 1.8 1.8 3.2-3.6M3.5 14.5l1.8 1.8 3.2-3.6M12.5 7h8M12.5 15h8M12.5 19.5h5"/>',
    translator: '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
    'unit-convert': '<path d="M7 3.5 3 7.5l4 4M3 7.5h12.5M17 20.5l4-4-4-4M21 16.5H8.5"/>',
    'url-codec':
      '<path d="M10 13.5a4.8 4.8 0 0 0 7 .4l2.8-2.8a4.9 4.9 0 0 0-7-7l-1.6 1.6M14 10.5a4.8 4.8 0 0 0-7-.4l-2.8 2.8a4.9 4.9 0 0 0 7 7l1.6-1.6"/>',
    'uuid-generator':
      '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="2.6"/>',
    weather:
      '<circle cx="8.5" cy="8.5" r="3.2"/><path d="M8.5 2.5v1.2M2.5 8.5h1.2M4.2 4.2l.9.9M12.8 4.2l-.9.9"/><path d="M8.5 21h9.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.7 1.3A3.3 3.3 0 0 0 8.5 21Z"/>',
    'web-launcher':
      '<circle cx="10.5" cy="10.5" r="7.5"/><path d="M3 10.5h15M10.5 3c2.6 2.6 2.6 12.4 0 15M10.5 3c-2.6 2.6-2.6 12.4 0 15M21 21l-4.7-4.7"/>',
    'word-counter':
      '<path d="M2.5 18 7.7 5.5 13 18M4.4 13.6h6.6"/><path d="M15.5 18v-7.5M15.5 13.5a3 3 0 0 1 6 0V18"/>',
  };
  FP.GLYPHS = G;

  /* ═════════ 插件元数据：[id, 名称, 简介, 分类, 色相偏移] ═════════ */
  const META = [
    ['json-formatter', 'JSON 格式化', '格式化、压缩与校验 JSON', 'dev', 0],
    ['sql-formatter', 'SQL 格式化', 'MySQL / TiDB / StarRocks 关键字规整', 'dev', 12],
    ['base64-codec', 'Base64 编解码', '文本与 Base64 互转', 'dev', -10],
    ['url-codec', 'URL 编解码', 'encodeURIComponent / encodeURI', 'dev', 8],
    ['hash-calculator', 'Hash 计算器', 'MD5 / SHA-1 / SHA-256 / SHA-512', 'dev', -14],
    ['uuid-generator', 'UUID 生成器', '批量生成，支持大写与去连字符', 'dev', 16],
    ['timestamp-converter', '时间戳转换', '时间戳与日期格式互转', 'dev', -6],
    ['text-diff', '文本对比', '左右双栏对比文本差异', 'dev', 4],
    ['markdown-preview', 'Markdown 预览', '实时编辑与预览，支持 GFM', 'dev', -18],
    ['mermaid-editor', 'Mermaid 编辑器', '图表实时编辑，导出 PNG', 'dev', 20],
    ['word-counter', '字数统计', '字数、阅读时长与语言特征', 'text', 0],
    ['dictionary', '简明词典', '离线英文词典，秒级查词', 'text', 14],
    ['translator', '翻译助手', '中英日韩法德西俄互译', 'text', -12],
    ['novel-reader', '小说阅读', '本地 TXT 智能分章阅读', 'text', 24],
    ['ocr', 'OCR 文字识别', '截图 / 粘贴 / 选图提取文字', 'text', -22],
    ['todo-list', 'ToDo 待办', '清单、看板、优先级与提醒', 'work', 0],
    ['memo', '备忘录', '轻量备忘，支持置顶与搜索', 'work', 14],
    ['sticky-notes', '便签', '桌面便利贴，置顶与 Markdown', 'work', -14],
    ['clipboard-history', '剪贴板历史', '自动记录，搜索、收藏、分类', 'work', 26],
    ['batch-rename', '批量重命名', '查找替换、前后缀、序号', 'work', -24],
    ['calc-pad', '计算稿纸', '多行计算，支持变量与实时结果', 'work', 8],
    ['unit-convert', '单位换算', '长度、重量、温度与货币', 'work', -8],
    ['web-launcher', '网页快开', '搜索引擎与直达链接', 'work', 20],
    ['system-info', '系统信息', 'CPU、内存、磁盘、网络', 'sys', 0],
    ['process-manager', '进程管理', '进程 CPU / 内存占用与终止', 'sys', 14],
    ['system-control', '系统控制', '锁屏、睡眠、重启、关机', 'sys', -16],
    ['theme-switch', '深浅色切换', '一键切换系统外观', 'sys', 26],
    ['plugin-perf-monitor', '插件性能监控', '插件进程、内存与耗时', 'sys', -26],
    ['ip-query', 'IP 查询', '本机、公网 IP 与地理位置', 'net', 0],
    ['speed-test', '测网速', '延迟、下载与上传', 'net', 14],
    ['port-scanner', '端口查询', '占用与监听端口扫描', 'net', -14],
    ['dns-switch', 'DNS 切换', '一键切换网络 DNS', 'net', 26],
    ['hosts-switch', 'Hosts 切换', '管理 /etc/hosts 方案', 'net', -24],
    ['color-compare', '颜色对比', '亮度排序与对比度', 'design', 0],
    ['screenshot', '截图工具', '区域 / 窗口 / 全屏，内置标注', 'design', 16],
    ['ai-chat', 'AI 助手', '流式对话与多模型切换', 'ai', 0],
    ['ai-portal', 'AI 聚合', 'DeepSeek、ChatGPT 等入口', 'ai', 18],
    ['flip-clock', '翻页时钟', '复古机械翻页悬浮', 'widget', 0],
    ['lunar-calendar', '日历', '公历农历、节气与节假日', 'widget', 14],
    ['weather', '天气预报', '实时、逐小时与 7 天趋势', 'widget', -14],
    ['stock-ticker', '股票盯盘', '自选股迷你悬浮小窗', 'widget', 26],
    ['desktop-pet', '桌面宠物', '瓦力风格桌面小机器人', 'widget', -24],
  ];
  FP.PLUGINS = META.map(([id, name, desc, cat, off]) => ({ id, name, desc, cat, h: FP.CATS[cat].h + off }));
  FP.byId = Object.fromEntries(FP.PLUGINS.map((p) => [p.id, p]));

  /** 插件图标：外观由 CSS 依设计方向决定（渐变 / 线框 / 彩底） */
  FP.pi = function (id, size = 40, style = '') {
    const p = FP.byId[id];
    if (!p) return '';
    return `<span class="pi"${style ? ` data-ist="${style}"` : ''} style="--h:${p.h};--s:${size}px" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24">${G[id]}</svg></span>`;
  };

  /* ═════════ 应用图标 ═════════ */
  let uid = 0;
  function squircle(cx, cy, r, n = 5, steps = 120) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = cx + r * Math.sign(c) * Math.abs(c) ** (2 / n);
      const y = cy + r * Math.sign(s) * Math.abs(s) ** (2 / n);
      pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return `M${pts.join('L')}Z`;
  }
  const BODY = squircle(512, 512, 412);

  const MARKS = {
    bolt: (f) =>
      `<path d="M596 168 336 566h176l-62 290 258-412H532Z" fill="${f}" stroke="${f}" stroke-width="30" stroke-linejoin="round"/>`,
    orbit: (f) =>
      `<g fill="none" stroke="${f}" stroke-linecap="round" stroke-linejoin="round"><circle cx="470" cy="470" r="214" stroke-width="72"/><path d="M628 628 786 786" stroke-width="84"/></g><path d="M500 352 410 486h66l-22 134 96-148h-70Z" fill="${f}" stroke="${f}" stroke-width="16" stroke-linejoin="round"/>`,
    letter: (f) =>
      `<g fill="${f}"><rect x="336" y="262" width="96" height="500" rx="48"/><path d="M384 262h284a48 48 0 0 1 0 96H384Z"/><path d="M384 460h208a48 48 0 0 1 0 96H384Z"/></g><g fill="${f}" opacity=".55"><rect x="226" y="294" width="64" height="32" rx="16"/><rect x="190" y="492" width="100" height="32" rx="16"/><rect x="250" y="690" width="40" height="32" rx="16"/></g>`,
  };
  FP.APP_ICONS = [
    ['bolt', '闪电', '直接表达「快」，剪影最易辨认，小尺寸最清晰'],
    ['orbit', '搜索环', '放大镜内嵌闪电，强调「检索 + 速度」'],
    ['letter', '字母 F', '品牌字母加速度线，更有品牌感但尺寸小时略细'],
  ];
  /**
   * 生成应用图标 SVG
   * @param variant 图形方案；@param mode 'std' 标准 | 'dark' 深色 | 'flat' 纯色
   */
  FP.appIcon = function (variant = 'bolt', size = 128, mode = 'std') {
    const id = `ai${uid++}`;
    const dark = mode === 'dark';
    const flat = mode === 'flat';
    const bg0 = dark ? '#3c3c42' : 'var(--accent)';
    const bg1 = dark ? '#0c0c0f' : 'color-mix(in srgb, var(--accent) 48%, #6d28d9)';
    const glyphFill = dark ? `url(#${id}g)` : '#fff';
    return `<svg class="app-icon" width="${size}" height="${size}" viewBox="0 0 1024 1024" role="img" aria-label="Fasty">
      <defs>
        <linearGradient id="${id}b" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" style="stop-color:${bg0}"/><stop offset="1" style="stop-color:${bg1}"/></linearGradient>
        <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb, var(--accent) 55%, #fff)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient>
        <filter id="${id}s" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity=".28"/></filter>
        <clipPath id="${id}c"><path d="${BODY}"/></clipPath>
      </defs>
      <path d="${BODY}" fill="url(#${id}b)" ${flat ? 'style="filter:none"' : ''}/>
      ${flat ? '' : `<g clip-path="url(#${id}c)"><rect width="1024" height="520" fill="url(#${id}h)"/></g><path d="${BODY}" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.14 : 0.28}" stroke-width="3"/>`}
      <g ${flat ? '' : `filter="url(#${id}s)"`}>${MARKS[variant](glyphFill)}</g>
    </svg>`;
  };

  /* ═════════ 托盘图标（macOS 模板图：单色，随菜单栏明暗） ═════════ */
  FP.TRAY_ICONS = [
    ['bolt', '闪电', '实心闪电，菜单栏里最醒目'],
    ['orbit', '搜索环', '线框搜索环 + 小闪电，更贴近「启动器」'],
    ['letter', 'F 字母', '线性 F，与应用图标呼应'],
  ];
  const TRAY = {
    bolt: '<path d="M10.6 1.4 4.2 10.2h4.3L7.4 16.6l6.4-8.8H9.5Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
    orbit:
      '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m12 12 4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8.7 4.8 6.4 8.2h1.8L7.7 11.2 10 7.8H8.2Z" fill="currentColor"/>',
    letter:
      '<path d="M5 15.2V3.4h8M5 9h6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.4 5.6h1.8M1.4 10.4h1.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>',
  };
  /** state: normal | active（菜单打开） | badge（有提醒） | paused（暂停） */
  FP.trayIcon = function (variant = 'bolt', state = 'normal', size = 18) {
    const badge =
      state === 'badge'
        ? '<circle cx="14.2" cy="3.8" r="3" fill="#ff3b30" stroke="var(--tray-bg,#fff)" stroke-width="1.2"/>'
        : '';
    const slash =
      state === 'paused'
        ? '<path d="M2.5 15.5 15.5 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
        : '';
    return `<svg class="tray-glyph tg-${state}" width="${size}" height="${size}" viewBox="0 0 18 18" aria-hidden="true">${TRAY[variant]}${slash}${badge}</svg>`;
  };
})();
