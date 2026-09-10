// @author ixxxxoooo
// 颜色解析与对比度工具单元测试
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  extractColorTokens,
  getContrastLevel,
  hexToRgb,
  parseColors,
  parseColorToken,
  parseHexToken,
  parseHslToken,
  parseRgbToken,
  rgbToHex,
  rgbToHsl,
  sortByLuminance,
  toHslString,
  toRgbString,
} from '../colorUtils';

describe('colorUtils', () => {
  it('hexToRgb 解析 #38bdf8', () => {
    expect(hexToRgb('#38bdf8')).toEqual([56, 189, 248]);
  });

  it('rgbToHex 输出大写 #rrggbb', () => {
    expect(rgbToHex(56, 189, 248)).toBe('#38BDF8');
  });

  it('rgbToHsl 计算天蓝色 HSL', () => {
    expect(rgbToHsl(56, 189, 248)).toEqual([198, 93, 60]);
  });

  it('parseHexToken 解析长短 hex 与 alpha', () => {
    expect(parseHexToken('#38bdf8')).toMatchObject({ hex: '#38BDF8', alpha: 1 });
    expect(parseHexToken('#08f')?.hex).toBe('#0088FF');
    expect(parseHexToken('#38bdf880')?.alpha).toBeCloseTo(0.502);
    expect(parseHexToken('notacolor')).toBeNull();
  });

  it('parseRgbToken 解析 rgb/rgba', () => {
    expect(parseRgbToken('rgb(56, 189, 248)')?.hex).toBe('#38BDF8');
    expect(parseRgbToken('rgba(0, 0, 0, 0.5)')?.alpha).toBe(0.5);
    expect(parseRgbToken('rgb(999, 0, 0)')?.rgb).toEqual([255, 0, 0]);
  });

  it('parseHslToken 解析 hsl/hsla', () => {
    expect(parseHslToken('hsl(0, 100%, 50%)')?.hex).toBe('#FF0000');
    expect(parseHslToken('hsla(0, 100%, 50%, 0.25)')?.alpha).toBe(0.25);
  });

  it('parseColorToken 支持命名颜色与裸 hex', () => {
    expect(parseColorToken('red')).toMatchObject({ hex: '#FF0000', name: 'red' });
    expect(parseColorToken('38bdf8')?.hex).toBe('#38BDF8');
    expect(parseColorToken('randomword')).toBeNull();
  });

  it('extractColorTokens 按空格/逗号/分号切分', () => {
    expect(extractColorTokens('#38bdf8, red  rgb(0,0,0)\n#fff;')).toEqual(['#38bdf8', 'red', 'rgb(0,0,0)', '#fff']);
  });

  it('parseColors 去重并忽略无效片段', () => {
    const colors = parseColors('#38bdf8 #38BDF8 red hello 123');
    expect(colors).toHaveLength(2);
    expect(colors.map(c => c.hex)).toEqual(['#38BDF8', '#FF0000']);
  });

  it('contrastRatio 黑白为 21，相同颜色为 1', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBeCloseTo(1);
  });

  it('getContrastLevel 按 WCAG 阈值分级', () => {
    expect(getContrastLevel(21)).toBe('AAA');
    expect(getContrastLevel(7)).toBe('AAA');
    expect(getContrastLevel(4.5)).toBe('AA');
    expect(getContrastLevel(3)).toBe('AA_Large');
    expect(getContrastLevel(2)).toBe('fail');
  });

  it('sortByLuminance 按亮度从深到浅', () => {
    const white = parseColorToken('#ffffff')!;
    const black = parseColorToken('#000000')!;
    const gray = parseColorToken('#808080')!;
    const sorted = sortByLuminance([white, gray, black]);
    expect(sorted.map(c => c.hex)).toEqual(['#000000', '#808080', '#FFFFFF']);
  });

  it('toRgbString / toHslString 格式化输出', () => {
    expect(toRgbString([56, 189, 248])).toBe('rgb(56, 189, 248)');
    expect(toHslString([198, 93, 60])).toBe('hsl(198, 93%, 60%)');
  });
});
