// @author ixxxxoooo
/**
 * Mermaid 工具函数 — 检测、清洗、导出
 */

import DOMPurify from 'dompurify';

/**
 * 净化 Mermaid 渲染出的 SVG，避免通过 v-html 注入脚本 / 事件属性
 *
 * 保留 mermaid 依赖的 foreignObject（HTML 标签）与内联 style，剔除 script、事件处理器与 javascript: 链接。
 */
export function sanitizeMermaidSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    ADD_TAGS: ['foreignObject'],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
  }) as string;
}

/** 常见 Mermaid 图类型起始关键字 */
const MERMAID_KEYWORDS = [
  'flowchart',
  'graph',
  'sequenceDiagram',
  'classDiagram',
  'stateDiagram',
  'stateDiagram-v2',
  'erDiagram',
  'journey',
  'gantt',
  'pie',
  'quadrantChart',
  'requirementDiagram',
  'gitGraph',
  'C4Context',
  'C4Container',
  'C4Component',
  'C4Dynamic',
  'C4Deployment',
  'mindmap',
  'timeline',
  'sankey-beta',
  'sankey',
  'block-beta',
  'block',
  'radar-beta',
  'radar',
  'xychart-beta',
  'packet-beta',
  'kanban',
  'architecture-beta',
];

const KEYWORD_RE = new RegExp(
  `^\\s*(?:${MERMAID_KEYWORDS.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'm',
);

/**
 * 判断文本是否像 Mermaid 源码
 * @param text 候选文本
 */
export function looksLikeMermaid(text: string): boolean {
  const raw = (text || '').trim();
  if (!raw || raw.length < 6)
    return false;
  if (/```\s*mermaid/i.test(raw))
    return true;
  return KEYWORD_RE.test(raw);
}

/**
 * 从剪贴板/粘贴内容中提取纯 Mermaid 代码（去掉 markdown fence）
 * @param text 原始文本
 */
export function extractMermaidCode(text: string): string {
  const raw = (text || '').trim();
  const marker = raw.match(/```\s*mermaid\b/i);
  if (marker && marker.index !== undefined) {
    const afterMarker = raw.slice(marker.index + marker[0].length).replace(/^\s*\n/, '');
    const end = afterMarker.indexOf('```');
    if (end >= 0)
      return afterMarker.slice(0, end).trim();
    return afterMarker.trim();
  }
  // 去掉普通 fence
  if (raw.startsWith('```')) {
    const firstNl = raw.indexOf('\n');
    const body = firstNl >= 0 ? raw.slice(firstNl + 1) : raw.slice(3);
    const end = body.lastIndexOf('```');
    return (end >= 0 ? body.slice(0, end) : body).trim();
  }
  return raw;
}

/**
 * 将 SVG 字符串转为 PNG Blob（浏览器 Canvas）
 * @param svg SVG 源码
 * @param scale 缩放倍率
 */
export async function svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await loadImage(url);
    const width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx)
      throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    return blob;
  }
  finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Blob → Base64（不含 data URL 前缀）
 * @param blob 二进制
 */
export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * 加载图片
 * @param src 图片 URL
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * 构建 AI 系统提示
 * @param mode 模式
 */
export function buildAiSystemPrompt(mode: 'generate' | 'optimize' | 'fix'): string {
  const base
    = 'You are a Mermaid diagram expert. Reply with ONLY valid Mermaid source code. '
      + 'No markdown fences, no explanations. Use Mermaid v11 compatible syntax.';
  if (mode === 'generate') {
    return `${base} Generate a clear, well-structured diagram from the user request.`;
  }
  if (mode === 'optimize') {
    return `${base} Improve readability, naming, and layout of the given Mermaid code. Keep the same diagram type.`;
  }
  return `${base} Fix syntax/errors in the Mermaid code. Keep the original intent.`;
}

/**
 * 从 AI 回复中提取 Mermaid 代码
 * @param reply AI 原始回复
 */
export function sanitizeAiMermaidReply(reply: string): string {
  return extractMermaidCode(reply);
}
