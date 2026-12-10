// @author ixxxxoooo
/** 离线词典词条定义 */

export interface WordDefinition {
  word: string
  phonetic: string
  phonetic_en?: string
  phonetic_us?: string
  brief_cn?: string
  definition: string
  examples?: string[]
}

/** 富文本片段（用于安全渲染有道返回的 <b> 高亮，避免 v-html） */
export interface TextSegment {
  text: string
  bold: boolean
}

/** 词性 + 释义 */
export interface OnlineMeaning {
  pos: string
  text: string
}

/** 双语例句 */
export interface OnlineSentence {
  segments: TextSegment[]
  translation: string
}

/** 柯林斯义项 */
export interface OnlineCollinsSense {
  pos: string
  posTip: string
  definition: TextSegment[]
  examples: Array<{ en: string, zh: string }>
}

/** 词形变化（过去式、复数等） */
export interface OnlineWordForm {
  name: string
  value: string
}

/** 近义词组 */
export interface OnlineSynonymGroup {
  pos: string
  translation: string
  words: string[]
}

/** 同根 / 派生词 */
export interface OnlineRelatedWord {
  pos: string
  word: string
  translation: string
}

/** 英英释义 */
export interface OnlineEnglishSense {
  pos: string
  definition: string
  examples: string[]
}

/** 在线词典（有道）补充详情 */
export interface OnlineDetail {
  word: string
  phoneticUk: string
  phoneticUs: string
  audioUk: string
  audioUs: string
  meanings: OnlineMeaning[]
  examTags: string[]
  webTranslations: string[]
  wordForms: OnlineWordForm[]
  collins: OnlineCollinsSense[]
  sentences: OnlineSentence[]
  phrases: Array<{ phrase: string, translation: string }>
  synonyms: OnlineSynonymGroup[]
  related: OnlineRelatedWord[]
  english: OnlineEnglishSense[]
  etymology: string
}
