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
  - [原生实现（Objective-C）](#原生实现objective-c)
- [核心流程](#核心流程)
- [插件系统](#插件系统)
- [数据存储](#数据存储)
- [测试](#测试)
- [开发](#开发)
- [发布与自动更新](#发布与自动更新)
- [当前工程重点](#当前工程重点)
- [文档索引](#文档索引)

---

## 产品定位

Fasty 是面向 macOS 的统一效率入口，核心交互：

```
Search → Select → Execute → Done
```

参考 uTools / Raycast 的交互模型，不复制其实现。当前定位为 **双轨插件运行时**：

- **内置插件（Built-in）**：Vue 3 单文件组件编译进主程序，首帧无异步 chunk 空帧，享受原生质感与直接能力调用；
- **第三方插件（External）**：`main` 为 `.html`，宿主内联资源后以 `<iframe srcdoc>` 沙箱渲染，经 `postMessage` 桥接调用受权限白名单管控的系统能力。

**明确暂缓：** 远程插件市场 / zip 一键安装、WASM 沙箱、Keychain 安全存储。

---

## 功能概览

| 能力                                                                                | 状态             |
| ----------------------------------------------------------------------------------- | ---------------- |
| 全局唤起（默认 ⌥Space）+ 失焦自动隐藏                                               | ✅               |
| 超级面板（划词 / 中键 / 快捷键触发的光标上下文面板，多屏自适应）                    | ✅               |
| 多源搜索（插件 / 应用 / 文件 / 设置 / 网页快开 / 数学表达式），支持拼音全拼与首字母 | ✅               |
| 42 个内置插件（JSON、剪贴板历史、截图、AI 助手、系统控制等）+ 第三方 HTML 插件      | ✅               |
| 插件启用 / 禁用 / 卸载 / 重装 / 目录安装 / 热插拔监听                               | ✅               |
| 插件动态组件映射（plugin id ↔ Vue 组件零配置注册）                                  | ✅               |
| 插件数据按插件隔离持久化 + 自动保存                                                 | ✅               |
| 内容识别（复制/粘贴 URL、JSON、图片、文件、活动窗口推荐对应插件）                   | ✅               |
| 分离窗口（⌘D）+ 自定义 detach 尺寸 / 置顶 / 外壳                                    | ✅               |
| Pin 置顶浮窗（图片走原生 AppKit 贴图，文本/文件走 WebView）                         | ✅               |
| 全局 / 插件命令快捷键自定义 + 冲突检测 + 录制 UI                                    | ✅               |
| 剪贴板后台监听（文本入库、图片落盘、置顶/收藏、FTS5 全文检索、去重与上限）          | ✅               |
| 网页快开（`%s` 关键字模板 + 剪贴板关键字 + 快捷键直达）                             | ✅               |
| 截图 + 独立编辑器（区域 / 窗口 / 全屏 + Quick Access 浮层 + 取色 / 标注）           | ✅               |
| OCR 文字识别 + 截图就地翻译（原生 Vision bridge）                                   | ✅               |
| 内置浏览器（Fasty Browser，多窗口 + 导航 + 尺寸控制）                               | ✅               |
| AI 对话助手 + AI 聚合门户（流式输出、多模型、AI 绘画）                              | ✅               |
| 系统控制（屏保 / 清空废纸篓 / 锁屏 / 睡眠 / 重启 / 关机 / 全部弹出）                | ✅               |
| 系统监控（进程 / CPU / 内存 / 端口 / IP / 磁盘 / 电池）+ 插件性能监控               | ✅               |
| 通用定时提醒系统 API（插件注册、退出 App 不预约、关插件仍生效）                     | ✅               |
| 本地插件管理 UI + 拖拽安装                                                          | ✅（非远程市场） |
| 远程插件市场 / zip 安装                                                             | ⏸ 暂缓           |
| WASM 第三方沙箱                                                                     | ⏸ 暂缓           |
| Keychain 安全存储                                                                   | ⏸ 暂缓           |

---

## 技术架构

### 整体分层

```
┌──────────────────────────────────────────────────────────────────────┐
│                     Frontend（Vue 3 + TS + Pinia）                    │
│  views/launcher  views/plugins  views/settings  views/pin             │
│  views/super-panel（超级面板）+ views/tools/ScreenshotEditor（编辑器） │
│  stores（search / plugins / settings / recent）                       │
│  services/fasty-api/*（插件 API，声明式 api-registry 派生）            │
│  services/tauri/*（宿主 API）+ services/plugin-bridge.ts（iframe 桥接）│
└───────────────┬──────────────────────────────────────────────────────┘
                │ ① invoke(cmd, args)  请求-响应（snake_case 命令）
                │ ② emit / listen     广播-订阅（kebab-case 事件）
┌───────────────▼──────────────────────────────────────────────────────┐
│                     Backend（Rust / Tauri 2）                         │
│  commands/*   31 个命令模块 220 条 #[tauri::command]（薄壳+校验）      │
│  services/*   业务服务（搜索/插件/剪贴板/快捷键/AI/OCR/系统控制…）      │
│  storage/*    SQLite 读写分离（1 写 + 6 只读池，WAL，11 张表 + FTS5）  │
│  native/*.m   Objective-C：截图冻结层/浮层、图片 Pin、强制输入法        │
│  lib.rs       装配：托盘 / 窗口管理 / 事件 / 启动初始化                │
└───────────────┬──────────────────────────────────────────────────────┘
                │ macOS API（快捷键 / 剪贴板 / ScreenCaptureKit / Vision…）
┌───────────────▼──────────────────────────────────────────────────────┐
│        System：Accessibility / Pasteboard / Vision / SQLite           │
└──────────────────────────────────────────────────────────────────────┘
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
├── plugins/                           # 42 个内置插件（每个目录 = plugin.json + {Main}.vue）
│   ├── json-formatter/                #   例：plugin.json（features[].cmds 合并模式）+ JsonFormatter.vue
│   ├── ai-chat/ ai-portal/            #   AI 对话 / AI 聚合门户
│   ├── screenshot/ ocr/               #   截图 / OCR
│   └── ...                            #   其余见下方「内置插件目录」
├── public/
│   └── fasty-sdk.js                   # 第三方插件 SDK（window.fasty），由 scripts/gen-sdk.ts 生成
├── src/                               # Vue 3 前端
│   ├── main.ts / App.vue              # 入口、全局错误捕获、主题、KeepAlive、路由遮罩
│   ├── router/index.ts                # 6 条 hash 路由（含 /super-panel）
│   ├── views/
│   │   ├── launcher/LauncherView.vue  # 主面板：搜索→选择→执行（拆分 composables）
│   │   ├── plugins/PluginView.vue     # 插件容器（动态组件/iframe/detach/子输入框）
│   │   ├── settings/SettingsView.vue  # 设置（9 分区）
│   │   ├── super-panel/SuperPanelView.vue # 超级面板（划词上下文）
│   │   ├── pin/PinView.vue            # 置顶浮窗
│   │   └── tools/ScreenshotEditor.vue # 独立截图编辑器（非插件，被 pluginRegistry 排除）
│   ├── stores/                        # Pinia：search / plugins / settings / recent
│   ├── components/                    # action-panel / common / editor / plugin / search / settings / super-panel
│   ├── composables/                   # useAppBootstrap / useKeyboard / usePluginEvents / usePluginStorage / useHostReminders …
│   ├── services/
│   │   ├── api-registry/              # 插件 API 唯一真相源（categories/*.ts 声明式注册）
│   │   ├── fasty-api/                 # fasty 对象实现（db / shell / ai / events / input / settings …）
│   │   ├── tauri/                     # 宿主 API 薄封装（search / clipboard / window / super-panel …）
│   │   └── plugin-bridge.ts           # 第三方 iframe postMessage 桥接
│   ├── utils/                         # pluginRegistry / pluginIcons / fileIcons / logger / cn / windowPresentation …
│   ├── locales/                       # en-US.ts / zh-CN.ts（新增文案两处同步）
│   ├── types/                         # 共享契约（plugin / search / clipboard / settings / system-api …）
│   └── __mocks__/                     # Tauri API mock（Vitest）
├── src-tauri/                         # Rust 后端
│   ├── Cargo.toml / tauri.conf.json / tauri.dev.conf.json / capabilities/default.json
│   ├── native/                        # Objective-C 原生实现（见下）
│   └── src/
│       ├── main.rs / lib.rs           # 入口、托盘、窗口、启动装配
│       ├── commands/                  # Tauri 命令（31 模块，220 条）
│       ├── services/                  # 业务服务（含 plugin_manager/ smart_preview/ dictionary/ 子模块）
│       ├── storage/database.rs        # SQLite（WAL + 读写分离，11 表 + FTS5）
│       └── models/mod.rs              # serde 数据模型
└── scripts/                           # gen-sdk.ts / gen-app-icon.ts / inject-dmg-quarantine-fix.sh / publish.sh
```

运行时数据目录：

```
~/.fasty/
├── plugins/       # 用户安装的第三方插件（按 id 覆盖内置，可热插拔监听）
├── clipboard/     # 剪贴板历史图片（PNG，asset 协议白名单内）
├── screenshots/   # 截图产物（asset 协议白名单内）
├── image-assets/  # 编辑器/贴图落盘资源
└── ai-images/     # AI 绘画产物
数据库：~/Library/Application Support/com.ixxxxoooo.fasty/fasty.db
开发版：~/Library/Application Support/com.ixxxxoooo.fasty.dev/fasty.db
```

### 内置插件目录（42）

| 分类        | 插件                                                                                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| development | json-formatter、sql-formatter、base64-codec、url-codec、text-diff、markdown-preview、mermaid-editor、hash-calculator、timestamp-converter、uuid-generator、color-compare、hosts-switch（12）                                                             |
| utility     | clipboard-history、screenshot、ocr、calc-pad、translator、unit-convert、memo、todo-list、sticky-notes、ai-chat、batch-rename、desktop-pet、dictionary、flip-clock、lunar-calendar、stock-ticker、theme-switch、weather、web-launcher、word-counter（20） |
| system      | system-info、process-manager、port-scanner、plugin-perf-monitor、system-control（5）                                                                                                                                                                     |
| network     | ip-query、dns-switch、speed-test（3）                                                                                                                                                                                                                    |
| ai          | ai-portal（1）                                                                                                                                                                                                                                           |
| media       | novel-reader（1）                                                                                                                                                                                                                                        |

> 完整 42 项：ai-chat、ai-portal、base64-codec、batch-rename、calc-pad、clipboard-history、color-compare、desktop-pet、dictionary、dns-switch、flip-clock、hash-calculator、hosts-switch、ip-query、json-formatter、lunar-calendar、markdown-preview、memo、mermaid-editor、novel-reader、ocr、plugin-perf-monitor、port-scanner、process-manager、screenshot、speed-test、sql-formatter、sticky-notes、stock-ticker、system-control、system-info、text-diff、theme-switch、timestamp-converter、todo-list、translator、unit-convert、url-codec、uuid-generator、weather、web-launcher、word-counter。

---

## 架构详解

### 前端（Vue 3）

| 层         | 职责                                                      | 关键文件                          |
| ---------- | --------------------------------------------------------- | --------------------------------- |
| 路由       | hash 模式 6 路由（含超级面板守卫）                        | `router/index.ts`                 |
| 视图       | 主面板 / 插件容器 / 设置 / Pin / 超级面板 / 截图编辑器    | `views/*`                         |
| Store      | 搜索防抖与结果、插件列表、设置、最近使用                  | `stores/*`                        |
| 宿主服务   | Launcher/Settings 调用后端的薄封装（无权限判断）          | `services/tauri/*`                |
| 插件服务   | `fasty` 对象，由 `api-registry` 声明式派生 + 前端权限拦截 | `services/fasty-api/*`            |
| 动态组件   | plugin id(kebab) → 组件(PascalCase) 自动映射              | `utils/pluginRegistry.ts`         |
| 插件持久化 | 500ms 防抖自动保存 + 卸载兜底保存                         | `composables/usePluginStorage.ts` |

#### 关键交互模型

- **LauncherView**：拆分出 `useLauncherActivation / useLauncherContentMatch / useLauncherDisplay / useLauncherFileSearch / useLauncherKeyboard / useLauncherLifecycle / useLauncherAutoPasteClear / useLauncherDragDrop / useLauncherImagePaste / useLauncherFocus` 等 composables。搜索 Store 先做防抖 + 序号防竞态；命中 `plugin_id` 时读取命令 `mainHide` 标记——为真（如截图）直接 `execute_main_hide_command` 不弹窗；否则 `router.push('/plugin/:id')`。粘贴/自动粘贴内容触发 `match_content` → 有匹配则带 `initialContent` 直达。
- **PluginView**：`provide('pluginData')` 供组件读写；`<component :is="getPluginComponent(id)">` 懒加载渲染；第三方 `.html` 走 `useExternalPluginLoader`（内联 CSS/JS → iframe srcdoc → `plugin-bridge`）；进入/切出/卸载 emit `plugin-enter / plugin-out`；`⌘D` 把组件连同 `pluginData`（JSON 编码进 URL query）搬进独立 WebviewWindow（`Effect.HudWindow`），主窗口回到 `/` 并隐藏。
- **SuperPanelView**：独立窗口，禁用跨页路由；按光标所属显示器定位并支持边缘翻转（向上弹出时底边锚定）；提供聚光卡片（翻译 / 词典 / 颜色 / 剪贴板）、常用工具宫格与 AI 快捷动作。
- **设置**：9 分区（通用 / 超级面板 / 外观 / 搜索 / 快捷键 / AI / 已安装 / 插件市场 / 关于），快捷键录制器输出 Tauri accelerator 格式并做冲突检测。

### IPC 层（命令 / 事件）

`lib.rs` 的 `invoke_handler` 注册 **220 条命令**（31 个 `commands/*` 模块），按功能分组如下（完整清单见 `lib.rs:560`）：

| 分组           | 代表命令                                                                                                                                                                                                                    | 说明                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| search         | `search` / `search_files`                                                                                                                                                                                                   | 内存索引搜索 + mdfind 文件搜索    |
| app            | `open_app` / `get_app_icon` / `refresh_apps` / `list_apps`                                                                                                                                                                  | macOS 应用                        |
| settings       | `get/set/all/reset_setting`、`list_keyboard_sources`、`apply_force_keyboard`                                                                                                                                                | 设置读写 + Force Keyboard         |
| clipboard      | `get/search/add/delete/clear`、`toggle_pin/favorite`、`write_*`、`clipboard_read_image`、`set_clipboard_monitor`                                                                                                            | 剪贴板历史 API                    |
| tools          | `format/minify_json`、`timestamp↔date`、`calculate`、`convert_units/all`、`base64_*`                                                                                                                                        | 纯函数工具                        |
| window         | `show_main_window`、`set_window_size/always_on_top`、`show_open/save_dialog`、`is_dark_mode`、`start_drag`、`set_expend_height`、`notify_launcher_ui_ready`                                                                 | 窗口                              |
| shortcuts      | `get/set_launcher_shortcut`、`get/set_plugin_shortcut`、超级面板快捷键/鼠标/中键设置、`simulate_paste`、`get_finder_selection`、辅助功能权限                                                                                | 快捷键 + 超级面板 + Accessibility |
| plugin         | `get/enable/disable/uninstall/reinstall`、`match_content(_all)`、`match_files/image/active_window`、`install_third_party_plugin`、`pick_plugin_directory`、`execute_main_hide_command`、`check_plugin_permission`、后台任务 | 插件生命周期与内容匹配            |
| reminder       | `reminder_schedule / cancel / list`                                                                                                                                                                                         | 通用定时提醒                      |
| web_quick      | `list/sync_web_quick_features`、`web_quick_run`                                                                                                                                                                             | 网页快开                          |
| system_control | `sync_system_control_features`、`open_automation_settings`                                                                                                                                                                  | 系统控制白名单                    |
| system / shell | `shell_open_*`、`shell_trash_item`、`shell_beep`、`show_notification(_with_id)`、`get_path/file_icon/platform/app_version`、读 Finder 路径 / 浏览器 URL                                                                     | Shell 与系统                      |
| input          | `paste_text` / `paste_file` / `type_string`                                                                                                                                                                                 | 输入模拟                          |
| db             | `db_put/get/remove/list/clear`                                                                                                                                                                                              | 插件键值存储（按插件隔离）        |
| screen         | `get_primary/all_displays`、`get_cursor_position`、`screen_capture`、`screen_color_pick`                                                                                                                                    | 屏幕 / 取色                       |
| speedtest      | `speed_test_download / upload`                                                                                                                                                                                              | 测速                              |
| fs             | `read/write_file`、`read_dir`、`file_exists/metadata`、`fs_rename/copy/delete/mkdir/write_binary`                                                                                                                           | 文件系统（带插件权限）            |
| http           | `http_request`、`exec_command`、`spawn_process`                                                                                                                                                                             | 网络 / 进程（带插件权限）         |
| hash/i18n      | `compute_hash`、`translate_text`、`dict_lookup / dict_search`                                                                                                                                                               | Hash / 翻译 / 词典                |
| sysmon         | `get_system_info`、`get_processes`、`kill_process`、`query_port/scan_ports/get_listening_ports`、`get_local_ips`、`query_public_ip/query_ip`、插件性能 `get_plugin_perf_snapshot/list_app_windows/close_app_window`         | 系统监控                          |
| image          | `open/close_image_pin`、`store_image_asset`、`copy/save_image_file`、`image_get_info/resize/crop/rotate/flip/convert/watermark/adjust/blur/grayscale`                                                                       | 贴图与图片处理                    |
| screenshot     | `capture_area/fullscreen/window`、`get_image_dimensions`、`read/save/copy`、历史读写删、`open_screenshot_editor`、`collapse/clear_screenshot_overlay_collapse`                                                              | 截图与 Quick Access               |
| system+        | `get_disk_info` / `get_battery_info`、`register/unregister_plugin_global_shortcut`                                                                                                                                          | 磁盘 / 电池 / 插件全局快捷键      |
| media          | `tts_speak/stop/get_voices`、`ocr_recognize`                                                                                                                                                                                | TTS / OCR（原生）                 |
| stream         | `websocket_connect/send/close`、`sse_connect/close`、`stream_command(_kill)`、`download_file/pause/resume/cancel`                                                                                                           | 流式通信 / 下载                   |
| browser        | `browser_open/navigate/close/set_size/eval/show/hide/list/set_always_on_top`                                                                                                                                                | 内置浏览器（Fasty Browser）       |
| ai             | `ai_chat / ai_chat_stream / ai_get_models / ai_get_config / ai_abort / ai_image_generate`                                                                                                                                   | AI 能力                           |

#### 事件总线

| 事件（emit → listen）                                                    | 载荷                                                 | 用途                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------- | ----------------------------------- |
| Rust `emit_to("launcher","navigate")` → `useAppBootstrap`                | `"settings"` / `"plugin:{id}[:cmd]"`                 | 托盘/全局快捷键驱动主窗口路由       |
| Rust `emit_to("launcher","toggle-plugin")`                               | `"plugin:{id}"`                                      | 快捷键唤起/切换插件                 |
| Rust `plugin-index-ready`                                                | —                                                    | 插件索引就绪，Launcher/搜索刷新     |
| Rust `plugins-auto-start`                                                | `string[]`                                           | 启用插件后台任务自动启动            |
| Rust `plugin-changed`                                                    | `string[]`                                           | 第三方目录热插拔变更                |
| Rust `theme-changed`                                                     | `"dark" / "light"`                                   | 系统主题切换推送                    |
| Rust `setting-changed`                                                   | `{key, value}`                                       | 设置变更实时同步                    |
| Rust `clipboard-change`                                                  | `ClipboardEntry`                                     | 剪贴板变化广播                      |
| Rust `fasty:window-shown` / `fasty:window-hidden`                        | —                                                    | Launcher 呼出/隐藏（自动粘贴/清空） |
| Rust `super-panel-show-v2`                                               | `{dir, x, y, height}`                                | 超级面板定位与高度锚定              |
| Rust `reminder-fired` / `notification-click`                             | `{pluginId,id,fireAt}` / `{notificationId,pluginId}` | 定时提醒与通知点击                  |
| Rust `screenshot-history-updated` / `browser-resized`                    | — / `{...}`                                          | 截图历史 / 浏览器尺寸变化           |
| Rust `speed-test-progress`                                               | 进度                                                 | 测速进度                            |
| Rust `ws-message` / `sse-event` / `stream-command` / `download-progress` | 流式数据                                             | WebSocket / SSE / 子进程流 / 下载   |
| 前端 `plugin-enter / plugin-out / plugin-detach / plugin-redirect`       | `{pluginId, command, ...}`                           | 插件生命周期与跳转                  |
| 前端 `feature-register / unregister`                                     | 指令定义                                             | 运行时增删搜索指令                  |
| 前端 `sub-input-change` / `main-push-request` / `main-push-select`       | `{text}` / 搜索结果                                  | 子输入框与主搜索框推送              |

### 后端（Rust / Tauri 2）

后端分四层，依赖方向单向向下：

```
commands（薄壳：参数校验 + 权限 + spawn_blocking）
   ↓
services（业务：搜索/插件/剪贴板/快捷键/AI/OCR/系统控制/词典/单位换算…）
   ↓
storage（SQLite）+ models（serde 结构体）
```

#### services 一览（节选）

| 服务                                                                     | 核心职责                                                                       | 并发方式                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------- |
| `search_engine.rs`                                                       | 内存搜索索引；预计算拼音/首字母；打分排序；内容匹配正则预编译                  | `OnceLock<RwLock>`，读并发写独占 |
| `plugin_manager/`（scan/lifecycle/matcher/permissions/builtin_fallback） | 扫描内置+用户插件、解析 plugin.json、生命周期、内容匹配、权限判定              | `OnceLock<Mutex>`                |
| `app_scanner.rs`                                                         | 扫描 `/Applications` 等目录应用，图标缓存，注册搜索                            | 启动后台线程                     |
| `clipboard_service.rs`                                                   | 轮询剪贴板，文本入库/图片落盘、指纹去重、上限清理、FTS5 索引、emit 事件        | 独立线程 + `AtomicBool` 启停     |
| `file_search.rs`                                                         | mdfind 子进程流式搜索，请求代数失效即 kill                                     | 子进程 + `AtomicU64`             |
| `shortcut_service.rs`                                                    | 全局快捷键注册、冲突检测、持久化、插件/截图/网页快开/超级面板/系统控制特判     | 插件回调线程                     |
| `super-panel`（shortcut_service + mouse_listener + smart_preview）       | 超级面板光标定位、多屏 Bounds、边缘翻转、聚光卡片识别（翻译/词典/颜色/剪贴板） | 鼠标监听 + AtomicBool            |
| `ai_service.rs` / `ai.rs`                                                | AI 对话、流式输出、多模型、图片生成、工具调用                                  | async 命令                       |
| `ocr_service.rs` + `media.rs`                                            | 编译期 Vision bridge（非运行时 Swift 编译）、OCR 预热与限流                    | 有界常驻 worker                  |
| `system_actions.rs` / `system_control_index.rs`                          | 系统控制白名单分发（`osascript` 原生确认）                                     | —                                |
| `dictionary/`                                                            | 离线词典（SQLite 表 + CoreServices `DCSCopyTextDefinition` 兜底）              | —                                |
| `unit_convert.rs` / `exchange_rates.rs`                                  | 单位换算与实时汇率                                                             | —                                |
| `background_worker.rs`                                                   | 插件后台任务注册与调度                                                         | 独立线程                         |
| `plugin_watcher.rs`                                                      | 监听 `~/.fasty/plugins/` 变更，热插拔触发 `plugin-changed`                     | 文件系统监听                     |
| `window_detector.rs` / `accessibility.rs` / `force_keyboard.rs`          | 活动窗口识别、辅助功能权限、强制输入法切换                                     | —                                |
| `permission_guard.rs`                                                    | 插件权限强制校验（系统调用放行）                                               | —                                |
| `reminder_service.rs`                                                    | 定时提醒持久化与到点系统通知                                                   | —                                |
| `screenshot_capture.rs` / `editor_geometry.rs`                           | ScreenCaptureKit 捕获与编辑器就地定位                                          | —                                |

#### 关键启动时序（`lib.rs`）

1. 初始化 SQLite（建表 + WAL + 读写连接池）→ `init_plugin_manager()`（扫描/合并 DB 状态/注册索引）→ 网页快开入索引 → 注册全局快捷键 → 后台线程应用扫描；
2. 启动剪贴板监听 → 启动插件热插拔 Watcher → 装配托盘（显示/设置/重启/退出，左键 toggle）；
3. launcher 窗口：等待前端 `notify_launcher_ui_ready`（超时 8s 兜底）后再显示，消除冷启动白屏；关闭请求与失焦 → 保存几何并隐藏（不退出）；系统主题变化 → emit `theme-changed`。

### 权限与安全模型

双层权限拦截，都依据 `plugin.json` 中 `permissions` 声明：

1. **前端层**（`fasty-api/permission.ts`）：`fasty.*` 敏感方法先 `requirePermission(permission)`，非插件上下文放行；有 `pluginId` 上下文时走 `invoke('check_plugin_permission')`（结果缓存），拒绝抛 `PermissionDeniedError`。
2. **后端层**（`permission_guard.rs`）：**16 个命令模块**（clipboard / fs / http / system / input / screen / screenshot / image_proc / image_assets / image_pin / media / ai / stream / sysmon / speedtest / browser）在服务端强制 `require_permission(plugin_id, ...)`；`plugin_id` 为 `None` / 空 / `"system"` 视为系统调用放行。

权限支持精确匹配、前缀匹配（`shell` 覆盖 `shell.execute`）与 `filesystem` → `fs.read` + `fs.write` 的等价映射。第三方插件经 `postMessage` 桥接，能力同样受 `permissions` 白名单管控。

**纵深防御（本轮重构新增）：**

- **桥接强制注入身份**：`plugin-bridge.ts` 对所有 `invoke` 型 API 一律注入可信 `pluginId`（不再依赖 `injectPluginId` 白名单），第三方沙箱无法伪造调用方，Rust 侧 `require_permission` 对全部命令生效。
- **设置访问**：`get_setting` / `set_setting` 需 `settings.read` / `settings.write`，且插件无法触碰敏感键（如 `ai_api_key`）；`setting-changed` 事件仅转发给声明了 `settings.read` 的插件。
- **路径沙箱**（`path_guard.rs`）：插件 `fs.*` 命令统一经 `guard_path`（拒绝 `~/.ssh`、`/etc` 等敏感目录，写操作额外保护系统与应用数据目录）。
- **命令校验**（`command_guard.rs`）：`exec_command` / `spawn_process` / `stream_command` 统一校验命令长度、参数个数、NUL 字符，插件不得使用相对路径命令。
- **CSP**：生产 CSP 已收紧（`object-src 'none'`、`base-uri 'self'`、`form-action 'self'`），asset 协议范围限定在 `plugins/**`。
- **契约测试**：`api-registry/__tests__/` 校验「注册表 ↔ SDK ↔ `fasty` 对象 ↔ `fasty-sdk.js` ↔ 内置插件 manifest 权限」四方一致，权限声明遗漏会在 CI 中直接失败。

**当前安全边界（已知取舍）：** `window.rs` 等非敏感命令模块不携带 `plugin_id`；`db_*` 以 `caller_plugin_id` 做命名空间隔离（宿主调用放行）。内置插件仍视为可信，第三方沙箱的能力以桥接权限白名单为准。

### 并发与后台线程模型

| 组件                | 原语 / 方式                                   | 备注                              |
| ------------------- | --------------------------------------------- | --------------------------------- |
| SQLite              | 1 个写连接（`Mutex`）+ 6 个只读连接池（轮询） | WAL + `busy_timeout` 5s，读写隔离 |
| 搜索索引            | `OnceLock<RwLock>`                            | 搜索命令走 `spawn_blocking`       |
| 剪贴板监听          | `thread::spawn` 轮询                          | `AtomicBool` 启停                 |
| 应用扫描            | 启动 `thread::spawn`                          | 不阻塞启动                        |
| 文件搜索            | mdfind 子进程流式                             | 代数失配即 kill                   |
| 网络 / Shell / 文件 | async 命令 + `spawn_blocking`                 | 避免阻塞 IPC 线程                 |
| 系统监控            | `OnceLock<Mutex<System>>` + 用户名 TTL 缓存   | 进程列表复用 sysinfo 实例         |
| 截图 / 冻结层       | 阻塞 worker + 唯一输出 + 并发保护             | ScreenCaptureKit + CGImage        |
| OCR                 | 有界常驻 worker + 预热                        | 编译期 Vision bridge              |

### 原生实现（Objective-C）

`src-tauri/native/*.m`：

| 文件                               | 职责                                                             |
| ---------------------------------- | ---------------------------------------------------------------- |
| `screenshot-freeze.m`              | 区域截图前的全屏冻结层（1:1 像素、无缩放柔化）                   |
| `screenshot-overlay.m`             | 截图后 Quick Access 浮层（飞入/飞出动画、Space 武装、卡片堆叠）  |
| `image-pin.m` / `image-pin-view.m` | 原生 AppKit 图片贴图面板（复制/OCR/编辑，`NSStatusWindowLevel`） |
| `screenshot.m`                     | 截图辅助（窗口选择等）                                           |
| `force-keyboard.m`                 | Carbon TIS 输入源切换（Alfred Force Keyboard）                   |

---

## 核心流程

### 唤起 → 搜索 → 执行

```
⌥Space / 托盘 / Dock
   → show_window（恢复位置尺寸 580×420 下限）
   → 自动聚焦搜索框，输入防抖
   → search（Rust：内存索引多源合并）+ 内容匹配（并行）+ 文件搜索（独立分组）
      + mainPush（数学表达式即时置顶）
   → ↑↓ / Enter 激活
        plugin 非 mainHide → /plugin/:id?command=xx
        plugin mainHide   → execute_main_hide_command（截图类，后台执行）
        app/web-quick/setting/push → 分派执行后隐藏窗口
   → Esc / 失焦 → 保存几何 + 隐藏（进程常驻）
```

### 超级面板（划词上下文）

```
选中文本 / 中键 / 快捷键
   → mouse_listener 捕获光标（CoreGraphics 实时坐标 + 多屏 Bounds）
   → 读取选中文本 → smart_preview_detect（翻译 / 词典 / 颜色 / 剪贴板 / 网址…）
   → super-panel-show-v2 推送方向与高度
   → 前端按方向翻转（向上弹出时底边锚定 6px）
   → 聚光卡片 / 常用工具 / AI 动作
```

### 插件进入 → 使用 → 退出

```
路由 /plugin/:id
  → PluginView 解析 plugin.json（高度 / detach 配置 / 命令）
  → setCurrentPluginId(id)（权限上下文）+ loadPluginData + 注入 pluginData
  → 内置：<component :is> 懒加载（pluginRegistry 命名约定）
     第三方：useExternalPluginLoader 内联资源 → iframe srcdoc → plugin-bridge
  → emit plugin-enter{id, command} → 插件组件 onEnter(payload)
  → ⌘D 分离：pluginData JSON → URL query → 新建 detach WebviewWindow
  → 卸载/离开：emit plugin-out + 兜底保存 + 清除权限缓存
```

### 后台驻留服务

- **剪贴板**：独立线程轮询 → 文本入 `clipboard_history`、图片存 `~/.fasty/clipboard/*.png`；指纹去重；FTS5 全文检索；超上限清理最旧（保留置顶/收藏）；变化 emit `clipboard-change`；开关即时生效。
- **快捷键**：`shortcut_service` 注册全局快捷键 → 冲突检测 → 唤醒 launcher / 直达插件 / 截图 / 网页快开 / 超级面板 / 系统控制。
- **提醒**：`ReminderService` 持久化 `reminders` 表，到点发系统通知；退出 App 不预约，关插件仍生效。
- **托盘**：显示 / 设置 / 重启 / 退出；点击托盘图标 toggle 主窗口。

---

## 插件系统

### 插件形态

一个插件 = 一个含 `plugin.json` 的目录（内置另附一个 Vue 组件，第三方为 HTML）。

```
plugins/json-formatter/
├── plugin.json           # 插件清单（必须；main 指向 .vue）
├── JsonFormatter.vue     # 内置插件 UI 入口（.vue = 编译型）
└── logo.png              # 可选：插件图标
```

**目录位置与优先级：**

- 内置：`plugins/<id>/`（源码目录，bundle 打包为 `Resources/plugins`）；
- 第三方：`~/.fasty/plugins/<id>/`（设置页目录选择或拖拽安装，asset 协议白名单内）；
- 用户插件按 id **覆盖**内置插件，并由 `plugin_watcher` 热插拔监听。

### plugin.json 核心字段

| 字段                                         | 说明                                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id / name / version / author / description` | 元信息（`id` 为 kebab-case 唯一键）                                                                                                                          |
| `main`                                       | **必填**：UI 入口文件；`.vue` = 编译型内置插件，`.html` = iframe 沙箱第三方插件                                                                              |
| `logo`                                       | 插件图标文件路径（对标 uTools）                                                                                                                              |
| `icon`                                       | Lucide 图标名（可省略，运行时自动从 `features[0].icon` 填充）                                                                                                |
| `category`                                   | `development / utility / system / network / ai / media`                                                                                                      |
| `permissions[]`                              | 声明权限（`clipboard.read/write`、`fs.read/write`、`shell.execute`、`network`、`input.simulate`、`screen.capture`、`media.ocr/tts`、`image.process`、`ai`…） |
| `pluginSetting`                              | `height`（主窗口高度）、`detach`（分离窗口宽高/最小尺寸/置顶/chrome 外壳/单例/shadow/resizable）、`single`                                                   |
| `features[]`                                 | 功能列表（对标 uTools features）：`code/explain/icon/mainHide` + `cmds[]`（字符串为关键词指令，对象为匹配指令 `regex/over/img/files/window`）                |
| `background`                                 | 可选后台任务（`autoStart` + `services[]`）                                                                                                                   |

> `builtin` 不再是 plugin.json 字段，运行时由 `main` 扩展名自动判定（`PluginInfo.builtin` 仅为运行时字段）。

### 组件自动注册约定

`pluginRegistry.ts` 用 `import.meta.glob('../../plugins/*/*.vue')` 懒加载全部内置插件组件，命名约定 **plugin id(kebab-case) → Vue 文件名(PascalCase)**，特例映射 `calc-pad → Calculator`、`ocr → OcrPlugin` 等（`SPECIAL_MAPPINGS`），`ScreenshotEditor`（独立编辑器窗口）被排除。**新增内置插件 = 建 plugin.json + 建同名 Vue 组件，无需改映射代码。**

### 插件数据隔离

- 键值存储落 SQLite `plugin_data(plugin_id, key, value)`，复合主键按插件隔离；
- 组件侧 `usePluginStorage`（`loadPluginData` / `usePluginAutoSave`）：统一以 key=`'data'` 自动加载、500ms 防抖保存、卸载兜底保存；
- 约定用法（如 web-launcher 存 `{"features":[...]}`、screenshot 存 `history:{id}` 记录、todo 存待办）都复用于此表。

### 插件前端 API（`fasty` 对象，uTools 风格）

由 `src/services/api-registry/categories/*.ts` **声明式注册表**统一定义，`fasty-api` / `plugin-bridge` / `fasty-sdk.js` 三端同源派生。主要分组：

| 分组                | 代表性能力                                                                                                                                                                               | 所需权限                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Shell / 系统        | `shellOpenPath/ShowInFolder/OpenUrl/TrashItem`、`showNotification`、`getPath/getFileIcon/getPlatform/getAppVersion`、读 Finder 路径 / 浏览器 URL                                         | `shell.execute`             |
| 窗口                | `show/hideMainWindow`、`setWindowSize`、`setWindowAlwaysOnTop`、`getWindowType`、`showOpen/SaveDialog`、`isDarkMode`                                                                     | —                           |
| 输入模拟            | `pasteText/pasteFile/typeString`                                                                                                                                                         | `input.simulate`            |
| `fasty.db`          | `put/get/remove/list/clear`（显式传 pluginId，按插件隔离）                                                                                                                               | —                           |
| `fasty.clipboard`   | 历史/收藏/搜索/写入/增删/置顶/收藏 + 图片读取                                                                                                                                            | `clipboard.read/write`      |
| `fasty.settings`    | 读取/写入应用设置与插件运行时设置                                                                                                                                                        | —                           |
| 屏幕 / 截图         | 显示器/鼠标坐标/截图/取色器、截图历史、编辑器打开                                                                                                                                        | `screen.capture`            |
| 图片                | `getDimensions`、resize/crop/rotate/flip/convert/watermark/adjust/blur/grayscale、贴图                                                                                                   | `image.process` / `fs.read` |
| `fasty.fs`          | `readFile/writeFile/readDir/fileExists/fileMetadata` + 增强批量操作                                                                                                                      | `fs.read/write`             |
| HTTP / 进程         | `httpRequest`、`execCommand/spawnProcess`、`killProcess`                                                                                                                                 | `network`、`shell.execute`  |
| 流式通信            | WebSocket / SSE / 子进程流 / 文件下载（暂停/续传/取消）                                                                                                                                  | `network`、`shell.execute`  |
| `fasty.ai`          | `chat / chatStream / getModels / getConfig / abort / generateImage`、`registerTool`                                                                                                      | `ai`                        |
| `fasty.reminders`   | `schedule / cancel / list`（系统定时提醒）                                                                                                                                               | —                           |
| 系统监控            | 系统信息 / 进程 / 端口 / IP / 插件性能                                                                                                                                                   | `shell`                     |
| TTS / OCR           | `ttsSpeak/Stop/GetVoices`、`ocrRecognize`                                                                                                                                                | `media.tts` / `media.ocr`   |
| 浏览器              | `browser.open/navigate/close/...`（内置 Fasty Browser）                                                                                                                                  | —                           |
| 工具                | JSON/时间戳/表达式/单位换算/翻译/词典/Base64/Hash                                                                                                                                        | —                           |
| 网页快开 / 系统控制 | `webQuick.*`、`systemControl.*`                                                                                                                                                          | —                           |
| 拖拽                | `startDrag(paths)`                                                                                                                                                                       | `filesystem`                |
| 插件通信            | `redirect(pluginId\|[插件名,指令名], payload)`、`setFeature/removeFeature`（动态搜索指令）                                                                                               | —                           |
| 子输入框            | `setSubInput` 系列（value/focus/blur/select + onChange）                                                                                                                                 | —                           |
| 搜索框推送          | `onMainPush(callback, onSelect)`（输入时推送候选结果）                                                                                                                                   | —                           |
| 事件                | `onPluginEnter/Out/Detach/ThemeChanged/ClipboardChange/Redirect/NotificationClick/ReminderFired/SpeedTestProgress/WindowShown/SettingChanged/ScreenshotHistoryUpdated`、`emitFastyEvent` | —                           |
| 图片 Pin            | `convertFileSrc` 等资源与贴图辅助                                                                                                                                                        | —                           |

> 完整 API 与开发示例见 **[插件开发指南](./.specstory/history/docs/20260905_Fasty插件开发指南.md)**（plugin.json 规范、权限表、内置 / 第三方示例）。事件监听建议用 `usePluginEvents` composable（挂载订阅、卸载退订）。SDK 由 `pnpm gen-sdk`（`scripts/gen-sdk.ts`）基于 `api-registry` 生成。

---

## 数据存储

SQLite（`fasty.db`），**读写分离 + WAL**：1 个写连接（`Mutex`）负责写，6 个只读连接轮询池负责读，读查询不阻塞写；PRAGMA：`journal_mode=WAL`、`busy_timeout=5000`、`synchronous=NORMAL`、`foreign_keys=ON`，对外提供 `execute / execute_batch_ops（单事务批量）/ with_transaction / query / query_single`。

**11 张表 + 1 个 FTS5 虚拟表：**

| 表                                    | 用途                                                             |
| ------------------------------------- | ---------------------------------------------------------------- |
| `settings(key PK, value, updated_at)` | 应用设置（窗口几何也存这里）                                     |
| `clipboard_history`                   | 剪贴板文本历史（图片仅存路径），含 `is_pinned / is_favorited`    |
| `clipboard_categories`                | 剪贴板分类（预留）                                               |
| `search_history`                      | 搜索历史（预留）                                                 |
| `usage_stats`                         | 使用频次（预留排序提权）                                         |
| `favorites`                           | 收藏项（预留）                                                   |
| `plugins`                             | 插件启用/安装状态（内置 + 第三方同表）                           |
| `command_shortcuts`                   | 插件命令自定义快捷键（空串即删除）                               |
| `plugin_data(plugin_id, key, value)`  | 插件键值存储（按插件隔离）                                       |
| `reminders(plugin_id, reminder_id)`   | 通用定时提醒                                                     |
| `dictionary`                          | 离线简明词典（B-Tree 索引点查）                                  |
| `clipboard_fts`（FTS5）               | 剪贴板全文索引（`unicode61`，rowid 映射 `clipboard_history.id`） |

默认设置键：`theme / language / shortcut / result_count / compact_mode / clipboard_enabled / clipboard_limit / clipboard_retention / file_search_enabled / show_recent_usage / auto_paste_search / auto_clear_search / force_keyboard`、超级面板键 `super_panel_mouse_enabled / super_panel_mouse_threshold / super_panel_middle_click_enabled / super_panel_opacity / super_panel_blur / super_panel_show_recents / super_panel_show_clipboard / super_panel_quick_tools`、AI 键 `ai_enabled / ai_provider / ai_api_key / ai_base_url / ai_model / ai_max_tokens / ai_temperature / ai_image_model`（及动态的 `window_x/y/width/height`）。

---

## 测试

```bash
# 前端组件/Store 单测（Vitest + Vue Test Utils + jsdom，Tauri API 走 __mocks__）
pnpm test

# 前端类型检查 + 构建
pnpm build

# 代码检查 / 格式化
pnpm lint
pnpm format

# Rust 单测
cd src-tauri && cargo test
```

测试文件位于 `src/**/__tests__/` 与 `plugins/*/__tests__/`；覆盖搜索、Launcher/插件容器 composables、Store、fasty-api、pluginRegistry、截图绘制/翻译/裁剪、各插件工具函数与 UI 等。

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

# 重新生成第三方插件 SDK
pnpm gen-sdk
```

---

## 发布与自动更新

不使用 GitHub CI，发布在本机完成（仅 macOS）：

```bash
# 1. 把 package.json / src-tauri/tauri.conf.json / src-tauri/Cargo.toml 的版本号改成同一个新版本，提交并推送
# 2. 一键发布：构建 DMG → 生成 appcast.json → 打 tag → 推送 → 创建 GitHub Release
scripts/publish.sh
# FASTY_NOTES="更新说明;第二条"   可选；缺省取上一个 tag 以来的提交标题
# FASTY_DRY_RUN=1                 只构建并生成 appcast，不打 tag、不推送、不创建 Release
```

应用内更新（`src-tauri/src/services/update_service/`）：

1. 启动 30 秒后及此后每小时静默检查 `releases/latest/download/appcast.json`（`{version, url, sha256, notes}`）；「设置 → 关于」与托盘「检查更新」可手动检查。
2. 发现新版本后，默认自动下载 DMG → 校验 sha256 → 解包出新 `.app`；关闭「自动下载更新」时停在「发现新版本」，由用户点「下载并安装」。
3. 用户点「重启更新」后应用退出，由脚本等待旧进程结束、替换 `.app`、清除隔离属性并重新打开。
4. 开发版（非 `.app` 包内运行）不会后台检查；本地联调可用 `FASTY_APPCAST_URL=http://127.0.0.1:端口/appcast.json` 指向本机 appcast。

首次安装（浏览器下载的 DMG）：应用使用 ad-hoc 签名、未经 Apple 公证，系统会提示「无法验证开发者」。到「系统设置 → 隐私与安全性」点「仍要打开」，或双击 DMG 里的「如果无法打开，请双击这里.command」移除隔离属性。应用内自动更新不经过浏览器，不会带隔离属性。若提示「已损坏」说明签名无效，`scripts/publish.sh` 会在发布前校验并拦截。

> 仓库必须保持公开，应用才能匿名读取 Release 里的 `appcast.json` 与 DMG。

---

## 当前工程重点

高性能 + 高稳定性优先于新功能：

1. Rust 侧敏感命令权限 enforce 继续收敛（`db` / `window` 等补齐 `permission_guard`）
2. 消除同步阻塞 IPC（`spawn_blocking`）
3. SQLite 读写分离下缩短写锁持有时长
4. 剪贴板启停 / 体积上限 / 事件收敛
5. 截图 / 冻结层 / Pin 的路径与并发竞态收敛
6. 原生帧率与交互验收（WKWebView、Release 构建下的主观流畅度）

**明确暂缓：** 远程插件市场、zip 一键安装、WASM 沙箱、Keychain。

---

## 文档索引

- [开发进度.md](./开发进度.md) — 以代码为准的进度真相源
- [docs/ui-guidelines.md](./docs/ui-guidelines.md) — **UI / 视觉 / 交互唯一权威规范（Design Tokens、组件、反模式、Checklist）**
- [20260905_Fasty开发设计规范.md](./.specstory/history/docs/20260905_Fasty开发设计规范.md) — 产品/设计/UI/数据/测试全量规范
- [20260905_Fasty插件开发指南.md](./.specstory/history/docs/20260905_Fasty插件开发指南.md) — 插件 plugin.json 规范 + 系统 API + 示例
- [20260905_核心数据表.sql](./.specstory/history/sql/20260905_核心数据表.sql) — 核心表 DDL
