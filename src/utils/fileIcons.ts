// @author ixxxxoooo
// 文件类型与扩展名专属图标映射 — 基于 VSCode 官方图标集（@iconify-icons/vscode-icons）
// 性能优化：按需静态引入具体图标，借助 Tree-shaking 最小化打包体积，O(1) 毫秒级查表

// @ts-expect-error — @iconify/types 是 @iconify-icons/* 的嵌套依赖，类型解析可能需要路径映射
import type { IconifyIcon } from '@iconify/types';

import defaultFileIcon from '@iconify-icons/vscode-icons/default-file';
import defaultFolderIcon from '@iconify-icons/vscode-icons/default-folder';
import audioIcon from '@iconify-icons/vscode-icons/file-type-audio';
import binaryIcon from '@iconify-icons/vscode-icons/file-type-binary';
import cIcon from '@iconify-icons/vscode-icons/file-type-c';
import cppIcon from '@iconify-icons/vscode-icons/file-type-cpp';
import csharpIcon from '@iconify-icons/vscode-icons/file-type-csharp';
import cssIcon from '@iconify-icons/vscode-icons/file-type-css';
import dartIcon from '@iconify-icons/vscode-icons/file-type-dartlang';
// ── 工具与系统 ──
import dockerIcon from '@iconify-icons/vscode-icons/file-type-docker';
import excelIcon from '@iconify-icons/vscode-icons/file-type-excel';
import gitIcon from '@iconify-icons/vscode-icons/file-type-git';
import goIcon from '@iconify-icons/vscode-icons/file-type-go';
// ── 网页与样式 ──
import htmlIcon from '@iconify-icons/vscode-icons/file-type-html';
// ── 多媒体与压缩包 ──
import imageIcon from '@iconify-icons/vscode-icons/file-type-image';
import javaIcon from '@iconify-icons/vscode-icons/file-type-java';
import jsIcon from '@iconify-icons/vscode-icons/file-type-js-official';

// ── 数据与配置 ──
import jsonIcon from '@iconify-icons/vscode-icons/file-type-json-official';
import kotlinIcon from '@iconify-icons/vscode-icons/file-type-kotlin';
import lessIcon from '@iconify-icons/vscode-icons/file-type-less';
// ── 文本与文档 ──
import markdownIcon from '@iconify-icons/vscode-icons/file-type-markdown';

import pdfIcon from '@iconify-icons/vscode-icons/file-type-pdf2';
// ── 语言与代码图标 ──
import phpIcon from '@iconify-icons/vscode-icons/file-type-php';
import powerpointIcon from '@iconify-icons/vscode-icons/file-type-powerpoint';
import pythonIcon from '@iconify-icons/vscode-icons/file-type-python';
import reactIcon from '@iconify-icons/vscode-icons/file-type-reactjs';
import rubyIcon from '@iconify-icons/vscode-icons/file-type-ruby';

import rustIcon from '@iconify-icons/vscode-icons/file-type-rust';
import sassIcon from '@iconify-icons/vscode-icons/file-type-sass';
import shellIcon from '@iconify-icons/vscode-icons/file-type-shell';
import sqlIcon from '@iconify-icons/vscode-icons/file-type-sql';
import sqliteIcon from '@iconify-icons/vscode-icons/file-type-sqlite';
import svgIcon from '@iconify-icons/vscode-icons/file-type-svg';

import swiftIcon from '@iconify-icons/vscode-icons/file-type-swift';
import textIcon from '@iconify-icons/vscode-icons/file-type-text';
import tomlIcon from '@iconify-icons/vscode-icons/file-type-toml';
import tsIcon from '@iconify-icons/vscode-icons/file-type-typescript-official';
import videoIcon from '@iconify-icons/vscode-icons/file-type-video';
import vueIcon from '@iconify-icons/vscode-icons/file-type-vue';

import wordIcon from '@iconify-icons/vscode-icons/file-type-word';
import xmlIcon from '@iconify-icons/vscode-icons/file-type-xml';
import yamlIcon from '@iconify-icons/vscode-icons/file-type-yaml-official';
import zipIcon from '@iconify-icons/vscode-icons/file-type-zip';

