# Fasty UI 规范（UI Guidelines）

> 本文档是 Fasty **UI / 视觉 / 交互的唯一权威规范**。
> `AGENTS.md` 与 `.cursor/rules/project-conventions.mdc` 的「CSS 与设计系统规范」为本文档的摘要，冲突时以本文档为准。
> 所有内置插件（`plugins/{id}/`）与宿主 UI 必须遵循；外部第三方插件在沙箱内自行实现，但建议对齐同一套 token 与质感。

---

## 目录

1. [设计原则](#1-设计原则)
2. [视觉参考体系](#2-视觉参考体系)
3. [Design Tokens](#3-design-tokens)
4. [组件规范](#4-组件规范)
5. [macOS 原生交互规范](#5-macos-原生交互规范)
6. [布局与响应式](#6-布局与响应式)
7. [键盘与无障碍](#7-键盘与无障碍)
8. [代码与命名规范](#8-代码与命名规范)
9. [反模式清单](#9-反模式清单)
10. [现状差距与迁移建议](#10-现状差距与迁移建议)
11. [交付 Checklist](#11-交付-checklist)

---

## 1. 设计原则

Fasty 是 **macOS 原生效率启动器**，UI **绝不允许**呈现传统 Web 后台感。

| 原则               | 含义                                   |
| ------------------ | -------------------------------------- |
| **Compact**        | 紧凑布局，信息密度高，避免大留白       |
| **Minimal**        | 最少视觉元素，装饰服务于功能           |
| **Focused**        | 聚焦当前任务，不做多面板 Dashboard     |
| **Keyboard First** | 全流程可键盘操作，鼠标是补充           |
| **Content First**  | 内容优先于装饰，数据可读性高于视觉特效 |

**禁止**：大量 Card 堆叠、Banner / Hero、传统 Admin Sidebar、大面积渐变、复杂 Dashboard、无意义动画、全页面玻璃模糊。

---

## 2. 视觉参考体系

| 来源            | 负责领域                                                     |
| --------------- | ------------------------------------------------------------ |
| **Raycast**     | 信息布局、Search、Command、Action、键盘交互                  |
| **Apple macOS** | 层级、材质、间距、动效、窗口、Toolbar、Sidebar、Context Menu |
| **shadcn-vue**  | 基础组件、Accessibility、交互行为、组件架构                  |

### Liquid Glass 使用边界

遵循 macOS 26 Liquid Glass 方向，但目标是 `Material + Hierarchy + Depth + Transparency + Motion`，**不是** `Blur + Blur + Blur`。

- ✅ 仅用于结构性 UI：Launcher 主窗口、Toolbar / Navigation、Sidebar、Popover / Floating Controls、Command Panel。
- ❌ 禁止用于全页面覆盖或正文内容区；内容区域必须保持清晰、稳定、可读。

---

## 3. Design Tokens

**Token 定义源**：`src/assets/main.css`（`:root` / `:root.light` / `:root.dark` / `prefers-color-scheme`）。
**硬规则：业务代码禁止硬编码颜色、圆角、阴影、字号、时长；一律引用 token。**

### 3.1 颜色（Colors）

| Token                    | 浅色                 | 深色                    | 用途                                         |
| ------------------------ | -------------------- | ----------------------- | -------------------------------------------- |
| `--color-bg-primary`     | `#ffffff`            | `#1c1c1e`               | 主背景                                       |
| `--color-bg-secondary`   | `#f5f5f7`            | `#2c2c2e`               | 次级背景 / 卡片                              |
| `--color-bg-tertiary`    | `#e8e8ed`            | `#3a3a3c`               | 三级背景 / hover                             |
| `--color-text-primary`   | `#1d1d1f`            | `#f5f5f7`               | 主文本                                       |
| `--color-text-secondary` | `#6e6e73`            | `#98989d`               | 次文本                                       |
| `--color-text-tertiary`  | `#86868b`            | `#6e6e73`               | 辅助 / 占位                                  |
| `--color-text-muted`     | `#86868b`            | `#98989d`               | 柔和次要文本（深色下比 tertiary 更亮、可读） |
| `--color-accent`         | `#007aff`            | `#0a84ff`               | 品牌主色 / 选中                              |
| `--color-accent-hover`   | `#0056b3`            | `#409cff`               | 主色 hover                                   |
| `--color-border`         | `#d2d2d7`            | `#38383a`               | 常规边框                                     |
| `--color-border-light`   | `#e5e5ea`            | `#48484a`               | 轻量分隔线                                   |
| `--color-success`        | `#34c759`            | 同                      | 成功                                         |
| `--color-warning`        | `#ff9500`            | 同                      | 警告                                         |
| `--color-error`          | `#ff3b30`            | 同                      | 错误 / 危险                                  |
| `--color-on-accent`      | `#ffffff`            | 同                      | 强调色背景上的前景（按钮文字 / 图标 / 徽标） |
| `--color-caret`          | `rgba(29,29,31,.52)` | `rgba(245,245,247,.58)` | 输入光标                                     |
| `--color-fill-hover`     | `rgba(60,60,67,.06)` | `rgba(235,235,245,.07)` | 交互填充层（hover），叠加于任意背景          |
| `--color-fill-active`    | `rgba(60,60,67,.11)` | `rgba(235,235,245,.12)` | 交互填充层（按下 / 选中弱态）                |
| `--color-separator`      | `rgba(60,60,67,.12)` | `rgba(84,84,88,.55)`    | 发丝分隔线 / 细边框（配合 `0.5px`）          |
| `--color-accent-soft`    | accent 12%           | 同                      | 强调色柔和底（选中导航、聚焦光晕）           |
| `--color-accent-ring`    | accent 45%           | 同                      | 键盘焦点环 / hover 描边                      |
| `--color-surface-glass`  | bg-primary 82%       | 同                      | 浮层材质底色（配合 `.surface-glass` 模糊）   |
| `--color-scrim`          | `rgba(0,0,0,.28)`    | `rgba(0,0,0,.5)`        | 模态遮罩                                     |

**语义色使用约定**：

- 危险 / 删除 / 失败统一使用 `--color-error`（**不要**新造 `--color-danger`；现存 `--color-danger` 见 [§10](#10-现状差距与迁移建议)）。
- 强调色背景（accent / 渐变按钮 / 选中行）上的文字与图标统一用 `--color-on-accent`，不要写死 `#fff`。
- 深色模式下 `--color-text-tertiary` 偏暗，正文旁的柔和说明文字用 `--color-text-muted`。
- 半透明叠加统一用 `color-mix(in srgb, var(--color-accent) 12%, transparent)`，不要写死 rgba。
- 唯一豁免：Canvas / `conic-gradient` 等运行时计算的色值，须加注释 `// Canvas 绘图需要，非主题色`。

### 3.2 字体（Typography）

字体族：

- 正文 `--font-sans`：`-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif`
- 等宽 `--font-mono`：`'SF Mono', SFMono-Regular, Menlo, monospace`

字号档位（基于现有代码实际使用，**11/12/13px 为主力**）：

| Token         | 值   | 典型用途                  |
| ------------- | ---- | ------------------------- |
| `--text-2xs`  | 10px | 角标、极小标签            |
| `--text-xs`   | 11px | 辅助说明、元信息          |
| `--text-sm`   | 12px | 次要正文、列表副标题      |
| `--text-base` | 13px | **默认正文 / 列表主文本** |
| `--text-md`   | 14px | 强调正文、输入框          |
| `--text-lg`   | 16px | 小标题                    |
| `--text-xl`   | 18px | 区块标题                  |
| `--text-2xl`  | 20px | 页面标题                  |

字重：`--weight-regular(400)` / `--weight-medium(500)` / `--weight-semibold(600)` / `--weight-bold(700)`。默认正文 13px，标题与强调用 500/600，禁止滥用 700。

行高：`--leading-tight(1.3)` / `--leading-snug(1.4)` / `--leading-normal(1.5)` / `--leading-relaxed(1.6)`。UI 文本 1.4，长文正文 1.5~1.6。

### 3.3 间距（Spacing）

以 **4px 为基准**，允许 2px 微调。token 命名对应像素值：

| Token       | 值   | Token        | 值   |
| ----------- | ---- | ------------ | ---- |
| `--space-1` | 2px  | `--space-6`  | 12px |
| `--space-2` | 4px  | `--space-8`  | 16px |
| `--space-3` | 6px  | `--space-10` | 20px |
| `--space-4` | 8px  | `--space-12` | 24px |
| `--space-5` | 10px |              |      |

> 布局间距优先用 Tailwind utility（`p-2`、`gap-1.5` 等），复杂/动态间距用 scoped CSS + token。禁止同一属性在 Tailwind 与 scoped CSS 重复定义。

### 3.4 圆角（Radius）

| Token         | 值   | 用途               |
| ------------- | ---- | ------------------ |
| `--radius-sm` | 4px  | 标签、小控件       |
| `--radius-md` | 8px  | 按钮、输入框、卡片 |
| `--radius-lg` | 12px | 面板、Popover      |
| `--radius-xl` | 16px | 窗口、主容器       |

### 3.5 阴影与层级（Shadow / Elevation）

| Token             | 用途                                         |
| ----------------- | -------------------------------------------- |
| `--shadow-sm`     | 轻量悬浮                                     |
| `--shadow-md`     | Popover / 下拉                               |
| `--shadow-lg`     | 模态                                         |
| `--shadow-window` | 窗口多层柔和阴影（Raycast / Spotlight 风格） |

层级约定（z-index）：内容 `0` → 吸顶工具栏 `10` → 下拉/菜单 `100` → Popover `1000` → 模态 `2000` → Context Menu / Toast `3000`。禁止使用魔法数字以外的随机值。

### 3.6 模糊（Blur）

| Token       | 值   | 用途              |
| ----------- | ---- | ----------------- |
| `--blur-sm` | 8px  | 轻量材质          |
| `--blur-md` | 16px | Toolbar / Popover |
| `--blur-lg` | 24px | 窗口级材质        |

### 3.7 动效（Motion）

| Token               | 值                               | 用途                       |
| ------------------- | -------------------------------- | -------------------------- |
| `--duration-fast`   | 0.12s                            | hover / 颜色变化           |
| `--duration-normal` | 0.18s                            | 默认过渡                   |
| `--duration-slow`   | 0.24s                            | 面板展开 / 位移            |
| `--ease-standard`   | `cubic-bezier(0.4,0,0.2,1)`      | 通用缓动                   |
| `--ease-emphasized` | `cubic-bezier(0.16,1,0.3,1)`     | macOS 风格出场（当前主用） |
| `--ease-spring`     | `cubic-bezier(0.34,1.56,0.64,1)` | 弹性反馈                   |

全局已内置 `prefers-reduced-motion` 降级；可复用工具类：`.press`（按压缩放反馈）、`.surface-glass`（浮层材质）、`.surface-in`（浮层入场）。

原则：动效服务于状态变化，**禁止无意义动画**；列表项不做逐项入场动画；时长超过 0.3s 需有明确理由。

### 3.8 图标（Icon）

统一使用 `lucide-vue-next`，插件图标必须在 `src/utils/pluginIcons.ts` 的 `pluginIconMap` 注册。

| Token       | 值   | 用途             |
| ----------- | ---- | ---------------- |
| `--icon-xs` | 12px | 内联角标         |
| `--icon-sm` | 14px | 列表行、按钮默认 |
| `--icon-md` | 16px | 工具栏           |
| `--icon-lg` | 20px | 空状态 / 强调    |

### 3.9 主题与深浅色

- 三套定义：`:root`（浅色默认）、`:root.dark`（显式深色）、`:root.light`（显式浅色），并保留 `prefers-color-scheme: dark` 跟随系统。
- 新增 token 必须**同时**补齐浅色 / 深色两套值；深色不是简单反色，需单独调校对比度。
- 利用 CSS 层叠继承精简，避免三套大段重复赋值。
- 所有新组件必须在深浅两种模式下自测，禁止只在一种模式下可见可用。

---

## 4. 组件规范

### 4.1 公共组件（必须复用）

| 组件                             | 用途                                    |
| -------------------------------- | --------------------------------------- |
| `common/AppContextMenu.vue`      | 统一 macOS 原生风格右键菜单（全局挂载） |
| `common/AppSelect.vue`           | 统一下拉选择                            |
| `common/FileIcon.vue`            | 文件类型图标                            |
| `plugin/PluginErrorBoundary.vue` | 插件崩溃兜底占位                        |
| `plugin/PluginContextMenu.vue`   | 插件区右键菜单                          |

> 2+ 个插件使用相同 UI 交互（复制反馈、阈值着色、空状态占位等）时，必须抽象到 `src/components/common/`，禁止各插件重复实现。

### 4.2 通用 UI 约定

- **选中 / 悬停层次**：列表与导航 hover 用 `--color-fill-hover`，按下用 `--color-fill-active`；选中的主列表行用 accent 实底 + `--color-on-accent`，侧栏等次要导航用 `--color-accent-soft` + accent 文字。分隔线统一 `0.5px solid var(--color-separator)`。
- **设置页**：分组为 `--color-bg-secondary` 圆角卡片，行间发丝线；开关为 38×22 的 macOS 尺寸，滑块带弹性缓动。
- **浮层**（右键菜单、下拉、Popover）：使用 `--color-surface-glass` + `backdrop-filter` + `--shadow-lg`，入场 ≤0.24s，原点贴近触发源。
- **按钮**：默认 `--radius-md`、`--text-sm/base`、hover 用 `--color-bg-tertiary` 或 accent 12% 叠加；主操作按钮用 `--color-accent`。
- **输入框**：`caret-color: var(--color-caret)`；聚焦描边用 `--color-accent`；必须支持文本选择（见 §5）。
- **列表行**：选中态用 accent 低透明度底 + accent 文本；hover 态用 `--color-bg-tertiary`；行高紧凑（`--space-4` ~ `--space-6` 内边距）。
- **空状态**：居中图标（`--icon-lg`）+ `--color-text-tertiary` 说明文案，文案必须 i18n。
- **加载态**：优先骨架屏或轻量 spinner，禁止整页白屏。
- **反馈**：复制等瞬时操作使用轻量 inline 反馈（约 1.5s），禁止滥用全屏 Toast。

---

## 5. macOS 原生交互规范

> 完整规则见 `AGENTS.md` §5「macOS 原生桌面交互规范」，此处为 UI 侧要点。

1. **彻底封禁 WebView 原生右键与调试行为**：开发与生产环境一致；禁止浏览器原生右键菜单（Reload / Inspect / View Source / Back-Forward）；拦截 `Cmd/Ctrl+R`、`F5`、`Cmd+Option+I`、`Ctrl+Shift+I`、`F12`、`Cmd+U` 等。
2. **文本选择分级**：
   - 普通 UI 文本、按钮、菜单、导航、标题：`user-select: none`；
   - 表单控件（input / textarea / contenteditable / CodeMirror）：强制 `user-select: text` + `caret-color: var(--color-caret)`；
   - 数据内容（SQL / JSON / 日志 / 代码 / 错误 / URL / 文件路径 / ID / AI 气泡）：必须支持划选与 `Cmd/Ctrl+C`。
   - 分级规则在 `src/assets/main.css` 统一维护，新类型数据区需追加到对应选择器分组。
3. **原生质感右键菜单**：普通区域静默；输入框 / 链接 / 数据区 / 选区使用 `AppContextMenu`（Cut / Copy / Paste / Select All / Open Link）；不得影响系统编辑快捷键。

---

## 6. 布局与响应式

- 主窗口为固定尺寸的紧凑启动器，**不做网页式响应式断点**；内容超出以滚动或虚拟列表处理。
- **紧凑模式**：`html.compact` 下统一收窄 padding / 字号（见 `main.css`），新增可紧凑化的布局需同步补充对应规则。
- 溢出裁剪：根容器 `overflow: hidden` + `border-radius: var(--radius-xl)`；裸壳窗口（pin / super-panel / 截图编辑器）通过 `html.is-bare-shell` 取消圆角与实底。
- 大列表（> 50 项）使用虚拟列表；滚动条统一为「默认隐藏、hover/滚动淡入」的细胶囊样式（已在 `main.css` 全局定义，禁止组件内自定义滚动条）。

---

## 7. 键盘与无障碍

- 所有可交互元素必须可 Tab 聚焦，且具备可见 focus 态（accent 描边）。
- 键盘导航优先：`↑/↓` 选择、`Enter` 执行、`Esc` 返回、`⌘K` Action Panel、`⌘,` 设置。
- 图标按钮必须有 `aria-label` 或 tooltip；纯装饰图标加 `aria-hidden`。
- 颜色不得作为唯一信息载体（状态同时用图标 / 文本）。
- 对比度：正文文本对比度 ≥ 4.5:1。

---

## 8. 代码与命名规范

1. **禁止硬编码视觉参数**：颜色、圆角、阴影、字号、时长、模糊一律引用 token。
2. **动态样式用 token**：`:style` 绑定中的颜色通过 `var()` 或 `getComputedStyle` 读取，禁止写死 hex/rgb。
3. **静态内联 style 改 class**：`style="flex: 1"` 等固定布局改为 Tailwind utility 或 scoped class。
4. **Style 块外提**：`<style scoped>` 超过 200 行时提取为同目录 `{ComponentName}.css` 并 `@import`。
5. **禁止 `:deep()` 穿透**：封装第三方库（CodeMirror / TipTap）除外，且须注释说明。
6. **Tailwind 与 scoped CSS 共存**：布局 / 间距 / flex-grid 优先 Tailwind；复杂动画、伪元素、token 引用用 scoped CSS；禁止同属性双写。
7. **组件命名**：Vue 组件 PascalCase，composable `use*`，工具 `*Utils.ts`，常量 UPPER_SNAKE_CASE。
8. **i18n**：所有用户可见文案走 `t('key')`，中英双份同步（`src/locales/zh-CN.ts` / `en-US.ts`），禁止硬编码。
9. **`@author ixxxxoooo`** 置于文件首行。

---

## 9. 反模式清单

| ❌ 禁止                            | ✅ 正确                                                        |
| ---------------------------------- | -------------------------------------------------------------- |
| `color: #007aff;`                  | `color: var(--color-accent);`                                  |
| `border-radius: 7px;`              | `border-radius: var(--radius-md);`                             |
| `font-size: 13px;`                 | `font-size: var(--text-base);`                                 |
| `transition: all 0.15s;`           | `transition: all var(--duration-normal) var(--ease-standard);` |
| `background: rgba(0,0,0,.05);`     | `background: var(--color-bg-tertiary);` 或 `color-mix(...)`    |
| `:deep(.child) { ... }`            | 通过 props / CSS 变量向子组件传样式                            |
| 全页面 `backdrop-filter` 玻璃覆盖  | 仅结构性 UI 使用模糊材质                                       |
| 列表逐项入场动画                   | 仅对状态变化做过渡                                             |
| 组件内自定义 `::-webkit-scrollbar` | 使用全局滚动条样式                                             |

---

## 10. 现状差距与迁移建议

> 以下为 2026-09 审计时点的客观数据，用于指导渐进式收敛，不要求一次性重构。

1. **硬编码色值**：`main.css` 之外存在约 **638 处** hex/rgb 硬编码，但分布高度集中，**不能一概视为违规、更不可无脑批量替换**：
   - **已迁移**：`src/components/super-panel/` 已完成 token 化（原 104 处硬编码 → 仅剩品牌色 / 暗色文字档 / 渐变，见下）。做法：浅色值映射到全局 token，删除冗余的 `:root.dark` 覆盖，由 token 自动切换；无法精确映射的深/浅表面（`#2c2c2e`/`#3a3a3c`/`#ffffff`）分别映射到 `--color-bg-secondary`/`--color-bg-tertiary`/`--color-bg-primary`。已通过深浅双模式对比度校验。
   - **待迁移的自建主题**：`plugins/novel-reader/`（96 处，阅读器专属主题）、`plugins/sticky-notes/`（95 处，便签专属调色板，深色用专属青色 `#38bdf8`）。这些是**有意的独立主题**，其浅色值虽与全局 token 相同，但深色映射并不一致，直接替换会改变深色外观——**必须逐组件核对后再迁移**。
   - **`var(--token, #hex)` 兜底**：约 30 处，token 已使用，hex 仅作 fallback，优先级最低。
   - **调色板 / Canvas / 注入脚本（豁免）**：`useScreenshotShapes.ts`（取色板）、`mermaidUtils.ts`（Canvas fill）、`capsuleInjectionScript.ts`（注入第三方页面）等属数据或跨上下文场景。
   - **真正需修的不一致**：同一语义在不同位置混用硬编码与 token（如 `text-diff`、`lunar-calendar` 中 `.same` 用 `var(--color-success)` 而 `.added` 写死 `#34c759`）——**此类已修复**。
   - 建议：**新增代码零硬编码**；存量以「自建主题组件」为迁移单元逐个处理，每次迁移前后做浅 / 深双模式比对，禁止全局正则替换。
   - **保留的组件专属色**（合理）：`super-panel` 中翻译紫 `#5856d6`、词典绿 `#10b981`、AI 紫 `#8b5cf6` 及其渐变/暗色变体，以及暗色文字档 `#48484a`/`#d1d1d6`。此类应在组件内集中定义，不得散落。
2. **Token 缺失**：规范宣称的 Typography / Spacing / Motion / Blur / Opacity 此前未定义，导致字号、时长全部硬编码。**本次已补齐到 `main.css`**，新代码必须使用。
3. **语义色不一致**：代码中存在 `--color-danger`（fallback `#ef4444`）、`--color-text-quaternary`、`--color-border-subtle`、`--color-bg-surface` 等**未在全局定义**的 token，靠 `var(--x, fallback)` 兜底。
   - 建议统一到全局：危险色收敛为 `--color-error`；其余按需正式定义或删除 fallback，避免同一语义多套值。
4. **字号离散**：实际使用 9~24px 共 20+ 档，收敛到 §3.2 的档位表。
5. **时长离散**：实际使用 0.08~3s，UI 交互收敛到 fast/normal/slow 三档。

---

## 11. 交付 Checklist

新功能 / 新插件提交前逐项自查：

- [ ] 无硬编码颜色 / 圆角 / 阴影 / 字号 / 时长（全部引用 token）
- [ ] 浅色 + 深色双模式自测通过
- [ ] 文案全部 i18n，中英双份已同步
- [ ] 普通 UI 禁选、表单/数据区可划选，右键菜单行为符合 §5
- [ ] 键盘可完整操作，focus 态可见
- [ ] 图标已在 `pluginIcons.ts` 注册（插件场景）
- [ ] 无 `:deep()` 穿透、无静态内联 style、无组件内自定义滚动条
- [ ] `<style scoped>` ≤ 200 行，超出已外提
- [ ] `pnpm test` / `pnpm build` / `pnpm lint` 全部通过

---

## 附：Token 速查（复制即用）

```css
/* 颜色 */
var(--color-bg-primary) var(--color-bg-secondary) var(--color-bg-tertiary)
var(--color-text-primary) var(--color-text-secondary) var(--color-text-tertiary) var(--color-text-muted)
var(--color-accent) var(--color-accent-hover)
var(--color-border) var(--color-border-light)
var(--color-success) var(--color-warning) var(--color-error)
var(--color-on-accent) var(--color-caret)

/* 字号 / 字重 / 行高 */
var(--text-2xs) var(--text-xs) var(--text-sm) var(--text-base) var(--text-md) var(--text-lg) var(--text-xl) var(--text-2xl)
var(--weight-regular) var(--weight-medium) var(--weight-semibold) var(--weight-bold)
var(--leading-tight) var(--leading-snug) var(--leading-normal) var(--leading-relaxed)

/* 间距 / 圆角 */
var(--space-1) var(--space-2) var(--space-3) var(--space-4) var(--space-5) var(--space-6) var(--space-8) var(--space-10) var(--space-12)
var(--radius-sm) var(--radius-md) var(--radius-lg) var(--radius-xl)

/* 阴影 / 模糊 / 图标 */
var(--shadow-sm) var(--shadow-md) var(--shadow-lg) var(--shadow-window)
var(--blur-sm) var(--blur-md) var(--blur-lg)
var(--icon-xs) var(--icon-sm) var(--icon-md) var(--icon-lg)

/* 动效 */
var(--duration-fast) var(--duration-normal) var(--duration-slow)
var(--ease-standard) var(--ease-emphasized) var(--ease-spring)
```
