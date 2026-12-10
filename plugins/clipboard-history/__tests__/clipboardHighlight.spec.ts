// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { detectCodeLanguage, parseQueryTerms, splitByQuery } from '../clipboardHighlight';

describe('detectCodeLanguage', () => {
  it('识别 JSON', () => {
    expect(detectCodeLanguage('{"a": 1, "b": [1,2]}')).toBe('json');
    expect(detectCodeLanguage('[1, 2, 3]')).toBe('json');
  });
  it('识别 SQL / HTML / CSS / Python / Rust / JavaScript', () => {
    expect(detectCodeLanguage('SELECT id, name FROM users WHERE id = 1')).toBe('sql');
    expect(detectCodeLanguage('<div class="a"><span>hi</span></div>')).toBe('html');
    expect(detectCodeLanguage('.card {\n  color: red;\n}')).toBe('css');
    expect(detectCodeLanguage('def hello(name):\n    return name')).toBe('python');
    expect(detectCodeLanguage('fn main() {\n    let mut a = 1;\n}')).toBe('rust');
    expect(detectCodeLanguage('const a = (x) => x + 1;\nconsole.log(a(1));')).toBe('javascript');
  });
  it('普通文本、短文本、坏 JSON 不判为代码', () => {
    expect(detectCodeLanguage('今天下午三点开会，记得带电脑')).toBeNull();
    expect(detectCodeLanguage('hello world, this is a note')).toBeNull();
    expect(detectCodeLanguage('{oops')).toBeNull();
    expect(detectCodeLanguage('a=1')).toBeNull();
    expect(detectCodeLanguage('https://example.com/path?q=1')).toBeNull();
  });
  it('超长文本不做识别', () => {
    expect(detectCodeLanguage(`[${'1,'.repeat(40000)}1]`)).toBeNull();
  });
});

describe('splitByQuery', () => {
  it('无搜索词时返回整段', () => {
    expect(splitByQuery('hello', '')).toEqual([{ text: 'hello', hit: false, start: 0 }]);
  });
  it('不区分大小写并保留原文大小写，多关键字取并集', () => {
    const segs = splitByQuery('Hello fasty World', 'hello world');
    expect(segs.filter(s => s.hit).map(s => s.text)).toEqual(['Hello', 'World']);
    expect(segs.map(s => s.text).join('')).toBe('Hello fasty World');
  });
  it('特殊正则字符按字面量匹配', () => {
    const segs = splitByQuery('a.b*c (x)', '.b*');
    expect(segs.filter(s => s.hit).map(s => s.text)).toEqual(['.b*']);
  });
  it('关键字长短重叠时长词优先', () => {
    const segs = splitByQuery('foobar', 'foo foobar');
    expect(segs.filter(s => s.hit).map(s => s.text)).toEqual(['foobar']);
  });
  it('parseQueryTerms 去重并忽略空白', () => {
    expect(parseQueryTerms('  a  b a ')).toEqual(['a', 'b']);
  });
});
