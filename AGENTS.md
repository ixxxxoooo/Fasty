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

Fasty 采用**双轨制插件架构**（内置核心原生插件 + 外部第三方沙箱插件）。

> **术语说明**：`plugin.json` 即插件的 manifest（清单文件），代码中的 `PluginManifest` 类型（`src/types/plugin.ts`）指代其结构。文件名用业务语义 `plugin.json`，类型/字段沿用行业通用术语 `manifest`，二者等价、不冲突。

1. **内置插件（Built-in Plugins）— 遵循「垂直切片，内部高内聚」**：
   - **全量内置原则**：所有随主程序分发的官方核心插件一律置于 `plugins/{id}/` 目录，入口必须是 Vue 3 单文件组件（`main: "{PascalCase}.vue"`），享受首帧 0ms 渲染与 macOS 原生质感；
   - **业务完全自闭环（Vertical Slice）**：
     - 插件目录内部自包含：`plugin.json`、主视图组件 `*.vue`、独立类型契约 `types.ts`、独立业务逻辑 `*Api.ts` / `*Utils.ts`、单元测试 `__tests__/*.spec.ts`；
     - **严禁横向交叉依赖**：插件之间**绝对禁止**跨目录直接 import 业务代码（如严禁 `import ... from '../sticky-notes/...'`）；
     - **单向依赖底层底座**：仅允许单向引用全局基础设施：
       - `@/services/fasty-api`（官方能力调用）
       - `@/composables/*`（`useKeyboard`、`useMarkdown`、`usePluginStorage` 等公共能力）
       - `@/components/*`（宿主公共 UI 组件，如 `AppSelect`、`CodeEditor`；内置插件可复用宿主公共 UI 组件，禁止直接依赖宿主业务组件）
       - 全局 CSS 变量 Tokens（`--color-bg-primary`、`--color-border` 等）与深浅色模式适配
       - `vue-i18n` 多语言（文案同步更新 `src/locales/`）
       - `lucide-vue-next` 图标库（所用图标必须在 `src/utils/pluginIcons.ts` 注册）
   - **数据持久化规范**：优先使用 `fasty.db`（SQLite）与 `inject('pluginData')` 结合，保障数据三级容灾，严禁篡改主程序未公开的私有 store。

2. **外部第三方插件（External Third-Party Plugins）— 遵循「沙箱隔离与统一契约」**：
   - **适用场景**：外部社区扩展、用户本地自主安装的第三方插件；
   - **运行环境**：入口由 `plugin.json` 的 `main` 判定 —— 以 `.vue` 结尾为内置编译式插件，非 `.vue`（通常 `.html`）为外部沙箱插件；宿主读取入口 HTML 后将相对路径 CSS/JS 内联，再以 `<iframe srcdoc>` 渲染（见 `src/views/plugins/composables/useExternalPluginLoader.ts`），严格与宿主 DOM 及 Vue 运行时隔离；
   - **通信契约**：统一通过 `public/fasty-sdk.js`（基于 `postMessage` 桥接器 `plugin-bridge.ts`）调用系统能力，严格受 `plugin.json` 中的 `permissions` 声明白名单管控；
   - **能力同源**：`fasty-sdk.js` 由 `scripts/gen-sdk.ts` 基于 `src/services/api-registry/` 自动派生，与内置插件的 `fasty-api.ts` 保持同源功能对齐。

## 代码质量规范

### 7. 文件拆分与组件设计规范

**核心原则：单一职责 + 可测试性 + 可复用性**

#### 行数上限

