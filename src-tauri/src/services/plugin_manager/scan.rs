// @author ygw
//! 插件目录扫描与 manifest 读取

use super::PluginManager;
use crate::models::PluginManifest;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

impl PluginManager {
    /// 获取内置插件目录
    ///
    /// # 返回值
    /// - 若当前可执行文件位于 `.app/Contents/MacOS/`，优先使用 bundle 内 `Resources/plugins`
    /// - 兼容旧包路径 `Resources/_up_/plugins`（由 `../plugins` 资源映射产生）
    /// - 开发环境回退到项目根目录 `plugins/`
    pub(crate) fn builtin_plugins_dir() -> PathBuf {
        if let Some(bundle_dir) = Self::bundle_plugins_dir() {
            return bundle_dir;
        }

        // 开发环境：CARGO_MANIFEST_DIR 指向 src-tauri/，上一层就是项目根目录
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("plugins")
    }

    /// 解析 macOS `.app` bundle 内的内置插件目录
    ///
    /// # 返回值
    /// 找到则返回插件目录；非 app bundle 运行时返回 None
    fn bundle_plugins_dir() -> Option<PathBuf> {
        let exe = std::env::current_exe().ok()?;
        let macos_dir = exe.parent()?;
        if macos_dir.file_name()?.to_str()? != "MacOS" {
            return None;
        }
        let contents_dir = macos_dir.parent()?;
        if contents_dir.file_name()?.to_str()? != "Contents" {
            return None;
        }
        let resources = contents_dir.join("Resources");

        // 正确打包路径：Contents/Resources/plugins
        let plugins = resources.join("plugins");
        if plugins.exists() {
            return Some(plugins);
        }
        // 兼容旧 DMG：tauri 将 ../plugins 打成 Contents/Resources/_up_/plugins
        let legacy = resources.join("_up_").join("plugins");
        if legacy.exists() {
            return Some(legacy);
        }
        // 仍返回期望路径，便于日志诊断「扫到 0 个插件」
        Some(plugins)
    }

    /// 获取第三方插件目录（用户数据目录）
    ///
    /// # 返回值
    /// `~/.fasty/plugins` 路径
    pub fn user_plugins_dir() -> PathBuf {
        let home = std::env::var("HOME").unwrap_or_default();
        PathBuf::from(home).join(".fasty/plugins")
    }

    /// 扫描所有插件目录，读取 plugin.json
    ///
    /// # 返回值
    /// 所有已发现插件的 manifest 列表
    pub fn scan_all_plugins() -> Vec<PluginManifest> {
        let mut manifests = Vec::new();
        let mut seen_ids = HashMap::new();

        let builtin_dir = Self::builtin_plugins_dir();
        log::info!("扫描内置插件目录: {}", builtin_dir.display());
        if builtin_dir.exists() {
            for manifest in Self::scan_directory(&builtin_dir) {
                seen_ids.insert(manifest.id.clone(), manifests.len());
                manifests.push(manifest);
            }
        }

        let user_dir = Self::user_plugins_dir();
        log::info!("扫描用户插件目录: {}", user_dir.display());
        if user_dir.exists() {
            for manifest in Self::scan_directory(&user_dir) {
                if let Some(&idx) = seen_ids.get(&manifest.id) {
                    manifests[idx] = manifest;
                } else {
                    seen_ids.insert(manifest.id.clone(), manifests.len());
                    manifests.push(manifest);
                }
            }
        }

        log::info!("共扫描到 {} 个插件", manifests.len());
        manifests
    }

    /// 扫描单个目录下的所有插件
    ///
    /// # 参数
    /// - `dir`: 插件根目录
    ///
    /// # 返回值
    /// 该目录下所有有效插件 manifest
    fn scan_directory(dir: &Path) -> Vec<PluginManifest> {
        let mut manifests = Vec::new();

        if let Ok(entries) = std::fs::read_dir(dir) {
            // read_dir 的返回顺序取决于文件系统，必须排序：
            // 插件注册顺序会决定 match_content 的命中结果（同一段内容可能被多个插件匹配），
            // 不排序会让「同一条内容匹配到哪个插件」在不同机器 / 不同次启动之间跳变。
            let mut paths: Vec<_> = entries.flatten().map(|entry| entry.path()).collect();
            paths.sort();
            for path in paths {
                if path.is_dir() {
                    let plugin_json = path.join("plugin.json");
                    if plugin_json.exists() {
                        match Self::read_manifest(&plugin_json) {
                            Ok(manifest) => {
                                log::info!("加载插件: {} v{}", manifest.name, manifest.version);
                                manifests.push(manifest);
                            }
                            Err(e) => {
                                log::error!(
                                    "加载插件 plugin.json 失败 {}: {e}",
                                    plugin_json.display()
                                );
                            }
                        }
                    }
                }
            }
        }

        manifests
    }

    /// 读取单个 plugin.json
    ///
    /// # 参数
    /// - `path`: plugin.json 文件路径
    ///
    /// # 返回值
    /// 解析后的插件 manifest（icon 自动从 features[0].icon 填充）
    pub fn read_manifest(path: &Path) -> Result<PluginManifest, String> {
        let content = std::fs::read_to_string(path).map_err(|e| format!("读取文件失败: {e}"))?;
        let mut manifest: PluginManifest = serde_json::from_str(&content)
            .map_err(|e| format!("解析 JSON 失败: {e}"))?;

        // icon 为空时自动从 features[0].icon 填充
        if manifest.icon.is_empty() {
            if let Some(first) = manifest.features.first() {
                if !first.icon.is_empty() {
                    manifest.icon = first.icon.clone();
                }
            }
        }

        Ok(manifest)
    }

    /// 判断插件是否为内置类型（main 以 .vue 结尾）
    ///
    /// # 参数
    /// - `manifest`: 插件 manifest
    ///
    /// # 返回值
    /// true 表示内置插件
    pub fn is_builtin(manifest: &PluginManifest) -> bool {
        manifest.main.ends_with(".vue")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::PluginManifest;
    use std::path::PathBuf;

    #[test]
    fn test_scan_all_plugins_from_plugin_json() {
        let plugins = PluginManager::scan_all_plugins();
        assert!(plugins.len() >= 4);
        assert!(plugins.iter().any(|p| p.id == "json-formatter"));
        assert!(plugins.iter().any(|p| p.id == "base64-codec"));
    }

    #[test]
    fn test_read_plugin_json_formatter() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("plugins/json-formatter/plugin.json");
        let manifest = PluginManager::read_manifest(&path).expect("读取 plugin.json 失败");
        assert_eq!(manifest.id, "json-formatter");
        assert_eq!(manifest.main, "JsonFormatter.vue");
        assert!(PluginManager::is_builtin(&manifest));
    }

    #[test]
    fn test_is_builtin() {
        let vue_manifest = PluginManifest {
            id: "test".into(),
            name: "Test".into(),
            main: "Test.vue".into(),
            logo: None,
            version: "1.0.0".into(),
            author: "ygw".into(),
            description: "test".into(),
            icon: String::new(),
            category: None,
            permissions: vec![],
            plugin_setting: None,
            background: None,
            features: vec![],
        };
        assert!(PluginManager::is_builtin(&vue_manifest));

        let html_manifest = PluginManifest {
            main: "index.html".into(),
            ..vue_manifest.clone()
        };
        assert!(!PluginManager::is_builtin(&html_manifest));
    }
}