/** 扩展名到 VSCode 图标映射表 (O(1) 极速查询) */
const EXTENSION_MAP: Record<string, IconifyIcon> = {
  // PHP
  'php': phpIcon,
  'phtml': phpIcon,
  'php3': phpIcon,
  'php4': phpIcon,
  'php5': phpIcon,
  'phps': phpIcon,

  // JavaScript
  'js': jsIcon,
  'mjs': jsIcon,
  'cjs': jsIcon,

  // TypeScript
  'ts': tsIcon,
  'mts': tsIcon,
  'cts': tsIcon,

  // React / JSX
  'jsx': reactIcon,
  'tsx': reactIcon,

  // Vue
  'vue': vueIcon,

  // Python
  'py': pythonIcon,
  'pyw': pythonIcon,
  'pyc': pythonIcon,

  // Rust
  'rs': rustIcon,

  // Go
  'go': goIcon,

  // Java
  'java': javaIcon,
  'jar': javaIcon,
  'class': javaIcon,

  // C / C++
  'c': cIcon,
  'h': cIcon,
  'cpp': cppIcon,
  'cc': cppIcon,
  'cxx': cppIcon,
  'hpp': cppIcon,
  'hxx': cppIcon,

  // C#
  'cs': csharpIcon,
  'csx': csharpIcon,

  // Ruby
  'rb': rubyIcon,
  'erb': rubyIcon,

  // Swift & Kotlin & Dart
  'swift': swiftIcon,
  'kt': kotlinIcon,
  'kts': kotlinIcon,
  'dart': dartIcon,

  // Shell / 脚本
  'sh': shellIcon,
  'bash': shellIcon,
  'zsh': shellIcon,
  'fish': shellIcon,
  'bat': shellIcon,
  'cmd': shellIcon,
  'ps1': shellIcon,

  // 网页 & 样式
  'html': htmlIcon,
  'htm': htmlIcon,
  'xhtml': htmlIcon,
  'css': cssIcon,
  'scss': sassIcon,
  'sass': sassIcon,
  'less': lessIcon,

  // 数据 & 配置
  'json': jsonIcon,
  'json5': jsonIcon,
  'jsonc': jsonIcon,
  'yaml': yamlIcon,
  'yml': yamlIcon,
  'xml': xmlIcon,
  'xsd': xmlIcon,
  'xsl': xmlIcon,
  'toml': tomlIcon,
  'sql': sqlIcon,
  'sqlite': sqliteIcon,
  'sqlite3': sqliteIcon,
  'db': sqliteIcon,

  // 文档
  'md': markdownIcon,
  'markdown': markdownIcon,
  'mdown': markdownIcon,
  'txt': textIcon,
  'log': textIcon,
  'rtf': textIcon,
  'pdf': pdfIcon,
  'doc': wordIcon,
  'docx': wordIcon,
  'pages': wordIcon,
  'odt': wordIcon,
  'xls': excelIcon,
  'xlsx': excelIcon,
  'csv': excelIcon,
  'tsv': excelIcon,
  'numbers': excelIcon,
  'ppt': powerpointIcon,
  'pptx': powerpointIcon,
  'key': powerpointIcon,

  // 图片
  'png': imageIcon,
  'jpg': imageIcon,
  'jpeg': imageIcon,
  'gif': imageIcon,
  'webp': imageIcon,
  'ico': imageIcon,
  'bmp': imageIcon,
  'tiff': imageIcon,
  'tif': imageIcon,
  'heic': imageIcon,
  'psd': imageIcon,
  'ai': imageIcon,
  'svg': svgIcon,

  // 音频
  'mp3': audioIcon,
  'wav': audioIcon,
  'flac': audioIcon,
  'aac': audioIcon,
  'ogg': audioIcon,
  'm4a': audioIcon,
  'wma': audioIcon,

  // 视频
  'mp4': videoIcon,
  'mkv': videoIcon,
  'avi': videoIcon,
  'mov': videoIcon,
  'wmv': videoIcon,
  'flv': videoIcon,
  'webm': videoIcon,

  // 压缩包
  'zip': zipIcon,
  'rar': zipIcon,
  '7z': zipIcon,
  'tar': zipIcon,
  'gz': zipIcon,
  'bz2': zipIcon,
  'xz': zipIcon,
  'dmg': zipIcon,
  'iso': zipIcon,
  'pkg': zipIcon,

  // 二进制
  'exe': binaryIcon,
  'bin': binaryIcon,
  'dll': binaryIcon,
  'dylib': binaryIcon,
  'so': binaryIcon,
  'wasm': binaryIcon,
};

/** 特殊文件名映射（如 Dockerfile, .gitignore 等） */
const SPECIAL_FILE_MAP: Record<string, IconifyIcon> = {
  'dockerfile': dockerIcon,
  '.dockerignore': dockerIcon,
  '.gitignore': gitIcon,
  '.gitattributes': gitIcon,
  '.gitmodules': gitIcon,
};

/**
 * 从文件名或路径中提取扩展名
 * @param filenameOrPath 文件名或完整路径
 * @returns 小写扩展名（不带点），若无扩展名返回空字符串
 */
export function getFileExtension(filenameOrPath: string): string {
  if (!filenameOrPath)
    return '';
  const trimmed = filenameOrPath.trim();
  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const basename = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;
  const lastDot = basename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === basename.length - 1)
    return '';
  return basename.slice(lastDot + 1).toLowerCase();
}

/**
 * 获取文件 basename
 */
function getBasename(filenameOrPath: string): string {
  if (!filenameOrPath)
    return '';
  const trimmed = filenameOrPath.trim();
  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return (lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed).toLowerCase();
}

/**
 * 根据文件名和文件类型获取对应的 VSCode 专属图标对象
 * @param filenameOrPath 文件名或完整路径
 * @param fileType 'folder' 或 'file'
 * @returns IconifyIcon 图标对象
 */
export function getFileIcon(filenameOrPath: string, fileType?: string): IconifyIcon {
  if (fileType === 'folder') {
    return defaultFolderIcon;
  }

  // 检查特殊文件名（Dockerfile, .gitignore 等）
  const basename = getBasename(filenameOrPath);
  if (basename && SPECIAL_FILE_MAP[basename]) {
    return SPECIAL_FILE_MAP[basename];
  }

  const ext = getFileExtension(filenameOrPath);
  if (ext && EXTENSION_MAP[ext]) {
    return EXTENSION_MAP[ext];
  }

  return defaultFileIcon;
}

export { defaultFileIcon, defaultFolderIcon };
