# Fasty

> macOS 效率工具平台 / Launcher / Plugin Runtime  
> 技术栈：Tauri 2 + Vue 3 + TypeScript + Rust  
> @author ygw

## 产品定位

Fasty 是面向 macOS 的统一效率入口，核心交互：

```
Search → Select → Execute → Done
```

参考 uTools / Raycast 的交互模型，不复制其实现。当前定位为 **Trusted Builtin Runtime**：内置插件可信运行；第三方沙箱尚未落地。

## 功能概览

| 能力 | 状态 |
|------|------|
| 全局唤起（默认 ⌥Space） | ✅ |
| 多源搜索（插件 / 应用 / 文件 / 设置） | ✅ |
| 22 个内置插件 | ✅ |
| 插件启用 / 禁用 / 卸载 / 重装 | ✅ |
| 分离窗口（Cmd+D）+ 自定义 detach 尺寸 | ✅ |
| 全局 / 插件快捷键自定义 | ✅ |
| 剪贴板后台监听 | ✅（半完成：开关接线 / 事件 emit 加固中） |
| 截图 + 独立编辑器 | ✅ |
| 本地插件管理 UI | ✅（非远程市场） |
| 第三方 iframe/WASM 沙箱 | ⏸ 暂缓 |
| 远程插件市场 / zip 安装 | ⏸ 暂缓 |
| Keychain 安全存储 | ⏸ 暂缓（无密钥需求时） |

## 开发

```bash
# 安装依赖
pnpm install

# 开发模式（前端 + Tauri）
pnpm tauri dev

# 仅前端
pnpm dev

# 类型检查 + 构建
pnpm build

# 前端测试
pnpm test

# Rust 测试
cd src-tauri && cargo test
```

## 目录结构

```
src/                    # Vue 前端
  views/tools/          # 内置插件组件（与 pluginRegistry 自动映射）
  services/fasty-api.ts # 插件统一 API
  utils/pluginRegistry.ts
src-tauri/
  plugins/*/manifest.json  # 插件清单
  src/commands/            # Tauri IPC
  src/services/            # 业务服务
  src/storage/             # SQLite
```

## 文档

- [开发进度.md](./开发进度.md) — 以代码为准的进度真相源
- [.specstory/history/docs/20260905_Fasty开发设计规范.md](./.specstory/history/docs/20260905_Fasty开发设计规范.md)
- [.specstory/history/docs/20260905_Fasty插件开发指南.md](./.specstory/history/docs/20260905_Fasty插件开发指南.md)

## 当前工程重点

高性能 + 高稳定性优先于新功能：

1. Rust 侧敏感命令权限 enforce
2. 消除同步阻塞 IPC（`spawn_blocking`）
3. SQLite WAL + 缩短持锁
4. 剪贴板启停 / 体积上限 / 事件
5. 截图路径竞态收敛
6. 测试基线补齐

**明确暂缓：** 新插件、远程市场、WASM 沙箱、Keychain。
