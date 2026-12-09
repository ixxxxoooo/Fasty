/* @author ixxxxoooo */
/* Fasty 原型：图标 / 托盘 / 插件中心 三个页面，以及插件宿主（事件分发、定时器、局部刷新） */
(function () {
  'use strict';
  const FP = window.FP;
  const U = FP.UI;
  const ic = (n) => FP.core.ic(n);
  const esc = (s) => FP.core.esc(s);
  const $ = (s, r = document) => r.querySelector(s);
  FP.acts = FP.acts || {};
  FP.inputs = FP.inputs || {};

  /* ═════════ 局部刷新（轻量 DOM patch：保留焦点、滚动与过渡动画） ═════════ */
  function sameKind(a, b) {
    return a.nodeType === b.nodeType && a.nodeName === b.nodeName;
  }
  function patchNode(a, b) {
    if (a.nodeType !== 1) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    for (const at of [...a.attributes]) if (!b.hasAttribute(at.name) && at.name !== 'style') a.removeAttribute(at.name);
    if (!b.hasAttribute('style') && a.hasAttribute('style')) a.removeAttribute('style');
    for (const at of b.attributes) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    const tag = a.tagName;
    if (tag === 'INPUT' && (a.type === 'checkbox' || a.type === 'radio')) {
      a.checked = b.hasAttribute('checked');
      return;
    }
    if (tag === 'INPUT') {
      if (a !== document.activeElement && a.value !== (b.getAttribute('value') || ''))
        a.value = b.getAttribute('value') || '';
      return;
    }
    if (tag === 'TEXTAREA') {
      if (a !== document.activeElement && a.value !== b.value) a.value = b.value;
      return;
    }
    patchChildren(a, b);
  }
  function patchChildren(a, b) {
    const ac = [...a.childNodes];
    const bc = [...b.childNodes];
    bc.forEach((n, i) => {
      if (!ac[i]) a.appendChild(n.cloneNode(true));
      else if (sameKind(ac[i], n)) patchNode(ac[i], n);
      else a.replaceChild(n.cloneNode(true), ac[i]);
    });
    for (let i = ac.length - 1; i >= bc.length; i--) a.removeChild(ac[i]);
  }
  FP.patchInner = function (el, html) {
    const t = document.createElement('div');
    t.innerHTML = html;
    patchChildren(el, t);
  };

  /* ═════════ 插件宿主（多实例：内嵌窗口与独立弹窗可同时存在不同插件） ═════════ */
  FP.PS = {};
  FP.PC = { cat: 'all', q: '', open: null };
  const H = (FP.host = { inst: {} });
  const inst = (id) => (H.inst[id] = H.inst[id] || { timers: [], offs: [], running: false, api: null });
  const idOf = (el) => el?.closest?.('[data-plid]')?.dataset.plid || null;
  /* 弹窗里的小组件插件可提供更紧凑的 pop() 视图 */
  const bodyHtml = (id, el) => (el?.dataset.pop && U[id].pop ? U[id].pop(FP.PS[id]) : U[id].html(FP.PS[id]));
  const redraw = (id) =>
    document.querySelectorAll(`[data-plid="${id}"]`).forEach((el) => FP.patchInner(el, bodyHtml(id, el)));
  function syncEvery(id) {
    const u = U[id];
    if (!u?.every) return;
    inst(id).timers.push(
      setInterval(() => {
        u.every[1](FP.PS[id]);
        redraw(id);
      }, u.every[0]),
    );
  }
  function makeApi(id) {
    const I = inst(id);
    return {
      redraw: () => redraw(id),
      toast: (m) => FP.core.toast(m),
      copy(t) {
        FP.core.copyText(String(t));
        FP.core.toast('已复制到剪贴板');
      },
      every(ms, fn) {
        I.timers.push(setInterval(fn, ms));
      },
      clearEvery() {
        I.timers.forEach(clearInterval);
        I.timers = [];
        syncEvery(id);
      },
      later(ms, fn) {
        const t = setTimeout(fn, ms);
        I.offs.push(() => clearTimeout(t));
      },
      on(target, type, fn) {
        target.addEventListener(type, fn);
        I.offs.push(() => target.removeEventListener(type, fn));
      },
    };
  }
  H.start = function (id) {
    const I = inst(id);
    if (!id || I.running || !U[id]) return;
    I.running = true;
    I.api = makeApi(id);
    U[id].mount?.(FP.PS[id], I.api);
    syncEvery(id);
  };
  H.stop = function (id) {
    const I = H.inst[id];
    if (!I) return;
    I.timers.forEach(clearInterval);
    I.timers = [];
    I.offs.forEach((f) => f());
    I.offs = [];
    I.running = false;
  };
  /* 只停掉内嵌显示的那个插件；已弹出的独立窗口不受影响 */
  H.stopEmbedded = function () {
    const id = FP.PC.open;
    if (id && !(FP.pop && FP.pop.has(id))) H.stop(id);
  };
  H.act = function (el, ev) {
    const id = idOf(el);
    const u = U[id];
    const fn = u?.acts?.[el.dataset.pa];
    if (!fn) return;
    const r = fn(el, FP.PS[id], inst(id).api || makeApi(id), ev);
    if (!u.noRedraw && r !== 'skip') redraw(id);
  };
  H.input = function (el) {
    const id = idOf(el);
    const fn = U[id]?.ins?.[el.dataset.pi];
    if (!fn) return;
    if (fn(el, FP.PS[id], inst(id).api || makeApi(id)) !== 'skip') redraw(id);
  };
  H.key = function (e) {
    const id = idOf(e.target);
    const k = e.target?.dataset?.pi;
    const u = U[id];
    if (!u || !k || !u.keys?.[k]) return;
    if (u.keys[k](e, FP.PS[id], inst(id).api || makeApi(id))) {
      e.preventDefault();
      redraw(id);
    }
  };
  FP.openPlugin = function (id) {
    if (!U[id]) return FP.core.toast('该插件暂无原型');
    FP.PS[id] = FP.PS[id] || U[id].init?.() || {};
    if (FP.pop?.has(id)) return FP.pop.focus(id); // 单例：已有独立窗口则直接聚焦
    if (FP.pop?.preferPopup(id)) return FP.pop.open(id);
    FP.PC.open = id;
    FP.core.setTab('plugins');
  };

  /* ═════════ 页面：插件中心 / 插件窗口 ═════════ */
  function pluginsHtml() {
    const C = FP.PC;
    if (C.open) {
      const p = FP.byId[C.open];
      const S = FP.PS[C.open];
      return `<section class="win plwin"><div class="ph"><button type="button" class="ibtn" data-act="pc-back" data-tip="返回插件中心">${ic('back')}</button>${FP.pi(C.open, 26)}<h1>${p.name}</h1><span class="ph-desc">${p.desc}</span><span class="grow"></span><button type="button" class="ibtn" data-act="pop-detach" data-v="${C.open}" data-tip="分离为独立窗口 ⌘D">${ic('external')}</button><button type="button" class="ibtn" data-act="pop-menu" data-v="${C.open}" data-tip="更多操作">${ic('more')}</button></div><div class="pbody pl-body" id="pl-body" data-plid="${C.open}">${U[C.open].html(S)}</div></section>`;
    }
    const q = C.q.toLowerCase();
    const list = FP.PLUGINS.filter(
      (p) =>
        (C.cat === 'all' || (C.cat === 'pop' ? FP.pop.isAuto(p.id) : p.cat === C.cat)) &&
        (!q || (p.name + p.desc + p.id).toLowerCase().includes(q)),
    );
    const cats = [['all', '全部'], ['pop', '独立窗口'], ...Object.entries(FP.CATS).map(([k, v]) => [k, v.name])];
    return `<section class="win plcenter"><div class="pc-head"><label class="sub-in big grow">${ic('search')}<input id="pc-q" data-in="pc-q" value="${esc(C.q)}" placeholder="搜索 ${FP.PLUGINS.length} 个插件…" autocomplete="off" /></label><span class="chip">${list.length} 个</span></div>
      <div class="pl-chips pc-cats">${cats.map(([v, l]) => `<button type="button" class="chip ${C.cat === v ? 'accent' : ''}" data-act="pc-cat" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="pc-grid pl-scroll">${list.map((p) => `<button type="button" class="pc-card" data-act="pc-open" data-v="${p.id}">${FP.pi(p.id, 44)}<b>${p.name}</b><small>${p.desc}</small>${FP.pop.isAuto(p.id) ? `<span class="pc-pop" data-tip="默认以独立窗口打开">${ic('external')}</span>` : ''}<span class="cat-dot" style="--h:${FP.CATS[p.cat].h}">${FP.CATS[p.cat].name}</span></button>`).join('') || `<div class="empty">${ic('search')}<span>没有匹配的插件</span></div>`}</div></section>`;
  }
  Object.assign(FP.acts, {
    'pc-open': (el) => FP.openPlugin(el.dataset.v),
    'pc-back': () => {
      H.stop(FP.PC.open);
      FP.PC.open = null;
      FP.core.render(false);
    },
    'pc-cat': (el) => {
      FP.PC.cat = el.dataset.v;
      FP.core.render(true);
    },
  });
  FP.inputs['pc-q'] = (el) => {
    FP.PC.q = el.value;
    FP.core.render(true);
  };

  /* ═════════ 页面：图标 ═════════ */
  FP.IC = { variant: 'bolt', mode: 'std', size: 48, cat: 'all', q: '' };
  function iconsHtml() {
    const I = FP.IC;
    const [, vname, vdesc] = FP.APP_ICONS.find((x) => x[0] === I.variant);
    const modes = [
      ['std', '标准'],
      ['dark', '深色'],
      ['flat', '纯色'],
    ];
    const q = I.q.toLowerCase();
    const list = FP.PLUGINS.filter(
      (p) => (I.cat === 'all' || p.cat === I.cat) && (!q || (p.name + p.id).toLowerCase().includes(q)),
    );
    const cats = [['all', '全部'], ['pop', '独立窗口'], ...Object.entries(FP.CATS).map(([k, v]) => [k, v.name])];
    const dockItems = [
      ['folder', 205],
      ['globe', 215],
      ['type', 44],
      ['settings', 255],
    ]
      .map(([g, h]) => `<span class="di"><span class="tile app" style="--h:${h};--s:54px">${ic(g)}</span></span>`)
      .join('');
    return `<div class="ipage">
      <div class="lcard hero-card"><div class="app-hero"><div class="app-big">${FP.appIcon(I.variant, 220, I.mode)}</div>
        <div class="app-meta"><h3>应用图标</h3><h2>${vname}</h2><p>${vdesc}</p><div class="pl-line">${seg(modes, I.mode, 'i-mode')}</div>
          <div class="cand">${FP.APP_ICONS.map(([v, n]) => `<button type="button" class="cand-item ${I.variant === v ? 'on' : ''}" data-act="i-variant" data-v="${v}">${FP.appIcon(v, 64, I.mode)}<b>${n}</b></button>`).join('')}</div></div></div>
        <div class="ladder">${[16, 24, 32, 48, 64, 96, 128].map((s) => `<span class="ld"><span>${FP.appIcon(I.variant, s, I.mode)}</span><small>${s}</small></span>`).join('')}</div></div>
      <div class="lcard"><h3>真实场景预览</h3><div class="ctx-row">
        <div class="mock dock-mock"><div class="dock">${dockItems}<span class="dsep"></span><button type="button" class="di fasty" data-act="i-bounce">${FP.appIcon(I.variant, 54, I.mode)}</button><span class="di"><span class="tile app trash" style="--h:215;--s:54px">${ic('trash')}</span></span></div><small>Dock · 点击图标试试弹跳</small></div>
        <div class="mock lp-mock"><div class="lp-cell">${FP.appIcon(I.variant, 72, I.mode)}<b>Fasty</b></div><small>启动台</small></div>
        <div class="mock note-mock"><div class="notif">${FP.appIcon(I.variant, 36, I.mode)}<div><b>Fasty</b><span>剪贴板已记录 12 条新内容</span></div><em>现在</em></div><small>通知</small></div></div></div>
      <div class="lcard"><h3>插件图标 · ${FP.PLUGINS.length} 个</h3><div class="pl-line wrap"><label class="sub-in grow">${ic('search')}<input id="i-q" data-in="i-q" value="${esc(I.q)}" placeholder="搜索图标" autocomplete="off" /></label><div class="seg">${[
        ['minimal', '极简扁平'],
        ['vivid', '现代鲜明'],
        ['native', '原生质感'],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" class="${document.documentElement.dataset.icons === v ? 'on' : ''}" data-act="set" data-k="icons" data-v="${v}">${l}</button>`,
        )
        .join('')}</div>${seg(
        [
          [32, '小'],
          [48, '中'],
          [64, '大'],
        ],
        I.size,
        'i-size',
      )}</div>
        <div class="pl-chips">${cats.map(([v, l]) => `<button type="button" class="chip ${I.cat === v ? 'accent' : ''}" data-act="i-cat" data-v="${v}">${l}</button>`).join('')}</div>
        <div class="ig-grid">${list.map((p) => `<button type="button" class="ig-item" data-act="i-copy" data-v="${p.id}">${FP.pi(p.id, I.size)}<b>${p.name}</b></button>`).join('')}</div></div>
      <div class="lcard"><h3>设计规范</h3><div class="spec"><svg class="keyline" viewBox="0 0 24 24" width="240" height="240"><defs><pattern id="gp" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="currentColor" stroke-width=".03" opacity=".5"/></pattern></defs><rect width="24" height="24" fill="url(#gp)"/><rect x="2" y="2" width="20" height="20" rx="2" fill="none" stroke="var(--accent)" stroke-width=".08" stroke-dasharray=".4 .3"/><circle cx="12" cy="12" r="10" fill="none" stroke="var(--accent)" stroke-width=".08" opacity=".6"/><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="var(--accent)" stroke-width=".08" opacity=".6"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${FP.GLYPHS['mermaid-editor']}</g></svg>
        <ul class="spec-list"><li><b>24 × 24 栅格</b>安全区 2px 内边距，字形主体落在 20 × 20 内</li><li><b>2px 描边</b>圆头圆角，转角半径 ≥ 1.5px，统一视觉重量</li><li><b>容器圆角 22.5%</b>与 macOS 图标网格一致，随设计方向可变为 30%</li><li><b>分类配色</b>按插件类别取色相，同类内 ±26° 微调以便区分</li><li><b>三套材质</b>原生：渐变 + 高光 · 极简：线框 · 鲜明：浅色底 + 深色字形</li></ul></div>
        <div class="pl-chips cat-legend">${Object.values(FP.CATS)
          .map(
            (c) =>
              `<span class="chip" style="--h:${c.h}"><i class="sw" style="background:hsl(${c.h} 80% 56%)"></i>${c.name}</span>`,
          )
          .join('')}</div></div></div>`;
  }
  const seg = (items, cur, act) =>
    `<div class="seg">${items.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
  Object.assign(FP.acts, {
    'i-variant': (el) => {
      FP.IC.variant = el.dataset.v;
      FP.core.render(true);
      FP.core.renderControls();
    },
    'i-mode': (el) => {
      FP.IC.mode = el.dataset.v;
      FP.core.render(true);
      FP.core.renderControls();
    },
    'i-size': (el) => {
      FP.IC.size = +el.dataset.v;
      FP.core.render(true);
    },
    'i-cat': (el) => {
      FP.IC.cat = el.dataset.v;
      FP.core.render(true);
    },
    'i-copy': (el) => {
      FP.core.copyText(el.dataset.v);
      FP.core.toast(`已复制图标标识：${el.dataset.v}`);
    },
    'i-bounce': (el) => {
      el.classList.remove('bounce');
      void el.offsetWidth;
      el.classList.add('bounce');
    },
  });
  FP.inputs['i-q'] = (el) => {
    FP.IC.q = el.value;
    FP.core.render(true);
  };

  /* ═════════ 页面：托盘 ═════════ */
  FP.TR = { style: 'classic', open: true, state: 'normal', paused: false, caff: false, q: '', sub: null };
  const WIFI =
    '<svg class="mb-ic" viewBox="0 0 18 14"><path d="M1.5 5a11 11 0 0 1 15 0M4 7.8a7.4 7.4 0 0 1 10 0M6.5 10.6a3.6 3.6 0 0 1 5 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="12.4" r="1.1" fill="currentColor"/></svg>';
  const BATT =
    '<svg class="mb-ic" viewBox="0 0 26 14"><rect x="1" y="2" width="20" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"/><rect x="2.8" y="3.8" width="13" height="6.4" rx="1.6" fill="currentColor"/><path d="M23 5.2v3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".6"/></svg>';
  const RECENT = ['json-formatter', 'todo-list', 'translator', 'color-compare'];

  function classicMenu() {
    const T = FP.TR;
    const dark = document.documentElement.dataset.theme === 'dark';
    const mi = (label, o = {}) =>
      `<div class="mi ${o.dis ? 'dis' : ''} ${o.sub ? 'has-sub' : ''}" ${o.dis ? '' : `data-act="t-item" data-v="${esc(o.v || label)}"`}><span class="mk">${o.check ? ic('check') : ''}</span><span class="ml">${o.pre || ''}${label}</span>${o.kbd ? `<span class="mkbd">${o.kbd}</span>` : ''}${o.sub ? `<span class="marr">${ic('chev')}</span><div class="submenu">${o.sub}</div>` : ''}</div>`;
    const sep = '<div class="msep"></div>';
    const recent = RECENT.map(
      (id) =>
        `<div class="mi" data-act="t-plugin" data-v="${id}"><span class="mk"></span><span class="ml">${FP.pi(id, 18)}${FP.byId[id].name}</span></div>`,
    ).join('');
    const shot = ['区域截图|⌘⇧2', '窗口截图|⌘⇧3', '全屏截图|⌘⇧4']
      .map((x) => {
        const [l, k] = x.split('|');
        return mi(l, { kbd: k });
      })
      .join('');
    return `<div class="tray-menu classic">${mi(T.paused ? '剪贴板记录已暂停' : '已就绪 · 剪贴板记录中', { dis: true })}${sep}${mi('打开 Fasty', { kbd: '⌥ Space', v: '打开 Fasty' })}${mi('搜索插件…', { kbd: '⌘ K' })}${sep}${mi('剪贴板历史', { kbd: '⌘ ⇧ V' })}${mi('截图', { sub: shot })}${mi('最近使用', { sub: recent })}${sep}
      <div class="mi" data-act="t-pause"><span class="mk">${T.paused ? ic('check') : ''}</span><span class="ml">暂停剪贴板记录</span></div><div class="mi" data-act="t-dark"><span class="mk">${dark ? ic('check') : ''}</span><span class="ml">深色模式</span></div>${sep}${mi('偏好设置…', { kbd: '⌘ ,' })}${mi('检查更新…')}${mi('关于 Fasty')}${sep}${mi('退出 Fasty', { kbd: '⌘ Q' })}</div>`;
  }
  function panelMenu() {
    const T = FP.TR;
    const dark = document.documentElement.dataset.theme === 'dark';
    const q = T.q.trim().toLowerCase();
    const hits = q ? FP.PLUGINS.filter((p) => (p.name + p.desc).toLowerCase().includes(q)).slice(0, 4) : [];
    const quick = [
      ['screenshot', '截图'],
      ['color-compare', '取色'],
      ['clipboard-history', '剪贴板'],
      ['todo-list', '待办'],
    ];
    const clips = [
      ['link', 'https://fasty.app/design', '刚刚'],
      ['type', '好的设计是尽可能少的设计。', '2 分钟前'],
      ['braces', 'const fast = () => launch();', '5 分钟前'],
    ];
    const row = (icon, title, desc, ctl) =>
      `<div class="tp-row"><span class="tp-ic">${ic(icon)}</span><div><b>${title}</b><small>${desc}</small></div>${ctl}</div>`;
    const tgl = (act, on) =>
      `<label class="toggle"><input type="checkbox" data-act="${act}" ${on ? 'checked' : ''} /><i></i></label>`;
    return `<div class="tray-menu panel"><div class="tp-head">${FP.appIcon(FP.IC.variant, 30, FP.IC.mode)}<div><b>Fasty</b><small>${T.paused ? '记录已暂停' : '运行中 · 42 个插件'}</small></div><span class="grow"></span><button type="button" class="ibtn" data-act="toast" data-v="打开偏好设置" data-tip="偏好设置">${ic('settings')}</button></div>
      <label class="sub-in big tp-search">${ic('search')}<input id="tq" data-in="tq" value="${esc(T.q)}" placeholder="搜索应用与插件…" autocomplete="off" /><span class="kbd">⌥ Space</span></label>
      ${
        hits.length
          ? `<div class="tp-hits">${hits.map((p) => `<button type="button" class="tp-hit" data-act="t-plugin" data-v="${p.id}">${FP.pi(p.id, 28)}<span><b>${p.name}</b><small>${p.desc}</small></span></button>`).join('')}</div>`
          : `<div class="tp-quick">${quick.map(([id, n]) => `<button type="button" data-act="t-plugin" data-v="${id}">${FP.pi(id, 40)}<small>${n}</small></button>`).join('')}</div>
      <div class="tp-sec">最近复制</div><div class="tp-clips">${clips.map(([i, t, a]) => `<button type="button" class="tp-clip" data-act="t-copy" data-v="${esc(t)}">${ic(i)}<span>${esc(t)}</span><em>${a}</em></button>`).join('')}</div>
      <div class="tp-sec">快捷开关</div><div class="tp-rows">${row('clipboard', '暂停剪贴板记录', '临时停止采集', tgl('t-pause', T.paused))}${row('moon', '深色模式', '系统外观', tgl('t-dark', dark))}${row('zap', '保持唤醒', '阻止显示器休眠', tgl('t-caff', T.caff))}</div>`
      }
      <div class="tp-foot"><button type="button" class="btn ghost" data-act="toast" data-v="检查更新…">${ic('rotate')}检查更新</button><span class="grow"></span><button type="button" class="btn ghost danger" data-act="toast" data-v="退出 Fasty">退出<span class="kbd">⌘Q</span></button></div></div>`;
  }
  function trayHtml() {
    const T = FP.TR;
    const v = FP.TRAY_V || (FP.TRAY_V = 'bolt');
    const states = [
      ['normal', '默认'],
      ['badge', '有提醒'],
      ['paused', '已暂停'],
      ['active', '菜单打开'],
    ];
    const strip = (cls) => states.map(([s]) => `<span class="ts ${cls}">${FP.trayIcon(v, s)}</span>`).join('');
    return `<div class="tray-page"><div class="desk"><div class="menubar"><span class="mb-apple">${ic('sparkles')}</span><b>Fasty</b><span class="mb-m">文件</span><span class="mb-m">编辑</span><span class="mb-m">显示</span><span class="mb-m">窗口</span><span class="mb-m">帮助</span><span class="grow"></span>${WIFI}${BATT}<button type="button" class="mb-tray ${T.open ? 'open' : ''}" data-act="t-toggle" data-tip="点击托盘图标">${FP.trayIcon(v, T.open ? 'active' : T.state)}</button><span class="mb-clock">周三 19:30</span></div>
        ${T.open ? (T.style === 'classic' ? classicMenu() : panelMenu()) : '<div class="desk-hint">点击右上角托盘图标展开菜单</div>'}</div>
      <div class="tray-ctl"><div class="lcard"><h3>托盘图标</h3><div class="tray-vars">${FP.TRAY_ICONS.map(([id, n, d]) => `<button type="button" class="tv ${v === id ? 'on' : ''}" data-act="t-variant" data-v="${id}"><span class="strip light">${FP.trayIcon(id, 'normal', 22)}</span><span class="strip dark">${FP.trayIcon(id, 'normal', 22)}</span><b>${n}</b><small>${d}</small></button>`).join('')}</div></div>
      <div class="lcard"><h3>状态矩阵 · 模板图（18pt，随菜单栏明暗反色）</h3><div class="matrix"><div class="mx-h"><span></span>${states.map(([, l]) => `<small>${l}</small>`).join('')}</div><div class="mx-r"><small>浅色菜单栏</small>${strip('light')}</div><div class="mx-r"><small>深色菜单栏</small>${strip('dark')}</div></div></div>
      <div class="lcard"><h3>菜单形态</h3><div class="pl-line wrap">${seg(
        [
          ['classic', '经典菜单'],
          ['panel', '信息面板'],
        ],
        T.style,
        't-style',
      )}${seg(
        [
          ['normal', '默认'],
          ['badge', '有提醒'],
          ['paused', '已暂停'],
        ],
        T.state,
        't-state',
      )}</div><p class="muted">经典菜单：与系统一致、零学习成本，适合高频动作。信息面板：可搜索、可预览，适合承载更多快捷入口。</p></div></div></div>`;
  }
  Object.assign(FP.acts, {
    't-toggle': () => {
      FP.TR.open = !FP.TR.open;
      FP.core.render(true);
    },
    't-variant': (el) => {
      FP.TRAY_V = el.dataset.v;
      FP.core.render(true);
    },
    't-style': (el) => {
      FP.TR.style = el.dataset.v;
      FP.TR.open = true;
      FP.core.render(true);
    },
    't-state': (el) => {
      FP.TR.state = el.dataset.v;
      FP.TR.paused = el.dataset.v === 'paused';
      FP.core.render(true);
    },
    't-pause': (el) => {
      FP.TR.paused = el.type === 'checkbox' ? el.checked : !FP.TR.paused;
      FP.TR.state = FP.TR.paused ? 'paused' : 'normal';
      FP.core.toast(FP.TR.paused ? '已暂停剪贴板记录' : '已恢复剪贴板记录');
      FP.core.render(true);
    },
    't-dark': () => {
      FP.core.setState('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    },
    't-caff': (el) => {
      FP.TR.caff = el.checked;
      FP.core.toast(el.checked ? '已开启保持唤醒' : '已关闭保持唤醒');
    },
    't-item': (el) => {
      FP.TR.open = false;
      FP.core.toast(el.dataset.v);
      FP.core.render(true);
    },
    't-plugin': (el) => FP.openPlugin(el.dataset.v),
    't-copy': (el) => {
      FP.core.copyText(el.dataset.v);
      FP.core.toast('已复制并回贴');
    },
  });
  FP.inputs.tq = (el) => {
    FP.TR.q = el.value;
    FP.core.render(true);
  };

  FP.screens = {
    plugins: { html: pluginsHtml, after: () => H.start(FP.PC.open), key: (e) => H.key(e) },
    icons: { html: iconsHtml },
    tray: { html: trayHtml },
  };
})();
