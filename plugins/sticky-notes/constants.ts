// @author ixxxxoooo
/**
 * 便签插件核心常量与马卡龙色彩库配置
 */

export interface StickyNoteColorTheme {
  id: string
  nameKey: string
  bgLight: string
  bgDark: string
  borderLight: string
  borderDark: string
  textLight: string
  textDark: string
  metaLight: string
  metaDark: string
}

/** 8 款高颜值便签主题色（深浅色双向视觉调校） */
export const NOTE_COLORS: StickyNoteColorTheme[] = [
  {
    id: 'yellow',
    nameKey: 'stickyNotes.colors.yellow',
    bgLight: '#FEF3A2',
    bgDark: '#2C2815',
    borderLight: '#F3DE64',
    borderDark: '#4A411B',
    textLight: '#423617',
    textDark: '#FBF3BE',
    metaLight: '#8C7736',
    metaDark: '#C7B46F',
  },
  {
    id: 'green',
    nameKey: 'stickyNotes.colors.green',
    bgLight: '#DFF3E4',
    bgDark: '#15291C',
    borderLight: '#BDE3C6',
    borderDark: '#264A31',
    textLight: '#1C3E27',
    textDark: '#D4F5DC',
    metaLight: '#3D7750',
    metaDark: '#85BF97',
  },
  {
    id: 'rose',
    nameKey: 'stickyNotes.colors.rose',
    bgLight: '#FDE2E8',
    bgDark: '#2D161C',
    borderLight: '#F8BCCB',
    borderDark: '#4D242F',
    textLight: '#4A1D27',
    textDark: '#FDE4EA',
    metaLight: '#8E3E50',
    metaDark: '#C9778A',
  },
  {
    id: 'blue',
    nameKey: 'stickyNotes.colors.blue',
    bgLight: '#E0F2FE',
    bgDark: '#112536',
    borderLight: '#B9E3FE',
    borderDark: '#1C3D57',
    textLight: '#16384F',
    textDark: '#E0F2FE',
    metaLight: '#316B93',
    metaDark: '#78B2DC',
  },
  {
    id: 'purple',
    nameKey: 'stickyNotes.colors.purple',
    bgLight: '#F3E8FF',
    bgDark: '#241634',
    borderLight: '#E7D1FE',
    borderDark: '#3E2559',
    textLight: '#3B1F54',
    textDark: '#F3E8FF',
    metaLight: '#7543A3',
    metaDark: '#B88AE0',
  },
  {
    id: 'orange',
    nameKey: 'stickyNotes.colors.orange',
    bgLight: '#FFEDD5',
    bgDark: '#2E1E12',
    borderLight: '#FED2A4',
    borderDark: '#4F321C',
    textLight: '#4E290F',
    textDark: '#FFEDD5',
    metaLight: '#945325',
    metaDark: '#D58F5C',
  },
  {
    id: 'gray',
    nameKey: 'stickyNotes.colors.gray',
    bgLight: '#F1F5F9',
    bgDark: '#1E232B',
    borderLight: '#CBD5E1',
    borderDark: '#333D4B',
    textLight: '#1E293B',
    textDark: '#F1F5F9',
    metaLight: '#64748B',
    metaDark: '#94A3B8',
  },
  {
    id: 'night',
    nameKey: 'stickyNotes.colors.night',
    bgLight: '#262D38',
    bgDark: '#14181F',
    borderLight: '#3B4554',
    borderDark: '#242B37',
    textLight: '#F8FAFC',
    textDark: '#F8FAFC',
    metaLight: '#94A3B8',
    metaDark: '#64748B',
  },
];

/** 单张便签数据模型 */
export interface StickyNoteItem {
  id: string
  content: string
  colorId: string // 对应 NOTE_COLORS 的 id，或 'custom'
  customColor?: string // 自定义 HEX 颜色
  isPinned?: boolean
  createdAt: number
  updatedAt: number
}

/** 便签插件全局/个性化设置 */
export interface StickyNoteSettings {
  fontSize: 'sm' | 'md' | 'lg' | 'xl'
  opacity: number // 80 - 100
  defaultAlwaysOnTop: boolean
  defaultAutoDetach: boolean
  defaultPreviewMode: 'edit' | 'preview'
  autoHideHeader: boolean
}

export const DEFAULT_SETTINGS: StickyNoteSettings = {
  fontSize: 'md',
  opacity: 100,
  defaultAlwaysOnTop: true,
  defaultAutoDetach: true,
  defaultPreviewMode: 'edit',
  autoHideHeader: true,
};

/** 轮换生成下一个与当前不同的颜色，保证每次新建不重样 */
export function getNextRandomColor(currentColorId?: string): string {
  const candidates = NOTE_COLORS.map(c => c.id).filter(id => id !== currentColorId);
  if (candidates.length === 0)
    return NOTE_COLORS[0].id;
  const randomIndex = Math.floor(Math.random() * candidates.length);
  return candidates[randomIndex];
}

/** 获取主题色配置对象 */
export function getColorTheme(colorId: string): StickyNoteColorTheme {
  const found = NOTE_COLORS.find(c => c.id === colorId);
  return found || NOTE_COLORS[0];
}