| 维度             | 上限       | 说明                                                                 |
| ---------------- | ---------- | -------------------------------------------------------------------- |
| Vue SFC 总行数   | **500 行** | script + template + style 合计；超过 300 行时应主动评估拆分          |
| `<script setup>` | **250 行** | 超出部分提取为 composable（`use*.ts`）或工具函数（`*Utils.ts`）      |
| `<style>` 块     | **200 行** | 超出时提取为同目录独立 `.css` 文件或拆为子组件各自管理样式           |
| TypeScript 文件  | **400 行** | i18n locale 文件除外                                                 |
| 单个函数体       | **50 行**  | 超出须拆为子函数并语义化命名                                         |
| 代码嵌套深度     | **4 层**   | if/for/try/callback 嵌套不超过 4 层；超出须提取子函数或 early return |

#### 拆分信号识别

出现以下**任一**情况必须拆分：

- 同一 SFC 内有 3+ 个可独立渲染的 UI 区域
- script 中存在 2+ 个不相关的业务逻辑域（如搜索 + 拖拽 + 图片粘贴）
- 一个 composable 内 computed/watch 超过 5 个
- 一个文件内 export 的公共函数/类型超过 10 个

#### 拆分方式优先级

1. **提取 composable**（`useXxxLogic.ts`）— 业务逻辑拆分首选
2. **拆子组件**（`XxxPanel.vue`）— UI 区域拆分首选
3. **提取工具函数**（`xxxUtils.ts`）— 纯计算/转换逻辑
4. **提取常量文件**（`constants.ts`）— 魔法数字/配置

#### 命名约定

| 类型         | 命名规范                | 示例                        |
| ------------ | ----------------------- | --------------------------- |
| Vue 组件文件 | PascalCase              | `NoteEditor.vue`            |
| Composable   | camelCase，`use` 前缀   | `useStickyNotesData.ts`     |
| 工具函数文件 | camelCase，`Utils` 后缀 | `weatherUtils.ts`           |
| 常量文件     | camelCase               | `constants.ts`              |
| 类型文件     | camelCase               | `types.ts`                  |
| 常量命名     | UPPER_SNAKE_CASE        | `const MAX_RETRY_COUNT = 3` |

---

### 8. Vue 性能优化规范

**核心原则：减少不必要的渲染、按需加载、避免阻塞主线程**

#### 模板渲染规则

1. **禁止在模板中调用重计算函数**：模板内 `v-html="renderMarkdown(content)"` 等每次渲染都执行的调用，必须改为 `computed` 缓存或 `v-memo`。
2. **禁止在模板中使用 `.filter()/.map()/.sort()`**：数组变换必须在 `computed` 中预计算，避免每次 render 都创建新数组。
3. **`v-for` 必须使用稳定唯一 key**：禁止用数组索引 `index` 作为 `:key`，必须使用业务 ID、时间戳或其他稳定唯一标识。
4. **善用 `v-memo`**：搜索结果行、设置导航项等内容不常变的列表元素，使用 `v-memo` 减少 Virtual DOM diff 开销。
5. **`v-if` 与 `v-for` 不共存**：禁止在同一元素同时使用 `v-if` 和 `v-for`；需过滤时，先在 `computed` 中完成。

#### 响应式性能规则

1. **大列表使用 `shallowRef`**：条目数 > 50 或对象嵌套层级 > 2 的列表，优先使用 `shallowRef` + 整体替换模式，避免深度 reactive 的 Proxy 递归开销。
2. **深度 watch 必须配 debounce**：`watch(obj, fn, { deep: true })` 必须加防抖（推荐 300~500ms），严禁每次变化都触发 IO 操作（如全量 JSON 序列化写入 SQLite）。
3. **避免不必要的 `reactive`**：基础类型用 `ref`，复杂对象优先用 `shallowRef` + 替换，仅在确需深层响应时用 `reactive`。
4. **computed 粒度拆分**：巨型 computed（> 30 行）须拆为多个子 computed，利用 Vue 的依赖追踪避免不相关依赖变化导致的重算。

#### 代码分割与懒加载

