/**
 * 快捷键绑定：关键字命中命令解析
 * @author ixxxxoooo
 */

/** 可搜索/可绑定的命令条目 */
export interface SearchableCommand {
  pluginId: string;
  commandName: string;
  title: string;
  pluginName: string;
  keywords: string[];
}

/**
 * 按关键字过滤候选命令（标题 / 插件名 / cmds 模糊包含）
 * @param keyword 用户输入
 * @param commands 全部可绑定命令
 */
export function filterCommandsByKeyword(
  keyword: string,
  commands: SearchableCommand[],
): SearchableCommand[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return [];
  return commands.filter(
    (cmd) =>
      cmd.title.toLowerCase().includes(q) ||
      cmd.pluginName.toLowerCase().includes(q) ||
      cmd.keywords.some((k) => k.toLowerCase().includes(q)),
  );
}

/**
 * 解析「可直接生效」的最佳命令命中
 *
 * 规则：
 * 1. 仅 1 个模糊命中 → 直接采用
 * 2. 多个模糊命中时，若标题或任一关键字与输入完全相等且唯一 → 采用
 * 3. 多个精确命中时，优先唯一的 cmds 关键字精确匹配
 * 4. 其余情况视为歧义，返回 null（由 UI 下拉选择）
 *
 * @param keyword 用户输入
 * @param commands 全部可绑定命令
 */
export function resolveBestCommandMatch(
  keyword: string,
  commands: SearchableCommand[],
): SearchableCommand | null {
  const q = keyword.trim().toLowerCase();
  if (!q) return null;

  const matches = filterCommandsByKeyword(keyword, commands);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];

  // 精确命中标题或关键字时优先生效（即使还有其它模糊项）
  const exact = matches.filter(
    (cmd) =>
      cmd.title.toLowerCase() === q ||
      cmd.keywords.some((k) => k.toLowerCase() === q),
  );
  if (exact.length === 1) return exact[0];

  // 多个精确命中：优先 cmds 关键字精确匹配唯一者
  const exactKeyword = exact.filter((cmd) =>
    cmd.keywords.some((k) => k.toLowerCase() === q),
  );
  if (exactKeyword.length === 1) return exactKeyword[0];

  return null;
}
