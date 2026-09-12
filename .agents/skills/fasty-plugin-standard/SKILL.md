---
name: fasty-plugin-standard
description: Fasty plugin development and architectural standards. Use whenever creating, refactoring, auditing, or developing built-in or external plugins for Fasty.
---

# Fasty 插件开发与架构规范（fasty-plugin-standard）

> 本 Skill 是 Fasty 项目中新增、重构或审核插件时的**官方权威参考标准**。  
> 任何插件开发必须严格遵循本规范。

> **术语说明**：`plugin.json` 即插件的 manifest（清单文件），代码中的 `PluginManifest` 类型（`src/types/plugin.ts`）指代其结构。文件名用业务语义 `plugin.json`，类型/字段沿用行业通用术语 `manifest`，二者等价、不冲突。

---

## 核心架构原则：双轨制（Dual-Track）

Fasty 采用**双轨制插件架构**：

1. **内置插件（Built-in Plugins）**：随主工程编译交付，主打**0ms 秒开、无白屏、macOS 原生沉浸质感与深度系统级能力**；
2. **外部插件（External Plugins）**：社区/第三方开发，主打**沙箱安全隔离、跨技术栈兼容**。

---

## 一、内置插件标准（Built-in Plugins）

所有随主应用分发的官方核心插件必须以内置插件形式开发，存放在 `plugins/{id}/` 目录。

### 1. 垂直切片内部高内聚（Vertical Slice Architecture）

每个内置插件目录内部必须做到**业务完全自闭环**：

```
plugins/{id}/
├── plugin.json               # 插件清单与命令声明
├── {PascalCase}.vue          # 主视图单文件组件 (main 入口)
├── types.ts                  # 插件独立数据类型定义（若有复杂结构）
├── {name}Api.ts 或 Utils.ts   # 插件独立业务逻辑、数据转换、网络请求封装
├── components/               # 仅本插件使用的子组件（可选）
└── __tests__/                # 单元测试目录
    └── {PascalCase}.spec.ts  # Vitest 组件与逻辑测试
```

### 2. 依赖边界规则（必守）

- ❌ **严禁横向交叉依赖**：
  - 绝对禁止跨目录引用其他插件的代码（例如禁止 `import ... from '../sticky-notes/...'` 或引用其他插件的 utils/components）。
  - 插件目录拷贝到任意具备基础环境的工程中均能独立运行。
- ✅ **仅允许单向依赖全局基础设施**：
  - 系统能力调用：`import { fasty } from '@/services/fasty-api'`
  - 通用 Composables：`@/composables/useKeyboard`、`@/composables/useMarkdown`、`@/composables/usePluginStorage` 等
  - 公共 UI 组件：`@/components/*`（宿主公共 UI 组件，如 `AppSelect`、`CodeEditor`）；**内置插件可复用宿主公共 UI 组件**，但禁止直接依赖宿主业务组件
  - 多语言国际化：`const { t } = useI18n()`，词条在 `src/locales/zh-CN.ts` 与 `src/locales/en-US.ts` 同步注册
  - 图标库：`lucide-vue-next`，插件所用图标必须在 `src/utils/pluginIcons.ts` 中的 `pluginIconMap` 注册
  - 全局设计系统 Tokens：CSS 变量（`--color-bg-primary`、`--color-border` 等）

### 3. 数据持久化规范

- 优先使用三级数据持久化：`fasty.db`（SQLite 底层存储）结合 `inject('pluginData', {})` 实现毫秒级热恢复与容灾；
- 严禁直接在插件内侵入式篡改宿主私有 Pinia Store；多窗口状态同步通过 Tauri 事件（如 `{plugin-id}:sync`）广播。

### 4. macOS 原生交互质感

- **文本选择分级**：容器与非文本操作区设置 `user-select: none`；输入框、可编辑区与数据展示区支持正常划选与快捷键；
- **封禁原生网页右键**：严禁出现浏览器自带的 Inspect Element / Reload 菜单；
- **无白屏闪烁**：独立小窗或裸壳窗口需在 `index.html` 与 `App.vue` 注册透明裸壳白名单，确保首帧 0ms 呈现。

---

## 二、外部第三方插件标准（External Plugins）

适用于社区第三方开发者独立分发、用户自主安装的插件包。

1. **运行环境**：
   - 入口由 `plugin.json` 的 `main` 判定：以 `.vue` 结尾为内置编译式插件，**非 `.vue`（通常 `.html`）为外部沙箱插件**；
   - 宿主读取入口 HTML 后，将相对路径的 CSS/JS 内联为 `<style>` / `<script>`，再以 `<iframe srcdoc>` 渲染（见 `src/views/plugins/composables/useExternalPluginLoader.ts`）；
   - 严格禁止穿透访问宿主 DOM 与内部 Vue 上下文。
2. **通信契约（`fasty-sdk.js`）**：
   - 插件必须引入 `public/fasty-sdk.js`，通过 `window.fasty.*`（基于 `postMessage` 桥接 `src/services/plugin-bridge.ts`）与宿主进行双向通信；
   - 所有调用的系统方法受 `plugin.json` 中的 `permissions` 白名单严格校验；
   - `fasty-sdk.js` 由 `scripts/gen-sdk.ts` 基于 `src/services/api-registry/` 自动派生，保证内外 API 契约一致性。
3. **资源打包**：
   - 外部插件入口与资源以相对路径引用即可，宿主加载时会自动将 CSS/JS 内联，无需依赖运行时相对路径解析。

---

## 三、新建/审查插件验证清单（Checklist）

每次新建插件或审查现有插件时，逐一校验以下 7 项：

1. [ ] **插件清单**：`plugin.json` 字段完整合法 —— 必填 `id`、`name`、`main`、`version`、`author`、`description`、`permissions`、`features`；可选 `logo`、`icon`、`category`（development / utility / system / network）、`pluginSetting`、`background`。
2. [ ] **内置主入口**：内置插件的 `main` 必须是以 `.vue` 结尾的组件名（如 `Weather.vue`），不含非法扩展名。
3. [ ] **依赖纯净度**：无任何跨插件目录的相对引用（`../other-plugin/`）。
4. [ ] **图标注册**：manifest 中的 `icon` 以及 features 中的 `icon` 已在 `src/utils/pluginIcons.ts` 注册，`pnpm test pluginIcons` 通过。
5. [ ] **双语支持**：所有用户可见文本使用 `t('key')`，`zh-CN.ts` 与 `en-US.ts` 两份语言文件同步新增完整词条。
6. [ ] **自动化测试**：插件目录内包含 `__tests__/{PascalCase}.spec.ts`，Vitest 测试覆盖率完备。
7. [ ] **构建验证**：运行 `pnpm test` 与 `pnpm build`（`vue-tsc --noEmit && vite build`）均为 0 错误通过。