1. **第三方重型库按需加载**：超过 100 KB 的第三方库必须使用 `await import()` 动态导入，不得在顶层静态 import。
   - `mermaid`（685 KB）→ `const { default: mermaid } = await import('mermaid')`
   - `turndown`（390 KB）→ `const { default: Turndown } = await import('turndown')`
   - `sql-formatter`（300 KB）→ 仅在插件首次打开时 dynamic import
2. **Settings section 异步加载**：设置页中各 section 组件使用 `defineAsyncComponent` + `v-if` 按需挂载。
3. **i18n 语言包按需加载**：非当前激活语言的 locale 文件改为 `await import()` 异步加载，主包仅内联当前语言。
4. **路由 `KeepAlive` 白名单**：仅对高频切换的视图（如 `LauncherView`）使用 `KeepAlive`，其他视图按需保活或不缓存。

---

### 9. TypeScript 类型安全规范

**核心原则：消除 `any`、善用类型推导、保障重构安全**

1. **生产代码禁止 `any`**：
   - ESLint `ts/no-explicit-any` 规则级别为 `error`。
   - 替代方案：`unknown` + 类型守卫、泛型参数、具体 `interface`。
   - 唯一豁免：`src/services/api-registry/types.ts` 中动态 API 生成器的 `mapArgs`（需加 `// eslint-disable-next-line` + 注释说明原因）。
2. **禁止 `catch (e: any)`**：统一使用 `catch (e: unknown)` + 类型守卫（`if (e instanceof Error)`）提取错误信息。
3. **全局类型文件按域拆分**：当 `src/types/index.ts` 超过 300 行时，按业务域拆分（如 `search.ts`、`clipboard.ts`、`plugin.ts`、`settings.ts`），`index.ts` 仅做聚合 re-export。
4. **接口优先于类型别名**：公共 API 契约使用 `interface`（可扩展、错误提示更友好）；联合类型、工具类型使用 `type`。
5. **公共 API 必须标注返回类型**：`fasty-api.ts`、composable 的导出函数必须显式标注返回类型，禁止完全依赖推导。
6. **枚举使用 `const enum` 或字面量联合**：禁止普通 `enum`（会产生运行时代码），优先使用 `'value1' | 'value2'` 字面量联合类型。
7. **泛型约束**：所有泛型参数须添加 `extends` 约束（如 `<T extends Record<string, unknown>>`），禁止无约束的 `<T>`。

---

### 10. 错误处理与日志规范

**核心原则：错误不静默、日志可追踪、用户体验可降级**

#### 错误处理规则

1. **禁止空 catch 块**：所有 `catch` 必须至少记录一行日志（`logger.warn/error`），禁止 `catch {}` 或 `catch { // 忽略 }`。
2. **异步操作必须 try-catch**：所有 `await` 调用（特别是 Tauri invoke、网络请求、文件操作）必须包裹 try-catch 或上层统一处理。
3. **用户可见错误需 i18n**：错误提示文案通过 `t('error.xxx')` 国际化，禁止硬编码错误信息字符串。
4. **错误降级策略**：
   - 网络错误：展示缓存数据 + 重试按钮
   - 存储错误：localStorage fallback + 用户提示
   - 插件崩溃：`onErrorCaptured` 捕获 + 错误占位组件
5. **Rust 后端统一错误类型**：命令与服务层返回 `crate::error::AppResult<T>`（`AppError`，基于 `thiserror`），按语义使用 `PermissionDenied` / `InvalidArgument` / `Io` / `Database` 等变体；`AppError` 序列化为字符串，保持前端 `invoke` reject 契约不变；禁止用 `unwrap_or_default()` 静默吞掉数据库/IO 错误。
6. **新增底层命令必须同步四处**：Rust command（并在 `commands/registry.rs` 登记）→ `api-registry` 条目（含 `permission`）→ `fasty-object.ts` → `fasty-sdk.js`（`scripts/gen-sdk.ts`）；`api-registry/__tests__/` 契约测试会校验一致性与内置插件 manifest 的权限声明。
7. **公共复用能力优先**：复制反馈用 `useCopyFeedback`、组件内延时用 `useScopedTimeout`、空状态用 `PluginEmptyState`、相对时间用 `@/utils/time` 的 `formatRelativeTime`，禁止各插件重复实现。

