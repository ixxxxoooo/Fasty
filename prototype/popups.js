/* @author ixxxxoooo */
/* Fasty 原型：插件「弹窗模式」（分离为独立窗口）。
 * 与正式应用一致：内嵌窗口 ⌘D / 按钮分离；便签、桌宠、翻页时钟、自选股默认以独立悬浮窗打开；
 * 窗口外壳三种：default 标准标题栏 / compact 迷你标题栏 / none 无标题栏（自绘）；可置顶、可拖拽、可缩放、单例聚焦。 */
(function () {
  'use strict';
  const FP = window.FP;
  const U = FP.UI;
  const ic = (n) => FP.core.ic(n);
  const esc = (s) => FP.core.esc(s);
  const root = document.getElementById('pop-root');

  /* ═════════ 各插件的分离窗口配置（取自正式应用各插件的 plugin.json → detach） ═════════ */
  const DEF = { w: 640, h: 460, mw: 260, mh: 160, chrome: 'default', top: false, auto: false, resize: true };
  const DET = {
    'sticky-notes': { w: 360, h: 400, mw: 260, mh: 240, chrome: 'none', top: true, auto: true },
    'desktop-pet': {
      w: 180,
      h: 220,
      mw: 120,
      mh: 140,
      chrome: 'none',
      top: true,
      auto: true,
      shape: true,
      resize: false,
    },
    'flip-clock': { w: 560, h: 190, mw: 260, mh: 120, chrome: 'none', top: true, auto: true },
    'stock-ticker': { w: 300, h: 250, mw: 220, mh: 120, chrome: 'compact', top: true, auto: true },
    'mermaid-editor': { w: 860, h: 560, mw: 640, mh: 420 },
  };
  const cfgOf = (id) => ({ ...DEF, ...(DET[id] || {}) });

  const WINS = {}; // id → { id, el, cfg, top }
  const PREF = { auto: {}, kill: {} }; // 用户在 ⋯ 菜单里改过的运行时设置
  let zc = 10;
  let activeId = null;

  const has = (id) => !!WINS[id];
  const isAuto = (id) => (id in PREF.auto ? PREF.auto[id] : !!DET[id]?.auto);
  const preferPopup = (id) => isAuto(id) || !!FP.core.flag('autoDetachAll');
  const overlayOpen = () => !!document.querySelector('#overlay-root .ctx, #overlay-root .scrim');
  const bodyOf = (id) => (U[id].pop ? U[id].pop(FP.PS[id]) : U[id].html(FP.PS[id]));

  /* ═════════ 窗口外壳 ═════════ */
  function ctlBtns(id, cfg) {
    const sz = cfg.chrome === 'compact' ? 'sm' : '';
    return `<button type="button" class="ibtn pop-btn pin ${sz}" data-act="pop-pin" data-v="${id}" data-tip="置顶窗口">${ic('pin')}</button><button type="button" class="ibtn pop-btn ${sz}" data-act="pop-menu" data-v="${id}" data-tip="更多操作">${ic('more')}</button><button type="button" class="ibtn pop-btn close ${sz}" data-act="pop-close" data-v="${id}" data-tip="关闭 ⌘W">${ic('x')}</button>`;
  }
  function shellHtml(id, cfg) {
    const p = FP.byId[id];
    const head =
      cfg.chrome === 'none'
        ? `<div class="pop-ctl">${ctlBtns(id, cfg)}</div>`
        : `<header class="pop-head" data-drag>${FP.pi(id, cfg.chrome === 'compact' ? 16 : 22)}<b>${esc(p.name)}</b><span class="grow"></span>${ctlBtns(id, cfg)}</header>`;
    return `${head}<div class="pop-body pl-body" data-plid="${id}" data-pop="1">${bodyOf(id)}</div>${cfg.resize ? '<i class="pop-rs" data-rs></i>' : ''}`;
  }
  function bringFront(w) {
    const el = w.el;
    el.style.zIndex = String((w.top ? 1000 : 0) + ++zc);
  }
  function setActive(id) {
    activeId = id;
    Object.values(WINS).forEach((w) => w.el.classList.toggle('active', w.id === id));
  }
  function setPin(w, on) {
    w.top = on;
    w.el.classList.toggle('is-top', on);
    bringFront(w);
  }

  /* ═════════ 打开 / 聚焦 / 关闭 ═════════ */
  /* 初始位置：悬浮小组件从右上角起按列排布，逐格寻找不与已有窗口重叠的位置；普通窗口居中并错开 */
  function place(cfg, n) {
    const w = Math.min(cfg.w, innerWidth - 24);
    const h = Math.min(cfg.h, innerHeight - 150);
    if (!cfg.auto) return { w, h, x: Math.max(8, (innerWidth - w) / 2 + (n % 5) * 26 - 40), y: 120 + (n % 5) * 26 };
    const taken = Object.values(WINS)
      .filter((o) => o.cfg.auto)
      .map((o) => ({ x: o.el.offsetLeft, y: o.el.offsetTop, w: o.el.offsetWidth, h: o.el.offsetHeight }));
    const free = (x, y) =>
      taken.every((t) => x + w + 12 <= t.x || t.x + t.w + 12 <= x || y + h + 12 <= t.y || t.y + t.h + 12 <= y);
    for (let col = 0; col < 4; col++) {
      const x = Math.max(8, innerWidth - w - 28 - col * 340);
      for (let y = 126; y + h <= innerHeight - 50; y += 12) if (free(x, y)) return { w, h, x, y };
    }
    return { w, h, x: Math.max(8, innerWidth - w - 28 - n * 24), y: 126 + n * 28 };
  }
  function open(id) {
    if (has(id)) return focus(id);
    if (!U[id]) return FP.core.toast('该插件暂无原型');
    FP.PS[id] = FP.PS[id] || U[id].init?.() || {};
    const cfg = cfgOf(id);
    const g = place(cfg, Object.keys(WINS).length);
    const el = document.createElement('section');
    el.className = `pop-win ${cfg.chrome}${cfg.shape ? ' shape' : ''}`;
    el.dataset.pid = id;
    el.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px`;
    el.innerHTML = shellHtml(id, cfg);
    root.appendChild(el);
    const w = { id, el, cfg, top: false };
    WINS[id] = w;
    setPin(w, cfg.top);
    setActive(id);
    FP.host.start(id);
  }
  function focus(id) {
    const w = WINS[id];
    if (!w) return;
    bringFront(w);
    setActive(id);
    w.el.classList.remove('nudge');
    void w.el.offsetWidth; // 重启一次轻微的「已存在」提示动画
    w.el.classList.add('nudge');
    FP.core.toast(`「${FP.byId[id].name}」已在独立窗口中打开`);
  }
  function close(id) {
    const w = WINS[id];
    if (!w) return;
    delete WINS[id];
    FP.host.stop(id);
    w.el.classList.add('out');
    setTimeout(() => w.el.remove(), 220);
    if (activeId === id) activeId = null;
  }
  /* 内嵌 → 独立窗口（⌘D）：回到启动器，插件在独立窗口里继续运行，状态保留 */
  function detach(id) {
    if (!id || has(id)) return;
    FP.host.stop(id);
    FP.PC.open = null;
    FP.core.setTab('launcher');
    open(id);
  }
  /* 独立窗口 → 嵌回启动器窗口 */
  function embed(id) {
    close(id);
    FP.PC.open = id;
    FP.core.setTab('plugins');
  }

  /* ═════════ ⋯ 菜单（内嵌 / 独立窗口两套） ═════════ */
  function menuItems(id, popped) {
    const name = FP.byId[id].name;
    const common = [
      { icon: 'info', label: '关于插件', run: () => FP.core.toast(`${name} · 内置插件 · v1.0.0`) },
      '-',
      {
        label: '自动分离为独立窗口',
        check: isAuto(id),
        run: () => {
          PREF.auto[id] = !isAuto(id);
          FP.core.toast(PREF.auto[id] ? '下次打开将直接使用独立窗口' : '下次打开将内嵌在启动器中');
          FP.core.render(true);
        },
      },
      {
        label: '退出时结束后台运行',
        check: !!PREF.kill[id],
        run: () => {
          PREF.kill[id] = !PREF.kill[id];
        },
      },
    ];
    if (popped)
      return [
        { label: '窗口置顶', check: WINS[id].top, run: () => setPin(WINS[id], !WINS[id].top) },
        { icon: 'back', label: '嵌回启动器窗口', run: () => embed(id) },
        '-',
        ...common,
        '-',
        { icon: 'x', label: '关闭窗口', kbd: '⌘W', run: () => close(id) },
      ];
    return [
      { icon: 'external', label: '分离为独立窗口', kbd: '⌘D', run: () => detach(id) },
      ...common,
      '-',
      {
        icon: 'back',
        label: '退出到后台',
        run: () => {
          FP.host.stop(id);
          FP.PC.open = null;
          FP.core.render(false);
        },
      },
      {
        icon: 'x',
        label: '停止运行',
        danger: true,
        run: () => {
          FP.host.stop(id);
          delete FP.PS[id];
          FP.PC.open = null;
          FP.core.render(false);
          FP.core.toast(`已停止「${name}」`);
        },
      },
    ];
  }

  Object.assign(FP.acts, {
    'pop-detach': (el) => detach(el.dataset.v),
    'pop-close': (el) => close(el.dataset.v),
    'pop-pin': (el) => {
      const w = WINS[el.dataset.v];
      if (w) setPin(w, !w.top);
    },
    'pop-menu': (el, e) => {
      const id = el.dataset.v;
      const r = el.getBoundingClientRect();
      e.stopPropagation();
      FP.core.showCtx(r.right - 200, r.bottom + 6, menuItems(id, has(id)));
    },
  });

  /* ═════════ 拖拽 / 缩放 ═════════ */
  const INTERACTIVE = 'input,textarea,select,button,label,a,[contenteditable],.seg,.toggle,.pop-rs';
  const DRAG_THRESHOLD = 4;
  let drag = null;

  function onMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < (drag.soft ? DRAG_THRESHOLD : 1)) return;
    drag.moved = true;
    const el = drag.w.el;
    if (drag.mode === 'rs') {
      el.style.width = `${Math.max(drag.w.cfg.mw, drag.ow + dx)}px`;
      el.style.height = `${Math.max(drag.w.cfg.mh, drag.oh + dy)}px`;
    } else {
      el.style.left = `${Math.min(innerWidth - 80, Math.max(80 - el.offsetWidth, drag.ox + dx))}px`;
      el.style.top = `${Math.min(innerHeight - 40, Math.max(0, drag.oy + dy))}px`;
    }
  }
  function endDrag() {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag.w.el.classList.remove('dragging');
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', endDrag);
    document.removeEventListener('pointercancel', endDrag);
    drag = null;
    if (wasMoved) {
      // 拖动结束会补发一次 click，吞掉它，避免误触窗口里的按钮（如点击桌宠）
      const swallow = (ev) => ev.stopPropagation();
      document.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallow, true), 0);
    }
  }
  root.addEventListener('pointerdown', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const winEl = t?.closest('.pop-win');
    if (!winEl) return;
    const w = WINS[winEl.dataset.pid];
    if (!w) return;
    bringFront(w);
    setActive(w.id);
    const rs = t.closest('[data-rs]');
    const onHead = t.closest('[data-drag]') && !t.closest('button');
    const frameless = w.cfg.chrome === 'none' && (!t.closest(INTERACTIVE) || t.closest('.pet'));
    const mode = rs ? 'rs' : onHead || frameless ? 'move' : null;
    if (!mode) return;
    if (e.button !== 0) return;
    drag = {
      w,
      mode,
      sx: e.clientX,
      sy: e.clientY,
      ox: winEl.offsetLeft,
      oy: winEl.offsetTop,
      ow: winEl.offsetWidth,
      oh: winEl.offsetHeight,
      moved: false,
      soft: mode === 'move' && !onHead,
    };
    winEl.classList.add('dragging');
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);
  });
  // 点在独立窗口之外：取消「当前活动窗口」，内嵌插件才响应 Esc
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Element && e.target.closest('.pop-win'))) setActive(null);
    },
    true,
  );
  document.addEventListener('focusin', (e) => {
    const w = e.target instanceof Element ? e.target.closest('.pop-win') : null;
    if (w) setActive(w.dataset.pid);
  });

  /* ═════════ 键盘：Esc / ⌘W 关闭独立窗口；⌘D 分离；内嵌 Esc 返回 ═════════ */
  document.addEventListener('keydown', (e) => {
    if (overlayOpen()) return;
    const mod = e.metaKey || e.ctrlKey;
    if (activeId && (e.key === 'Escape' || (mod && e.key.toLowerCase() === 'w'))) {
      e.preventDefault();
      return close(activeId);
    }
    if (!FP.core.tab || FP.core.tab() !== 'plugins' || !FP.PC.open) return;
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      detach(FP.PC.open);
    } else if (e.key === 'Escape' && !activeId) FP.acts['pc-back']();
  });

  FP.pop = { has, open, close, focus, detach, embed, isAuto, preferPopup, cfgOf };
})();
