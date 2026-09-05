// @author ygw
// 文件类型与扩展名图标映射 — 根据文件扩展名识别对应的 Lucide 图标与颜色

import type { Component } from 'vue';
import {
  File,
  Folder,
  FileCode,
  FileText,
  FileImage,
  FileAudio,
  FileVideo,
  FileArchive,
  FileSpreadsheet,
  FileJson,
  FileTerminal,
  FileDigit,
  Database,
} from 'lucide-vue-next';

export type FileCategory =
  | 'folder'
  | 'code'
  | 'json'
  | 'database'
  | 'terminal'
  | 'text'
  | 'image'
  | 'audio'
  | 'video'
  | 'archive'
  | 'spreadsheet'
  | 'binary'
  | 'default';

export interface FileIconInfo {
  icon: Component;
  category: FileCategory;
  colorClass: string;
}

/** 扩展名到分类映射表 */
const EXTENSION_MAP: Record<string, { icon: Component; category: FileCategory; colorClass: string }> = {
  // ── 代码文件 ──
  js: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  jsx: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  mjs: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cjs: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  ts: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  tsx: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  mts: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cts: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  vue: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  svelte: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  py: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  pyw: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  rs: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  go: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  java: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  c: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cpp: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cc: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cxx: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  h: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  hpp: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  cs: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  swift: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  kt: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  kts: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  php: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  rb: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  lua: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  pl: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  r: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  dart: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  scala: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  html: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  htm: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  xhtml: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  css: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  scss: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  sass: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  less: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  styl: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  xml: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  yaml: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  yml: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },
  toml: { icon: FileCode, category: 'code', colorClass: 'file-icon-code' },

  // ── JSON ──
  json: { icon: FileJson, category: 'json', colorClass: 'file-icon-json' },
  json5: { icon: FileJson, category: 'json', colorClass: 'file-icon-json' },
  jsonc: { icon: FileJson, category: 'json', colorClass: 'file-icon-json' },

  // ── 数据库 ──
  sql: { icon: Database, category: 'database', colorClass: 'file-icon-database' },
  sqlite: { icon: Database, category: 'database', colorClass: 'file-icon-database' },
  sqlite3: { icon: Database, category: 'database', colorClass: 'file-icon-database' },
  db: { icon: Database, category: 'database', colorClass: 'file-icon-database' },

  // ── 终端/脚本 ──
  sh: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  bash: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  zsh: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  fish: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  bat: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  cmd: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },
  ps1: { icon: FileTerminal, category: 'terminal', colorClass: 'file-icon-terminal' },

  // ── 文档与文本 ──
  md: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  markdown: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  mdown: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  mkd: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  txt: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  rtf: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  log: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  pdf: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  doc: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  docx: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  pages: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  odt: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },
  tex: { icon: FileText, category: 'text', colorClass: 'file-icon-text' },

  // ── 表格与数据 ──
  xls: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },
  xlsx: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },
  csv: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },
  tsv: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },
  numbers: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },
  ods: { icon: FileSpreadsheet, category: 'spreadsheet', colorClass: 'file-icon-spreadsheet' },

  // ── 图片 ──
  png: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  jpg: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  jpeg: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  gif: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  webp: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  svg: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  ico: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  bmp: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  tiff: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  tif: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  heic: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  heif: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  avif: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  psd: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },
  ai: { icon: FileImage, category: 'image', colorClass: 'file-icon-image' },

  // ── 音频 ──
  mp3: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  wav: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  flac: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  aac: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  ogg: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  m4a: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  wma: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  mid: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },
  midi: { icon: FileAudio, category: 'audio', colorClass: 'file-icon-audio' },

  // ── 视频 ──
  mp4: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  mkv: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  avi: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  mov: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  wmv: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  flv: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  webm: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },
  m4v: { icon: FileVideo, category: 'video', colorClass: 'file-icon-video' },

  // ── 压缩包/镜像 ──
  zip: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  rar: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  '7z': { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  tar: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  gz: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  bz2: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  xz: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  tgz: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  dmg: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  iso: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },
  pkg: { icon: FileArchive, category: 'archive', colorClass: 'file-icon-archive' },

  // ── 二进制/程序 ──
  exe: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
  bin: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
  dll: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
  dylib: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
  so: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
  wasm: { icon: FileDigit, category: 'binary', colorClass: 'file-icon-binary' },
};

/**
 * 从文件名或路径中提取扩展名
 * @param filenameOrPath 文件名或完整路径
 * @returns 小写扩展名（不带点），若无扩展名返回空字符串
 */
export function getFileExtension(filenameOrPath: string): string {
  if (!filenameOrPath) return '';
  const trimmed = filenameOrPath.trim();
  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const basename = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;
  const lastDot = basename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === basename.length - 1) return '';
  return basename.slice(lastDot + 1).toLowerCase();
}

/**
 * 根据文件名和文件类型获取图标组件及分类信息
 * @param filenameOrPath 文件名或完整路径
 * @param fileType 'folder' 或 'file'
 */
export function getFileIconInfo(filenameOrPath: string, fileType?: string): FileIconInfo {
  if (fileType === 'folder') {
    return { icon: Folder, category: 'folder', colorClass: 'file-icon-folder' };
  }

  const ext = getFileExtension(filenameOrPath);
  if (ext && EXTENSION_MAP[ext]) {
    return EXTENSION_MAP[ext];
  }

  return { icon: File, category: 'default', colorClass: 'file-icon-default' };
}

/**
 * 便捷方法：获取文件图标组件
 */
export function getFileIcon(filenameOrPath: string, fileType?: string): Component {
  return getFileIconInfo(filenameOrPath, fileType).icon;
}
