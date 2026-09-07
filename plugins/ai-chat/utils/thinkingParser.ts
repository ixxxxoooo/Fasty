// @author ixxxxoooo
/**
 * 智能提取文本中的 <think> 思考内容
 */
export function separateThinkingAndContent(rawText: string): { content: string, reasoning: string } {
  const thinkStartTag = '<think>';
  const thinkEndTag = '</think>';

  const startIndex = rawText.indexOf(thinkStartTag);
  if (startIndex === -1) {
    return { content: rawText, reasoning: '' };
  }

  const endIndex = rawText.indexOf(thinkEndTag, startIndex);
  if (endIndex === -1) {
    const reasoning = rawText.slice(startIndex + thinkStartTag.length).trim();
    const content = rawText.slice(0, startIndex).trim();
    return { content, reasoning };
  }

  const reasoning = rawText.slice(startIndex + thinkStartTag.length, endIndex).trim();
  const content = (rawText.slice(0, startIndex) + rawText.slice(endIndex + thinkEndTag.length)).trim();
  return { content, reasoning };
}
