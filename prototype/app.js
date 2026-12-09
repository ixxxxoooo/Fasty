/* @author ixxxxoooo */
/* Fasty 设计原型脚本：纯原生 JS，无依赖。负责控制台、五个页面的交互与状态 */
(function () {
  'use strict';

  /* ═════════ 工具 ═════════ */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const PATHS = {
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    clipboard:
      '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    braces:
      '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
    listcheck: '<path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    palette:
      '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4a4 4 0 0 0 4-4C21 6 17 2 12 2Z"/>',
    keyboard:
      '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 15h10"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    pin: '<path d="M12 17v5M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V17h14v-1.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V6a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z"/>',
    folder:
      '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9Z"/>',
    sparkles: '<path d="m12 3 1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2ZM19 3v4M21 5h-4"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    inbox:
      '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z"/>',
    languages: '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    enter: '<path d="M9 10 4 15l5 5"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
    updown: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    image:
      '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
    type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    scissors:
      '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    rotate: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    layers: '<path d="m12 2 10 6-10 6L2 8Z"/><path d="m2 16 10 6 10-6"/>',
    cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>',
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n] || ''}</svg>`;

  /* ═════════ 全局状态 ═════════ */
  const DESIGNS = [
    ['native', '原生质感', '原生质感 · 实心强调色选中 + 磨砂玻璃浮层 + 发丝分隔线'],
    ['minimal', '极简扁平', '极简扁平 · 无模糊无渐变，靠发丝线与左侧指示条表达层级'],
    ['vivid', '现代鲜明', '现代鲜明 · 渐变选中态 + 彩色图标底 + 大圆角与彩色光晕'],
  ];
  const ACCENTS = [
    ['#007aff', '蓝'],
    ['#af52de', '紫'],
    ['#ff2d55', '粉'],
    ['#ff9500', '橙'],
    ['#30b350', '绿'],
    ['#636366', '石墨'],
  ];
  const DEFAULTS = {
    design: 'native',
    theme: 'light',
    motion: 'subtle',
    density: 'normal',
    accent: '#007aff',
    tab: 'launcher',
  };
  const STORE_KEY = 'fasty-prototype-v1';

  let state = { ...DEFAULTS };
  try {
    state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') };
  } catch (e) {
    console.warn('[prototype] 读取本地偏好失败', e);
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');

  function applyState() {
    const h = document.documentElement;
    h.dataset.design = state.design;
    h.dataset.theme = state.theme === 'system' ? (mq.matches ? 'dark' : 'light') : state.theme;
    h.dataset.motion = state.motion;
    h.dataset.density = state.density;
    h.style.setProperty('--accent', state.accent);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('[prototype] 写入本地偏好失败', e);
    }
  }
  mq.addEventListener('change', applyState);

  /* ═════════ 控制台与标签页 ═════════ */
  const GROUPS = {
    design: DESIGNS.map(([v, l]) => [v, l]),
    theme: [
      ['light', '浅色'],
      ['dark', '深色'],
      ['system', '跟随'],
    ],
    motion: [
      ['off', '无动效'],
      ['subtle', '柔和'],
      ['rich', '丰富'],
    ],
    density: [
      ['normal', '舒适'],
      ['compact', '紧凑'],
    ],
  };
  const TABS = [
    ['launcher', 'search', '启动器'],
    ['settings', 'settings', '设置'],
    ['plugin', 'braces', '插件'],
    ['super', 'zap', '超级面板'],
    ['components', 'layers', '组件库'],
  ];

  function renderControls() {
    Object.keys(GROUPS).forEach((g) => {
      $(`[data-group="${g}"]`).innerHTML = GROUPS[g]
        .map(
          ([v, l]) =>
            `<button type="button" class="${state[g] === v ? 'on' : ''}" data-act="set" data-k="${g}" data-v="${v}">${l}</button>`,
        )
        .join('');
    });
    $('[data-group="accent"]').innerHTML = ACCENTS.map(
      ([c, n]) =>
        `<button type="button" title="${n}" style="--c:${c}" class="${state.accent === c ? 'on' : ''}" data-act="set" data-k="accent" data-v="${c}"></button>`,
    ).join('');
    $('#tabs').innerHTML = TABS.map(
      ([id, i, l]) =>
        `<button type="button" class="${state.tab === id ? 'on' : ''}" data-act="tab" data-v="${id}">${ic(i)}${l}</button>`,
    ).join('');
    const desc = DESIGNS.find((d) => d[0] === state.design)[2];
    $('#pb-hint').textContent = `${desc}　｜　${HINTS[state.tab]}`;
  }
  const HINTS = {
    launcher: '↑↓ 选择 · ↵ 打开 · ⌘K 操作面板 · 右键菜单 · 试试输入 12*8',
    settings: '切换左侧分区 · 点开关 / 下拉 / 快捷键录制 · 在「外观」里换主题',
    plugin: '实时 JSON 格式化 · 待办可增删勾选 · 右上角切换插件',
    super: '切换文本 / 文件 / 工具三种情境 · ↑↓ 选择 · ↵ 执行',
    components: '所有基础组件的统一展示 · 右键灰色区域试菜单',
  };

  /* ═════════ 浮层：Toast / 右键菜单 / 对话框 ═════════ */
  const overlay = $('#overlay-root');
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `${ic('check')}<span>${esc(msg)}</span>`;
    $('#toast-root').appendChild(el);
    setTimeout(() => el.classList.add('out'), 1800);
    setTimeout(() => el.remove(), 2050);
  }
  function closeCtx() {
    overlay.querySelectorAll('.ctx').forEach((n) => n.remove());
  }
  function showCtx(x, y, items) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'ctx';
    el.innerHTML = items
      .map((it) =>
        it === '-'
          ? '<hr />'
          : `<button type="button" class="${it.danger ? 'danger' : ''}" data-act="ctx-pick" data-v="${esc(it.label)}">${ic(it.icon || 'check')}<span class="grow">${esc(it.label)}</span>${it.kbd ? `<span class="kbd">${it.kbd}</span>` : ''}</button>`,
      )
      .join('');
    overlay.appendChild(el);
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`;
    el.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
  }
  const ROW_MENU = [
    { icon: 'external', label: '打开', kbd: '↵' },
    { icon: 'folder', label: '在访达中显示', kbd: '⌘R' },
    { icon: 'copy', label: '复制名称', kbd: '⌘C' },
    '-',
    { icon: 'pin', label: '固定到顶部' },
    { icon: 'trash', label: '从列表中隐藏', danger: true },
  ];
  function showDialog() {
    closeDialog();
    const d = document.createElement('div');
    d.className = 'scrim center fixed';
    d.dataset.act = 'dlg-close';
    d.innerHTML = `<div class="dialog"><h4>清空剪贴板历史？</h4><p>将删除全部 128 条记录（已固定的条目会保留）。此操作无法撤销。</p><div class="acts"><button type="button" class="btn" data-act="dlg-close">取消</button><button type="button" class="btn primary" data-act="dlg-ok">清空</button></div></div>`;
    overlay.appendChild(d);
  }
  function closeDialog() {
    overlay.querySelectorAll('.scrim').forEach((n) => n.remove());
  }

  /* ═════════ 页面一：启动器 ═════════ */
  const APPS = [
    { id: 'safari', type: 'app', title: 'Safari 浏览器', sub: '/Applications/Safari.app', icon: 'globe', h: 210 },
    { id: 'notes', type: 'app', title: '备忘录', sub: '/System/Applications/Notes.app', icon: 'type', h: 45 },
    {
      id: 'finder',
      type: 'app',
      title: '访达',
      sub: '/System/Library/CoreServices/Finder.app',
      icon: 'folder',
      h: 200,
    },
    { id: 'cal', type: 'app', title: '日历', sub: '/System/Applications/Calendar.app', icon: 'clock', h: 5 },
    {
      id: 'sys',
      type: 'app',
      title: '系统设置',
      sub: '/System/Applications/System Settings.app',
      icon: 'settings',
      h: 250,
    },
  ];
  const PLUGINS = [
    { id: 'json', type: 'plugin', title: 'JSON 格式化', sub: '格式化、压缩与校验 JSON', icon: 'braces', h: 265 },
    { id: 'todo', type: 'plugin', title: '待办事项', sub: '轻量清单，随手记录', icon: 'listcheck', h: 150 },
    { id: 'calc', type: 'plugin', title: '计算器', sub: '表达式与单位换算', icon: 'calc', h: 30 },
    { id: 'clip', type: 'plugin', title: '剪贴板历史', sub: '搜索与回贴最近复制的内容', icon: 'clipboard', h: 190 },
    { id: 'weather', type: 'plugin', title: '天气', sub: '杭州 · 多云 22°C', icon: 'cloud', h: 200 },
    { id: 'trans', type: 'plugin', title: '翻译', sub: '中英互译，支持划词', icon: 'languages', h: 285 },
    { id: 'color', type: 'plugin', title: '取色器', sub: '屏幕取色并复制色值', icon: 'palette', h: 335 },
  ];
  const ALL = [...APPS, ...PLUGINS];
  const RECENT_IDS = ['json', 'todo', 'safari', 'calc'];
  const TYPE_LABEL = { app: '应用', plugin: '插件', calc: '计算' };
  const AP_ACTIONS = [
    { id: 'open', icon: 'external', label: '打开', kbd: '↵' },
    { id: 'reveal', icon: 'folder', label: '在访达中显示', kbd: '⌘R' },
    { id: 'copy', icon: 'copy', label: '复制名称', kbd: '⌘C' },
    { id: 'pin', icon: 'pin', label: '固定到顶部', kbd: '⌘P' },
    { id: 'hide', icon: 'trash', label: '从列表中隐藏', kbd: '⌫', danger: true },
  ];

  const L = {
    q: '',
    sel: 0,
    flat: [],
    panel: false,
    apQ: '',
    apSel: 0,
    loading: false,
    hidden: new Set(),
    pinned: new Set(),
  };

  function calcResult(q) {
    if (!/^[\d+\-*/().\s%]+$/.test(q) || !/[+\-*/%]/.test(q)) return null;
    try {
      const v = Function(`"use strict";return (${q.replace(/%/g, '/100')})`)();
      return Number.isFinite(v) ? String(Math.round(v * 1e8) / 1e8) : null;
    } catch (e) {
      console.warn('[prototype] 表达式计算失败', e);
      return null;
    }
  }
  function launcherGroups() {
    const vis = ALL.filter((i) => !L.hidden.has(i.id));
    const q = L.q.trim().toLowerCase();
    if (q) {
      const groups = [];
      const r = calcResult(L.q);
      if (r !== null)
        groups.push({
          label: '计算',
          items: [
            {
              id: 'calc-r',
              type: 'calc',
              title: `= ${r}`,
              sub: `${L.q.trim()} · 回车复制结果`,
              icon: 'calc',
              h: 30,
              val: r,
            },
          ],
        });
      const hit = vis.filter((i) => (i.title + i.sub).toLowerCase().includes(q));
      if (hit.length) groups.push({ label: '搜索结果', items: hit });
      return groups;
    }
    const pinned = vis.filter((i) => L.pinned.has(i.id));
    const used = new Set(pinned.map((i) => i.id));
    const recent = RECENT_IDS.map((id) => vis.find((i) => i.id === id)).filter((i) => i && !used.has(i.id));
    recent.forEach((i) => used.add(i.id));
    const rest = (type) => vis.filter((i) => i.type === type && !used.has(i.id));
    return [
      { label: '已固定', items: pinned },
      { label: '最近使用', items: recent },
      { label: '插件', items: rest('plugin') },
      { label: '应用', items: rest('app') },
    ].filter((g) => g.items.length);
  }
  function highlight(text, q) {
    const s = q.trim();
    if (!s) return esc(text);
    const i = text.toLowerCase().indexOf(s.toLowerCase());
    return i < 0
      ? esc(text)
      : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + s.length))}</mark>${esc(text.slice(i + s.length))}`;
  }
  function rowHtml(it, i, animate) {
    return `<div class="row${i === L.sel ? ' sel' : ''}${animate ? ' enter' : ''}" data-act="open" data-i="${i}" style="--h:${it.h};--i:${Math.min(i, 12)}">
      <span class="tile${it.type === 'app' ? ' app' : ''}">${ic(it.icon)}</span>
      <span class="meta"><span class="title">${highlight(it.title, it.type === 'calc' ? '' : L.q)}</span><span class="sub">${esc(it.sub)}</span></span>
      <span class="tag">${TYPE_LABEL[it.type]}</span><span class="kbd go">${ic('enter')}</span></div>`;
  }
  function renderLauncherList(animate = true) {
    const el = $('#list');
    if (!el) return;
    if (L.loading) {
      el.innerHTML = Array.from(
        { length: 6 },
        () =>
          `<div class="sk-row"><i class="sk sq"></i><div class="meta"><i class="sk" style="width:38%;height:10px"></i><i class="sk" style="width:62%;height:8px"></i></div></div>`,
      ).join('');
      return;
    }
    const groups = launcherGroups();
    L.flat = groups.flatMap((g) => g.items);
    L.sel = Math.min(L.sel, Math.max(0, L.flat.length - 1));
    if (!L.flat.length) {
      el.innerHTML = `<div class="empty">${ic('inbox')}<span>未找到「${esc(L.q)}」相关结果</span></div>`;
      return;
    }
    let n = 0;
    el.innerHTML = groups
      .map(
        (g) =>
          `<div class="label">${g.label}</div><div class="rows">${g.items.map((it) => rowHtml(it, n++, animate)).join('')}</div>`,
      )
      .join('');
  }
  function selectRow(i) {
    if (!L.flat.length) return;
    L.sel = (i + L.flat.length) % L.flat.length;
    document.querySelectorAll('#list .row').forEach((r) => r.classList.toggle('sel', Number(r.dataset.i) === L.sel));
    $(`#list .row[data-i="${L.sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function openItem(it) {
    if (!it) return;
    if (it.type === 'calc') {
      copyText(it.val);
      toast(`已复制结果 ${it.val}`);
    } else if (it.id === 'json' || it.id === 'todo') {
      P.which = it.id;
      setTab('plugin');
    } else {
      toast(`已打开「${it.title}」`);
    }
  }
  function copyText(t) {
    if (navigator.clipboard) navigator.clipboard.writeText(t).catch((e) => console.warn('[prototype] 复制失败', e));
  }
  function apFiltered() {
    const q = L.apQ.trim().toLowerCase();
    return AP_ACTIONS.filter((a) => !q || a.label.toLowerCase().includes(q));
  }
  function renderApList() {
    const list = apFiltered();
    L.apSel = Math.min(L.apSel, Math.max(0, list.length - 1));
    $('#ap-list').innerHTML =
      list
        .map(
          (a, i) =>
            `<div class="ap-item${i === L.apSel ? ' sel' : ''}${a.danger ? ' danger' : ''}" data-act="ap-run" data-i="${i}">${ic(a.icon)}<span class="grow">${a.label}</span><span class="kbd">${a.kbd}</span></div>`,
        )
        .join('') || `<div class="empty">${ic('search')}<span>没有匹配的操作</span></div>`;
  }
  function openPanel() {
    if (!L.flat.length) return;
    L.panel = true;
    L.apQ = '';
    L.apSel = 0;
    const cur = L.flat[L.sel];
    $('#ap-root').innerHTML =
      `<div class="scrim" data-act="ap-close"><div class="pop action-panel"><div class="ap-head">${ic('sparkles')}<input id="ap-q" placeholder="对「${esc(cur.title)}」执行操作…" autocomplete="off" /><span class="kbd">esc</span></div><div class="ap-list" id="ap-list"></div></div></div>`;
    renderApList();
    $('#ap-q').focus();
  }
  function closePanel() {
    L.panel = false;
    $('#ap-root').innerHTML = '';
    $('#q')?.focus();
  }
  function runAction(a) {
    const it = L.flat[L.sel];
    closePanel();
    if (!a || !it) return;
    if (a.id === 'hide') L.hidden.add(it.id);
    if (a.id === 'pin') L.pinned.add(it.id);
    if (a.id === 'copy') copyText(it.title);
    if (a.id === 'open') return openItem(it);
    renderLauncherList(false);
    toast(`${a.label}：${it.title}`);
  }
  function launcherHtml() {
    return `<section class="win"><div class="search">${ic('search')}<input id="q" placeholder="搜索应用、插件、命令…" autocomplete="off" spellcheck="false" value="${esc(L.q)}" /><span class="kbd">⌥ Space</span></div>
      <div class="list" id="list"></div>
      <div class="foot"><button type="button" class="mini grow" data-act="demo-loading">演示加载态</button>
        <span><i class="kbd">${ic('updown')}</i>选择</span><span><i class="kbd">${ic('enter')}</i>打开</span><span><i class="kbd">⌘K</i>操作</span><span><i class="kbd">esc</i>关闭</span></div>
      <div id="ap-root"></div></section>`;
  }
  function launcherKey(e) {
    const meta = e.metaKey || e.ctrlKey;
    if (L.panel) {
      const n = apFiltered().length;
      if (e.key === 'Escape') return (closePanel(), e.preventDefault());
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        L.apSel = (L.apSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1);
        return renderApList();
      }
      if (e.key === 'Enter') return (e.preventDefault(), runAction(apFiltered()[L.apSel]));
      return;
    }
    if (!(e.target instanceof HTMLInputElement)) $('#q')?.focus();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      selectRow(L.sel + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      openItem(L.flat[L.sel]);
    } else if ((meta && e.key.toLowerCase() === 'k') || e.key === 'Tab') {
      e.preventDefault();
      openPanel();
    } else if (e.key === 'Escape' && L.q) {
      L.q = '';
      $('#q').value = '';
      renderLauncherList();
    }
  }

  /* ═════════ 页面二：设置 ═════════ */
  const ST = {
    sec: 'general',
    dd: null,
    rec: null,
    on: {
      launch: true,
      menubar: true,
      spaces: false,
      sound: false,
      update: true,
      clipRec: true,
      sensitive: true,
      analytics: false,
      sync: false,
    },
    sel: { lang: 'zh', pos: 'center', keep: '7d' },
    keys: { launcher: '⌥ Space', super: '⌥ S', clip: '⌘ ⇧ V', shot: '⌘ ⇧ 2' },
  };
  const OPTS = {
    lang: [
      ['zh', '简体中文'],
      ['en', 'English'],
    ],
    pos: [
      ['center', '屏幕居中'],
      ['top', '偏上 1/3'],
      ['cursor', '跟随鼠标'],
    ],
    keep: [
      ['1d', '1 天'],
      ['7d', '7 天'],
      ['30d', '30 天'],
      ['forever', '永久'],
    ],
  };
  const NAV = [
    ['general', 'settings', '通用'],
    ['appearance', 'palette', '外观'],
    ['shortcuts', 'keyboard', '快捷键'],
    ['privacy', 'shield', '隐私'],
    ['about', 'info', '关于'],
  ];

  const tgl = (k) =>
    `<label class="toggle"><input type="checkbox" data-act="tgl" data-k="${k}" ${ST.on[k] ? 'checked' : ''} /><i></i></label>`;
  const dd = (k) => {
    const cur = OPTS[k].find((o) => o[0] === ST.sel[k]);
    return `<div class="dd-wrap${ST.dd === k ? ' open' : ''}"><button type="button" class="dd-trigger" data-act="dd-open" data-k="${k}">${cur[1]}${ic('chev')}</button>${
      ST.dd === k
        ? `<div class="dd">${OPTS[k].map(([v, l]) => `<button type="button" class="${v === cur[0] ? 'on' : ''}" data-act="dd-pick" data-k="${k}" data-v="${v}">${l}${v === cur[0] ? ic('check') : ''}</button>`).join('')}</div>`
        : ''
    }</div>`;
  };
  const srow = (icon, title, desc, ctl) =>
    `<div class="srow"><div class="info">${ic(icon)}<div><b>${title}</b><small>${desc}</small></div></div>${ctl}</div>`;
  const grp = (title, rows) => `<div class="grp"><div class="grp-title">${title}</div>${rows}</div>`;
  const seg = (g) =>
    `<div class="seg">${GROUPS[g].map(([v, l]) => `<button type="button" class="${state[g] === v ? 'on' : ''}" data-act="set" data-k="${g}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const rec = (k) =>
    `<button type="button" class="rec${ST.rec === k ? ' listening' : ''}" data-act="rec" data-k="${k}">${ST.rec === k ? '请按下快捷键…' : ST.keys[k]}</button>`;

  const SECTIONS = {
    general: () => [
      '通用',
      '启动与窗口行为',
      grp(
        '启动',
        srow('zap', '开机自动启动', '登录系统后在后台运行', tgl('launch')) +
          srow('eye', '在菜单栏显示图标', '快速访问常用功能', tgl('menubar')),
      ) +
        grp(
          '窗口',
          srow('layers', '在所有桌面显示', '切换空间时保持可见', tgl('spaces')) +
            srow('grid', '唤起位置', '启动器出现的位置', dd('pos')) +
            srow('languages', '界面语言', '修改后立即生效', dd('lang')),
        ) +
        grp(
          '其他',
          srow('sparkles', '提示音', '操作完成时播放轻柔音效', tgl('sound')) +
            srow('rotate', '自动更新', '有新版本时在后台下载', tgl('update')),
        ),
    ],
    appearance: () => [
      '外观',
      '主题、强调色与动效',
      grp(
        '主题',
        `<div class="themes">${[
          ['system', '跟随系统', '自动切换'],
          ['light', '浅色', 'Light'],
          ['dark', '深色', 'Dark'],
        ]
          .map(
            ([v, t, s]) =>
              `<button type="button" class="theme-card${state.theme === v ? ' on' : ''}" data-act="set" data-k="theme" data-v="${v}"><span class="swatch ${v}"><i></i><i></i><i></i></span><b>${t}</b><small>${s}</small></button>`,
          )
          .join('')}</div>`,
      ) +
        grp(
          '强调色',
          srow(
            'palette',
            '强调色',
            '用于选中态、开关与焦点环',
            `<div class="accents">${ACCENTS.map(([c, n]) => `<button type="button" title="${n}" style="--c:${c}" class="${state.accent === c ? 'on' : ''}" data-act="set" data-k="accent" data-v="${c}"></button>`).join('')}</div>`,
          ),
        ) +
        grp(
          '动效与密度',
          srow('zap', '动效', '关闭后将移除所有过渡', seg('motion')) +
            srow('layers', '界面密度', '紧凑模式可显示更多内容', seg('density')) +
            srow('sparkles', '设计方向', '三套视觉方案对比', seg('design')),
        ),
    ],
    shortcuts: () => [
      '快捷键',
      '点击右侧按钮后直接按下新的组合键',
      grp(
        '全局',
        srow('search', '唤起启动器', '在任意应用中呼出', rec('launcher')) +
          srow('zap', '超级面板', '选中内容后呼出', rec('super')) +
          srow('clipboard', '剪贴板历史', '快速回贴', rec('clip')) +
          srow('image', '区域截图', '框选屏幕并标注', rec('shot')),
      ),
    ],
    privacy: () => [
      '隐私',
      '你的数据只保存在本机',
      grp(
        '剪贴板',
        srow('clipboard', '记录剪贴板', '关闭后不再保存新内容', tgl('clipRec')) +
          srow('shield', '忽略敏感内容', '自动跳过密码管理器复制的内容', tgl('sensitive')) +
          srow('clock', '保留时长', '到期后自动清理', dd('keep')),
      ) +
        grp(
          '数据',
          srow('cloud', 'iCloud 同步', '在你的设备间同步设置', tgl('sync')) +
            srow('cpu', '匿名使用统计', '帮助我们改进产品', tgl('analytics')) +
            srow(
              'trash',
              '清空剪贴板历史',
              '已固定的条目会保留',
              '<button type="button" class="btn danger" data-act="dlg-open">清空…</button>',
            ),
        ),
    ],
    about: () => [
      '关于',
      '版本与更新',
      `<div class="grp"><div class="about"><div class="logo">F</div><b>Fasty</b><small style="color:var(--t3)">版本 0.9.0 (build 214)</small></div>${srow('rotate', '检查更新', '当前已是最新版本', '<button type="button" class="btn" data-act="check-update">检查更新</button>')}${srow('external', '开源许可', '查看第三方组件许可', '<button type="button" class="btn ghost" data-act="toast" data-v="已打开许可页面">查看</button>')}</div>`,
    ],
  };
  function settingsHtml() {
    const [title, desc, body] = SECTIONS[ST.sec]();
    const cur = NAV.find((n) => n[0] === ST.sec);
    return `<section class="win"><div class="set-head"><button type="button" class="ibtn" data-act="toast" data-v="返回启动器">${ic('back')}</button><h1>设置</h1><button type="button" class="ibtn" data-act="toast" data-v="已重置本页">${ic('rotate')}</button></div>
      <div class="set-body"><nav class="nav">${NAV.map(([id, i, l]) => `<button type="button" class="${ST.sec === id ? 'on' : ''}" data-act="nav" data-v="${id}">${ic(i)}${l}</button>`).join('')}</nav>
      <div class="content"><div class="sec anim"><div class="sec-head"><span class="sec-icon">${ic(cur[1])}</span><div><h2>${title}</h2><p>${desc}</p></div></div>${body}</div></div></div></section>`;
  }
  function recordKey(e) {
    e.preventDefault();
    if (e.key === 'Escape') ST.rec = null;
    else if (!['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) {
      const mods = [e.ctrlKey && '⌃', e.altKey && '⌥', e.shiftKey && '⇧', e.metaKey && '⌘'].filter(Boolean);
      if (!mods.length) return toast('请至少包含一个修饰键');
      const key = e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      ST.keys[ST.rec] = [...mods, key].join(' ');
      toast(`已设置为 ${ST.keys[ST.rec]}`);
      ST.rec = null;
    } else return;
    render(true);
  }

  /* ═════════ 页面三：插件（JSON / 待办） ═════════ */
  const P = { which: 'json' };
  const J = {
    text: '{"name":"Fasty","version":"0.9.0","features":["launcher","plugins","clipboard"],"settings":{"theme":"auto","blur":true,"opacity":0.85},"tags":null}',
    indent: 2,
    mode: 'pretty',
  };
  const T = {
    filter: '',
    items: [
      { id: 1, t: '评审三套设计方向', done: false },
      { id: 2, t: '确定强调色与圆角体系', done: false },
      { id: 3, t: '补齐深色模式对比度', done: true },
      { id: 4, t: '更新 ui-guidelines 文档', done: false },
    ],
    next: 5,
  };

  function colorJson(raw) {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    let out = '';
    let last = 0;
    for (const m of raw.matchAll(re)) {
      out += esc(raw.slice(last, m.index));
      const cls = m[1] ? (m[2] ? 'j-k' : 'j-s') : m[3] ? 'j-b' : 'j-n';
      out += `<span class="${cls}">${esc(m[1] ? m[1] : m[0])}</span>${m[2] ? esc(m[2]) : ''}`;
      last = m.index + m[0].length;
    }
    return out + esc(raw.slice(last));
  }
  function renderJson() {
    const out = $('#json-out');
    const pill = $('#json-pill');
    if (!out) return;
    try {
      const v = JSON.parse(J.text);
      out.className = '';
      out.innerHTML = colorJson(J.mode === 'pretty' ? JSON.stringify(v, null, J.indent) : JSON.stringify(v));
      pill.className = 'pill-state';
      pill.innerHTML = `${ic('check')}有效 JSON`;
    } catch (e) {
      out.className = 'err';
      out.textContent = e instanceof Error ? e.message : String(e);
      pill.className = 'pill-state bad';
      pill.innerHTML = `${ic('x')}无效`;
    }
  }
  function jsonBody() {
    return `<div class="toolbar"><div class="seg">${[2, 4].map((n) => `<button type="button" class="${J.indent === n ? 'on' : ''}" data-act="json-indent" data-v="${n}">${n} 空格</button>`).join('')}</div>
      <button type="button" class="btn primary" data-act="json-mode" data-v="pretty">格式化</button><button type="button" class="btn" data-act="json-mode" data-v="min">压缩</button>
      <button type="button" class="btn" data-act="json-copy">${ic('copy')}复制结果</button><button type="button" class="btn ghost" data-act="json-clear">清空</button><span style="flex:1"></span><span id="json-pill" class="pill-state"></span></div>
      <div class="panes"><div class="pane"><div class="pane-label">输入</div><textarea id="json-in" spellcheck="false" placeholder="在此粘贴 JSON…">${esc(J.text)}</textarea></div>
      <div class="pane"><div class="pane-label">输出</div><pre id="json-out"></pre></div></div>`;
  }
  function todoBody() {
    return `<div class="todo"><div class="todo-add"><input class="inp" id="todo-in" placeholder="添加待办，回车确认…" autocomplete="off" /><button type="button" class="btn primary" data-act="todo-add">${ic('plus')}添加</button></div>
      <div class="todo-list" id="todo-list"></div><div class="todo-stats" id="todo-stats"></div></div>`;
  }
  function renderTodo() {
    const list = $('#todo-list');
    if (!list) return;
    const q = T.filter.trim().toLowerCase();
    const shown = T.items.filter((i) => !q || i.t.toLowerCase().includes(q));
    list.innerHTML = shown.length
      ? shown
          .map(
            (i) =>
              `<div class="todo-item${i.done ? ' done' : ''}"><label class="chk"><input type="checkbox" data-act="todo-tgl" data-v="${i.id}" ${i.done ? 'checked' : ''} /><i>${ic('check')}</i></label><span class="txt">${esc(i.t)}</span><button type="button" class="ibtn del" data-act="todo-del" data-v="${i.id}" data-tip="删除">${ic('trash')}</button></div>`,
          )
          .join('')
      : `<div class="empty">${ic('listcheck')}<span>${q ? '没有匹配的待办' : '全部完成，真棒！'}</span></div>`;
    const done = T.items.filter((i) => i.done).length;
    const pct = T.items.length ? Math.round((done / T.items.length) * 100) : 0;
    $('#todo-stats').innerHTML =
      `<span>${T.items.length - done} 项待办 · 已完成 ${done}</span><div class="prog" style="width:140px;--p:${pct}%"><i></i></div>`;
  }
  function pluginHtml() {
    const isJson = P.which === 'json';
    return `<section class="win"><div class="ph"><button type="button" class="ibtn" data-act="tab" data-v="launcher" data-tip="返回">${ic('back')}</button><h1>${isJson ? 'JSON 格式化' : '待办事项'}</h1>
      ${isJson ? '<span style="flex:1"></span>' : `<label class="sub-in">${ic('search')}<input id="todo-filter" placeholder="过滤待办" autocomplete="off" value="${esc(T.filter)}" /></label>`}
      <div class="seg"><button type="button" class="${isJson ? 'on' : ''}" data-act="plugin-sw" data-v="json">JSON</button><button type="button" class="${isJson ? '' : 'on'}" data-act="plugin-sw" data-v="todo">待办</button></div>
      <button type="button" class="ibtn" data-act="toast" data-v="已固定窗口" data-tip="固定">${ic('pin')}</button></div>
      <div class="pbody">${isJson ? jsonBody() : todoBody()}</div></section>`;
  }
  function pluginKey(e) {
    if (e.target.id === 'todo-in' && e.key === 'Enter') addTodo();
  }
  function addTodo() {
    const el = $('#todo-in');
    const t = el.value.trim();
    if (!t) return toast('请先输入内容');
    T.items.unshift({ id: T.next++, t, done: false });
    el.value = '';
    renderTodo();
  }

  /* ═════════ 页面四：超级面板 ═════════ */
  const S = { mode: 'text', sel: 0 };
  const SP_ITEMS = {
    text: [
      ['braces', '格式化 JSON', 265],
      ['languages', '翻译选中文本', 285],
      ['calc', '计算表达式', 30],
      ['clipboard', '加入剪贴板收藏', 190],
    ],
    file: [
      ['image', '压缩图片', 150],
      ['folder', '在访达中显示', 200],
      ['copy', '复制文件路径', 265],
      ['external', '用其他应用打开', 30],
    ],
  };
  const SP_TOOLS = [
    ['scissors', '截图', 5],
    ['palette', '取色器', 335],
    ['calc', '计算器', 30],
    ['braces', 'JSON', 265],
    ['languages', '翻译', 285],
    ['clipboard', '剪贴板', 190],
  ];
  function superHtml() {
    const modes = [
      ['text', '文本'],
      ['file', '文件'],
      ['tools', '工具'],
    ];
    const head = `<div class="sp-head"><span class="badge">${ic(S.mode === 'file' ? 'folder' : S.mode === 'tools' ? 'grid' : 'type')}${{ text: '已选中文本', file: '已选中 1 个文件', tools: '常用工具' }[S.mode]}</span><span style="flex:1"></span><div class="seg">${modes.map(([v, l]) => `<button type="button" class="${S.mode === v ? 'on' : ''}" data-act="sp-mode" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    let body;
    if (S.mode === 'tools') {
      body = `<div class="sp-grid">${SP_TOOLS.map(([i, l, h]) => `<button type="button" class="tool-card" data-act="toast" data-v="已启动「${l}」"><span class="tile" style="--h:${h}">${ic(i)}</span>${l}</button>`).join('')}</div>`;
    } else {
      const card = S.mode === 'text' ? '{"name":"Fasty","ok":true}' : 'design-tokens-v2.json · 12 KB';
      const micro =
        S.mode === 'text'
          ? [
              ['copy', '复制'],
              ['search', '搜索'],
              ['link', '打开链接'],
              ['sparkles', 'AI 解释', 'ai'],
            ]
          : [
              ['copy', '拷贝'],
              ['scissors', '移动'],
              ['eye', '预览'],
            ];
      body = `<div class="sp-card">${esc(card)}</div><div class="micro">${micro.map(([i, l, c]) => `<button type="button" class="${c || ''}" data-act="toast" data-v="${l}">${ic(i)}${l}</button>`).join('')}</div>
        <div class="sp-list">${SP_ITEMS[S.mode].map(([i, l, h], n) => `<div class="sp-item${n === S.sel ? ' sel' : ''}" data-act="sp-run" data-i="${n}"><span class="tile" style="--h:${h}">${ic(i)}</span><span class="grow">${l}</span><span class="kbd">${n + 1}</span></div>`).join('')}</div>`;
    }
    return `<section class="sp">${head}${body}<div class="sp-foot"><span><i class="kbd">${ic('updown')}</i>选择</span><span><i class="kbd">${ic('enter')}</i>执行</span><span><i class="kbd">esc</i>关闭</span></div></section>`;
  }
  function superKey(e) {
    const list = SP_ITEMS[S.mode];
    if (!list) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      S.sel = (S.sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      render(true);
    } else if (e.key === 'Enter') toast(`已执行「${list[S.sel][1]}」`);
    else if (/^[1-9]$/.test(e.key) && list[Number(e.key) - 1]) toast(`已执行「${list[Number(e.key) - 1][1]}」`);
  }

  /* ═════════ 页面五：组件库 ═════════ */
  const C = { prog: 60, seg: 'day', chk: [true, false, true] };
  function componentsHtml() {
    const card = (t, body) => `<div class="lcard"><h3>${t}</h3>${body}</div>`;
    return `<div class="lib">
      ${card('按钮', `<div class="lrow"><button type="button" class="btn primary" data-act="btn-load">保存</button><button type="button" class="btn">次要</button><button type="button" class="btn ghost">幽灵</button><button type="button" class="btn danger">删除</button><button type="button" class="btn" disabled>禁用</button></div><div class="lrow"><button type="button" class="ibtn" data-tip="设置">${ic('settings')}</button><button type="button" class="ibtn accent" data-tip="固定">${ic('pin')}</button><button type="button" class="ibtn on" data-tip="选中态">${ic('eye')}</button><button type="button" class="btn" data-act="toast" data-v="已复制到剪贴板">${ic('copy')}复制</button></div>`)}
      ${card(
        '开关 · 复选 · 分段',
        `<div class="lrow"><label class="toggle"><input type="checkbox" checked /><i></i></label><label class="toggle"><input type="checkbox" /><i></i></label>${C.chk.map((v, i) => `<label class="chk"><input type="checkbox" data-act="chk" data-v="${i}" ${v ? 'checked' : ''} /><i>${ic('check')}</i></label>`).join('')}</div><div class="seg">${[
          ['day', '日'],
          ['week', '周'],
          ['month', '月'],
        ]
          .map(
            ([v, l]) =>
              `<button type="button" class="${C.seg === v ? 'on' : ''}" data-act="c-seg" data-v="${v}">${l}</button>`,
          )
          .join('')}</div>`,
      )}
      ${card('输入 · 下拉', `<div class="lrow"><input class="inp" placeholder="文本输入框" /></div><div class="lrow">${dd('lang')}${dd('pos')}</div><div class="lrow"><span class="rec">⌥ Space</span><span class="kbd">⌘</span><span class="kbd">⇧</span><span class="kbd">K</span></div>`)}
      ${card('标签 · 徽标', `<div class="lrow"><span class="chip">默认</span><span class="chip accent">强调</span><span class="chip ok">成功</span><span class="chip warn">警告</span><span class="chip bad">错误</span><span class="badge">${ic('sparkles')}新功能</span></div><div class="lrow"><span class="tag">应用</span><span class="tag">插件</span><span class="pill-state">${ic('check')}已同步</span></div>`)}
      ${card('进度', `<div class="prog" style="--p:${C.prog}%"><i></i></div><div class="lrow"><button type="button" class="btn" data-act="c-prog" data-v="-15">−15%</button><button type="button" class="btn" data-act="c-prog" data-v="15">+15%</button><span class="chip">${C.prog}%</span></div>`)}
      ${card('反馈：Toast · 对话框', `<div class="lrow"><button type="button" class="btn" data-act="toast" data-v="操作已完成">显示 Toast</button><button type="button" class="btn" data-act="dlg-open">打开对话框</button></div>`)}
      ${card('右键菜单（自定义原生质感）', `<div class="ctx-zone" data-ctx="1">在此处右键</div>`)}
      ${card('骨架屏与空状态', `<div class="sk-row"><i class="sk sq"></i><div class="meta"><i class="sk" style="width:46%;height:10px"></i><i class="sk" style="width:72%;height:8px"></i></div></div><div class="empty" style="padding:14px">${ic('inbox')}<span>暂无内容</span></div>`)}
    </div>`;
  }

  /* ═════════ 渲染调度 ═════════ */
  const stage = $('#stage');
  const SCREENS = {
    launcher: {
      html: launcherHtml,
      after: () => {
        renderLauncherList();
        $('#q')?.focus();
      },
      key: launcherKey,
    },
    settings: { html: settingsHtml },
    plugin: {
      html: pluginHtml,
      after: () => {
        renderJson();
        renderTodo();
      },
      key: pluginKey,
    },
    super: { html: superHtml, key: superKey },
    components: { html: componentsHtml },
  };
  function render(still = false) {
    stage.toggleAttribute('data-still', still);
    const s = SCREENS[state.tab];
    stage.innerHTML = s.html();
    s.after?.();
  }
  function setTab(t) {
    state.tab = t;
    closeCtx();
    closeDialog();
    ST.dd = null;
    applyState();
    renderControls();
    render(false);
  }
  function setState(k, v) {
    state[k] = v;
    applyState();
    renderControls();
    render(true);
  }

  /* ═════════ 事件委托 ═════════ */
  const ACTS = {
    set: (el) => setState(el.dataset.k, el.dataset.v),
    tab: (el) => setTab(el.dataset.v),
    toast: (el) => toast(el.dataset.v),
    nav: (el) => {
      ST.sec = el.dataset.v;
      ST.dd = null;
      render(false);
    },
    tgl: (el) => {
      ST.on[el.dataset.k] = el.checked;
      toast(el.checked ? '已开启' : '已关闭');
    },
    'dd-open': (el) => {
      ST.dd = ST.dd === el.dataset.k ? null : el.dataset.k;
      render(true);
    },
    'dd-pick': (el) => {
      ST.sel[el.dataset.k] = el.dataset.v;
      ST.dd = null;
      render(true);
    },
    rec: (el) => {
      ST.rec = ST.rec === el.dataset.k ? null : el.dataset.k;
      render(true);
    },
    'check-update': (el) => {
      el.classList.add('loading');
      el.textContent = '检查中…';
      setTimeout(() => {
        el.classList.remove('loading');
        el.textContent = '检查更新';
        toast('已是最新版本');
      }, 1100);
    },
    open: (el) => {
      L.sel = Number(el.dataset.i);
      openItem(L.flat[L.sel]);
    },
    'demo-loading': () => {
      L.loading = true;
      renderLauncherList();
      setTimeout(() => {
        L.loading = false;
        renderLauncherList();
      }, 1300);
    },
    'ap-close': (el, e) => {
      if (e.target === el) closePanel();
    },
    'ap-run': (el) => runAction(apFiltered()[Number(el.dataset.i)]),
    'ctx-pick': (el) => {
      closeCtx();
      toast(el.dataset.v);
    },
    'dlg-open': showDialog,
    'dlg-close': (el, e) => {
      if (el.classList.contains('scrim') ? e.target === el : true) closeDialog();
    },
    'dlg-ok': () => {
      closeDialog();
      toast('已清空剪贴板历史');
    },
    'plugin-sw': (el) => {
      P.which = el.dataset.v;
      render(false);
    },
    'json-indent': (el) => {
      J.indent = Number(el.dataset.v);
      J.mode = 'pretty';
      render(true);
    },
    'json-mode': (el) => {
      J.mode = el.dataset.v;
      renderJson();
    },
    'json-copy': (el) => {
      copyText($('#json-out').textContent);
      el.classList.add('copied');
      el.lastChild.textContent = '已复制';
      setTimeout(() => {
        el.classList.remove('copied');
        el.lastChild.textContent = '复制结果';
      }, 1400);
    },
    'json-clear': () => {
      J.text = '';
      $('#json-in').value = '';
      renderJson();
    },
    'todo-add': addTodo,
    'todo-tgl': (el) => {
      const i = T.items.find((x) => x.id === Number(el.dataset.v));
      if (i) i.done = el.checked;
      renderTodo();
    },
    'todo-del': (el) => {
      T.items = T.items.filter((x) => x.id !== Number(el.dataset.v));
      renderTodo();
    },
    'sp-mode': (el) => {
      S.mode = el.dataset.v;
      S.sel = 0;
      render(true);
    },
    'sp-run': (el) => {
      S.sel = Number(el.dataset.i);
      toast(`已执行「${SP_ITEMS[S.mode][S.sel][1]}」`);
      render(true);
    },
    'c-seg': (el) => {
      C.seg = el.dataset.v;
      render(true);
    },
    chk: (el) => {
      C.chk[Number(el.dataset.v)] = el.checked;
    },
    'c-prog': (el) => {
      C.prog = Math.max(0, Math.min(100, C.prog + Number(el.dataset.v)));
      render(true);
    },
    'btn-load': (el) => {
      el.classList.add('loading');
      el.textContent = '保存中…';
      setTimeout(() => {
        el.classList.remove('loading');
        el.textContent = '保存';
        toast('保存成功');
      }, 1100);
    },
  };
  const INPUTS = {
    q: (el) => {
      L.q = el.value;
      L.sel = 0;
      renderLauncherList();
    },
    'ap-q': (el) => {
      L.apQ = el.value;
      L.apSel = 0;
      renderApList();
    },
    'json-in': (el) => {
      J.text = el.value;
      renderJson();
    },
    'todo-filter': (el) => {
      T.filter = el.value;
      renderTodo();
    },
  };

  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (!t.closest('.ctx')) closeCtx();
    if (ST.dd && !t.closest('.dd-wrap')) {
      ST.dd = null;
      render(true);
    }
    const el = t.closest('[data-act]');
    if (el && el.tagName !== 'INPUT') ACTS[el.dataset.act]?.(el, e);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.dataset.act) ACTS[el.dataset.act]?.(el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el instanceof HTMLElement && INPUTS[el.id]) INPUTS[el.id](el);
  });
  // 与正式应用一致：禁用浏览器默认右键，仅在行 / 演示区显示自定义菜单
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const t = e.target instanceof Element ? e.target : null;
    const row = t?.closest('.row');
    if (row && state.tab === 'launcher') {
      selectRow(Number(row.dataset.i));
      showCtx(e.clientX, e.clientY, ROW_MENU);
    } else if (t?.closest('[data-ctx]')) {
      showCtx(e.clientX, e.clientY, [
        { icon: 'scissors', label: '剪切', kbd: '⌘X' },
        { icon: 'copy', label: '拷贝', kbd: '⌘C' },
        { icon: 'clipboard', label: '粘贴', kbd: '⌘V' },
        '-',
        { icon: 'grid', label: '全选', kbd: '⌘A' },
      ]);
    } else closeCtx();
  });
  document.addEventListener('keydown', (e) => {
    if (ST.rec && state.tab === 'settings') return recordKey(e);
    if (e.key === 'Escape') {
      if (overlay.querySelector('.ctx, .scrim')) {
        closeCtx();
        closeDialog();
        return;
      }
      if (ST.dd) {
        ST.dd = null;
        return render(true);
      }
    }
    SCREENS[state.tab].key?.(e);
  });
  $('#pb-reset').addEventListener('click', () => {
    state = { ...DEFAULTS, tab: state.tab };
    applyState();
    renderControls();
    render(true);
    toast('已重置为默认设计');
  });

  /* ═════════ 启动 ═════════ */
  applyState();
  renderControls();
  render(false);
})();