#### 日志规范

1. **统一使用 `logger` 模块**：禁止在组件/store 中直接使用 `console.log/warn/info/error`，统一使用 `src/utils/logger.ts`。
2. **日志分级**：
   - `logger.debug()` — 开发调试信息，生产环境静默
   - `logger.info()` — 关键流程节点（插件加载、窗口创建等）
   - `logger.warn()` — 可恢复的异常（网络超时、格式不匹配等）
   - `logger.error()` — 不可恢复的异常（数据库损坏、关键 API 失败等）
3. **Vue 全局错误捕获**：在 `main.ts` 注册 `app.config.errorHandler` 和 `app.config.warnHandler`，防止插件运行时异常导致白屏。

---

### 11. CSS 与设计系统规范

**核心原则：Token 驱动、主题安全、零硬编码视觉参数**

> 完整 UI / 视觉 / 交互规范见 **[docs/ui-guidelines.md](./docs/ui-guidelines.md)**；Design Token 定义源为 `src/assets/main.css`。本节为摘要，冲突时以完整规范为准。

1. **零硬编码**：颜色、圆角、阴影、字号、字重、行高、间距、时长、模糊一律引用 `--color-*` / `--text-*` / `--space-*` / `--radius-*` / `--shadow-*` / `--duration-*` / `--blur-*` 等 Token，禁止写死 hex/rgb/px。
   - 唯一豁免：Canvas 绘图 API 中需要运行时计算的色值（需注释说明 `// Canvas 绘图需要，非主题色`）。
2. **深浅色双模式**：新增 Token 必须同时补齐浅色与深色值；新组件必须在两种模式下自测。
3. **动态样式使用 Token**：`:style` 绑定中的颜色也必须引用 CSS 变量（通过 `getComputedStyle` 或 `var()` 读取）。
4. **静态内联 style 改 class**：`style="flex: 1"` 等固定布局属性改为 Tailwind utility class 或 scoped CSS class，禁止静态内联样式。
5. **Style 块外提阈值**：`<style scoped>` 超过 200 行时，提取为同目录 `{ComponentName}.css` 并在组件中 `@import`。
6. **主题变量去重**：`:root`、`:root.light`、`:root.dark` 三套 token 定义利用 CSS 层叠继承精简，避免大段重复赋值。
7. **组件间禁止样式穿透**：禁止使用 `:deep()` 穿透修改子组件样式（封装第三方库如 CodeMirror/TipTap 除外，需注释说明）。
8. **Tailwind 与 scoped CSS 共存规则**：
   - 布局、间距、flex/grid → 优先用 Tailwind utility
   - 复杂动画、伪元素、token 引用 → 用 scoped CSS
   - 禁止同一属性在 Tailwind class 和 scoped CSS 中重复定义
9. **滚动条统一**：禁止组件内自定义 `::-webkit-scrollbar`，统一使用 `main.css` 全局细胶囊样式。

---

### 12. 内存管理与资源清理规范

**核心原则：创建即注册清理、组件卸载零残留**

#### 必须清理的资源类型

| 资源类型                              | 清理方式                                  | 时机                       |
| ------------------------------------- | ----------------------------------------- | -------------------------- |
| TipTap / CodeMirror 编辑器            | `editor.destroy()` / `view.destroy()`     | `onUnmounted`              |
| `document/window.addEventListener`    | `removeEventListener`（须用**具名函数**） | `onUnmounted`              |
| Tauri `listen()` / `once()`           | 调用返回的 `unlisten` 函数                | `onUnmounted`              |
| `setInterval` / `setTimeout`          | `clearInterval` / `clearTimeout`          | `onUnmounted`              |
| `ResizeObserver` / `MutationObserver` | `.disconnect()`                           | `onUnmounted`              |
| `AbortController`                     | `.abort()`                                | `onUnmounted` 或请求取消时 |
| WebSocket / EventSource               | `.close()`                                | `onUnmounted`              |

