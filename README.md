# Fasty

[![Website](https://img.shields.io/badge/Website-fasty--website-0A84FF?logo=vitepress&logoColor=white)](https://ixxxxoooo.github.io/fasty-website/)
[![Docs](https://img.shields.io/badge/Docs-%E6%8F%92%E4%BB%B6%E4%B8%8E%E5%BC%80%E5%8F%91%E6%96%87%E6%A1%A3-4D6BFE)](https://ixxxxoooo.github.io/fasty-website/dev/)
[![Release](https://img.shields.io/github/v/release/ixxxxoooo/Fasty?color=0A84FF&logo=github)](https://github.com/ixxxxoooo/Fasty/releases/latest)

> macOS 效率工具平台 / Launcher / Plugin Runtime
> 技术栈：Tauri 2 + Vue 3 + TypeScript + Rust + SQLite
> @author ixxxxoooo

---

## 目录

- [产品定位](#产品定位)
- [功能概览](#功能概览)
- [技术架构](#技术架构)
- [目录结构](#目录结构)
- [架构详解](#架构详解)
  - [前端（Vue 3）](#前端vue-3)
  - [IPC 层（命令 / 事件）](#ipc-层命令--事件)
  - [后端（Rust / Tauri 2）](#后端rust--tauri-2)
  - [权限与安全模型](#权限与安全模型)
  - [并发与后台线程模型](#并发与后台线程模型)
- [核心流程](#核心流程)
- [插件系统](#插件系统)
- [数据存储](#数据存储)
- [测试](#测试)
- [开发](#开发)
- [当前工程重点](#当前工程重点)
- [文档索引](#文档索引)

---

## 产品定位

Fasty 是面向 macOS 的统一效率入口，核心交互：

```
Search → Select → Execute → Done
```

参考 uTools / Raycast 的交互模型，不复制其实现。当前定位为 **Trusted Builtin Runtime**：内置插件可信运行；第三方沙箱尚未落地。

**明确暂缓：** 远程插件市场 / zip 安装、iframe/WASM 第三方沙箱、Keychain 安全存储、AI 工具运行时。

---

## 功能概览

| 能力                                                                                | 状态                   |
| ----------------------------------------------------------------------------------- | ---------------------- |
| 全局唤起（默认 ⌥Space）+ 失焦自动隐藏                                               | ✅                     |
| 多源搜索（插件 / 应用 / 文件 / 设置 / 网页快开 / 数学表达式），支持拼音全拼与首字母 | ✅                     |
| 26 个内置插件（JSON、时间戳、剪贴板历史、截图、进程管理等）+ 第三方 HTML 插件       | ✅                     |
| 插件启用 / 禁用 / 卸载 / 重装 / 目录安装                                            | ✅                     |
| 插件动态组件映射（plugin id ↔ Vue 组件零配置注册）                                  | ✅                     |
| 插件数据按插件隔离持久化 + 自动保存                                                 | ✅                     |
| 内容识别（复制/粘贴 URL、JSON 文本推荐对应插件）                                    | ✅                     |
| 分离窗口（⌘D）+ 自定义 detach 尺寸 / 置顶                                           | ✅                     |
| Pin 置顶浮窗（图片 / 文本 / 文件）                                                  | ✅                     |
| 全局 / 插件命令快捷键自定义 + 冲突检测 + 录制 UI                                    | ✅                     |
| 剪贴板后台监听（文本入库、图片落盘、置顶/收藏、去重与上限）                         | ✅                     |
| 网页快开（`%s` 关键字模板 + 剪贴板关键字 + 快捷键直达）                             | ✅                     |
| 截图 + 独立编辑器（区域 / 窗口 / 全屏 + 取色器）                                    | ✅                     |
| 本地插件管理 UI + 拖拽安装                                                          | ✅（非远程市场）       |
| 远程插件市场 / zip 安装                                                             | ⏸ 暂缓                 |
| iframe/WASM 第三方沙箱                                                              | ⏸ 暂缓                 |
| Keychain 安全存储                                                                   | ⏸ 暂缓（无密钥需求时） |

---

## 技术架构

### 整体分层

```
┌────────────────────────────────────────────────────────────────┐
│                    Frontend（Vue 3 + TS + Pinia）               │
│  views/launcher  views/plugin   views/settings  views/pin       │
│  views/tools/ScreenshotEditor（独立编辑器）+ components + composables │
│  stores（search / plugins / settings）                          │
│  services/fasty-api.ts（插件 API）+ services/tauri.ts（宿主 API） │
│          + services/plugin-bridge.ts（第三方 iframe 桥接）        │
└──────────────┬─────────────────────────────────────────────────┘
               │ ① invoke(cmd, args)  请求-响应（snake_case 命令）
               │ ② emit / listen     广播-订阅（kebab-case 事件）
┌──────────────▼─────────────────────────────────────────────────┐
│                    Backend（Rust / Tauri 2）                    │
│  commands/*   17 个命令模块 112 条 #[tauri::command]（薄壳+校验）  │
│  services/*   业务服务（搜索/插件/剪贴板/快捷键/系统监控…）        │
│  storage/*    SQLite（单连接 + Mutex + WAL，9 张表）             │
│  lib.rs       装配：托盘 / 窗口管理 / 事件 / 启动初始化           │
└──────────────┬─────────────────────────────────────────────────┘
               │ macOS API（快捷键 / 剪贴板 / 截图 / LaunchServices…）
┌──────────────▼─────────────────────────────────────────────────┐
│                 System：Accessibility / Pasteboard / SQLite     │
└────────────────────────────────────────────────────────────────┘
```

两条通信通道并存且命名风格不同：

- **命令**：`invoke('snake_case_command', args)` → 返回 Promise。宿主 UI 与插件统一走它。
- **事件**：`emit / listen('kebab-event-name', payload)` → 广播。用于后台 → 前端推送与跨窗口导航。

---

## 目录结构

```
fasty/
├── index.html / vite.config.ts / vitest.config.ts / tsconfig.json
├── README.md / 开发进度.md            # 文档
├── plugins/                          # 内置插件统一目录（26 内置 .vue + word-counter 第三方示例）
│   ├── json-formatter/               #   每个插件一个目录，含 plugin.json + {Main}.vue
│   │   ├── plugin.json               #   插件清单（features[].cmds 合并模式，见下）
│   │   └── JsonFormatter.vue         #   内置插件 UI 入口
│   └── word-counter/                 #   第三方示例（index.html + fasty-sdk.js）
├── src/                              # Vue 3 前端
│   ├── main.ts / App.vue             # 入口、主题/紧凑/导航事件总线
│   ├── router/index.ts               # 5 条 hash 路由
│   ├── views/
│   │   ├── launcher/LauncherView.vue # 主面板：搜索→选择→执行
│   │   ├── plugins/PluginView.vue    # 插件容器（动态组件/iframe/detach/子输入框）
│   │   ├── settings/SettingsView.vue # 设置（7 分区）
│   │   ├── pin/PinView.vue           # 置顶浮窗
│   │   └── tools/ScreenshotEditor.vue# 独立截图编辑器（非插件，被 pluginRegistry 排除）
│   ├── stores/                       # Pinia：search / plugins / settings
│   ├── components/                   # search / action-panel / editor / settings / common
│   ├── composables/                  # useKeyboard / usePluginEvents / usePluginStorage
│   ├── services/                     # tauri.ts(宿主) / fasty-api.ts(插件 API) / plugin-bridge.ts(桥接)
│   ├── utils/                        # pluginRegistry / pluginIcons / fileIcons / time / logger / cn
│   ├── types/index.ts                # 前后端共享契约的 TS 定义
│   └── __mocks__/                    # Tauri API mock（Vitest）
├── src-tauri/                        # Rust 后端
│   ├── Cargo.toml / tauri.conf.json / capabilities/default.json
│   └── src/
│       ├── main.rs / lib.rs          # 入口、托盘、窗口、启动装配
│       ├── commands/                 # Tauri 命令（17 模块，112 条）
│       ├── services/                 # 业务服务（10 模块）
│       ├── storage/database.rs       # SQLite（WAL，9 张表）
│       └── models/                   # serde 数据模型
├── public/fasty-sdk.js               # 第三方插件 SDK（window.fasty）
└── dist/                             # 前端构建产物
```

运行时数据目录：

```
~/.fasty/
├── plugins/       # 用户安装的第三方插件（按 id 覆盖内置）
├── clipboard/     # 剪贴板历史图片（PNG，asset 协议白名单内）
└── screenshots/   # 截图产物（asset 协议白名单内）
数据库：~/Library/Application Support/com.ixxxxoooo.fasty/fasty.db
```

---

## 架构详解

### 前端（Vue 3）

| 层         | 职责                                                | 关键文件                          |
| ---------- | --------------------------------------------------- | --------------------------------- |
| 路由       | hash 模式 5 路由                                    | `router/index.ts`                 |
| 视图       | 主面板 / 插件容器 / 设置 / Pin 浮窗 / 截图编辑器    | `views/*`                         |
| Store      | 搜索防抖与结果、插件列表、设置主题/剪贴板开关       | `stores/*`                        |
| 宿主服务   | Launcher/Settings 调用后端的薄封装（无权限判断）    | `services/tauri.ts`               |
| 插件服务   | 导出 uTools 风格 `fasty` 对象，**内置前端权限拦截** | `services/fasty-api.ts`           |
| 动态组件   | plugin id(kebab) → 组件(PascalCase) 自动映射        | `utils/pluginRegistry.ts`         |
| 插件持久化 | 500ms 防抖自动保存 + 卸载兜底保存                   | `composables/usePluginStorage.ts` |

#### 关键交互模型

- **LauncherView**：`mergedResults = pushResults + results`（搜索 Store 先做 150ms 防抖 + 序号防竞态）。命中 `plugin_id` 时读取命令 `mainHide` 标记——为真（如截图）直接 `execute_main_hide_command` 不弹窗；否则 `router.push('/plugin/:id')`。粘贴文本触发 `match_content` → 有内容匹配的插件则带 `initialContent` 直达。
- **PluginView**：`provide('pluginData')` 供组件读写；`<component :is="getPluginComponent(id)">` 懒加载渲染；进入/切出/卸载分别 emit `plugin-enter / plugin-out`；`⌘D` 把组件连同 `pluginData`（JSON 编码进 URL query）搬进独立 WebviewWindow（`Effect.HudWindow` 无边框），主窗口回到 `/` 并隐藏。
- **设置**：7 分区（通用/外观/搜索/快捷键/已安装/插件市场/关于），快捷键录制器输出 Tauri accelerator 格式并做冲突检测。

### IPC 层（命令 / 事件）

`lib.rs` 的 `invoke_handler` 注册 112 条命令，按模块分组如下（完整清单见 `lib.rs:297`）：

| 模块       | 代表命令                                                                                                                                                                                         | 说明                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| search     | `search` / `search_files`                                                                                                                                                                        | 内存索引搜索 + mdfind 文件搜索 |
| app        | `open_app` / `get_app_icon` / `refresh_apps`                                                                                                                                                     | macOS 应用                     |
| settings   | `get/set/all/reset`                                                                                                                                                                              | 设置读写                       |
| clipboard  | `get/search/add/delete/clear`、`toggle_pin/favorite`、`write_*`、`set_clipboard_monitor`                                                                                                         | 剪贴板历史 API                 |
| tools      | `format_json`、`timestamp↔date`、`calculate`、`base64_*`、`compute_hash`、`translate_text`                                                                                                       | 纯函数工具                     |
| plugin     | `get/enable/disable/uninstall/reinstall`、`match_content`、`install_third_party_plugin`、`pick_plugin_directory`、`check_plugin_permission`、`execute_main_hide_command`、`get_plugin_base_path` | 插件生命周期                   |
| web_quick  | `list/sync/run`                                                                                                                                                                                  | 网页快开                       |
| shortcuts  | `get/set_launcher_shortcut`、`get/set_plugin_shortcut`                                                                                                                                           | 全局快捷键                     |
| fs         | `read_file/write_file/read_dir/file_exists/file_metadata`                                                                                                                                        | 文件系统（带插件权限）         |
| http       | `http_request`、`exec_command`、`spawn_process`                                                                                                                                                  | 网络 / 进程（带插件权限）      |
| system     | `shell_open_*`、`trash/beep/notification`、`get_path/get_platform/...`、`read_current_folder_path/browser_url`                                                                                   | Shell 与系统                   |
| input      | `paste_text` / `paste_file` / `type_string`                                                                                                                                                      | 输入模拟                       |
| window     | `show_main_window`、`set_window_size/always_on_top`、`show_open/save_dialog`、`is_dark_mode`、`start_drag`、`set_expend_height`                                                                  | 窗口                           |
| screen     | `get_*_display`、`get_cursor_position`、`screen_capture`、`screen_color_pick`                                                                                                                    | 屏幕 / 取色                    |
| screenshot | `capture_area/fullscreen/window`、历史读写删、`open_screenshot_editor`                                                                                                                           | 截图工具                       |
| sysmon     | `get_system_info`、`get_processes`、`kill_process`、端口/IP 查询                                                                                                                                 | 系统监控                       |
| db         | `db_put/get/remove/list/clear`                                                                                                                                                                   | 插件键值存储（按插件隔离）     |

#### 事件总线

| 事件（emit → listen）                                                              | 载荷                                 | 用途                            |
| ---------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------- |
| Rust `emit_to("launcher","navigate")` → `App.vue`                                  | `"settings"` / `"plugin:{id}[:cmd]"` | 托盘/全局快捷键驱动主窗口路由   |
| Rust `theme-changed` → 前端                                                        | `"dark" / "light"`                   | 系统主题切换推送                |
| Rust `clipboard-change` → 前端                                                     | `ClipboardEntry`                     | 剪贴板变化广播                  |
| `PluginView` emit `plugin-enter / plugin-out` → `fasty.onPluginEnter/Out`          | `{pluginId, command}`                | 插件生命周期                    |
| `fasty.redirect` → `plugin-redirect`                                               | `{target, payload}`                  | 插件间跳转传参                  |
| `fasty.setFeature/removeFeature` → `feature-register/unregister`                   | 指令定义                             | 运行时增删搜索指令              |
| 插件 `setSubInput` 系列 → `PluginView` 渲染子输入框；值变化回传 `sub-input-change` | `{text}`                             | 子输入框（uTools 风格）         |
| `main-push-request/response/select`                                                | 搜索结果                             | 搜索框推送 / 数学表达式即时结果 |

### 后端（Rust / Tauri 2）

后端分四层，依赖方向单向向下：

```
commands（薄壳：参数校验 + 权限 + spawn_blocking）
   ↓
services（业务：搜索/插件/剪贴板/快捷键/应用扫描/文件搜索/系统监控/网页快开/工具）
   ↓
storage（SQLite）+ models（serde 结构体）
```

#### services 一览

| 服务                   | 核心职责                                                           | 并发方式                         |
| ---------------------- | ------------------------------------------------------------------ | -------------------------------- |
| `search_engine.rs`     | 内存搜索索引；预计算拼音/首字母；打分排序；内容匹配正则预编译      | `OnceLock<RwLock>`，读并发写独占 |
| `plugin_manager.rs`    | 扫描内置+用户插件、解析 plugin.json、生命周期、内容匹配、权限判定  | `OnceLock<Mutex>`                |
| `app_scanner.rs`       | 扫描 `/Applications` 等 3 目录应用，图标缓存，注册搜索             | 启动后台线程                     |
| `clipboard_service.rs` | 800ms 轮询剪贴板，文本入库/图片落盘、指纹去重、上限清理、emit 事件 | 独立线程 + `AtomicBool` 启停     |
| `file_search.rs`       | mdfind 子进程流式搜索，请求代数失效即 kill                         | 子进程 + `AtomicU64`             |
| `shortcut_service.rs`  | 全局快捷键注册、冲突检测、持久化、唤醒插件/截图/网页快开特判       | 插件回调线程                     |
| `settings_service.rs`  | 默认值 + DB 读写                                                   | —                                |
| `web_quick.rs`         | 网页快开条目 CRUD（存插件 `data`）、注册搜索、`%s` 替换执行        | `OnceLock<Mutex>` 缓存           |
| `tools_service.rs`     | JSON/时间戳/表达式计算器/Base64/Hash/翻译                          | 纯函数                           |
| `permission_guard.rs`  | 插件权限强制校验（系统调用放行）                                   | —                                |

#### 关键启动时序（`lib.rs:216`）

1. 初始化 SQLite（建表 + WAL）→ `init_plugin_manager()`（扫描/合并 DB 状态/注册索引）→ 网页快开入索引 → 注册全局快捷键 → 后台线程应用扫描；
2. 按设置启动剪贴板监听 → 装配托盘（显示/设置/重启/退出，左键 toggle）；
3. launcher 窗口：关闭请求与失焦 → 保存几何并隐藏（不退出）；系统主题变化 → emit `theme-changed`；延迟 100ms 显示防白屏。

### 权限与安全模型

双层权限拦截，都依据 `plugin.json` 中 `permissions` 声明：

1. **前端层**（`fasty-api.ts`）：`fasty.*` 敏感方法先 `requirePermission(permission)`，非插件上下文放行；有 `pluginId` 上下文时走 `invoke('check_plugin_permission')`（结果缓存），拒绝抛 `PermissionDeniedError`。
2. **后端层**（`permission_guard.rs`）：凡是命令签名显式带 `plugin_id` 的（fs / http 的 exec / system 的 shell 系 / `kill_process`），在服务端强制校验，系统 UI 传 `None` / `"system"` 放行。

**当前安全边界（已知取舍）：** `clipboard.rs`、`db.rs`、`input.rs`、`screenshot.rs`、`screen.rs`、`window.rs` 的命令不携带 `plugin_id`，权限仅依赖前端自律；`db_*` 可在任意 `plugin_id` 命名空间读写。在第三方沙箱落地前，此边界由"内置插件可信"前提覆盖。另：`http.rs` 有权限但属于"授权后放行任意 URL"，属信任型授权。

### 并发与后台线程模型

| 组件                | 原语 / 方式                                    | 备注                        |
| ------------------- | ---------------------------------------------- | --------------------------- |
| SQLite              | 全局 `OnceLock<Mutex<Connection>>`，进程级串行 | WAL + busy_timeout 5s       |
| 搜索索引            | `OnceLock<RwLock>`                             | 搜索命令走 `spawn_blocking` |
| 剪贴板监听          | `thread::spawn` 轮询                           | 800ms，`AtomicBool` 启停    |
| 应用扫描            | 启动 `thread::spawn`                           | 不阻塞启动                  |
| 文件搜索            | mdfind 子进程流式                              | 代数失配即 kill             |
| 网络 / Shell / 文件 | async 命令 + `spawn_blocking`                  | 避免阻塞 IPC 线程           |
| 系统监控            | `OnceLock<Mutex<System>>` + 用户名 TTL 缓存    | 进程列表复用 sysinfo 实例   |

---

## 核心流程

### 唤起 → 搜索 → 执行

```
⌥Space / 托盘 / Dock
   → show_window（恢复位置尺寸 580×420 下限）
   → 自动聚焦搜索框，输入防抖 150ms
   → search（Rust：内存索引多源合并）+ mainPush（数学表达式即时置顶）+ 文件搜索（独立分组）
   → ↑↓ / Enter 激活
        plugin 非 mainHide → /plugin/:id?command=xx
        plugin mainHide   → execute_main_hide_command（截图类，后台执行）
        app/web-quick/setting/push → 分派执行后隐藏窗口
   → Esc / 失焦 → 保存几何 + 隐藏（进程常驻）
```

### 插件进入 → 使用 → 退出

```
路由 /plugin/:id
  → PluginView 解析 plugin.json（高度 / detach 配置 / 命令）
  → setCurrentPluginId(id)（权限上下文）+ loadPluginData + 注入 pluginData
  → <component :is> 懒加载（pluginRegistry 命名约定）
  → emit plugin-enter{id, command} → 插件组件 onEnter(payload)
  → ⌘D 分离：pluginData JSON → URL query → 新建 detach WebviewWindow
  → 卸载/离开：emit plugin-out + 兜底保存 + 清除权限缓存
```

### 后台驻留服务

- **剪贴板**：独立线程 800ms 轮询 → 文本入 `clipboard_history`、图片存 `~/.fasty/clipboard/*.png`；指纹去重；超上限清理最旧（保留置顶/收藏）；变化 emit `clipboard-change`；开关即时生效（`set_clipboard_monitor`）。
- **快捷键**：`shortcut_service` 注册全局快捷键 → 冲突检测 → 唤醒 launcher / 直达插件 / 截图 / 网页快开（后台线程读剪贴板关键字开浏览器，不弹 UI）。
- **托盘**：显示 / 设置 / 重启 / 退出；点击托盘图标 toggle 主窗口。

---

## 插件系统

### 插件形态

一个插件 = 一个含 `plugin.json` 的目录（内置时另附一个 Vue 组件文件，第三方为 HTML）。

```
plugins/json-formatter/
├── plugin.json           # 插件清单（必须；name 用“JSON 格式化”而非 json-formatter，字段见下）
├── JsonFormatter.vue     # 内置插件 UI 入口（main 指向，.vue 为编译型）
└── logo.png              # 可选：插件图标
```

**目录位置与优先级：**

- 内置：`plugins/<id>/`（源码目录，bundle 打包为 `Resources/plugins`）；
- 第三方：`~/.fasty/plugins/<id>/`（设置页目录选择或拖拽安装，asset 协议白名单内）；
- 用户插件按 id **覆盖**内置插件。

### plugin.json 核心字段

| 字段                                         | 说明                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `id / name / version / author / description` | 元信息（`id` 为 kebab-case 唯一键）                                                                                                           |
| `main`                                       | **必填**：UI 入口文件；`.vue` = 编译型内置插件，`.html` = iframe 加载的第三方插件                                                             |
| `logo`                                       | 插件图标文件路径（对标 uTools）                                                                                                               |
| `icon`                                       | Lucide 图标名（可省略，运行时自动从 `features[0].icon` 填充）                                                                                 |
| `category`                                   | `development / utility / system / network`                                                                                                    |
| `permissions[]`                              | 声明权限（`clipboard.read/write`、`fs.read/write`、`shell.execute`、`network`、`notification`、`screen`、`filesystem`…）                      |
| `pluginSetting`                              | `height`（主窗口高度）、`detach`（分离窗口宽高/最小尺寸/置顶/chrome 外壳）、`single`                                                          |
| `features[]`                                 | 功能列表（对标 uTools features）：`code/explain/icon/mainHide` + `cmds[]`（字符串为关键词指令，对象为匹配指令 `regex/over/img/files/window`） |

> `builtin` 不再是 plugin.json 字段，运行时由 `main` 扩展名自动判定（`PluginInfo.builtin` 仅为运行时字段）。

### 组件自动注册约定

`pluginRegistry.ts` 用 `import.meta.glob('../../plugins/*/*.vue')` 懒加载全部内置插件组件，命名约定 **plugin id(kebab-case) → Vue 文件名(PascalCase)**，特例映射 `calc-pad → Calculator`（`SPECIAL_MAPPINGS`），`ScreenshotEditor`（独立编辑器窗口）被排除。**新增内置插件 = 建 plugin.json + 建同名 Vue 组件，无需改映射代码。**

### 插件数据隔离

- 键值存储落 SQLite `plugin_data(plugin_id, key, value)`，复合主键按插件隔离；
- 组件侧 `usePluginStorage`（`loadPluginData` / `usePluginAutoSave`）：统一以 key=`'data'` 自动加载、500ms 防抖保存、卸载兜底保存；
- 约定用法（如 web-launcher 存 `{"features":[...]}`、screenshot 存 `history:{id}` 记录）都复用于此表。

### 插件前端 API（`fasty` 对象，uTools 风格）

| 分组              | 代表性能力                                                                                                                                       | 所需权限                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| Shell / 系统      | `shellOpenPath/ShowInFolder/OpenUrl/TrashItem`、`showNotification`、`getPath/getFileIcon/getPlatform/getAppVersion`、读 Finder 路径 / 浏览器 URL | `shell.execute`                     |
| 窗口              | `show/hideMainWindow`、`setWindowSize`、`setWindowAlwaysOnTop`、`getWindowType`、`showOpen/SaveDialog`、`isDarkMode`                             | —                                   |
| 输入模拟          | `pasteText/pasteFile/typeString`                                                                                                                 | `clipboard.write`                   |
| `fasty.db`        | `put/get/remove/list/clear`（显式传 pluginId，按插件隔离）                                                                                       | —                                   |
| `fasty.clipboard` | 历史/收藏/搜索/写入/增删/置顶/收藏                                                                                                               | `clipboard.read/write`              |
| 屏幕              | 显示器/鼠标坐标/截图/取色器                                                                                                                      | `screen`                            |
| `fasty.fs`        | `readFile/writeFile/readDir/fileExists/fileMetadata`                                                                                             | `fs.read/write`                     |
| HTTP/进程         | `httpRequest`、`execCommand/spawnProcess`、`killProcess`                                                                                         | `network`、`shell.execute`、`shell` |
| 拖拽              | `startDrag(paths)`                                                                                                                               | `filesystem`                        |
| 插件通信          | `redirect(pluginId\|[插件名,指令名], payload)`、`setFeature/removeFeature`（动态搜索指令）                                                       | —                                   |
| 子输入框          | `setSubInput` 系列（value/focus/blur/select + onChange）                                                                                         | —                                   |
| 搜索框推送        | `onMainPush(callback, onSelect)`（输入时推送候选结果）                                                                                           | —                                   |
| 事件              | `onPluginEnter/Out/Detach/ThemeChanged/ClipboardChange/Redirect`                                                                                 | —                                   |
| AI 工具           | `registerTool(name, handler)`（向 AI Agent 注册可调用能力）                                                                                      | —                                   |

> 完整 API 与开发示例见 **[插件开发指南](./.specstory/history/docs/20260905_Fasty插件开发指南.md)**（plugin.json 规范、权限表、内置 / 第三方示例）。事件监听建议用 `usePluginEvents` composable（挂载订阅、卸载退订）。

---

## 数据存储

SQLite（`fasty.db`），**单连接 + `Mutex` + WAL**（`journal_mode=WAL`、`busy_timeout=5000`、`synchronous=NORMAL`、`foreign_keys=ON`），对外提供 `execute / execute_batch_ops（单事务批量）/ query / query_single / with_transaction`。

**9 张表：**

| 表                                    | 用途                                                          |
| ------------------------------------- | ------------------------------------------------------------- |
| `settings(key PK, value, updated_at)` | 应用设置（窗口几何也存这里）                                  |
| `clipboard_history`                   | 剪贴板文本历史（图片仅存路径），含 `is_pinned / is_favorited` |
| `clipboard_categories`                | 剪贴板分类                                                    |
| `search_history`                      | 搜索历史                                                      |
| `usage_stats`                         | 使用频次（预留排序提权）                                      |
| `favorites`                           | 收藏项（预留）                                                |
| `plugins`                             | 插件启用/安装状态（内置 + 第三方同表）                        |
| `command_shortcuts`                   | 插件命令自定义快捷键（空串即删除）                            |
| `plugin_data(plugin_id, key, value)`  | 插件键值存储（按插件隔离）                                    |

内置默认设置键：`theme / language / shortcut / result_count / compact_mode / clipboard_enabled / clipboard_limit / clipboard_retention / file_search_enabled / show_recent_usage`（及动态的 `window_x/y/width/height`）。

---

## 测试

```bash
# 前端组件/Store 单测（Vitest + Vue Test Utils + jsdom，Tauri API 走 __mocks__）
pnpm test

# Rust 单测
cd src-tauri && cargo test
```

已覆盖：SearchInput / SearchResults / ShortcutRecorder / useKeyboard / search store / fasty-api / Calculator / pluginRegistry / fileIcons / time 等。

---

## 开发

```bash
# 安装依赖
pnpm install

# 开发模式（前端 + Tauri）— 使用独立身份「Fasty Dev」
# Bundle ID: com.ixxxxoooo.fasty.dev，可与正式版 Fasty 同时授权辅助功能
pnpm tauri:dev

# 等价于（勿省略 --config，否则会与正式版同名冲突）
# pnpm tauri dev --config src-tauri/tauri.dev.conf.json

# 仅前端（http://localhost:1420）
pnpm dev

# 正式版打包（Fasty / com.ixxxxoooo.fasty）
# 完成后会把「如果无法打开，请双击这里.command」写入 DMG，便于移除隔离属性
pnpm tauri:build

# 仅打 DMG + app
pnpm tauri:build:dmg

# 类型检查 + 构建
pnpm build

# 前端测试
pnpm test
```

---

## 当前工程重点

高性能 + 高稳定性优先于新功能：

1. Rust 侧敏感命令权限 enforce（`clipboard/db/input/screenshot` 系补齐 `permission_guard`）
2. 消除同步阻塞 IPC（`spawn_blocking`）
3. SQLite WAL + 缩短持锁
4. 剪贴板启停 / 体积上限 / 事件收敛
5. 截图路径竞态收敛
6. 测试基线补齐

**明确暂缓：** 新插件、远程市场、WASM 沙箱、Keychain。

---

## 文档索引

- [开发进度.md](./开发进度.md) — 以代码为准的进度真相源（含 26 个内置插件清单）
- [docs/ui-guidelines.md](./docs/ui-guidelines.md) — **UI / 视觉 / 交互唯一权威规范（Design Tokens、组件、反模式、Checklist）**
- [20260905_Fasty开发设计规范.md](./.specstory/history/docs/20260905_Fasty开发设计规范.md) — 产品/设计/UI/数据/测试全量规范
- [20260905_Fasty插件开发指南.md](./.specstory/history/docs/20260905_Fasty插件开发指南.md) — 插件 plugin.json 规范 + 系统 API + 示例
- [20260905_核心数据表.sql](./.specstory/history/sql/20260905_核心数据表.sql) — 核心表 DDL
