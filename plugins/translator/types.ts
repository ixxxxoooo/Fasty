// @author ixxxxoooo
// 翻译助手插件共享类型定义

/** 翻译引擎模式 */
export type EngineMode = 'free' | 'ai' | 'compare' | 'dict';

/** AI 翻译风格 */
export type AiStyle = 'direct' | 'polish' | 'academic' | 'casual';

/** TTS 朗读字段标识 */
export type SpeakingField = 'input' | 'result' | 'compareFree' | 'compareAi';

/** 权威词典条目 */
export interface DictEntry {
  word: string
  phonetic?: string
  audioUk?: string
  audioUs?: string
  meanings: Array<{
    partOfSpeech: string
    definitions: Array<{
      definition: string
      example?: string
    }>
  }>
}

/** 翻译历史记录条目 */
export interface HistoryItem {
  id: string
  sourceText: string
  resultText: string
  from: string
  to: string
  engine: string
  timestamp: number
}

/** 语言选项 */
export interface LanguageOption {
  code: string
  label: string
  short?: string
}
