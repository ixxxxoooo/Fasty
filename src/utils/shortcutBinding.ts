/**
 * 快捷键绑定：关键字命中命令解析（支持模糊匹配）
 * @author ixxxxoooo
 */

/** 可搜索/可绑定的命令条目 */
export interface SearchableCommand {
  pluginId: string
  commandName: string
  title: string
  pluginName: string
  keywords: string[]
}

/**
 * 计算查询词与文本的模糊匹配分（越高越相关，0 表示不匹配）
 *
 * 规则优先级：
 * - 完全相等 → 100
 * - 前缀匹配 → 90+
 * - 子串包含 → 80+
 * - 有序子序列（字符按序出现）→ 60+
 * - 首字相同且 ≥50% 字符命中（如「剪切」≈「剪贴板」）→ 20~40
 *
 * @param query 用户输入（已 trim/lower）
 * @param text 待匹配文本
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const t = text.trim().toLowerCase();
  if (!q || !t)
    return 0;

  if (t === q)
    return 100;
  if (t.startsWith(q))
    return 90 + Math.min(9, q.length);
  if (t.includes(q))
    return 80 + Math.min(9, q.length);

  // 有序子序列：query 中每个字符按顺序出现在 text 中
  let qi = 0;
  for (const ch of t) {
    if (ch === q[qi])
      qi += 1;
    if (qi >= q.length)
      return 60 + Math.min(9, q.length);
  }

  // 首字相同 + 字符覆盖率（容忍「剪切」↔「剪贴板」这类近义/笔误）
  if (q[0] === t[0]) {
    const unique = [...new Set(q.split(''))];
    let hit = 0;
    for (const ch of unique) {
      if (t.includes(ch))
        hit += 1;
    }
    const ratio = hit / unique.length;
    if (ratio >= 0.5) {
      return Math.round(20 + 20 * ratio);
    }
  }

  return 0;
}

/**
 * 取命令在所有字段上的最高模糊分（关键字精确命中优先于插件名）
 * @param query 用户输入
 * @param cmd 命令条目
 */
export function commandMatchScore(query: string, cmd: SearchableCommand): number {
  const q = query.trim().toLowerCase();
  if (!q)
    return 0;

  // 关键字权重最高：精确命中应压过「插件名碰巧等于查询词」（如 JSON）
  let best = 0;
  for (const k of cmd.keywords) {
    const s = fuzzyScore(q, k);
    if (s > 0)
      best = Math.max(best, s);
  }
  // 标题略降权，避免与关键字同分时乱序
  const titleScore = fuzzyScore(q, cmd.title);
  if (titleScore > 0)
    best = Math.max(best, titleScore * 0.95);
  // 插件名再降权（仅作辅助召回）
  const pluginScore = fuzzyScore(q, cmd.pluginName);
  if (pluginScore > 0)
    best = Math.max(best, pluginScore * 0.55);

  return best;
}

/**
 * 按关键字过滤候选命令（模糊匹配，按相关度降序）
 * @param keyword 用户输入
 * @param commands 全部可绑定命令
 */
export function filterCommandsByKeyword(keyword: string, commands: SearchableCommand[]): SearchableCommand[] {
  const q = keyword.trim();
  if (!q)
    return [];

  return commands
    .map(cmd => ({ cmd, score: commandMatchScore(q, cmd) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.cmd.title.localeCompare(b.cmd.title))
    .map(x => x.cmd);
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
export function resolveBestCommandMatch(keyword: string, commands: SearchableCommand[]): SearchableCommand | null {
  const q = keyword.trim().toLowerCase();
  if (!q)
    return null;

  const matches = filterCommandsByKeyword(keyword, commands);
  if (matches.length === 0)
    return null;
  if (matches.length === 1)
    return matches[0];

  // 精确命中标题或关键字时优先生效（即使还有其它模糊项）
  const exact = matches.filter(
    cmd => cmd.title.toLowerCase() === q || cmd.keywords.some(k => k.toLowerCase() === q),
  );
  if (exact.length === 1)
    return exact[0];

  // 多个精确命中：优先 cmds 关键字精确匹配唯一者
  const exactKeyword = exact.filter(cmd => cmd.keywords.some(k => k.toLowerCase() === q));
  if (exactKeyword.length === 1)
    return exactKeyword[0];

  return null;
}
