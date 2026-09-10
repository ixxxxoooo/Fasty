// @author ixxxxoooo
// 判断文本是否像可解析的 JSON（用于 Launcher 透传内容）

/**
 * 粗检搜索框文本是否为 JSON 对象/数组
 * （不做完整 parse，避免大文本卡顿；真正解析由插件完成）
 */
export function looksLikeJsonPayload(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2)
    return false;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if (!((first === '{' && last === '}') || (first === '[' && last === ']')))
    return false;
  // 避免把普通 `[xxx]` 关键词误判：至少含冒号或逗号其一
  return trimmed.includes(':') || trimmed.includes(',');
}
