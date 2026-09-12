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
