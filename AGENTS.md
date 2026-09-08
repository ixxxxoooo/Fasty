# Fasty 项目通用开发规则（AGENTS.md）

> 本文件是 Cursor 与 Open Code 共用的**唯一规则源**。
> 同步维护：`.cursor/rules/project-conventions.mdc` 与本文件保持一致，修改任一文件时须同步另一份。

## 沟通与代码约定

1. **工作语言**：与开发者全程使用中文沟通。
2. **文档语言**：项目文档、README、提交信息、PR 描述使用**英文**（应用 UI 支持中英切换，英文为主、中文为辅）。
3. **Git 提交**：英文，遵循 Conventional Commits 格式：
   - `feat: add clipboard search functionality`
   - `fix: resolve window position drift on wake`
   - `refactor: extract i18n locale files`
   - `docs: update development progress`
   - `chore: upgrade vue-i18n to v11`
4. **代码注释**：开发团队内部使用中文注释。
5. **作者信息**：代码文件添加 `@author ixxxxoooo`。
6. **接口参数校验**：接口参数做合法性校验；Controller/命令接口添加日志。

## 核心开发流程（必守）

### 1. 首次开发流程

每次进行**首次开发**（新功能 / 新插件 / 新模块）时，必须先完成两步，再进入编码：

1. **规划整体架构**：确认模块边界、依赖关系、数据流、复用点；开发前先读取「开发进度.md」，优先复用已有代码，避免重复开发。
2. **检查测试用例**：确认该功能相关的测试文件是否已存在；测试位于 `src/**/__tests__/` 与 `plugins/*/__tests__/`（vitest）。不存在则先补充测试骨架，再进入实现。

### 2. 执行步骤

严格遵循「先列计划 → 再列步骤 → 最后执行」：

1. 先用待办清单（如 opencode 的 `todowrite`）列出完整计划（目标、影响范围、验收点）。
2. 再将计划拆解为可执行的具体步骤。
3. 最后按步骤逐步执行，每步完成后做一次验证（运行相关测试 / 类型检查）。

### 3. 多语言支持

- 所有用户可见文案一律通过 i18n，**禁止硬编码**字符串。
- 新增文案时**必须同时**更新 `src/locales/en-US.ts` 与 `src/locales/zh-CN.ts` 两个文件，避免遗漏导致另一种语言缺失。
- 模板中使用 `$t('key')`，脚本中使用 `t('key')`（`const { t } = useI18n()`）。
- 英文（`en-US`）为主、中文（`zh-CN`）为辅；新增 UI 文本两个语言文件都要加键。

### 4. 影响范围检查

修改某个功能时，**先检查该功能在哪些地方被使用**：

1. 用搜索工具找出该功能（组件 / 函数 / API / 命令 / 配置项）的所有调用点。
2. 逐一评估改动对调用方的影响，联动修改，避免"改一处坏多处"。
3. 特别关注跨层调用链：Rust command（`src-tauri/src/commands/*`）→ `plugin-bridge.ts` 桥接表 → `fasty-api.ts` / `fasty-sdk.js`；新增底层命令时需在三处同步。

### 5. macOS 原生桌面交互规范（必守）

整个应用表现为真正的 macOS 原生桌面 App，严禁出现套壳网页感：

1. **WebView 默认右键与调试行为彻底封禁**：
   - **开发环境与生产环境行为必须完全一致**；
   - 严禁出现任何浏览器原生右键菜单（禁止 Reload、Inspect Element、View Source、Back/Forward 等）；
   - 全局拦截浏览器危险动作快捷键（`Cmd/Ctrl+R`、`F5` 刷新，`Cmd+Option+I`、`Ctrl+Shift+I`、`F12` 检查元素，`Cmd+U` 查看源码，非输入框 Backspace 等）。
2. **文本选择按内容精细化分级**：
   - 普通 UI 文本、按钮、菜单、导航栏、标题等默认禁止鼠标拖选（`user-select: none`）；
   - 表单控件（Input、Textarea、contenteditable）必须强制支持光标定位、拖选、全选与编辑；
   - 数据内容（SQL、JSON、日志、代码、错误信息、URL、文件路径、ID、AI 气泡等）必须明确支持文本划选和 Cmd/Ctrl+C 键盘复制。
3. **原生质感上下文菜单**：
   - 普通 UI 区域保持静默，不弹出任何右键菜单；
   - 输入框、超链接、数据展示区（SQL/JSON/代码/日志）及选区右键时，使用统一的 macOS 原生风格自定义右键菜单（Cut、Copy、Paste、Select All、Open Link 等）；
   - 严禁影响正常的系统编辑快捷键（`Cmd/Ctrl+C`、`Cmd/Ctrl+V`、`Cmd/Ctrl+A`、`Cmd/Ctrl+X`、`Cmd/Ctrl+Z`）。

### 6. 插件架构规范（内置高内聚 vs 外部沙箱）

Fasty 采用**双轨制插件架构**（内置核心原生插件 + 外部第三方沙箱插件）：

1. **内置插件（Built-in Plugins）— 遵循「垂直切片，内部高内聚」**：
   - **全量内置原则**：所有随主程序分发的官方核心插件一律置于 `plugins/{id}/` 目录，入口必须是 Vue 3 单文件组件（`main: "{PascalCase}.vue"`），享受首帧 0ms 渲染与 macOS 原生质感；
   - **业务完全自闭环（Vertical Slice）**：
     - 插件目录内部自包含：`plugin.json`、主视图组件 `*.vue`、独立类型契约 `types.ts`、独立业务逻辑 `*Api.ts` / `*Utils.ts`、单元测试 `__tests__/*.spec.ts`；
     - **严禁横向交叉依赖**：插件之间**绝对禁止**跨目录直接 import 业务代码（如严禁 `import ... from '../sticky-notes/...'`）；
     - **单向依赖底层底座**：仅允许单向引用全局基础设施：
       - `@/services/fasty-api`（官方能力调用）
       - `@/composables/*`（`useKeyboard`、`useMarkdown`、`usePluginStorage` 等公共能力）
       - 全局 CSS 变量 Tokens（`--color-bg-primary`、`--color-border` 等）与深浅色模式适配
       - `vue-i18n` 多语言（文案同步更新 `src/locales/`）
       - `lucide-vue-next` 图标库（所用图标必须在 `src/utils/pluginIcons.ts` 注册）
   - **数据持久化规范**：优先使用 `fasty.db`（SQLite）与 `inject('pluginData')` 结合，保障数据三级容灾，严禁篡改主程序未公开的私有 store。

2. **外部第三方插件（External Third-Party Plugins）— 遵循「沙箱隔离与统一契约」**：
   - **适用场景**：外部社区扩展、用户本地自主安装的第三方插件；
   - **运行环境**：必须运行在 `<iframe>` 沙箱中（入口为 `index.html`），严格与宿主 DOM 及 Vue 运行时隔离；
   - **通信契约**：统一通过 `public/fasty-sdk.js`（基于 `postMessage` 桥接器 `plugin-bridge.ts`）调用系统能力，严格受 `plugin.json` 中的 `permissions` 声明白名单管控；
   - **能力同源**：`fasty-sdk.js` 由 `scripts/gen-sdk.ts` 基于 `api-registry.ts` 自动派生，与内置插件的 `fasty-api.ts` 保持同源功能对齐。

## 验证命令

- 运行测试：`pnpm test`（vitest）
- 类型检查 + 构建：`pnpm build`（vue-tsc --noEmit + vite build）
- 功能完成后更新「开发进度.md」