#### 标准清理模式

推荐使用 `cleanups` 数组统一管理清理函数，确保无遗漏：

```typescript
const cleanups: (() => void)[] = [];

onMounted(async () => {
  // 注册 Tauri 事件监听
  const unlisten = await listen('event-name', handler);
  cleanups.push(unlisten);

  // 注册 DOM 事件（必须用具名函数，禁止匿名函数）
  const onKeydown = (e: KeyboardEvent) => {
    /* ... */
  };
  document.addEventListener('keydown', onKeydown);
  cleanups.push(() => document.removeEventListener('keydown', onKeydown));
});

onUnmounted(() => {
  cleanups.forEach((fn) => fn());
  editor?.destroy(); // TipTap / CodeMirror 编辑器
});
```

#### 禁止的反模式

- 禁止用匿名箭头函数注册 `addEventListener`（无法 `removeEventListener`）
- 禁止在 `onMounted` 中创建资源但不在 `onUnmounted` 中清理
- 禁止 `onUnmounted` 中遗漏编辑器实例的 `destroy()` 调用

---

### 13. 代码复用与常量管理规范

**核心原则：DRY + 可发现性 + 语义化命名**

#### 复用规则

1. **相同逻辑出现 2 次即提取**：重复模式必须抽象为 composable 或工具函数。
   - 适合提取为 composable 的场景：包含响应式状态（ref/reactive/computed/watch）
   - 适合提取为工具函数的场景：纯函数、无副作用的数据转换
2. **跨插件通用逻辑放 `src/composables/` 或 `src/utils/`**：插件内部专用逻辑放插件自己的 `composables/` 或 `utils/`。
3. **通用 UI 模式封装为公共组件**：2+ 个插件使用相同的 UI 交互（如复制反馈、阈值着色、空状态占位）须抽象为 `src/components/common/` 下的公共组件。

#### 常量管理

1. **魔法数字必须具名常量化**：所有出现 2 次以上或有业务含义的数字，提取为 `UPPER_SNAKE_CASE` 常量。
2. **存放位置**：
   - 插件专用常量 → 插件目录下 `constants.ts`
   - 跨插件/全局通用常量 → `src/utils/constants.ts`
3. **常量分类示例**：
   ```typescript
   // 时间相关
   export const COPY_FEEDBACK_DURATION_MS = 1500;
   export const DEFAULT_DEBOUNCE_MS = 300;
   export const HTTP_TIMEOUT_MS = 8000;

   // UI 相关
   export const MAX_LIST_RENDER_COUNT = 200;
   export const IMAGE_PREVIEW_MAX_HEIGHT = 500;
   ```

#### Import 排序规范

文件内 import 语句严格按以下分组排列（组间空一行）：

1. `type` imports（`import type { ... } from '...'`）
2. 外部库（`vue`、`@tauri-apps`、`lucide-vue-next`、`pinia` 等）
3. `@/` 路径别名（按 `services → composables → stores → utils → types` 顺序）
4. 相对路径 `./`（组件、本地模块）

#### `@author` 标注位置

`@author ixxxxoooo` 注释必须位于**文件首行**（在所有 import 之前），不得夹在 import 语句之间。

```typescript
// @author ixxxxoooo
// 模块简要说明

import type { Ref } from 'vue';
import { ref, computed } from 'vue';
// ...
```

---

## 验证命令

- 运行测试：`pnpm test`（vitest）
- 类型检查 + 构建：`pnpm build`（vue-tsc --noEmit + vite build）
- 代码检查：`pnpm lint`（eslint）
- 代码格式化：`pnpm format`（prettier）
- 功能完成后更新「开发进度.md」
