/* @author ixxxxoooo */
/* Fasty 原型：42 个插件各自的界面。能真算的都做成真功能；其余用高保真交互模拟 */
(function () {
  'use strict';
  const FP = window.FP;
  const U = (FP.UI = {});
  const ic = (n) => FP.core.ic(n);
  const esc = (s) => FP.core.esc(s);

  /* ═════════ 通用 HTML 片段 ═════════ */
  const seg = (items, cur, act) =>
    `<div class="seg">${items.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-pa="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const btn = (label, act, cls = '', v = '') =>
    `<button type="button" class="btn ${cls}" data-pa="${act}" data-v="${v}">${label}</button>`;
  const ibtn = (icon, act, v = '', tip = '', cls = '') =>
    `<button type="button" class="ibtn ${cls}" data-pa="${act}" data-v="${v}" ${tip ? `data-tip="${tip}"` : ''}>${ic(icon)}</button>`;
  const ta = (id, val, ph = '', cls = '') =>
    `<textarea id="${id}" class="pl-ta ${cls}" data-pi="${id}" spellcheck="false" placeholder="${ph}">${esc(val)}</textarea>`;
  const inp = (id, val, ph = '', cls = '') =>
    `<input id="${id}" class="inp ${cls}" data-pi="${id}" value="${esc(val)}" placeholder="${ph}" autocomplete="off" spellcheck="false" />`;
  const tg = (act, on, v = '') =>
    `<label class="toggle"><input type="checkbox" data-pa="${act}" data-v="${v}" ${on ? 'checked' : ''} /><i></i></label>`;
  const label = (t) => `<div class="pane-label">${t}</div>`;
  const stat = (k, v, s = '', cls = '') =>
    `<div class="pl-stat ${cls}"><small>${k}</small><b>${v}</b>${s ? `<em>${s}</em>` : ''}</div>`;
  const empty = (icon, text) => `<div class="empty">${ic(icon)}<span>${text}</span></div>`;
  const pill = (ok, t) => `<span class="pill-state${ok ? '' : ' bad'}">${ic(ok ? 'check' : 'x')}${t}</span>`;
  const copyBtn = (act = 'copy', v = '') => btn(`${ic('copy')}复制`, act, '', v);
  const split = (l, r) => `<div class="panes">${l}${r}</div>`;
  const pane = (lab, body) => `<div class="pane">${label(lab)}${body}</div>`;
  const spark = (vals, w = 90, h = 26) => {
    const mx = Math.max(...vals);
    const mn = Math.min(...vals);
    const pts = vals
      .map(
        (v, i) =>
          `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - mn) / (mx - mn || 1)) * (h - 4)).toFixed(1)}`,
      )
      .join(' ');
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  };
  const ring = (pct, big, small, hue) =>
    `<div class="ring" style="--p:${pct};--rh:${hue}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" pathLength="100" stroke-dasharray="${pct} 100"/></svg><div><b>${big}</b><small>${small}</small></div></div>`;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const fmt = (n, d = 0) => Number(n).toFixed(d);
  const walk = (arr, a, b) => [...arr.slice(1), Math.max(a, Math.min(b, arr[arr.length - 1] + rnd(-8, 8)))];
  const bytesTxt = (s) => new TextEncoder().encode(s);
  const b64enc = (s) => btoa(String.fromCharCode(...bytesTxt(s)));
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0)));

  /* ═════════ 开发工具 ═════════ */
  function colorJson(raw) {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    let out = '';
    let last = 0;
    for (const m of raw.matchAll(re)) {
      out += esc(raw.slice(last, m.index));
      const cls = m[1] ? (m[2] ? 'j-k' : 'j-s') : m[3] ? 'j-b' : 'j-n';
      out += `<span class="${cls}">${esc(m[1] || m[0])}</span>${m[2] ? esc(m[2]) : ''}`;
      last = m.index + m[0].length;
    }
    return out + esc(raw.slice(last));
  }
  U['json-formatter'] = {
    init: () => ({
      text: '{"name":"Fasty","version":"0.9.0","features":["launcher","plugins","clipboard"],"settings":{"theme":"auto","blur":true,"opacity":0.85},"tags":null}',
      indent: 2,
      min: false,
    }),
    html(S) {
      let out;
      let ok = true;
      try {
        const v = JSON.parse(S.text);
        out = colorJson(S.min ? JSON.stringify(v) : JSON.stringify(v, null, S.indent));
      } catch (e) {
        ok = false;
        out = `<span class="err">${esc(e.message)}</span>`;
      }
      return `<div class="toolbar">${seg(
        [
          [2, '2 空格'],
          [4, '4 空格'],
        ],
        S.indent,
        'indent',
      )}${btn('格式化', 'pretty', S.min ? '' : 'primary')}${btn('压缩', 'min', S.min ? 'primary' : '')}${copyBtn()}${btn('清空', 'clear', 'ghost')}<span class="grow"></span>${pill(ok, ok ? '有效 JSON' : '无效')}</div>
        ${split(pane('输入', ta('in', S.text, '粘贴 JSON…')), pane('输出', `<pre class="pl-out">${out}</pre>`))}`;
    },
    acts: {
      indent: (e, S) => {
        S.indent = +e.dataset.v;
        S.min = false;
      },
      pretty: (e, S) => {
        S.min = false;
      },
      min: (e, S) => {
        S.min = true;
      },
      clear: (e, S) => {
        S.text = '';
      },
      copy: (e, S, api) => {
        try {
          api.copy(S.min ? JSON.stringify(JSON.parse(S.text)) : JSON.stringify(JSON.parse(S.text), null, S.indent));
        } catch (err) {
          api.toast('内容无效，无法复制');
        }
      },
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  const SQL_KW = [
    'select',
    'from',
    'where',
    'group by',
    'order by',
    'having',
    'limit',
    'left join',
    'right join',
    'inner join',
    'join',
    'on',
    'and',
    'or',
    'union all',
    'union',
    'insert into',
    'values',
    'update',
    'set',
    'delete from',
    'as',
    'in',
    'not',
    'null',
    'is',
    'like',
    'between',
    'case',
    'when',
    'then',
    'else',
    'end',
    'distinct',
    'desc',
    'asc',
    'count',
    'sum',
    'avg',
    'max',
    'min',
  ];
  const SQL_RE = new RegExp(`\\b(${SQL_KW.sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
  function formatSql(s, indent) {
    let t = s
      .replace(/\s+/g, ' ')
      .trim()
      .replace(SQL_RE, (m) => m.toUpperCase());
    t = t
      .replace(
        /\b(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|LEFT JOIN|RIGHT JOIN|INNER JOIN|JOIN|UNION ALL|UNION|VALUES|SET)\b/g,
        '\n$1',
      )
      .replace(/\b(AND|OR)\b/g, `\n${' '.repeat(indent)}$1`);
    return t.replace(/^SELECT (.*?)(?=\nFROM|$)/s, (m, cols) => {
      const parts = [];
      let depth = 0;
      let cur = '';
      for (const ch of cols) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && !depth) {
          parts.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      parts.push(cur.trim());
      return `SELECT\n${parts.map((p) => ' '.repeat(indent) + p).join(',\n')}`;
    });
  }
  U['sql-formatter'] = {
    init: () => ({
      text: "select u.id,u.name,count(o.id) as orders,sum(o.amount) total from users u left join orders o on o.user_id=u.id where u.status='active' and o.created_at>'2026-01-01' group by u.id,u.name order by total desc limit 20",
      indent: 2,
      dialect: 'MySQL',
      min: false,
    }),
    html(S) {
      const out = S.min ? S.text.replace(/\s+/g, ' ').trim() : formatSql(S.text, S.indent);
      const hl = esc(out)
        .replace(SQL_RE, '<span class="j-k">$1</span>')
        .replace(/(&#39;[^&]*?&#39;)/g, '<span class="j-s">$1</span>')
        .replace(/\b(\d+)\b/g, '<span class="j-n">$1</span>');
      return `<div class="toolbar">${seg(
        [
          ['MySQL', 'MySQL'],
          ['TiDB', 'TiDB'],
          ['StarRocks', 'StarRocks'],
        ],
        S.dialect,
        'dialect',
      )}${seg(
        [
          [2, '2'],
          [4, '4'],
        ],
        S.indent,
        'indent',
      )}${btn('格式化', 'fmt', S.min ? '' : 'primary')}${btn('压缩', 'min', S.min ? 'primary' : '')}${copyBtn()}</div>
        ${split(pane('输入', ta('in', S.text, '粘贴 SQL…')), pane(`输出 · ${S.dialect}`, `<pre class="pl-out">${hl}</pre>`))}`;
    },
    acts: {
      dialect: (e, S) => {
        S.dialect = e.dataset.v;
      },
      indent: (e, S) => {
        S.indent = +e.dataset.v;
        S.min = false;
      },
      fmt: (e, S) => {
        S.min = false;
      },
      min: (e, S) => {
        S.min = true;
      },
      copy: (e, S, api) => api.copy(S.min ? S.text : formatSql(S.text, S.indent)),
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  function codec(name, enc, dec, sample) {
    return {
      init: () => ({ mode: 'enc', text: sample }),
      html(S) {
        let out = '';
        let ok = true;
        try {
          out = S.mode === 'enc' ? enc(S.text) : dec(S.text);
        } catch (e) {
          ok = false;
          out = `解码失败：输入不是有效的${name}`;
        }
        return `<div class="toolbar">${seg(
          [
            ['enc', '编码'],
            ['dec', '解码'],
          ],
          S.mode,
          'mode',
        )}${btn(`${ic('updown')}交换`, 'swap')}${copyBtn()}${btn('清空', 'clear', 'ghost')}<span class="grow"></span>${S.text ? pill(ok, ok ? '处理成功' : '格式错误') : ''}</div>
          ${split(pane('输入', ta('in', S.text, '输入文本…')), pane('输出', `<pre class="pl-out ${ok ? '' : 'err'}">${esc(out)}</pre>`))}
          <div class="pl-foot"><span>输入 ${S.text.length} 字符</span><span>输出 ${ok ? out.length : 0} 字符</span></div>`;
      },
      acts: {
        mode: (e, S) => {
          S.mode = e.dataset.v;
        },
        swap: (e, S) => {
          try {
            S.text = S.mode === 'enc' ? enc(S.text) : dec(S.text);
            S.mode = S.mode === 'enc' ? 'dec' : 'enc';
          } catch (err) {
            /* 保持不变 */
          }
        },
        clear: (e, S) => {
          S.text = '';
        },
        copy: (e, S, api) => {
          try {
            api.copy(S.mode === 'enc' ? enc(S.text) : dec(S.text));
          } catch (err) {
            api.toast('当前输出无效');
          }
        },
      },
      ins: {
        in: (e, S) => {
          S.text = e.value;
        },
      },
    };
  }
  U['base64-codec'] = codec('Base64', b64enc, b64dec, 'Fasty 启动器 ⚡ 你好，世界！');
  U['url-codec'] = Object.assign(
    codec('URL 编码', encodeURIComponent, decodeURIComponent, 'https://fasty.app/search?q=你好 世界&lang=zh-CN'),
    {},
  );

  function md5(s) {
    const K = [];
    const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const bytes = [...bytesTxt(s)];
    const len = bytes.length;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const bits = len * 8;
    for (let i = 0; i < 8; i++) bytes.push(i < 4 ? (bits >>> (8 * i)) & 255 : 0);
    let a0 = 0x67452301;
    let b0 = 0xefcdab89 | 0;
    let c0 = 0x98badcfe | 0;
    let d0 = 0x10325476;
    for (let o = 0; o < bytes.length; o += 64) {
      const M = [];
      for (let i = 0; i < 16; i++)
        M[i] =
          bytes[o + i * 4] | (bytes[o + i * 4 + 1] << 8) | (bytes[o + i * 4 + 2] << 16) | (bytes[o + i * 4 + 3] << 24);
      let A = a0;
      let B = b0;
      let C = c0;
      let D = d0;
      for (let i = 0; i < 64; i++) {
        let F;
        let g;
        if (i < 16) {
          F = (B & C) | (~B & D);
          g = i;
        } else if (i < 32) {
          F = (D & B) | (~D & C);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          F = B ^ C ^ D;
          g = (3 * i + 5) % 16;
        } else {
          F = C ^ (B | ~D);
          g = (7 * i) % 16;
        }
        F = (F + A + K[i] + M[g]) | 0;
        A = D;
        D = C;
        C = B;
        const sh = S[(i >> 4) * 4 + (i % 4)];
        B = (B + ((F << sh) | (F >>> (32 - sh)))) | 0;
      }
      a0 = (a0 + A) | 0;
      b0 = (b0 + B) | 0;
      c0 = (c0 + C) | 0;
      d0 = (d0 + D) | 0;
    }
    return [a0, b0, c0, d0]
      .map((v) => [0, 8, 16, 24].map((sh) => ((v >>> sh) & 255).toString(16).padStart(2, '0')).join(''))
      .join('');
  }
  FP.md5 = md5;
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  U['hash-calculator'] = {
    init: () => ({ text: 'Fasty', upper: false, out: {} }),
    async compute(S, api) {
      const o = { MD5: md5(S.text) };
      for (const [k, a] of [
        ['SHA-1', 'SHA-1'],
        ['SHA-256', 'SHA-256'],
        ['SHA-512', 'SHA-512'],
      ])
        o[k] = hex(await crypto.subtle.digest(a, bytesTxt(S.text)));
      S.out = o;
      api.redraw();
    },
    mount(S, api) {
      U['hash-calculator'].compute(S, api);
    },
    html(S) {
      return `<div class="pl-pad"><div class="pl-field"><span>输入文本</span>${ta('in', S.text, '输入要计算的文本…', 'short')}</div>
        <div class="pl-sub"><label class="pl-opt">${tg('upper', S.upper)}<span>大写输出</span></label></div>
        <div class="pl-list">${
          Object.entries(S.out)
            .map(
              ([k, v]) =>
                `<div class="pl-item"><span class="chip accent">${k}</span><code class="grow">${esc(S.upper ? v.toUpperCase() : v)}</code>${ibtn('copy', 'copy', k, '复制')}</div>`,
            )
            .join('') || empty('hash-calculator', '计算中…')
        }</div></div>`;
    },
    acts: {
      upper: (e, S) => {
        S.upper = e.checked;
      },
      copy: (e, S, api) => api.copy(S.upper ? S.out[e.dataset.v].toUpperCase() : S.out[e.dataset.v]),
    },
    ins: {
      in: (e, S, api) => {
        S.text = e.value;
        U['hash-calculator'].compute(S, api);
        return 'skip';
      },
    },
  };

  U['uuid-generator'] = {
    init: () => ({ n: 5, upper: false, plain: false, list: [] }),
    gen(S) {
      S.list = Array.from({ length: S.n }, () => crypto.randomUUID());
    },
    mount(S) {
      if (!S.list.length) U['uuid-generator'].gen(S);
    },
    html(S) {
      const f = (u) => {
        let r = S.plain ? u.replace(/-/g, '') : u;
        return S.upper ? r.toUpperCase() : r;
      };
      return `<div class="toolbar">${seg(
        [
          [1, '1'],
          [5, '5'],
          [10, '10'],
          [20, '20'],
        ],
        S.n,
        'n',
      )}<label class="pl-opt">${tg('upper', S.upper)}<span>大写</span></label><label class="pl-opt">${tg('plain', S.plain)}<span>去连字符</span></label>${btn(`${ic('rotate')}重新生成`, 'gen', 'primary')}${btn('复制全部', 'all')}</div>
        <div class="pl-pad pl-scroll"><div class="pl-list">${S.list.map((u, i) => `<div class="pl-item"><span class="pl-idx">${i + 1}</span><code class="grow">${f(u)}</code>${ibtn('copy', 'one', i, '复制')}</div>`).join('')}</div></div>`;
    },
    acts: {
      n: (e, S) => {
        S.n = +e.dataset.v;
        U['uuid-generator'].gen(S);
      },
      upper: (e, S) => {
        S.upper = e.checked;
      },
      plain: (e, S) => {
        S.plain = e.checked;
      },
      gen: (e, S) => U['uuid-generator'].gen(S),
      one: (e, S, api) => api.copy(S.list[+e.dataset.v]),
      all: (e, S, api) => api.copy(S.list.join('\n')),
    },
  };

  const TS_FMT = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  U['timestamp-converter'] = {
    init: () => ({ text: String(Math.floor(Date.now() / 1000)) }),
    html(S) {
      const t = S.text.trim();
      let d = null;
      if (/^\d{9,13}$/.test(t)) d = new Date(t.length > 10 ? +t : +t * 1000);
      else if (t) {
        const x = new Date(t);
        if (!isNaN(x)) d = x;
      }
      const rel = d
        ? (() => {
            const s = Math.round((Date.now() - d) / 1000);
            const a = Math.abs(s);
            const u =
              a < 60
                ? `${a} 秒`
                : a < 3600
                  ? `${Math.round(a / 60)} 分钟`
                  : a < 86400
                    ? `${Math.round(a / 3600)} 小时`
                    : `${Math.round(a / 86400)} 天`;
            return s >= 0 ? `${u}前` : `${u}后`;
          })()
        : '';
      const rows = d
        ? [
            ['本地时间', TS_FMT(d)],
            ['UTC', d.toISOString().replace('T', ' ').slice(0, 19)],
            ['ISO 8601', d.toISOString()],
            ['秒级时间戳', Math.floor(d / 1000)],
            ['毫秒时间戳', d.getTime()],
            ['相对现在', rel],
          ]
        : [];
      return `<div class="pl-pad"><div class="pl-field"><span>时间戳或日期</span><div class="pl-line">${inp('in', S.text, '1760000000 / 2026-01-01 08:00:00', 'grow')}${btn('此刻', 'now', 'primary')}</div></div>
        <div class="pl-list">${rows.map(([k, v]) => `<div class="pl-item"><span class="pl-key">${k}</span><code class="grow">${esc(v)}</code>${ibtn('copy', 'copy', v, '复制')}</div>`).join('') || empty('clock', t ? '无法识别的格式' : '输入时间戳或日期')}</div></div>`;
    },
    acts: {
      now: (e, S) => {
        S.text = String(Math.floor(Date.now() / 1000));
      },
      copy: (e, S, api) => api.copy(e.dataset.v),
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  function lcsDiff(a, b) {
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        out.push(['=', a[i]]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', a[i++]]);
      else out.push(['+', b[j++]]);
    }
    while (i < n) out.push(['-', a[i++]]);
    while (j < m) out.push(['+', b[j++]]);
    return out;
  }
  /* 把线性 diff 按「修改块」配对成左右两列：同一块里的删除行与新增行并排对齐 */
  function sideRows(d) {
    const rows = [];
    let i = 0;
    let ln = 1;
    let rn = 1;
    while (i < d.length) {
      if (d[i][0] === '=') {
        rows.push({ t: '=', l: d[i][1], r: d[i][1], ln: ln++, rn: rn++ });
        i++;
        continue;
      }
      const dels = [];
      const adds = [];
      while (i < d.length && d[i][0] !== '=') (d[i][0] === '-' ? dels : adds).push(d[i++][1]);
      const n = Math.max(dels.length, adds.length);
      for (let k = 0; k < n; k++) {
        const hasL = dels[k] !== undefined;
        const hasR = adds[k] !== undefined;
        rows.push({
          t: hasL && hasR ? '~' : hasL ? '-' : '+',
          l: dels[k],
          r: adds[k],
          ln: hasL ? ln++ : null,
          rn: hasR ? rn++ : null,
        });
      }
    }
    return rows;
  }
  /* 修改行内：去掉公共前后缀，高亮中间真正变化的片段 */
  function inlineMark(x, y) {
    let p = 0;
    while (p < x.length && p < y.length && x[p] === y[p]) p++;
    let q = 0;
    while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
    const f = (t) => {
      const mid = t.slice(p, t.length - q);
      return `${esc(t.slice(0, p))}${mid ? `<mark>${esc(mid)}</mark>` : ''}${esc(t.slice(t.length - q))}`;
    };
    return [f(x), f(y)];
  }
  function sideCell(side, text, num, mark) {
    const body = text === undefined ? '' : mark || esc(text) || '&nbsp;';
    return `<div class="sd-c ${side}${text === undefined ? ' void' : ''}"><i>${num ?? ''}</i><code>${body}</code></div>`;
  }
  U['text-diff'] = {
    init: () => ({
      mode: 'cmp',
      a: 'name: fasty\nversion: 0.8.0\ntheme: light\nblur: true\nplugins: 40',
      b: 'name: fasty\nversion: 0.9.0\ntheme: auto\nblur: true\nplugins: 42\nicon: new',
    }),
    html(S) {
      const d = lcsDiff(S.a.split('\n'), S.b.split('\n'));
      const rows = sideRows(d);
      const add = rows.filter((x) => x.t === '+' || x.t === '~').length;
      const del = rows.filter((x) => x.t === '-' || x.t === '~').length;
      const same = rows.filter((x) => x.t === '=').length;
      const head = `<div class="pl-diff-head">${seg(
        [
          ['cmp', '左右对比'],
          ['edit', '编辑文本'],
        ],
        S.mode,
        'mode',
      )}<span class="grow"></span><span class="chip ok">+${add} 新增</span><span class="chip bad">−${del} 删除</span><span class="chip">${same} 未变</span>${btn(`${ic('updown')}交换`, 'swap', 'ghost')}</div>`;
      if (S.mode === 'edit')
        return `<div class="pl-split-v">${head}<div class="panes grow-panes">${pane('原文', ta('a', S.a))}${pane('新文', ta('b', S.b))}</div></div>`;
      const body = rows
        .map((r) => {
          const [ml, mr] = r.t === '~' ? inlineMark(r.l, r.r) : [null, null];
          return `<div class="sd-row ${r.t === '=' ? '' : `chg-${r.t === '~' ? 'mod' : r.t === '+' ? 'add' : 'del'}`}">${sideCell('l', r.l, r.ln, ml)}${sideCell('r', r.r, r.rn, mr)}</div>`;
        })
        .join('');
      return `<div class="pl-split-v">${head}<div class="sd"><div class="sd-top"><span>原文</span><span>新文</span></div><div class="sd-body">${body}</div></div></div>`;
    },
    acts: {
      mode: (e, S) => {
        S.mode = e.dataset.v;
      },
      swap: (e, S) => {
        [S.a, S.b] = [S.b, S.a];
      },
    },
    ins: {
      a: (e, S) => {
        S.a = e.value;
      },
      b: (e, S) => {
        S.b = e.value;
      },
    },
  };

  function mdRender(src) {
    const lines = esc(src).split('\n');
    let html = '';
    let list = false;
    let code = false;
    const inline = (t) =>
      t
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a>$1</a>');
    for (const l of lines) {
      if (l.startsWith('```')) {
        html += code ? '</pre>' : '<pre>';
        code = !code;
        continue;
      }
      if (code) {
        html += `${l}\n`;
        continue;
      }
      const li = l.match(/^[-*] (.*)/);
      if (li) {
        if (!list) {
          html += '<ul>';
          list = true;
        }
        html += `<li>${inline(li[1])}</li>`;
        continue;
      }
      if (list) {
        html += '</ul>';
        list = false;
      }
      const h = l.match(/^(#{1,3}) (.*)/);
      if (h) html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      else if (l.startsWith('&gt; ')) html += `<blockquote>${inline(l.slice(5))}</blockquote>`;
      else if (l.trim()) html += `<p>${inline(l)}</p>`;
    }
    return html + (list ? '</ul>' : '') + (code ? '</pre>' : '');
  }
  U['markdown-preview'] = {
    init: () => ({
      text: '# Fasty 设计原型\n\n支持 **加粗**、*斜体* 与 `行内代码`。\n\n## 特性\n\n- 三套视觉方向\n- 42 个插件界面\n- 深浅色自适应\n\n> 好的设计是尽可能少的设计。\n\n```\nfasty --open plugin\n```\n',
    }),
    html(S) {
      return `<div class="toolbar">${btn(`${ic('copy')}复制 HTML`, 'copy')}<span class="grow"></span><span class="chip">${S.text.length} 字符</span></div>${split(pane('Markdown', ta('in', S.text)), pane('预览', `<div class="md">${mdRender(S.text)}</div>`))}`;
    },
    acts: { copy: (e, S, api) => api.copy(mdRender(S.text)) },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  const MM_TPL = {
    a: 'graph LR\n  A[启动] --> B{已登录?}\n  B -->|是| C[进入主页]\n  B -->|否| D[登录页]\n  D --> C',
    b: 'graph LR\n  A[输入] --> B[解析]\n  B --> C[渲染]\n  C --> D[导出 PNG]\n  B --> E[AI 纠错]\n  E --> C',
  };
  function mermaidSvg(code) {
    const nodes = new Map();
    const edges = [];
    for (const line of code.split('\n')) {
      const m = line.match(
        /^\s*(\w+)(?:[[({]+([^\])}]+)[\])}]+)?\s*-->\s*(?:\|([^|]*)\|\s*)?(\w+)(?:[[({]+([^\])}]+)[\])}]+)?/,
      );
      if (!m) continue;
      const shape = (s) => (/\{/.test(s) ? 'd' : 'r');
      if (!nodes.has(m[1])) nodes.set(m[1], { id: m[1], t: m[2] || m[1], s: shape(line.split('-->')[0]) });
      else if (m[2]) nodes.get(m[1]).t = m[2];
      if (!nodes.has(m[4])) nodes.set(m[4], { id: m[4], t: m[5] || m[4], s: shape(line.split('-->')[1] || '') });
      else if (m[5]) nodes.get(m[4]).t = m[5];
      edges.push([m[1], m[4], m[3] || '']);
    }
    if (!nodes.size) return '<div class="empty"><span>输入 A --> B 语法即可预览</span></div>';
    const level = {};
    nodes.forEach((n) => {
      level[n.id] = 0;
    });
    for (let k = 0; k < nodes.size; k++)
      edges.forEach(([a, b]) => {
        if (level[b] <= level[a] && level[a] < nodes.size) level[b] = level[a] + 1;
      });
    const cols = {};
    nodes.forEach((n) => {
      (cols[level[n.id]] ||= []).push(n);
    });
    const W = 120;
    const H = 40;
    const gx = 56;
    const gy = 28;
    const pos = {};
    Object.keys(cols).forEach((c) =>
      cols[c].forEach((n, i) => {
        pos[n.id] = { x: 16 + c * (W + gx), y: 16 + i * (H + gy) };
      }),
    );
    const w = 32 + Object.keys(cols).length * (W + gx) - gx;
    const h = 32 + Math.max(...Object.values(cols).map((c) => c.length)) * (H + gy) - gy;
    const e = edges
      .map(([a, b, l]) => {
        const p = pos[a];
        const q = pos[b];
        const x1 = p.x + W;
        const y1 = p.y + H / 2;
        const x2 = q.x;
        const y2 = q.y + H / 2;
        const mx = (x1 + x2) / 2;
        return `<path d="M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2 - 6} ${y2}" class="me"/><path d="m${x2 - 6} ${y2 - 4} 6 4-6 4" class="ma"/>${l ? `<text x="${mx}" y="${(y1 + y2) / 2 - 5}" class="ml" text-anchor="middle">${esc(l)}</text>` : ''}`;
      })
      .join('');
    const n = [...nodes.values()]
      .map((x) => {
        const p = pos[x.id];
        return `<g transform="translate(${p.x} ${p.y})">${x.s === 'd' ? `<path d="M${W / 2} 0 ${W} ${H / 2} ${W / 2} ${H} 0 ${H / 2}Z" class="mn d"/>` : `<rect width="${W}" height="${H}" rx="8" class="mn"/>`}<text x="${W / 2}" y="${H / 2 + 4}" text-anchor="middle" class="mt">${esc(x.t)}</text></g>`;
      })
      .join('');
    return `<svg class="mm" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${e}${n}</svg>`;
  }
  U['mermaid-editor'] = {
    init: () => ({ tpl: 'a', text: MM_TPL.a }),
    html(S) {
      return `<div class="toolbar">${seg(
        [
          ['a', '登录流程'],
          ['b', '渲染管线'],
        ],
        S.tpl,
        'tpl',
      )}${btn(`${ic('sparkles')}AI 纠错`, 'ai')}${btn(`${ic('image')}导出 PNG`, 'png', 'primary')}</div>${split(pane('Mermaid', ta('in', S.text)), pane('预览', `<div class="pl-scroll mm-wrap">${mermaidSvg(S.text)}</div>`))}`;
    },
    acts: {
      tpl: (e, S) => {
        S.tpl = e.dataset.v;
        S.text = MM_TPL[S.tpl];
      },
      ai: (e, S, api) => api.toast('语法检查通过，无需纠错'),
      png: (e, S, api) => api.toast('已导出 diagram.png'),
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  /* ═════════ 文本与知识 ═════════ */
  U['word-counter'] = {
    init: () => ({
      text: 'Fasty 是一款面向 macOS 的快速启动器。It brings plugins, clipboard history and tools together.\n\n你可以在这里粘贴任意文本，统计字数、字符与阅读时长。',
    }),
    html(S) {
      const t = S.text;
      const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length;
      const en = (t.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || []).length;
      const lines = t ? t.split('\n').length : 0;
      const paras = t.split(/\n\s*\n/).filter((x) => x.trim()).length;
      const mins = cjk / 400 + en / 220;
      return `<div class="pl-pad fill"><div class="pl-cards c4">${stat('总字数', cjk + en, '中文字 + 英文词')}${stat('字符', t.length, `不含空白 ${t.replace(/\s/g, '').length}`)}${stat('行 / 段', `${lines} / ${paras}`)}${stat('阅读时长', mins < 1 ? `${Math.max(1, Math.round(mins * 60))} 秒` : `${mins.toFixed(1)} 分钟`)}</div>
        <div class="pl-cards c2">${stat('中文', cjk, '汉字个数', 'sm')}${stat('英文单词', en, '', 'sm')}</div>${ta('in', S.text, '粘贴或输入文本…', 'grow')}</div>`;
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  const DICT = {
    fast: ['/fæst/', 'adj. / adv.', ['快的；迅速地', '牢固的，稳固的'], 'The launcher opens fast.', '快速'],
    launch: ['/lɔːntʃ/', 'v. / n.', ['启动；发射', '发布；推出'], 'Launch the app with a shortcut.', '启动'],
    plugin: ['/ˈplʌɡɪn/', 'n.', ['插件，附加程序'], 'Each plugin has its own window.', '插件'],
    design: ['/dɪˈzaɪn/', 'n. / v.', ['设计；图案', '构思，计划'], 'Good design is invisible.', '设计'],
    prototype: ['/ˈproʊtətaɪp/', 'n.', ['原型；雏形'], 'We built a clickable prototype.', '原型'],
    clipboard: ['/ˈklɪpbɔːrd/', 'n.', ['剪贴板'], 'Copy it to the clipboard.', '剪贴板'],
    icon: ['/ˈaɪkɑːn/', 'n.', ['图标；偶像'], 'The new icon looks great.', '图标'],
    elegant: ['/ˈelɪɡənt/', 'adj.', ['优雅的；简洁巧妙的'], 'An elegant solution.', '优雅'],
  };
  U.dictionary = {
    init: () => ({ q: 'elegant', sel: 'elegant' }),
    html(S) {
      const q = S.q.trim().toLowerCase();
      const hits = q ? Object.keys(DICT).filter((w) => w.startsWith(q) || DICT[w][4].includes(q)) : [];
      const w = DICT[S.sel] ? S.sel : hits[0];
      const d = w && DICT[w];
      return `<div class="pl-pad"><label class="sub-in big">${ic('search')}<input id="q" data-pi="q" value="${esc(S.q)}" placeholder="输入英文单词或中文…" autocomplete="off" /></label>
        <div class="pl-cols"><div class="pl-list side">${(hits.length ? hits : Object.keys(DICT)).map((x) => `<button type="button" class="pl-item btn-row ${x === w ? 'on' : ''}" data-pa="pick" data-v="${x}"><b>${x}</b><span class="sub">${DICT[x][4]}</span></button>`).join('')}</div>
        <div class="dict-card">${d ? `<div class="dict-word"><h2>${w}</h2>${ibtn('sparkles', 'say', w, '发音')}</div><div class="dict-ph"><span class="chip accent">${d[0]}</span><span>${d[1]}</span></div><ol>${d[2].map((x) => `<li>${x}</li>`).join('')}</ol><blockquote>${d[3]}</blockquote>` : empty('search', '未找到该词')}</div></div></div>`;
    },
    acts: {
      pick: (e, S) => {
        S.sel = e.dataset.v;
      },
      say: (e, S, api) => api.toast(`正在朗读「${e.dataset.v}」`),
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
        S.sel = '';
      },
    },
  };

  const PHRASES = [
    ['你好', 'Hello'],
    ['谢谢', 'Thank you'],
    ['快速启动器', 'Quick launcher'],
    ['设计原型', 'Design prototype'],
    ['早上好', 'Good morning'],
    ['保存成功', 'Saved successfully'],
  ];
  U.translator = {
    init: () => ({ dir: 'zh-en', text: '设计原型', hist: ['你好', '谢谢'] }),
    tr(S) {
      const t = S.text.trim();
      if (!t) return '';
      const hit = PHRASES.find(
        (p) => (S.dir === 'zh-en' ? p[0] : p[1].toLowerCase()) === (S.dir === 'zh-en' ? t : t.toLowerCase()),
      );
      return hit ? hit[S.dir === 'zh-en' ? 1 : 0] : `（演示）${t}`;
    },
    html(S) {
      return `<div class="toolbar">${seg(
        [
          ['zh-en', '中 → 英'],
          ['en-zh', '英 → 中'],
        ],
        S.dir,
        'dir',
      )}${btn(`${ic('updown')}互换`, 'flip')}<span class="grow"></span>${seg(
        [
          ['', '谷歌'],
          ['b', '百度'],
          ['d', 'DeepL'],
        ],
        '',
        'engine',
      )}</div>
        ${split(pane(S.dir === 'zh-en' ? '中文' : 'English', ta('in', S.text, '输入要翻译的文本…')), pane(S.dir === 'zh-en' ? 'English' : '中文', `<div class="tr-out">${esc(U.translator.tr(S)) || '<span class="muted">译文将显示在这里</span>'}</div><div class="pl-foot">${copyBtn()}${btn(`${ic('sparkles')}朗读`, 'say', 'ghost')}</div>`))}
        <div class="pl-chips">${S.hist.map((h) => `<button type="button" class="chip" data-pa="hist" data-v="${esc(h)}">${ic('clock')}${esc(h)}</button>`).join('')}</div>`;
    },
    acts: {
      dir: (e, S) => {
        S.dir = e.dataset.v;
      },
      flip: (e, S) => {
        S.text = U.translator.tr(S).replace('（演示）', '');
        S.dir = S.dir === 'zh-en' ? 'en-zh' : 'zh-en';
      },
      engine: (e, S, api) => api.toast('已切换翻译引擎'),
      copy: (e, S, api) => api.copy(U.translator.tr(S)),
      say: (e, S, api) => api.toast('正在朗读'),
      hist: (e, S) => {
        S.text = e.dataset.v;
      },
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
        const t = e.value.trim();
        if (t && !S.hist.includes(t) && /[ \u4e00-\u9fff]{2,}/.test(t) && PHRASES.some((p) => p[0] === t))
          S.hist = [t, ...S.hist].slice(0, 5);
      },
    },
  };

  const CHAPTERS = [
    [
      '第一章 启程',
      '清晨的第一缕光落在桌面上，启动器悄然亮起。\n\n「快一点，再快一点。」他在心里默念，指尖敲下那个熟悉的快捷键。\n\n一切都在零点一秒内发生，如同呼吸一般自然。',
    ],
    [
      '第二章 插件',
      '四十四个小窗口依次浮现，每一个都有自己的性格。\n\n有人沉稳如 JSON，有人灵动如天气，还有一只桌面上的小机器人，歪着头看他。',
    ],
    ['第三章 远方', '夜深了，他把外观切换成深色。\n\n屏幕像一片安静的湖，倒映着远处的灯。'],
  ];
  const BOOKS = [
    ['Fasty 日记', 245],
    ['夜航西飞', 215],
    ['小王子', 44],
    ['月亮与六便士', 332],
    ['三体', 182],
    ['瓦尔登湖', 150],
  ];
  U['novel-reader'] = {
    init: () => ({ book: null, ch: 0, size: 15, paper: 'paper' }),
    html(S) {
      if (S.book === null)
        return `<div class="pl-pad"><div class="pl-toolbar-lite">${btn(`${ic('plus')}导入 TXT`, 'imp', 'primary')}<span class="muted">智能分章，本地阅读</span></div><div class="book-grid">${BOOKS.map(([t, h], i) => `<button type="button" class="book" data-pa="open" data-v="${i}" style="--h:${h}"><span class="cover"><b>${t}</b><i></i></span><small>${i === 0 ? '读到 第二章 · 38%' : '未读'}</small></button>`).join('')}</div></div>`;
      const c = CHAPTERS[S.ch];
      return `<div class="reader ${S.paper}"><aside><button type="button" class="btn ghost" data-pa="shelf">${ic('back')}书架</button>${CHAPTERS.map((x, i) => `<button type="button" class="${i === S.ch ? 'on' : ''}" data-pa="ch" data-v="${i}">${x[0]}</button>`).join('')}</aside>
        <article style="font-size:${S.size}px"><div class="r-tools">${seg(
          [
            [14, 'A−'],
            [15, 'A'],
            [18, 'A+'],
          ],
          S.size,
          'size',
        )}${seg(
          [
            ['paper', '纸张'],
            ['night', '夜间'],
          ],
          S.paper,
          'paper',
        )}</div><h2>${c[0]}</h2>${c[1]
          .split('\n\n')
          .map((p) => `<p>${p}</p>`)
          .join('')}</article></div>`;
    },
    acts: {
      imp: (e, S, api) => api.toast('已导入《示例.txt》，识别 12 章'),
      open: (e, S) => {
        S.book = +e.dataset.v;
        S.ch = 0;
      },
      shelf: (e, S) => {
        S.book = null;
      },
      ch: (e, S) => {
        S.ch = +e.dataset.v;
      },
      size: (e, S) => {
        S.size = +e.dataset.v;
      },
      paper: (e, S) => {
        S.paper = e.dataset.v;
      },
    },
  };

  U.ocr = {
    init: () => ({ step: 'idle', lang: 'zh', text: '', t: null }),
    html(S) {
      const dz =
        S.step === 'idle'
          ? `<button type="button" class="dropzone" data-pa="pick">${ic('image')}<b>拖入图片，或点击选择样例</b><span>支持截图、粘贴（⌘V）与文件</span></button>`
          : `<div class="ocr-img ${S.step}"><div class="fake-doc"><i></i><i></i><i></i><i></i><i></i></div>${S.step === 'scan' ? '<span class="scanline"></span>' : ''}</div>`;
      return `<div class="toolbar">${seg(
        [
          ['zh', '中英'],
          ['en', 'English'],
          ['ja', '日本語'],
        ],
        S.lang,
        'lang',
      )}${btn(`${ic('screenshot')}截图识别`, 'shot')}${btn('清除', 'reset', 'ghost')}<span class="grow"></span>${S.step === 'scan' ? '<span class="chip accent">识别中…</span>' : S.step === 'done' ? pill(true, '识别完成') : ''}</div>
        ${split(pane('图片', dz), pane('识别结果', S.step === 'done' ? `${ta('out', S.text)}<div class="pl-foot">${copyBtn()}${btn('翻译', 'tr', 'ghost')}</div>` : empty('ocr', '结果将显示在这里')))}`;
    },
    acts: {
      pick: (e, S, api) => {
        S.step = 'scan';
        api.later(1500, () => {
          S.step = 'done';
          S.text =
            'Fasty 设计评审纪要\n1. 应用图标采用闪电 + 渐变方案\n2. 托盘菜单分为经典与面板两种\n3. 42 个插件统一图标语言';
          api.redraw();
        });
      },
      shot: (e, S, api) => U.ocr.acts.pick(e, S, api),
      reset: (e, S) => {
        S.step = 'idle';
        S.text = '';
      },
      lang: (e, S) => {
        S.lang = e.dataset.v;
      },
      copy: (e, S, api) => api.copy(S.text),
      tr: (e, S, api) => api.toast('已发送到翻译助手'),
    },
    ins: {
      out: (e, S) => {
        S.text = e.value;
      },
    },
  };

  /* ═════════ 效率 ═════════ */
  U['todo-list'] = {
    init: () => ({
      list: 'today',
      view: 'list',
      text: '',
      items: [
        { id: 1, t: '评审三套设计方向', st: 0, p: 2, due: '今天', l: 'today' },
        { id: 2, t: '确定应用图标方案', st: 1, p: 2, due: '今天', l: 'today' },
        { id: 3, t: '补齐深色模式对比度', st: 2, p: 1, due: '明天', l: 'plan' },
        { id: 4, t: '更新 ui-guidelines 文档', st: 0, p: 0, due: '本周', l: 'plan' },
        { id: 5, t: '整理 42 个插件图标', st: 1, p: 1, due: '今天', l: 'today' },
        { id: 6, t: '导出托盘模板图', st: 0, p: 1, due: '周五', l: 'plan' },
      ],
      next: 7,
    }),
    html(S) {
      const lists = [
        ['today', '今天', 'sun'],
        ['plan', '计划', 'calendar'],
        ['done', '已完成', 'check'],
        ['all', '全部', 'inbox'],
      ];
      const vis = S.items.filter((i) =>
        S.list === 'all' ? true : S.list === 'done' ? i.st === 2 : i.l === S.list && i.st !== 2,
      );
      const pc = ['', 'warn', 'bad'];
      const row = (i) =>
        `<div class="todo-item ${i.st === 2 ? 'done' : ''}"><label class="chk"><input type="checkbox" data-pa="tgl" data-v="${i.id}" ${i.st === 2 ? 'checked' : ''} /><i>${ic('check')}</i></label><span class="txt">${esc(i.t)}</span><span class="chip ${pc[i.p]}">${['低', '中', '高'][i.p]}</span><span class="chip">${i.due}</span><button type="button" class="ibtn del" data-pa="del" data-v="${i.id}">${ic('trash')}</button></div>`;
      const board = [
        ['待办', 0],
        ['进行中', 1],
        ['已完成', 2],
      ]
        .map(
          ([n, s]) =>
            `<div class="kcol"><h4>${n}<span>${S.items.filter((i) => i.st === s).length}</span></h4>${
              S.items
                .filter((i) => i.st === s)
                .map(
                  (i) =>
                    `<button type="button" class="kcard" data-pa="adv" data-v="${i.id}"><b>${esc(i.t)}</b><span class="chip ${pc[i.p]}">${['低', '中', '高'][i.p]}</span><span class="chip">${i.due}</span></button>`,
                )
                .join('') || '<div class="kempty">空</div>'
            }</div>`,
        )
        .join('');
      return `<div class="pl-cols nav-left"><aside class="pl-side">${lists.map(([v, l, i]) => `<button type="button" class="${S.list === v ? 'on' : ''}" data-pa="list" data-v="${v}">${ic(i === 'calendar' ? 'clock' : i)}${l}<em>${S.items.filter((x) => (v === 'all' ? true : v === 'done' ? x.st === 2 : x.l === v && x.st !== 2)).length}</em></button>`).join('')}</aside>
        <div class="pl-main"><div class="toolbar"><div class="todo-add grow"><input id="add" class="inp" data-pi="add" value="${esc(S.text)}" placeholder="添加待办，回车确认…" autocomplete="off" />${btn(`${ic('plus')}添加`, 'add', 'primary')}</div>${seg(
          [
            ['list', '列表'],
            ['board', '看板'],
          ],
          S.view,
          'view',
        )}</div>
        ${S.view === 'list' ? `<div class="todo-list pl-pad pl-scroll">${vis.map(row).join('') || empty('listcheck', '全部完成，真棒！')}</div>` : `<div class="kanban">${board}</div>`}</div></div>`;
    },
    acts: {
      list: (e, S) => {
        S.list = e.dataset.v;
      },
      view: (e, S) => {
        S.view = e.dataset.v;
      },
      tgl: (e, S) => {
        const i = S.items.find((x) => x.id === +e.dataset.v);
        i.st = e.checked ? 2 : 0;
      },
      del: (e, S) => {
        S.items = S.items.filter((x) => x.id !== +e.dataset.v);
      },
      adv: (e, S) => {
        const i = S.items.find((x) => x.id === +e.dataset.v);
        i.st = (i.st + 1) % 3;
      },
      add: (e, S, api) => {
        const t = S.text.trim();
        if (!t) return api.toast('请先输入内容');
        S.items.unshift({ id: S.next++, t, st: 0, p: 1, due: '今天', l: S.list === 'plan' ? 'plan' : 'today' });
        S.text = '';
      },
    },
    ins: {
      add: (e, S) => {
        S.text = e.value;
      },
    },
    keys: {
      add: (e, S, api) => {
        if (e.key === 'Enter') {
          U['todo-list'].acts.add(e.target, S, api);
          return true;
        }
      },
    },
  };

  U.memo = {
    init: () => ({
      q: '',
      sel: 1,
      next: 4,
      notes: [
        { id: 1, t: '图标评审要点', b: '1. 小尺寸辨识度\n2. 深色背景对比\n3. 与托盘图标一致', pin: true, at: '09:41' },
        { id: 2, t: '周会议程', b: '- 设计原型评审\n- 插件界面进度\n- 发布节奏', pin: false, at: '昨天' },
        { id: 3, t: '购物清单', b: '牛奶\n鸡蛋\n咖啡豆', pin: false, at: '周一' },
      ],
    }),
    html(S) {
      const q = S.q.toLowerCase();
      const list = [...S.notes]
        .filter((n) => !q || (n.t + n.b).toLowerCase().includes(q))
        .sort((a, b) => b.pin - a.pin);
      const cur = S.notes.find((n) => n.id === S.sel);
      return `<div class="pl-cols nav-left wide"><aside class="pl-side list"><div class="side-top"><label class="sub-in">${ic('search')}<input id="q" data-pi="q" value="${esc(S.q)}" placeholder="搜索" autocomplete="off" /></label>${ibtn('plus', 'new', '', '新建', 'accent')}</div>${list.map((n) => `<button type="button" class="note-row ${n.id === S.sel ? 'on' : ''}" data-pa="sel" data-v="${n.id}"><b>${n.pin ? ic('pin') : ''}${esc(n.t) || '无标题'}</b><span>${esc(n.b.split('\n')[0]) || '无内容'}</span><em>${n.at}</em></button>`).join('') || empty('inbox', '没有备忘')}</aside>
        <div class="pl-main">${cur ? `<div class="toolbar"><span class="muted">${cur.at} 编辑</span><span class="grow"></span>${ibtn('pin', 'pin', cur.id, '置顶', cur.pin ? 'on' : '')}${ibtn('trash', 'del', cur.id, '删除')}</div><input id="t" class="memo-title" data-pi="t" value="${esc(cur.t)}" placeholder="标题" autocomplete="off" />${ta('b', cur.b, '开始书写…', 'memo-body')}` : empty('inbox', '选择或新建一条备忘')}</div></div>`;
    },
    acts: {
      sel: (e, S) => {
        S.sel = +e.dataset.v;
      },
      new: (e, S) => {
        S.notes.unshift({ id: S.next, t: '', b: '', pin: false, at: '刚刚' });
        S.sel = S.next++;
      },
      pin: (e, S) => {
        const n = S.notes.find((x) => x.id === +e.dataset.v);
        n.pin = !n.pin;
      },
      del: (e, S) => {
        S.notes = S.notes.filter((x) => x.id !== +e.dataset.v);
        S.sel = S.notes[0]?.id ?? 0;
      },
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
      t: (e, S) => {
        S.notes.find((n) => n.id === S.sel).t = e.value;
      },
      b: (e, S) => {
        S.notes.find((n) => n.id === S.sel).b = e.value;
      },
    },
  };

  const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple'];
  U['sticky-notes'] = {
    init: () => ({
      next: 5,
      notes: [
        { id: 1, c: 'yellow', t: '记得评审图标！\n- 闪电\n- 搜索环', pin: true },
        { id: 2, c: 'pink', t: '周五前交付\n托盘菜单两版', pin: false },
        { id: 3, c: 'blue', t: 'Mini 标签栏：\n拖到屏幕边缘自动吸附', pin: false },
        { id: 4, c: 'green', t: '# Markdown 即时预览\n**加粗** 与 `代码`', pin: false },
      ],
    }),
    html(S) {
      return `<div class="toolbar">${btn(`${ic('plus')}新便签`, 'new', 'primary')}${btn('全部置顶', 'pinall')}<span class="grow"></span><span class="chip">${S.notes.length} 张</span></div><div class="notes-board pl-scroll">${S.notes.map((n) => `<div class="sticky ${n.c}"><div class="s-head">${NOTE_COLORS.map((c) => `<button type="button" class="dot ${c} ${c === n.c ? 'on' : ''}" data-pa="color" data-v="${n.id}:${c}"></button>`).join('')}<span class="grow"></span>${ibtn('pin', 'pin', n.id, '置顶', n.pin ? 'on' : '')}${ibtn('x', 'del', n.id, '删除')}</div><textarea id="n${n.id}" data-pi="note" data-id="${n.id}" spellcheck="false">${esc(n.t)}</textarea></div>`).join('')}</div>`;
    },
    acts: {
      new: (e, S) => {
        S.notes.push({ id: S.next++, c: NOTE_COLORS[S.next % 5], t: '', pin: false });
      },
      pinall: (e, S) => {
        S.notes.forEach((n) => {
          n.pin = true;
        });
      },
      pin: (e, S) => {
        const n = S.notes.find((x) => x.id === +e.dataset.v);
        n.pin = !n.pin;
      },
      del: (e, S) => {
        S.notes = S.notes.filter((x) => x.id !== +e.dataset.v);
      },
      color: (e, S) => {
        const [id, c] = e.dataset.v.split(':');
        S.notes.find((x) => x.id === +id).c = c;
      },
    },
    ins: {
      note: (e, S) => {
        S.notes.find((n) => n.id === +e.dataset.id).t = e.value;
      },
    },
  };

  U['clipboard-history'] = {
    init: () => ({
      q: '',
      cat: 'all',
      sel: 1,
      items: [
        { id: 1, k: 'link', t: 'https://fasty.app/design', app: 'Safari', at: '刚刚', pin: true },
        { id: 2, k: 'text', t: '好的设计是尽可能少的设计。', app: '备忘录', at: '2 分钟前', pin: false },
        { id: 3, k: 'code', t: 'const fast = () => launch(plugin);', app: 'Cursor', at: '5 分钟前', pin: false },
        { id: 4, k: 'image', t: '截图 2026-12-09 19.20.png', app: '截图工具', at: '12 分钟前', pin: false },
        { id: 5, k: 'text', t: '周五下午三点评审会议', app: '日历', at: '1 小时前', pin: false },
        { id: 6, k: 'link', t: 'https://developer.apple.com/design', app: 'Chrome', at: '2 小时前', pin: false },
      ],
    }),
    html(S) {
      const cats = [
        ['all', '全部'],
        ['text', '文本'],
        ['link', '链接'],
        ['code', '代码'],
        ['image', '图片'],
        ['pin', '收藏'],
      ];
      const q = S.q.toLowerCase();
      const list = S.items.filter(
        (i) => (S.cat === 'all' || (S.cat === 'pin' ? i.pin : i.k === S.cat)) && (!q || i.t.toLowerCase().includes(q)),
      );
      const kic = { text: 'type', link: 'link', code: 'braces', image: 'image' };
      const cur = S.items.find((i) => i.id === S.sel);
      return `<div class="pl-pad fill"><div class="pl-line"><label class="sub-in big grow">${ic('search')}<input id="q" data-pi="q" value="${esc(S.q)}" placeholder="搜索剪贴板历史…" autocomplete="off" /></label>${btn('清空', 'clear', 'danger')}</div><div class="pl-chips">${cats.map(([v, l]) => `<button type="button" class="chip ${S.cat === v ? 'accent' : ''}" data-pa="cat" data-v="${v}">${l}</button>`).join('')}</div>
        <div class="pl-cols clip-cols"><div class="pl-list pl-scroll side">${list.map((i) => `<div class="pl-item clip ${i.id === S.sel ? 'on' : ''}" data-pa="sel" data-v="${i.id}"><span class="clip-ic">${ic(kic[i.k])}</span><div class="meta"><span class="title">${esc(i.t)}</span><span class="sub">${i.app} · ${i.at}</span></div>${i.pin ? `<span class="pinned">${ic('pin')}</span>` : ''}</div>`).join('') || empty('inbox', '没有匹配的记录')}</div>
        <div class="clip-prev">${cur ? `${cur.k === 'image' ? '<div class="img-ph"></div>' : `<pre>${esc(cur.t)}</pre>`}<div class="pl-foot">${btn(`${ic('copy')}复制`, 'copy', 'primary')}${btn(`${ic('pin')}${cur.pin ? '取消收藏' : '收藏'}`, 'pin')}${btn('删除', 'del', 'danger ghost')}</div>` : empty('clipboard', '选择一条记录')}</div></div></div>`;
    },
    acts: {
      cat: (e, S) => {
        S.cat = e.dataset.v;
      },
      sel: (e, S) => {
        S.sel = +e.dataset.v;
      },
      copy: (e, S, api) => api.copy(S.items.find((i) => i.id === S.sel).t),
      pin: (e, S) => {
        const i = S.items.find((x) => x.id === S.sel);
        i.pin = !i.pin;
      },
      del: (e, S) => {
        S.items = S.items.filter((x) => x.id !== S.sel);
        S.sel = S.items[0]?.id ?? 0;
      },
      clear: (e, S) => {
        S.items = S.items.filter((i) => i.pin);
      },
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
    },
  };

  const FILES = ['IMG_0012.jpg', 'IMG_0013.jpg', 'IMG_0014.jpg', '会议纪要.md', '设计稿 v2.fig', '截图 2026-12-09.png'];
  U['batch-rename'] = {
    init: () => ({ mode: 'replace', find: 'IMG', rep: '旅行', prefix: '', suffix: '', start: 1, files: FILES }),
    name(S, f, i) {
      const dot = f.lastIndexOf('.');
      const base = f.slice(0, dot);
      const ext = f.slice(dot);
      if (S.mode === 'replace') return (S.find ? base.split(S.find).join(S.rep) : base) + ext;
      if (S.mode === 'affix') return `${S.prefix}${base}${S.suffix}${ext}`;
      return `${S.prefix || '文件'}_${String(S.start + i).padStart(3, '0')}${ext}`;
    },
    html(S) {
      const field = (l, id, v) => `<label class="pl-field"><span>${l}</span>${inp(id, v)}</label>`;
      const form =
        S.mode === 'replace'
          ? field('查找', 'find', S.find) + field('替换为', 'rep', S.rep)
          : S.mode === 'affix'
            ? field('前缀', 'prefix', S.prefix) + field('后缀', 'suffix', S.suffix)
            : field('名称前缀', 'prefix', S.prefix) + field('起始序号', 'start', S.start);
      const changed = S.files.filter((f, i) => U['batch-rename'].name(S, f, i) !== f).length;
      return `<div class="toolbar">${seg(
        [
          ['replace', '查找替换'],
          ['affix', '前后缀'],
          ['seq', '序号'],
        ],
        S.mode,
        'mode',
      )}<span class="grow"></span><span class="chip ${changed ? 'accent' : ''}">${changed} 个将被修改</span>${btn('执行重命名', 'run', 'primary')}</div>
        <div class="pl-pad fill"><div class="pl-line wrap">${form}</div><div class="rename-table"><div class="rt head"><span>原文件名</span><span></span><span>新文件名</span></div>${S.files
          .map((f, i) => {
            const n = U['batch-rename'].name(S, f, i);
            return `<div class="rt ${n !== f ? 'ch' : ''}"><span>${esc(f)}</span><i>${ic('enter')}</i><span class="new">${esc(n)}</span></div>`;
          })
          .join('')}</div></div>`;
    },
    acts: {
      mode: (e, S) => {
        S.mode = e.dataset.v;
      },
      run: (e, S, api) => api.toast(`已重命名 ${S.files.length} 个文件`),
    },
    ins: {
      find: (e, S) => {
        S.find = e.value;
      },
      rep: (e, S) => {
        S.rep = e.value;
      },
      prefix: (e, S) => {
        S.prefix = e.value;
      },
      suffix: (e, S) => {
        S.suffix = e.value;
      },
      start: (e, S) => {
        S.start = +e.value || 1;
      },
    },
  };

  function calcLines(text) {
    const v = {};
    const out = [];
    for (const raw of text.split('\n')) {
      const line = raw.replace(/#.*/, '').trim();
      if (!line) {
        out.push('');
        continue;
      }
      const m = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      const expr = (m ? m[2] : line).replace(/\^/g, '**');
      if (!/^[\w\s+\-*/%().,]+$/.test(expr)) {
        out.push('!');
        continue;
      }
      try {
        const body = expr.replace(/[A-Za-z_]\w*/g, (id) =>
          id in v ? `v.${id}` : id in Math ? `Math.${id}` : `v.${id}`,
        );
        const r = Function('v', `"use strict";return (${body})`)(v);
        if (typeof r !== 'number' || !Number.isFinite(r)) {
          out.push('!');
          continue;
        }
        if (m) v[m[1]] = r;
        out.push(String(Math.round(r * 1e8) / 1e8));
      } catch (e) {
        out.push('!');
      }
    }
    return out;
  }
  U['calc-pad'] = {
    init: () => ({
      text: '# 每行一个算式，可定义变量\nprice = 128\nqty = 3\nsubtotal = price * qty\ntax = subtotal * 0.13\ntotal = subtotal + tax\nsqrt(total) + 2^10',
    }),
    html(S) {
      const res = calcLines(S.text);
      const n = S.text.split('\n').length;
      return `<div class="toolbar">${btn(`${ic('copy')}复制全部结果`, 'copy')}${btn('清空', 'clear', 'ghost')}<span class="grow"></span><span class="muted">支持 + − × ÷ % ^ 与 Math 函数</span></div>
        <div class="calc-wrap">${ta('in', S.text, '输入算式…', 'calc-in')}<div class="calc-out">${Array.from({ length: n }, (_, i) => `<div class="${res[i] === '!' ? 'bad' : ''}">${res[i] === '!' ? '错误' : res[i] ? `= ${res[i]}` : '&nbsp;'}</div>`).join('')}</div></div>`;
    },
    acts: {
      copy: (e, S, api) => api.copy(calcLines(S.text).filter(Boolean).join('\n')),
      clear: (e, S) => {
        S.text = '';
      },
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
  };

  const UNITS = {
    length: {
      name: '长度',
      u: { 毫米: 0.001, 厘米: 0.01, 米: 1, 千米: 1000, 英寸: 0.0254, 英尺: 0.3048, 英里: 1609.344 },
      def: ['米', '英尺'],
    },
    weight: {
      name: '重量',
      u: { 克: 0.001, 千克: 1, 吨: 1000, 磅: 0.45359237, 盎司: 0.028349523 },
      def: ['千克', '磅'],
    },
    temp: { name: '温度', u: { 摄氏度: 1, 华氏度: 1, 开尔文: 1 }, def: ['摄氏度', '华氏度'] },
    money: {
      name: '货币',
      u: { 'CNY ¥': 1, 'USD $': 0.138, 'EUR €': 0.127, 'JPY ¥': 20.9, 'GBP £': 0.109 },
      def: ['CNY ¥', 'USD $'],
    },
  };
  function convertUnit(cat, v, a, b) {
    if (cat === 'temp') {
      const c = a === '摄氏度' ? v : a === '华氏度' ? ((v - 32) * 5) / 9 : v - 273.15;
      return b === '摄氏度' ? c : b === '华氏度' ? (c * 9) / 5 + 32 : c + 273.15;
    }
    const t = UNITS[cat].u;
    return (v * t[a]) / t[b];
  }
  U['unit-convert'] = {
    init: () => ({ cat: 'length', v: '1', a: '米', b: '英尺' }),
    html(S) {
      const names = Object.keys(UNITS[S.cat].u);
      const r = convertUnit(S.cat, parseFloat(S.v) || 0, S.a, S.b);
      return `<div class="toolbar">${seg(
        Object.entries(UNITS).map(([k, x]) => [k, x.name]),
        S.cat,
        'cat',
      )}</div><div class="pl-pad"><div class="conv"><div class="conv-box">${inp('v', S.v, '数值', 'big-num')}<div class="pl-chips">${names.map((n) => `<button type="button" class="chip ${S.a === n ? 'accent' : ''}" data-pa="a" data-v="${n}">${n}</button>`).join('')}</div></div>
        <button type="button" class="ibtn swap" data-pa="swap">${ic('updown')}</button><div class="conv-box res"><div class="big-num">${Math.round(r * 1e6) / 1e6}</div><div class="pl-chips">${names.map((n) => `<button type="button" class="chip ${S.b === n ? 'accent' : ''}" data-pa="b" data-v="${n}">${n}</button>`).join('')}</div></div></div>
        <div class="pl-list">${names
          .filter((n) => n !== S.a)
          .map(
            (n) =>
              `<div class="pl-item"><span class="pl-key">${n}</span><code class="grow">${Math.round(convertUnit(S.cat, parseFloat(S.v) || 0, S.a, n) * 1e6) / 1e6}</code></div>`,
          )
          .join(
            '',
          )}</div>${S.cat === 'money' ? '<p class="muted">汇率为演示数据，实际使用时实时更新。</p>' : ''}</div>`;
    },
    acts: {
      cat: (e, S) => {
        S.cat = e.dataset.v;
        [S.a, S.b] = UNITS[S.cat].def;
      },
      a: (e, S) => {
        S.a = e.dataset.v;
      },
      b: (e, S) => {
        S.b = e.dataset.v;
      },
      swap: (e, S) => {
        [S.a, S.b] = [S.b, S.a];
      },
    },
    ins: {
      v: (e, S) => {
        S.v = e.value;
      },
    },
  };

  U['web-launcher'] = {
    init: () => ({
      q: 'Fasty 设计',
      engines: [
        { k: 'g', n: 'Google', u: 'https://www.google.com/search?q=', on: true, h: 215 },
        { k: 'bd', n: '百度', u: 'https://www.baidu.com/s?wd=', on: true, h: 245 },
        { k: 'gh', n: 'GitHub', u: 'https://github.com/search?q=', on: true, h: 150 },
        { k: 'zh', n: '知乎', u: 'https://www.zhihu.com/search?q=', on: false, h: 215 },
        { k: 'yt', n: 'YouTube', u: 'https://www.youtube.com/results?search_query=', on: true, h: 8 },
      ],
    }),
    html(S) {
      return `<div class="pl-pad"><div class="pl-field"><span>试试搜索</span>${inp('q', S.q, '输入关键词…')}</div><div class="pl-hint">${ic('keyboard')}选中文字后按 <span class="kbd">⌥</span><span class="kbd">S</span> 立即用默认引擎搜索</div>
        <div class="pl-list">${S.engines.map((x, i) => `<div class="pl-item ${x.on ? '' : 'off'}"><span class="pi" style="--h:${x.h};--s:32px">${ic('globe')}</span><div class="meta"><span class="title">${x.n} <span class="kbd">${x.k}</span></span><span class="sub mono">${esc(x.u + encodeURIComponent(S.q))}</span></div>${btn('打开', 'go', 'ghost', i)}${tg('tgl', x.on, i)}</div>`).join('')}</div></div>`;
    },
    acts: {
      tgl: (e, S) => {
        S.engines[+e.dataset.v].on = e.checked;
      },
      go: (e, S, api) => api.toast(`已用 ${S.engines[+e.dataset.v].n} 搜索`),
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
    },
  };

  /* ═════════ 系统 ═════════ */
  U['system-info'] = {
    init: () => ({
      cpu: 34,
      mem: 62,
      net: Array.from({ length: 24 }, () => rnd(10, 60)),
      up: Array.from({ length: 24 }, () => rnd(5, 30)),
    }),
    every: [
      1200,
      (S) => {
        S.cpu = Math.round(Math.max(8, Math.min(92, S.cpu + rnd(-9, 9))));
        S.mem = Math.round(Math.max(40, Math.min(85, S.mem + rnd(-2, 2))));
        S.net = walk(S.net, 4, 80);
        S.up = walk(S.up, 2, 40);
      },
    ],
    html(S) {
      return `<div class="pl-pad pl-scroll"><div class="pl-cards c3"><div class="pl-card c">${ring(S.cpu, `${S.cpu}%`, 'CPU', 215)}<small>Apple M3 Pro · 12 核</small></div><div class="pl-card c">${ring(S.mem, `${S.mem}%`, '内存', 150)}<small>${(S.mem * 0.18).toFixed(1)} / 18 GB</small></div><div class="pl-card c">${ring(41, '41%', '磁盘', 30)}<small>412 / 994 GB</small></div></div>
        <div class="pl-cards c2"><div class="pl-card"><h4>下载 <b>${S.net[S.net.length - 1].toFixed(1)} MB/s</b></h4><div class="spark-big up">${spark(S.net, 280, 50)}</div></div><div class="pl-card"><h4>上传 <b>${S.up[S.up.length - 1].toFixed(1)} MB/s</b></h4><div class="spark-big dn">${spark(S.up, 280, 50)}</div></div></div>
        <div class="pl-card"><h4>设备</h4><div class="kv">${[
          ['型号', 'MacBook Pro 14"'],
          ['芯片', 'Apple M3 Pro'],
          ['系统', 'macOS 15.2'],
          ['运行时间', '3 天 7 小时'],
          ['电池', '87% · 充电中'],
        ]
          .map(([k, v]) => `<span>${k}</span><b>${v}</b>`)
          .join('')}</div></div></div>`;
    },
  };

  const PROCS = [
    ['WindowServer', 412, 14.2, 612],
    ['Cursor Helper', 2381, 9.8, 1840],
    ['Fasty', 1920, 2.4, 186],
    ['Google Chrome', 3320, 7.1, 1420],
    ['Slack', 2760, 3.3, 640],
    ['kernel_task', 0, 5.6, 2210],
    ['Finder', 580, 0.6, 142],
    ['mdworker', 902, 1.2, 96],
  ];
  U['process-manager'] = {
    init: () => ({
      q: '',
      sort: 'cpu',
      rows: PROCS.map(([n, pid, cpu, mem]) => ({ n, pid, cpu, mem })),
      confirm: null,
    }),
    every: [
      1500,
      (S) => {
        S.rows.forEach((r) => {
          r.cpu = Math.max(0, +(r.cpu + rnd(-1.4, 1.4)).toFixed(1));
        });
      },
    ],
    html(S) {
      const q = S.q.toLowerCase();
      const rows = S.rows.filter((r) => !q || r.n.toLowerCase().includes(q)).sort((a, b) => b[S.sort] - a[S.sort]);
      const th = (k, l) =>
        `<button type="button" class="th ${S.sort === k ? 'on' : ''}" data-pa="sort" data-v="${k}">${l}${S.sort === k ? ic('chev') : ''}</button>`;
      return `<div class="toolbar"><label class="sub-in grow">${ic('search')}<input id="q" data-pi="q" value="${esc(S.q)}" placeholder="搜索进程名或 PID" autocomplete="off" /></label><span class="chip">${S.rows.length} 个进程</span></div>
        <div class="pl-pad pl-scroll"><div class="ptable"><div class="pr head"><span>进程</span>${th('cpu', 'CPU')}${th('mem', '内存')}<span></span></div>${rows.map((r) => `<div class="pr"><span class="pn"><b>${r.n}</b><small>PID ${r.pid}</small></span><span class="bar cpu" style="--p:${Math.min(100, r.cpu * 4)}%"><i></i><em>${r.cpu.toFixed(1)}%</em></span><span class="bar mem" style="--p:${Math.min(100, r.mem / 25)}%"><i></i><em>${r.mem} MB</em></span>${r.confirm ? '' : btn('结束', 'kill', 'danger ghost', r.pid)}</div>`).join('')}</div></div>`;
    },
    acts: {
      sort: (e, S) => {
        S.sort = e.dataset.v;
      },
      kill: (e, S, api) => {
        const r = S.rows.find((x) => x.pid === +e.dataset.v);
        S.rows = S.rows.filter((x) => x !== r);
        api.toast(`已结束「${r.n}」`);
      },
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
    },
  };

  const CMDS = [
    ['lock', '锁定屏幕', 'shield', 215, false],
    ['saver', '启动屏保', 'eye', 285, false],
    ['sleep', '睡眠', 'moon', 250, false],
    ['restart', '重新启动', 'rotate', 30, true],
    ['off', '关机', 'settings', 8, true],
    ['trash', '清倒废纸篓', 'trash', 350, true],
    ['eject', '弹出所有磁盘', 'inbox', 150, false],
    ['logout', '注销登录', 'back', 44, true],
  ];
  U['system-control'] = {
    init: () => ({ confirm: null, last: '' }),
    html(S) {
      const c = CMDS.find((x) => x[0] === S.confirm);
      return `<div class="pl-pad"><div class="cmd-grid">${CMDS.map(([id, n, i, h, d]) => `<button type="button" class="cmd ${d ? 'danger' : ''}" data-pa="run" data-v="${id}" style="--h:${h}"><span class="pi" style="--s:42px">${ic(i)}</span><b>${n}</b><span class="kbd">${id}</span></button>`).join('')}</div>${S.last ? `<p class="muted">上次执行：${S.last}</p>` : ''}</div>
        ${c ? `<div class="scrim center"><div class="dialog"><h4>确认「${c[1]}」？</h4><p>此操作会立即影响当前系统，未保存的内容可能丢失。</p><div class="acts">${btn('取消', 'cancel')}${btn(c[1], 'ok', 'primary')}</div></div></div>` : ''}`;
    },
    acts: {
      run: (e, S, api) => {
        const c = CMDS.find((x) => x[0] === e.dataset.v);
        if (c[4]) S.confirm = c[0];
        else {
          S.last = c[1];
          api.toast(`已执行：${c[1]}`);
        }
      },
      cancel: (e, S) => {
        S.confirm = null;
      },
      ok: (e, S, api) => {
        S.last = CMDS.find((x) => x[0] === S.confirm)[1];
        S.confirm = null;
        api.toast(`已执行：${S.last}`);
      },
    },
  };

  U['theme-switch'] = {
    init: () => ({ auto: false, from: '19:00', to: '07:00' }),
    html(S) {
      const dark = document.documentElement.dataset.theme === 'dark';
      return `<div class="pl-pad theme-pg"><div class="theme-hero ${dark ? 'dark' : 'light'}"><div class="orb">${ic(dark ? 'moon' : 'sun')}</div><b>${dark ? '深色模式' : '浅色模式'}</b><span>点击下方按钮即时切换系统外观</span>${btn(dark ? `${ic('sun')}切换到浅色` : `${ic('moon')}切换到深色`, 'toggle', 'primary')}</div>
        <div class="grp"><div class="srow"><div class="info">${ic('clock')}<div><b>日出日落自动切换</b><small>按时间表自动切换外观</small></div></div>${tg('auto', S.auto)}</div>${S.auto ? `<div class="srow"><div class="info">${ic('moon')}<div><b>深色时段</b></div></div><span class="chip">${S.from} → ${S.to}</span></div>` : ''}</div></div>`;
    },
    acts: {
      toggle: (e, S, api) => {
        FP.core.setState('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      },
      auto: (e, S) => {
        S.auto = e.checked;
      },
    },
    noRedraw: true,
  };

  U['plugin-perf-monitor'] = {
    init: () => ({
      rows: [
        'clipboard-history',
        'weather',
        'ai-chat',
        'screenshot',
        'stock-ticker',
        'flip-clock',
        'todo-list',
        'desktop-pet',
      ].map((id) => ({
        id,
        cpu: rnd(0.2, 6),
        mem: Math.round(rnd(30, 220)),
        h: Array.from({ length: 20 }, () => rnd(0, 10)),
      })),
    }),
    every: [
      1500,
      (S) => {
        S.rows.forEach((r) => {
          r.cpu = Math.max(0.1, r.cpu + rnd(-1, 1));
          r.h = walk(r.h, 0, 10);
        });
      },
    ],
    html(S) {
      const tot = S.rows.reduce((a, r) => a + r.mem, 0);
      const rows = [...S.rows].sort((a, b) => b.mem - a.mem);
      return `<div class="pl-pad pl-scroll"><div class="pl-cards c3">${stat('运行中插件', S.rows.length)}${stat('总内存', `${tot} MB`, '上限 1 GB')}${stat('总 CPU', `${S.rows.reduce((a, r) => a + r.cpu, 0).toFixed(1)}%`)}</div>
        <div class="pl-list">${rows.map((r) => `<div class="pl-item">${FP.pi(r.id, 30)}<div class="meta"><span class="title">${FP.byId[r.id].name}</span><span class="sub">内存 ${r.mem} MB · CPU ${r.cpu.toFixed(1)}%</span></div><span class="spark-wrap">${spark(r.h, 90, 26)}</span><div class="bar mem tiny" style="--p:${r.mem / 3}%"><i></i></div>${btn('终止', 'kill', 'ghost danger', r.id)}</div>`).join('')}</div></div>`;
    },
    acts: {
      kill: (e, S, api) => {
        S.rows = S.rows.filter((r) => r.id !== e.dataset.v);
        api.toast(`已终止「${FP.byId[e.dataset.v].name}」`);
      },
    },
  };

  /* ═════════ 网络 ═════════ */
  const geo = (ip) => {
    const n = ip.split('.').reduce((a, b) => a * 31 + (+b || 0), 7);
    const c = [
      ['杭州', '浙江', '中国电信'],
      ['北京', '北京', '中国联通'],
      ['深圳', '广东', '中国移动'],
      ['上海', '上海', '中国电信'],
      ['成都', '四川', '中国联通'],
    ];
    return c[n % c.length];
  };
  U['ip-query'] = {
    init: () => ({ q: '8.8.8.8' }),
    html(S) {
      const g = geo(S.q);
      return `<div class="pl-pad pl-scroll"><div class="pl-cards c3">${stat('本机 IP', '192.168.1.23', '内网 · en0')}${stat('公网 IP', '115.236.18.9', '电信 · 动态')}${stat('网关', '192.168.1.1', '延迟 2ms')}</div>
        <div class="pl-field"><span>查询任意 IP</span><div class="pl-line">${inp('q', S.q, '输入 IP 地址', 'grow')}${btn(`${ic('search')}查询`, 'go', 'primary')}</div></div>
        <div class="pl-card ip-res"><div class="map"><i class="pin">${ic('info')}</i><span class="ring-a"></span><span class="ring-b"></span></div><div class="kv"><span>IP</span><b>${esc(S.q)}</b><span>位置</span><b>${g[1]} · ${g[0]}</b><span>运营商</span><b>${g[2]}</b><span>时区</span><b>Asia/Shanghai (UTC+8)</b></div></div></div>`;
    },
    acts: { go: (e, S, api) => api.toast('查询完成') },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
    },
  };

  U['speed-test'] = {
    init: () => ({ ph: 'idle', pct: 0, ping: [null, null], down: 0, up: 0, cur: 0 }),
    html(S) {
      const label = { idle: '准备就绪', ping: '测试延迟…', down: '测试下载…', up: '测试上传…', done: '测试完成' }[S.ph];
      return `<div class="pl-pad speed-pg"><div class="gauge" style="--p:${Math.min(100, S.cur / 3)}"><svg viewBox="0 0 120 70"><path d="M10 62a50 50 0 0 1 100 0" class="bg" pathLength="100"/><path d="M10 62a50 50 0 0 1 100 0" class="fg" pathLength="100" stroke-dasharray="${Math.min(100, S.cur / 3)} 100"/></svg><div><b>${S.cur.toFixed(0)}</b><small>Mbps</small></div></div>
        <p class="muted center">${label}</p><div class="center">${btn(S.ph === 'idle' || S.ph === 'done' ? (S.ph === 'done' ? '重新测试' : '开始测试') : '测试中…', 'start', 'primary', '')}</div>
        <div class="pl-cards c4">${stat('国内延迟', S.ping[0] ? `${S.ping[0]} ms` : '—')}${stat('国外延迟', S.ping[1] ? `${S.ping[1]} ms` : '—')}${stat('下载', S.down ? `${S.down.toFixed(0)} Mbps` : '—')}${stat('上传', S.up ? `${S.up.toFixed(0)} Mbps` : '—')}</div></div>`;
    },
    acts: {
      start: (e, S, api) => {
        if (S.ph !== 'idle' && S.ph !== 'done') return;
        Object.assign(S, { ph: 'ping', pct: 0, ping: [null, null], down: 0, up: 0, cur: 0 });
        let t = 0;
        api.every(120, () => {
          t++;
          if (S.ph === 'ping') {
            S.cur = rnd(5, 30);
            if (t > 8) {
              S.ping = [Math.round(rnd(8, 18)), Math.round(rnd(120, 190))];
              S.ph = 'down';
              t = 0;
            }
          } else if (S.ph === 'down') {
            S.cur = Math.min(280, S.cur + rnd(8, 40));
            if (t > 22) {
              S.down = S.cur;
              S.ph = 'up';
              t = 0;
              S.cur = 0;
            }
          } else if (S.ph === 'up') {
            S.cur = Math.min(120, S.cur + rnd(4, 18));
            if (t > 18) {
              S.up = S.cur;
              S.ph = 'done';
              S.cur = S.down;
              api.clearEvery();
            }
          }
          api.redraw();
        });
      },
    },
  };

  const PORTS = [
    [3000, 'node', 'LISTEN', 'TCP'],
    [3306, 'mysqld', 'LISTEN', 'TCP'],
    [5173, 'vite', 'LISTEN', 'TCP'],
    [5188, 'python3', 'LISTEN', 'TCP'],
    [6379, 'redis-server', 'LISTEN', 'TCP'],
    [8080, 'java', 'LISTEN', 'TCP'],
    [9229, 'node', 'LISTEN', 'TCP'],
    [1420, 'Fasty', 'LISTEN', 'TCP'],
    [5353, 'mDNSResponder', 'LISTEN', 'UDP'],
  ];
  U['port-scanner'] = {
    init: () => ({ range: '1000-9999', scanning: false, done: true, only: true }),
    html(S) {
      const [a, b] = S.range.split('-').map((x) => parseInt(x, 10));
      const rows = PORTS.filter((p) => (!a || p[0] >= a) && (!b || p[0] <= b) && (!S.only || p[2] === 'LISTEN'));
      return `<div class="toolbar">${inp('range', S.range, '起止端口，如 1000-9999', 'w200')}${btn(S.scanning ? '扫描中…' : `${ic('search')}扫描`, 'scan', 'primary')}<label class="pl-opt">${tg('only', S.only)}<span>仅监听</span></label><span class="grow"></span>${S.done ? `<span class="chip accent">${rows.length} 个结果</span>` : ''}</div>
        ${S.scanning ? `<div class="pl-pad"><div class="prog"><i style="--p:60%"></i></div></div>` : ''}<div class="pl-pad pl-scroll"><div class="ptable"><div class="pr head cols4"><span>端口</span><span>进程</span><span>协议</span><span></span></div>${rows.map((p) => `<div class="pr cols4"><span><b class="mono">${p[0]}</b></span><span>${p[1]}</span><span class="chip ${p[3] === 'TCP' ? 'accent' : ''}">${p[3]}</span>${btn('结束', 'kill', 'ghost danger', p[0])}</div>`).join('') || empty('search', '该范围内没有占用端口')}</div></div>`;
    },
    acts: {
      scan: (e, S, api) => {
        S.scanning = true;
        api.later(900, () => {
          S.scanning = false;
          S.done = true;
          api.redraw();
        });
      },
      only: (e, S) => {
        S.only = e.checked;
      },
      kill: (e, S, api) => api.toast(`已结束占用 ${e.dataset.v} 的进程`),
    },
    ins: {
      range: (e, S) => {
        S.range = e.value;
      },
    },
  };

  const DNS = [
    ['auto', '自动 (DHCP)', '路由器分配', 12],
    ['ali', '阿里 DNS', '223.5.5.5', 18],
    ['tx', '腾讯 DNSPod', '119.29.29.29', 22],
    ['cf', 'Cloudflare', '1.1.1.1', 64],
    ['g', 'Google', '8.8.8.8', 118],
    ['114', '114 DNS', '114.114.114.114', 31],
  ];
  U['dns-switch'] = {
    init: () => ({ cur: 'auto', lat: Object.fromEntries(DNS.map((d) => [d[0], d[3]])) }),
    html(S) {
      return `<div class="toolbar"><span class="muted">当前网络：Wi-Fi · Fasty-5G</span><span class="grow"></span>${btn(`${ic('zap')}全部测速`, 'test')}${btn(`${ic('rotate')}刷新 DNS 缓存`, 'flush')}</div>
        <div class="pl-pad pl-scroll"><div class="pl-list">${DNS.map(([id, n, ip]) => {
          const l = S.lat[id];
          return `<button type="button" class="pl-item btn-row ${S.cur === id ? 'on' : ''}" data-pa="use" data-v="${id}"><span class="radio ${S.cur === id ? 'on' : ''}"></span><div class="meta"><span class="title">${n}</span><span class="sub mono">${ip}</span></div><span class="chip ${l < 30 ? 'ok' : l < 80 ? 'warn' : 'bad'}">${l} ms</span></button>`;
        }).join('')}</div></div>`;
    },
    acts: {
      use: (e, S, api) => {
        S.cur = e.dataset.v;
        api.toast(`已切换到 ${DNS.find((d) => d[0] === S.cur)[1]}`);
      },
      test: (e, S) => {
        DNS.forEach((d) => {
          S.lat[d[0]] = Math.round(d[3] * rnd(0.8, 1.3));
        });
      },
      flush: (e, S, api) => api.toast('已刷新 DNS 缓存'),
    },
  };

  U['hosts-switch'] = {
    init: () => ({
      sel: 'dev',
      schemes: {
        base: { n: '基础', on: true, t: '127.0.0.1  localhost\n::1        localhost' },
        dev: { n: '开发环境', on: true, t: '10.0.0.12  api.fasty.dev\n10.0.0.13  db.fasty.dev' },
        test: { n: '测试环境', on: false, t: '10.0.1.20  api.fasty.dev' },
      },
    }),
    html(S) {
      return `<div class="pl-cols nav-left"><aside class="pl-side">${Object.entries(S.schemes)
        .map(
          ([k, s]) =>
            `<div class="side-row ${S.sel === k ? 'on' : ''}" data-pa="sel" data-v="${k}"><span>${s.n}</span>${tg('tgl', s.on, k)}</div>`,
        )
        .join('')}${btn(`${ic('plus')}新建方案`, 'new', 'ghost')}</aside>
        <div class="pl-main"><div class="toolbar"><b>${S.schemes[S.sel].n}</b><span class="grow"></span>${pill(true, '语法正确')}${btn('应用到系统', 'apply', 'primary')}</div>${ta('t', S.schemes[S.sel].t, '# IP  域名', 'mono-edit')}</div></div>`;
    },
    acts: {
      sel: (e, S) => {
        if (e.dataset.pa !== 'tgl') S.sel = e.dataset.v;
      },
      tgl: (e, S) => {
        S.schemes[e.dataset.v].on = e.checked;
      },
      new: (e, S, api) => api.toast('已新建方案'),
      apply: (e, S, api) => api.toast('已写入 /etc/hosts（需管理员授权）'),
    },
    ins: {
      t: (e, S) => {
        S.schemes[S.sel].t = e.value;
      },
    },
  };

  /* ═════════ 设计 ═════════ */
  const lum = (hexv) => {
    const c = hexv.replace('#', '');
    const [r, g, b] = [0, 2, 4]
      .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const okHex = (s) => /^#[0-9a-f]{6}$/i.test(s);
  U['color-compare'] = {
    init: () => ({ sort: false, colors: ['#007aff', '#ff3b30', '#34c759', '#ffcc00', '#af52de', '#1d1d1f'] }),
    html(S) {
      const all = S.colors.map((c, i) => ({ c, i, ok: okHex(c) }));
      const list = S.sort ? [...all].sort((a, b) => b.ok - a.ok || (a.ok ? lum(b.c) - lum(a.c) : 0)) : all;
      const good = list.filter((x) => x.ok);
      const badge = (r) =>
        `<span class="chip ${r >= 7 ? 'ok' : r >= 4.5 ? 'accent' : r >= 3 ? 'warn' : 'bad'}">${r.toFixed(2)} ${r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA 大字' : '不达标'}</span>`;
      return `<div class="toolbar">${btn(`${ic('plus')}添加颜色`, 'add')}<label class="pl-opt">${tg('sort', S.sort)}<span>按亮度排序</span></label><span class="grow"></span><span class="muted">对比度按 WCAG 2.1 计算</span></div>
        <div class="pl-pad pl-scroll"><div class="color-grid">${list.map(({ c, i, ok }) => `<div class="color-card"><div class="sw" style="${ok ? `background:${c};color:${lum(c) > 0.4 ? '#000' : '#fff'}` : ''}"><b>${ok ? 'Aa 文字' : '无效色值'}</b><span>${esc(c.toUpperCase())}</span></div><div class="cc-body"><div class="pl-line"><input id="c${i}" class="inp" data-pi="col" data-id="${i}" value="${esc(c)}" placeholder="#RRGGBB" autocomplete="off" spellcheck="false" />${ibtn('x', 'del', i)}</div>${ok ? `<div class="cc-row"><small>对白色</small>${badge(contrast(c, '#ffffff'))}</div><div class="cc-row"><small>对黑色</small>${badge(contrast(c, '#000000'))}</div><div class="cc-row"><small>亮度</small><span class="chip">${(lum(c) * 100).toFixed(1)}</span></div>` : '<div class="cc-row"><small>请输入 #RRGGBB</small></div>'}</div></div>`).join('')}</div>
        ${good.length > 1 ? `<div class="pl-card"><h4>前两项对比度</h4><div class="pair"><span style="background:${good[0].c}"></span><span style="background:${good[1].c}"></span>${badge(contrast(good[0].c, good[1].c))}</div></div>` : ''}</div>`;
    },
    acts: {
      add: (e, S) => {
        S.colors.push(
          `#${Math.floor(Math.random() * 0xffffff)
            .toString(16)
            .padStart(6, '0')}`,
        );
      },
      sort: (e, S) => {
        S.sort = e.checked;
      },
      del: (e, S) => {
        S.colors.splice(+e.dataset.v, 1);
      },
    },
    ins: {
      col: (e, S) => {
        S.colors[+e.dataset.id] = e.value;
      },
    },
  };

  U.screenshot = {
    init: () => ({ mode: 'area', tool: 'badge', notes: [], n: 1 }),
    html(S) {
      const modes = [
        ['area', '区域', 'screenshot'],
        ['win', '窗口', 'layers'],
        ['full', '全屏', 'monitor'],
        ['delay', '延时 3s', 'clock'],
      ];
      const tools = [
        ['badge', '序号', 'check'],
        ['rect', '矩形', 'grid'],
        ['text', '文字', 'type'],
        ['blur', '马赛克', 'eye'],
      ];
      return `<div class="pl-pad"><div class="shot-modes">${modes.map(([v, l, i]) => `<button type="button" class="shot-mode ${S.mode === v ? 'on' : ''}" data-pa="mode" data-v="${v}">${ic(i === 'monitor' ? 'eye' : i)}<b>${l}</b></button>`).join('')}${btn(`${ic('screenshot')}开始截图`, 'shot', 'primary')}</div>
        <div class="shot-edit"><div class="toolbar">${tools.map(([v, l, i]) => `<button type="button" class="btn ${S.tool === v ? 'primary' : ''}" data-pa="tool" data-v="${v}">${ic(i)}${l}</button>`).join('')}<span class="grow"></span>${btn('撤销', 'undo', 'ghost')}${btn('清空', 'clr', 'ghost')}${btn(`${ic('copy')}复制`, 'copy')}${btn('保存', 'save', 'primary')}</div>
        <div class="shot-canvas" data-pa="canvas"><div class="fake-app"><i class="tb"></i><i class="sb"></i><i class="ct"></i></div>${S.notes.map((n) => `<span class="ann ann-${n.k}" style="left:${n.x}%;top:${n.y}%">${n.k === 'badge' ? n.n : n.k === 'text' ? '这里需要调整' : ''}</span>`).join('')}</div><p class="muted center">点击画布添加标注</p></div></div>`;
    },
    acts: {
      mode: (e, S) => {
        S.mode = e.dataset.v;
      },
      tool: (e, S) => {
        S.tool = e.dataset.v;
      },
      undo: (e, S) => {
        S.notes.pop();
      },
      clr: (e, S) => {
        S.notes = [];
        S.n = 1;
      },
      shot: (e, S, api) => api.toast('已截图，进入标注'),
      copy: (e, S, api) => api.toast('已复制到剪贴板'),
      save: (e, S, api) => api.toast('已保存到桌面'),
      canvas: (e, S, api, ev) => {
        const r = e.getBoundingClientRect();
        S.notes.push({
          k: S.tool,
          x: ((ev.clientX - r.left) / r.width) * 100 - 3,
          y: ((ev.clientY - r.top) / r.height) * 100 - 3,
          n: S.n++,
        });
      },
    },
  };

  /* ═════════ AI ═════════ */
  const REPLIES = [
    ['图标', '建议应用图标用「闪电」方案：剪影最清晰，16px 下依然可辨。托盘图标同样用实心闪电，随菜单栏明暗自动反色。'],
    ['你好', '你好！我是 Fasty 助手，可以帮你整理设计思路、改写文案或解释代码。'],
    ['', '收到。这是一个演示回复：真实环境中，这里会流式输出模型的回答，并支持 Markdown 与代码块渲染。'],
  ];
  U['ai-chat'] = {
    init: () => ({
      model: 'DeepSeek',
      text: '',
      typing: false,
      msgs: [{ r: 'ai', t: '你好，我是 Fasty 助手。想聊点什么？' }],
      convos: ['图标设计讨论', '周报润色', 'SQL 优化'],
    }),
    html(S) {
      return `<div class="pl-cols nav-left"><aside class="pl-side"><button type="button" class="btn primary" data-pa="new">${ic('plus')}新对话</button>${S.convos.map((c, i) => `<button type="button" class="${i === 0 ? 'on' : ''}">${ic('sparkles')}${c}</button>`).join('')}</aside>
        <div class="pl-main"><div class="toolbar">${seg(
          [
            ['DeepSeek', 'DeepSeek'],
            ['GPT', 'GPT'],
            ['Claude', 'Claude'],
          ],
          S.model,
          'model',
        )}<span class="grow"></span>${btn('清空', 'clear', 'ghost')}</div>
        <div class="chat pl-scroll" id="chat">${S.msgs.map((m) => `<div class="msg ${m.r}"><span class="av">${m.r === 'ai' ? ic('sparkles') : '我'}</span><div class="bub">${esc(m.t)}${m.cur ? '<i class="caret"></i>' : ''}</div></div>`).join('')}</div>
        <div class="chat-in"><input id="in" class="inp" data-pi="in" value="${esc(S.text)}" placeholder="问点什么，回车发送…" autocomplete="off" />${S.typing ? btn(`${ic('x')}停止`, 'stop') : btn(`${ic('enter')}发送`, 'send', 'primary')}</div></div></div>`;
    },
    acts: {
      model: (e, S) => {
        S.model = e.dataset.v;
      },
      clear: (e, S) => {
        S.msgs = [];
      },
      new: (e, S) => {
        S.msgs = [];
      },
      stop: (e, S, api) => {
        api.clearEvery();
        S.typing = false;
        S.msgs.forEach((m) => {
          delete m.cur;
        });
      },
      send: (e, S, api) => {
        const t = S.text.trim();
        if (!t || S.typing) return;
        S.msgs.push({ r: 'me', t });
        S.text = '';
        const full = (REPLIES.find((x) => t.includes(x[0])) || REPLIES[2])[1];
        const m = { r: 'ai', t: '', cur: true };
        S.msgs.push(m);
        S.typing = true;
        let i = 0;
        api.every(28, () => {
          i += 2;
          m.t = full.slice(0, i);
          if (i >= full.length) {
            delete m.cur;
            S.typing = false;
            api.clearEvery();
          }
          api.redraw();
          const c = document.getElementById('chat');
          if (c) c.scrollTop = c.scrollHeight;
        });
      },
    },
    ins: {
      in: (e, S) => {
        S.text = e.value;
      },
    },
    keys: {
      in: (e, S, api) => {
        if (e.key === 'Enter') {
          U['ai-chat'].acts.send(e.target, S, api);
          return true;
        }
      },
    },
  };

  const AIS = [
    ['DeepSeek', '推理与代码', 245],
    ['ChatGPT', '通用对话', 160],
    ['Claude', '长文与分析', 28],
    ['Kimi', '长上下文', 215],
    ['通义千问', '阿里 · 多模态', 275],
    ['文心一言', '百度 · 中文', 225],
    ['豆包', '字节 · 语音', 8],
    ['Gemini', 'Google', 205],
  ];
  const AI_LOGO = { DeepSeek: 'deepseek', ChatGPT: 'chatgpt', Claude: 'claude', Kimi: 'kimi', 通义千问: 'qwen', 文心一言: 'wenxin', 豆包: 'doubao', Gemini: 'gemini' };
  U['ai-portal'] = {
    init: () => ({ q: '', fav: ['DeepSeek', 'Claude'] }),
    html(S) {
      const q = S.q.toLowerCase();
      const list = AIS.filter((a) => !q || a[0].toLowerCase().includes(q) || a[1].includes(q));
      return `<div class="pl-pad fill"><label class="sub-in big">${ic('search')}<input id="q" data-pi="q" value="${esc(S.q)}" placeholder="搜索 AI 服务…" autocomplete="off" /></label><div class="ai-grid pl-scroll">${list.map(([n, d, h]) => `<div class="ai-card"><span class="ai-logo">${AI_LOGO[n] ? `<img src="assets/ai/${AI_LOGO[n]}.svg" alt="${n}" draggable="false" />` : n[0]}</span><b>${n}</b><small>${d}</small><div class="pl-line">${btn('打开', 'open', 'primary', n)}${ibtn('sparkles', 'fav', n, '收藏', S.fav.includes(n) ? 'on' : '')}</div></div>`).join('') || empty('search', '没有匹配的服务')}</div></div>`;
    },
    acts: {
      open: (e, S, api) => api.toast(`正在打开 ${e.dataset.v}`),
      fav: (e, S) => {
        const n = e.dataset.v;
        S.fav = S.fav.includes(n) ? S.fav.filter((x) => x !== n) : [...S.fav, n];
      },
    },
    ins: {
      q: (e, S) => {
        S.q = e.value;
      },
    },
  };

  /* ═════════ 小组件 ═════════ */
  U['flip-clock'] = {
    init: () => ({ sec: true, style: 'flip', prev: '' }),
    every: [1000, () => {}],
    view(S, withCtl) {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      const cur = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
      const old = S.prev;
      S.prev = cur;
      const digit = (c, i) => `<span class="fd ${old && old[i] !== c ? 'flip' : ''}"><i>${c}</i><b>${c}</b></span>`;
      const grp = (a, b) => `<div class="fgrp">${digit(cur[a], a)}${digit(cur[b], b)}</div>`;
      const ctl = withCtl
        ? `<div class="pl-line center">${seg(
            [
              ['flip', '翻页'],
              ['plain', '简约'],
            ],
            S.style,
            'style',
          )}<label class="pl-opt">${tg('sec', S.sec)}<span>显示秒</span></label></div>`
        : '';
      return `<div class="pl-pad clock-pg ${S.style}${withCtl ? '' : ' pop'}"><div class="clock">${grp(0, 1)}<span class="colon">:</span>${grp(2, 3)}${S.sec ? `<span class="colon">:</span>${grp(4, 5)}` : ''}</div><p class="date">${d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</p>${ctl}</div>`;
    },
    html(S) {
      return this.view(S, true);
    },
    pop(S) {
      return this.view(S, false);
    },
    acts: {
      style: (e, S) => {
        S.style = e.dataset.v;
      },
      sec: (e, S) => {
        S.sec = e.checked;
      },
    },
  };

  const HOLI = {
    '1-1': '元旦',
    '2-17': '春节',
    '4-5': '清明',
    '5-1': '劳动节',
    '6-19': '端午',
    '9-25': '中秋',
    '10-1': '国庆',
  };
  const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const dayCN = (n) =>
    n <= 10 ? `初${CN[n]}` : n < 20 ? `十${CN[n - 10]}` : n === 20 ? '二十' : n < 30 ? `廿${CN[n - 20]}` : '三十';
  const lunarParts = (d) => {
    try {
      const s = new Intl.DateTimeFormat('zh-u-ca-chinese', { month: 'long', day: 'numeric' }).format(d);
      const m = s.match(/^(.+?月)\s*(\d+)/);
      if (m) return [m[1], dayCN(+m[2])];
      const m2 = s.match(/^(.+月)(.+?)日?$/);
      if (m2) return [m2[1], m2[2]];
    } catch (e) {
      console.warn('[prototype] 农历计算失败', e);
    }
    return ['', ''];
  };
  const lunarDay = (d) => {
    const [m, day] = lunarParts(d);
    return day === '初一' ? m : day;
  };
  const YI = ['祭祀', '出行', '开业', '签约', '搬家', '整理'],
    JI = ['动土', '远行', '争执', '熬夜'];
  U['lunar-calendar'] = {
    init: () => {
      const n = new Date();
      return { y: n.getFullYear(), m: n.getMonth(), sel: n.getDate() };
    },
    html(S) {
      const first = new Date(S.y, S.m, 1);
      const days = new Date(S.y, S.m + 1, 0).getDate();
      const off = (first.getDay() + 6) % 7;
      const today = new Date();
      const selD = new Date(S.y, S.m, S.sel);
      const cells = [...Array(off).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
      return `<div class="pl-cols cal"><div class="pl-main"><div class="toolbar">${ibtn('back', 'prev')}<b class="cal-title">${S.y} 年 ${S.m + 1} 月</b>${ibtn('chev', 'next')}${btn('今天', 'today')}</div>
        <div class="cal-grid">${['一', '二', '三', '四', '五', '六', '日'].map((w) => `<span class="wk">${w}</span>`).join('')}${cells
          .map((d) => {
            if (!d) return '<span></span>';
            const dt = new Date(S.y, S.m, d);
            const h = HOLI[`${S.m + 1}-${d}`];
            const isT = dt.toDateString() === today.toDateString();
            return `<button type="button" class="day ${d === S.sel ? 'sel' : ''} ${isT ? 'today' : ''} ${dt.getDay() % 6 === 0 ? 'we' : ''}" data-pa="pick" data-v="${d}"><b>${d}</b><small>${h || lunarDay(dt)}</small>${h ? '<i>休</i>' : ''}</button>`;
          })
          .join('')}</div></div>
        <aside class="cal-side"><div class="big">${S.sel}</div><b>${selD.toLocaleDateString('zh-CN', { month: 'long', weekday: 'long' })}</b><span class="muted">农历 ${lunarParts(selD).join('')}</span>
        <div class="yj"><span class="chip ok">宜</span>${YI.slice(S.sel % 3, (S.sel % 3) + 3).join(' · ')}</div><div class="yj"><span class="chip bad">忌</span>${JI.slice(S.sel % 2, (S.sel % 2) + 2).join(' · ')}</div>${btn(`${ic('clock')}添加提醒`, 'remind', 'primary')}</aside></div>`;
    },
    acts: {
      prev: (e, S) => {
        S.m--;
        if (S.m < 0) {
          S.m = 11;
          S.y--;
        }
        S.sel = 1;
      },
      next: (e, S) => {
        S.m++;
        if (S.m > 11) {
          S.m = 0;
          S.y++;
        }
        S.sel = 1;
      },
      today: (e, S) => {
        const n = new Date();
        S.y = n.getFullYear();
        S.m = n.getMonth();
        S.sel = n.getDate();
      },
      pick: (e, S) => {
        S.sel = +e.dataset.v;
      },
      remind: (e, S, api) => api.toast('已添加提醒'),
    },
  };

  const WX = { sun: ['晴', 'sun', 215, 24], cloud: ['多云', 'cloud', 225, 21], rain: ['小雨', 'cloud', 240, 17] };
  U.weather = {
    init: () => ({ k: 'cloud' }),
    html(S) {
      const [n, i, h, t] = WX[S.k];
      const hours = Array.from({ length: 8 }, (_, k) => [
        `${(new Date().getHours() + k) % 24}:00`,
        t + Math.round(Math.sin(k / 2) * 3),
      ]);
      const days = ['今天', '周四', '周五', '周六', '周日', '周一', '周二'].map((d, k) => [
        d,
        t - 6 + (k % 3),
        t + 2 + (k % 4),
      ]);
      return `<div class="pl-pad pl-scroll"><div class="wx-hero" style="--h:${h}"><div><span class="wx-city">${ic('globe')}杭州 · 西湖区</span><div class="wx-t">${t}°</div><b>${n}</b><small>最高 ${t + 4}° · 最低 ${t - 6}°</small></div><div class="wx-ic">${ic(i)}</div></div>
        <div class="pl-cards c4">${stat('体感', `${t - 1}°`)}${stat('湿度', '58%')}${stat('风力', '东北 2 级')}${stat('空气质量', '良 62', '', 'ok')}</div>
        <div class="pl-card"><h4>逐小时</h4><div class="hours">${hours.map(([a, b]) => `<div><small>${a}</small>${ic(i)}<b>${b}°</b></div>`).join('')}</div></div>
        <div class="pl-card"><h4>7 天趋势</h4>${days.map(([d, lo, hi]) => `<div class="day-row"><span>${d}</span>${ic(i)}<small>${lo}°</small><div class="range"><i style="left:${(lo - 8) * 4}%;width:${(hi - lo) * 4}%"></i></div><small>${hi}°</small></div>`).join('')}</div>
        <div class="center">${seg(
          [
            ['sun', '晴'],
            ['cloud', '多云'],
            ['rain', '小雨'],
          ],
          S.k,
          'k',
        )}</div></div>`;
    },
    acts: {
      k: (e, S) => {
        S.k = e.dataset.v;
      },
    },
  };

  const STK = [
    ['600519', '贵州茅台', 1688.0],
    ['000858', '五粮液', 132.6],
    ['300750', '宁德时代', 214.3],
    ['002594', '比亚迪', 268.9],
    ['601318', '中国平安', 47.2],
  ];
  U['stock-ticker'] = {
    init: () => ({
      redUp: true,
      rows: STK.map(([c, n, p]) => ({
        c,
        n,
        p,
        o: p,
        h: Array.from({ length: 20 }, (_, i) => p + Math.sin(i / 2) * p * 0.004),
      })),
    }),
    every: [
      1500,
      (S) => {
        S.rows.forEach((r) => {
          r.p = +(r.p * (1 + rnd(-0.0015, 0.0015))).toFixed(2);
          r.h = [...r.h.slice(1), r.p];
        });
      },
    ],
    rows(S, mini) {
      return S.rows
        .map((r) => {
          const ch = ((r.p - r.o) / r.o) * 100;
          const up = ch >= 0;
          const cls = up === S.redUp ? 'rise' : 'fall';
          return `<div class="pl-item stk"><div class="meta"><span class="title">${r.n}</span><span class="sub mono">${r.c}</span></div>${mini ? '' : `<span class="${cls}">${spark(r.h, 90, 26)}</span>`}<div class="px ${cls}"><b>${r.p.toFixed(2)}</b><small>${up ? '+' : ''}${ch.toFixed(2)}%</small></div></div>`;
        })
        .join('');
    },
    html(S) {
      return `<div class="pl-pad"><div class="toolbar">${seg(
        [
          ['y', '红涨绿跌'],
          ['n', '绿涨红跌'],
        ],
        S.redUp ? 'y' : 'n',
        'up',
      )}<span class="grow"></span><span class="chip ok">交易中 · 每 1.5s 刷新</span></div><div class="pl-list">${this.rows(S, false)}</div></div>`;
    },
    pop(S) {
      return `<div class="pl-list pl-scroll stk-pop">${this.rows(S, true)}</div>`;
    },
    acts: {
      up: (e, S) => {
        S.redUp = e.dataset.v === 'y';
      },
    },
  };

  U['desktop-pet'] = {
    init: () => ({ mood: 'happy', size: 'm', top: true, say: '' }),
    mount(S, api) {
      api.on(document, 'mousemove', (ev) => {
        const el = document.querySelector('.pet');
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / 300));
        const dy = Math.max(-1, Math.min(1, (ev.clientY - (r.top + 40)) / 300));
        el.style.setProperty('--ex', (dx * 5).toFixed(1));
        el.style.setProperty('--ey', (dy * 4).toFixed(1));
      });
    },
    stage(S) {
      const sc = { s: 0.75, m: 1, l: 1.3 }[S.size];
      return `<div class="pet-stage">${S.say ? `<div class="bubble">${S.say}</div>` : ''}<div class="pet ${S.mood}" data-pa="poke" style="--sc:${sc}"><svg viewBox="0 0 200 230"><g class="neck"><rect x="94" y="58" width="12" height="46" rx="5" class="m"/><g class="eyes"><rect x="52" y="22" width="44" height="40" rx="14" class="body"/><rect x="104" y="22" width="44" height="40" rx="14" class="body"/><circle cx="74" cy="42" r="14" fill="#fff"/><circle cx="126" cy="42" r="14" fill="#fff"/><circle class="pup" cx="74" cy="42" r="7"/><circle class="pup" cx="126" cy="42" r="7"/></g></g><rect x="46" y="98" width="108" height="80" rx="14" class="body"/><rect x="62" y="116" width="76" height="34" rx="8" class="panel"/><circle cx="78" cy="133" r="5" class="led"/><rect x="92" y="130" width="34" height="6" rx="3" class="m"/><rect x="26" y="112" width="18" height="46" rx="8" class="arm l"/><rect x="156" y="112" width="18" height="46" rx="8" class="arm r"/><rect x="30" y="176" width="62" height="34" rx="12" class="m"/><rect x="108" y="176" width="62" height="34" rx="12" class="m"/><g class="wheels"><circle cx="48" cy="195" r="5" class="wh"/><circle cx="76" cy="195" r="5" class="wh"/><circle cx="124" cy="195" r="5" class="wh"/><circle cx="152" cy="195" r="5" class="wh"/></g></svg></div></div>`;
    },
    html(S) {
      return `<div class="pl-pad pet-pg">${this.stage(S)}<div class="pl-line center">${seg(
        [
          ['happy', '开心'],
          ['sleep', '睡觉'],
          ['wow', '惊讶'],
        ],
        S.mood,
        'mood',
      )}${seg(
        [
          ['s', '小'],
          ['m', '中'],
          ['l', '大'],
        ],
        S.size,
        'size',
      )}<label class="pl-opt">${tg('top', S.top)}<span>保持置顶</span></label></div><p class="muted center">移动鼠标，它的眼睛会跟着你；点击它试试</p></div>`;
    },
    pop(S) {
      return `<div class="pet-pg pet-pop">${this.stage(S)}</div>`;
    },
    acts: {
      mood: (e, S) => {
        S.mood = e.dataset.v;
        S.say = '';
      },
      size: (e, S) => {
        S.size = e.dataset.v;
      },
      top: (e, S) => {
        S.top = e.checked;
      },
      poke: (e, S, api) => {
        S.say = ['你好呀～', '别戳啦！', '今天也要加油', 'Fasty 真快！'][Math.floor(Math.random() * 4)];
        api.redraw();
        api.later(1600, () => {
          S.say = '';
          api.redraw();
        });
      },
    },
  };

  FP.PLUGIN_IDS_WITH_UI = Object.keys(U);
})();
