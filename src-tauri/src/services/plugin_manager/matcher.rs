// @author ygw
//! 插件内容匹配 — 文本、文件、图片、窗口等匹配逻辑

use super::PluginManager;
use crate::models::{CmdMatcher, ContentMatchResult, FeatureCmd};
use regex::Regex;

impl PluginManager {
    /// 根据文本内容匹配插件（从 features[].cmds 中提取匹配指令）
    ///
    /// # 参数
    /// - `text`: 待匹配的文本内容
    ///
    /// # 返回值
    /// 第一个匹配的 plugin_id，无匹配则 None
    pub fn match_content(&self, text: &str) -> Option<String> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return None;
        }

        // 第一轮：匹配精确类型（regex / img / files），优先级高
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type != "over" && Self::matches_content(trimmed, matcher) {
                            return Some(plugin.manifest.id.clone());
                        }
                    }
                }
            }
        }

        // 第二轮：匹配泛文本类型（over），优先级低
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "over" && Self::matches_content(trimmed, matcher) {
                            return Some(plugin.manifest.id.clone());
                        }
                    }
                }
            }
        }

        None
    }

    /// 判断文本是否匹配指定规则 — 委托给统一 content_matcher 模块
    fn matches_content(text: &str, matcher: &CmdMatcher) -> bool {
        crate::services::content_matcher::matches_content(text, matcher)
    }

    /// 匹配所有符合条件的内容匹配结果（返回全部匹配，用于超级面板/文件拖入等）
    ///
    /// # 参数
    /// - `text`: 待匹配的文本内容
    ///
    /// # 返回值
    /// 所有匹配结果列表（精确类型优先，over 类型在后）
    pub fn match_content_all(&self, text: &str) -> Vec<ContentMatchResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Vec::new();
        }

        let mut results = Vec::new();

        // 第一轮：匹配精确类型（regex / img / files），优先级高
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type != "over" && Self::matches_content(trimmed, matcher) {
                            results.push(Self::build_match_result(plugin, feature, matcher));
                        }
                    }
                }
            }
        }

        // 第二轮：匹配泛文本类型（over），优先级低
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "over" && Self::matches_content(trimmed, matcher) {
                            results.push(Self::build_match_result(plugin, feature, matcher));
                        }
                    }
                }
            }
        }

        results
    }

    /// 匹配文件列表（files 类型专用）
    ///
    /// # 参数
    /// - `paths`: 文件路径列表
    ///
    /// # 返回值
    /// 所有匹配的插件功能
    pub fn match_files(&self, paths: &[String]) -> Vec<ContentMatchResult> {
        if paths.is_empty() {
            return Vec::new();
        }

        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "files" && Self::matches_file_list(paths, matcher) {
                            results.push(Self::build_match_result(plugin, feature, matcher));
                        }
                    }
                }
            }
        }

        results
    }

    /// 判断文件列表是否匹配 files 类型规则
    fn matches_file_list(paths: &[String], matcher: &CmdMatcher) -> bool {
        if matcher.match_type != "files" {
            return false;
        }

        // 检查文件数量限制
        if let Some(max) = matcher.max_length {
            if paths.len() > max {
                return false;
            }
        }
        if let Some(min) = matcher.min_length {
            if paths.len() < min {
                return false;
            }
        }

        // 每个文件都需要满足类型和扩展名要求
        for path_str in paths {
            let path = std::path::Path::new(path_str);
            if !path.exists() {
                return false;
            }

            // 检查文件类型
            if let Some(ref ft) = matcher.file_type {
                match ft.as_str() {
                    "file" => {
                        if !path.is_file() {
                            return false;
                        }
                    }
                    "directory" => {
                        if !path.is_dir() {
                            return false;
                        }
                    }
                    _ => {}
                }
            }

            // 检查扩展名
            if let Some(ref exts) = matcher.extensions {
                if let Some(ext) = path.extension() {
                    let ext_str = ext.to_string_lossy().to_lowercase();
                    if !exts.iter().any(|e| e.to_lowercase() == ext_str) {
                        return false;
                    }
                } else {
                    return false;
                }
            }
        }

        true
    }

    /// 匹配图片（img 类型专用，用于剪贴板图片粘贴）
    ///
    /// # 返回值
    /// 所有声明了 img 类型匹配的插件功能
    pub fn match_image(&self) -> Vec<ContentMatchResult> {
        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "img" {
                            results.push(Self::build_match_result(plugin, feature, matcher));
                        }
                    }
                }
            }
        }

        results
    }

    /// 匹配当前活动窗口（window 类型专用）
    ///
    /// # 参数
    /// - `window_info`: 活动窗口信息
    ///
    /// # 返回值
    /// 所有匹配当前窗口的插件功能
    pub fn match_window(
        &self,
        window_info: &crate::models::ActiveWindowInfo,
    ) -> Vec<ContentMatchResult> {
        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "window" {
                            if let Some(wm) = matcher.match_pattern.as_window_match() {
                                if Self::matches_window(window_info, wm) {
                                    results.push(Self::build_match_result(
                                        plugin,
                                        feature,
                                        matcher,
                                    ));
                                }
                            }
                        }
                    }
                }
            }
        }

        results
    }

    /// 判断活动窗口是否匹配 WindowMatch 规则
    fn matches_window(
        info: &crate::models::ActiveWindowInfo,
        wm: &crate::models::WindowMatch,
    ) -> bool {
        // 匹配应用名/文件名
        if !wm.app.is_empty() {
            let app_matched = wm.app.iter().any(|app| {
                let app_lower = app.to_lowercase();
                info.app_name.to_lowercase().contains(&app_lower)
                    || info.app_file.to_lowercase().contains(&app_lower)
                    || info
                        .bundle_id
                        .as_ref()
                        .map(|b| b.to_lowercase().contains(&app_lower))
                        .unwrap_or(false)
            });
            if !app_matched {
                return false;
            }
        }

        // 匹配窗口标题（支持正则）
        if let Some(ref title_pattern) = wm.title {
            if title_pattern.starts_with('/') {
                // 正则模式："/^GitHub.*/"
                let trimmed = title_pattern.trim_matches('/');
                // 去掉尾部的 flags（如 i）
                let (pattern, _flags) = if let Some(pos) = trimmed.rfind('/') {
                    (&trimmed[..pos], &trimmed[pos + 1..])
                } else {
                    (trimmed, "")
                };
                if let Ok(re) = Regex::new(pattern) {
                    if !re.is_match(&info.window_title) {
                        return false;
                    }
                } else {
                    return false;
                }
            } else {
                // 纯文本包含匹配
                if !info
                    .window_title
                    .to_lowercase()
                    .contains(&title_pattern.to_lowercase())
                {
                    return false;
                }
            }
        }

        true
    }

    /// 构建内容匹配结果
    fn build_match_result(
        plugin: &crate::models::PluginInfo,
        feature: &crate::models::Feature,
        matcher: &CmdMatcher,
    ) -> ContentMatchResult {
        ContentMatchResult {
            plugin_id: plugin.manifest.id.clone(),
            feature_code: feature.code.clone(),
            match_type: matcher.match_type.clone(),
            label: if matcher.label.is_empty() {
                feature.explain.clone()
            } else {
                matcher.label.clone()
            },
            plugin_name: plugin.manifest.name.clone(),
            plugin_icon: if feature.icon.is_empty() {
                plugin.manifest.icon.clone()
            } else {
                feature.icon.clone()
            },
        }
    }
}
