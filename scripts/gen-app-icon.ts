// @author ixxxxoooo
// 应用图标生成脚本：由矢量源（闪电 + 圆角方块渐变）生成 src-tauri/icons 下全套资源，
// 以及菜单栏托盘模板图。需要 rsvg-convert（brew install librsvg）与 @tauri-apps/cli。
// 用法：npx tsx scripts/gen-app-icon.ts（或 pnpm gen-icon）

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ICON_DIR = join(ROOT, 'src-tauri', 'icons');
const SOURCE_DIR = join(ICON_DIR, 'source');

/** 画布与图标主体（macOS 规范：主体约占 80% 画布） */
const CANVAS = 1024;
const BODY_CENTER = 512;
const BODY_HALF = 412;
/** 超椭圆指数（macOS 连续圆角近似） */
const SQUIRCLE_N = 5;
const SQUIRCLE_STEPS = 160;

/** 品牌渐变：强调色 → 偏紫 */
const GRADIENT_TOP = '#0a84ff';
const GRADIENT_BOTTOM = '#4b3fe0';

/** 生成超椭圆路径 */
function squirclePath(): string {
  const points: string[] = [];
  for (let i = 0; i < SQUIRCLE_STEPS; i++) {
    const t = (i / SQUIRCLE_STEPS) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = BODY_CENTER + BODY_HALF * Math.sign(c) * Math.abs(c) ** (2 / SQUIRCLE_N);
    const y = BODY_CENTER + BODY_HALF * Math.sign(s) * Math.abs(s) ** (2 / SQUIRCLE_N);
    points.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${points.join('L')}Z`;
}

/** 闪电字形（白色，圆角描边加粗） */
const BOLT
  = '<path d="M596 168 336 566h176l-62 290 258-412H532Z" fill="#fff" stroke="#fff" stroke-width="30" stroke-linejoin="round"/>';

/** 应用图标 SVG */
function buildAppIconSvg(): string {
  const body = squirclePath();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">
  <defs>
    <linearGradient id="bg" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${GRADIENT_TOP}"/><stop offset="1" stop-color="${GRADIENT_BOTTOM}"/></linearGradient>
    <linearGradient id="hl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity=".28"/></filter>
    <clipPath id="clip"><path d="${body}"/></clipPath>
  </defs>
  <path d="${body}" fill="url(#bg)"/>
  <g clip-path="url(#clip)"><rect width="${CANVAS}" height="520" fill="url(#hl)"/></g>
  <path d="${body}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>
  <g filter="url(#sh)">${BOLT}</g>
</svg>
`;
}

/** 托盘模板图（单色黑，macOS 按菜单栏明暗自动反色）：normal / paused */
function buildTraySvg(paused: boolean): string {
  const slash = paused ? '<path d="M2.5 15.5 15.5 2.5" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">
  <path d="M10.6 1.4 4.2 10.2h4.3L7.4 16.6l6.4-8.8H9.5Z" fill="#000" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/>${slash}
</svg>
`;
}

/** 调用 rsvg-convert 渲染 PNG */
function renderPng(svgPath: string, pngPath: string, size: number): void {
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', pngPath, svgPath]);
}

function main(): void {
  mkdirSync(SOURCE_DIR, { recursive: true });
  const appSvg = join(SOURCE_DIR, 'app-icon.svg');
  writeFileSync(appSvg, buildAppIconSvg());
  const master = join(SOURCE_DIR, 'app-icon-1024.png');
  renderPng(appSvg, master, CANVAS);

  // 由 1024 母版交给 tauri icon 生成 icns / ico / Square*Logo 等，仅挑选项目已使用的文件
  const tmp = mkdtempSync(join(tmpdir(), 'fasty-icon-'));
  execFileSync(join(ROOT, 'node_modules', '.bin', 'tauri'), ['icon', master, '--output', tmp], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  const files = [
    '32x32.png',
    '128x128.png',
    '128x128@2x.png',
    'icon.png',
    'icon.icns',
    'icon.ico',
    'Square30x30Logo.png',
    'Square44x44Logo.png',
    'Square71x71Logo.png',
    'Square89x89Logo.png',
    'Square107x107Logo.png',
    'Square142x142Logo.png',
    'Square150x150Logo.png',
    'Square284x284Logo.png',
    'Square310x310Logo.png',
    'StoreLogo.png',
  ];
  for (const f of files) copyFileSync(join(tmp, f), join(ICON_DIR, f));

  // 托盘模板图：18pt（@1x 18px，@2x 36px，Tauri 使用 36px 即可保证 Retina 清晰）
  for (const [name, paused] of [
    ['tray-template', false],
    ['tray-template-paused', true],
  ] as const) {
    const svg = join(SOURCE_DIR, `${name}.svg`);
    writeFileSync(svg, buildTraySvg(paused));
    renderPng(svg, join(ICON_DIR, `${name}.png`), 36);
  }
  // eslint-disable-next-line no-console -- 脚本输出
  console.log('应用图标与托盘图标已生成：', ICON_DIR);
}

main();
