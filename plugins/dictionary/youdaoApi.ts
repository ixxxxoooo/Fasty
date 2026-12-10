// @author ixxxxoooo
// 简明英汉词典 — 有道词典在线接口（详情 + 联想）与响应解析

import type {
  OnlineCollinsSense,
  OnlineDetail,
  OnlineEnglishSense,
  OnlineMeaning,
  OnlineRelatedWord,
  OnlineSentence,
  OnlineSynonymGroup,
  TextSegment,
  WordDefinition,
} from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  ONLINE_LIMITS,
  ONLINE_TIMEOUT_MS,
  SUGGEST_MAX_COUNT,
  YOUDAO_AUDIO_URL,
  YOUDAO_DETAIL_URL,
  YOUDAO_SUGGEST_URL,
} from './constants';

/** 宽松的 JSON 节点（有道字段随词条不同而缺失，统一以此访问） */
type Json = Record<string, unknown>;

function obj(v: unknown): Json {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
}

/** 有道常把单元素数组写成对象，这里统一成数组 */
function arr(v: unknown): unknown[] {
  if (Array.isArray(v))
    return v;
  return v && typeof v === 'object' ? [v] : [];
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** 将含 <b> 的文本拆为片段，其余标签一律丢弃（防注入） */
export function toSegments(html: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const re = /<b>(.*?)<\/b>/gi;
  let last = 0;
  const push = (text: string, bold: boolean): void => {
    const clean = text.replace(/<[^>]+>/g, '');
    if (clean)
      segments.push({ text: clean, bold });
  };
  for (const m of html.matchAll(re)) {
    push(html.slice(last, m.index), false);
    push(m[1], true);
    last = (m.index ?? 0) + m[0].length;
  }
  push(html.slice(last), false);
  return segments;
}

/** 去除全部标签的纯文本 */
function plain(html: string): string {
  return html.replace(/<[^>]+>/g, '').trim();
}

/** 有道真人发音地址（type=1 英音 / 2 美音） */
export function youdaoAudioUrl(word: string, type: 1 | 2): string {
  return `${YOUDAO_AUDIO_URL}${encodeURIComponent(word)}&type=${type}`;
}

function parseMeanings(ec: Json): OnlineMeaning[] {
  const trs = arr(obj(ec.word).trs);
  return trs
    .map((tr) => {
      const o = obj(tr);
      return { pos: str(o.pos), text: str(o.tran) };
    })
    .filter(m => m.text);
}

function parseCollins(root: Json): OnlineCollinsSense[] {
  const result: OnlineCollinsSense[] = [];
  for (const group of arr(root.collins_entries)) {
    for (const entry of arr(obj(obj(group).entries).entry)) {
      for (const tran of arr(obj(entry).tran_entry)) {
        const t = obj(tran);
        const posEntry = obj(t.pos_entry);
        const text = str(t.tran);
        if (!text)
          continue;
        result.push({
          pos: str(posEntry.pos),
          posTip: str(posEntry.pos_tips),
          definition: toSegments(text),
          examples: arr(obj(t.exam_sents).sent).map(s => ({
            en: plain(str(obj(s).eng_sent)),
            zh: str(obj(s).chn_sent),
          })),
        });
      }
    }
  }
  return result.slice(0, ONLINE_LIMITS.collins);
}

function parseSentences(root: Json): OnlineSentence[] {
  return arr(root['sentence-pair'])
    .map((p) => {
      const o = obj(p);
      return {
        segments: toSegments(str(o['sentence-eng']) || str(o.sentence)),
        translation: str(o['sentence-translation']),
      };
    })
    .filter(s => s.segments.length > 0)
    .slice(0, ONLINE_LIMITS.sentences);
}

function parseSynonyms(root: Json): OnlineSynonymGroup[] {
  return arr(root.synos)
    .map((s) => {
      const o = obj(s);
      return { pos: str(o.pos), translation: str(o.tran), words: arr(o.ws).map(str).filter(Boolean) };
    })
    .filter(g => g.words.length > 0);
}

function parseRelated(root: Json): OnlineRelatedWord[] {
  const list: OnlineRelatedWord[] = [];
  for (const r of arr(root.rels)) {
    const rel = obj(obj(r).rel);
    for (const w of arr(rel.words))
      list.push({ pos: str(rel.pos), word: str(obj(w).word), translation: str(obj(w).tran) });
  }
  return list.filter(r => r.word).slice(0, ONLINE_LIMITS.related);
}

function parseEnglish(ee: Json): OnlineEnglishSense[] {
  const list: OnlineEnglishSense[] = [];
  for (const tr of arr(obj(ee.word).trs)) {
    const pos = str(obj(tr).pos);
    for (const item of arr(obj(tr).tr)) {
      const definition = str(obj(item).tran);
      if (definition)
        list.push({ pos, definition, examples: arr(obj(item).examples).map(str).filter(Boolean) });
    }
  }
  return list.slice(0, ONLINE_LIMITS.english);
}

/** 解析有道 jsonapi_s 响应；没有任何词典内容时返回 null */
export function parseYoudaoDetail(word: string, raw: unknown): OnlineDetail | null {
  const root = obj(raw);
  const ec = obj(root.ec);
  const ecWord = obj(ec.word);
  const simple = obj(arr(obj(root.simple).word)[0]);
  const phoneticUk = str(ecWord.ukphone) || str(simple.ukphone);
  const phoneticUs = str(ecWord.usphone) || str(simple.usphone);

  const detail: OnlineDetail = {
    word,
    phoneticUk,
    phoneticUs,
    audioUk: youdaoAudioUrl(word, 1),
    audioUs: youdaoAudioUrl(word, 2),
    meanings: parseMeanings(ec),
    examTags: arr(ec.exam_type).map(str).filter(Boolean),
    webTranslations: arr(ec.web_trans).map(str).filter(Boolean),
    wordForms: arr(ecWord.wfs)
      .map((w) => {
        const wf = obj(obj(w).wf);
        return { name: str(wf.name), value: str(wf.value) };
      })
      .filter(w => w.name && w.value),
    collins: parseCollins(obj(root.collins)),
    sentences: parseSentences(obj(root.blng_sents_part)),
    phrases: arr(obj(root.phrs).phrs)
      .map(p => ({ phrase: str(obj(p).headword), translation: str(obj(p).translation) }))
      .filter(p => p.phrase)
      .slice(0, ONLINE_LIMITS.phrases),
    synonyms: parseSynonyms(obj(root.syno)),
    related: parseRelated(obj(root.rel_word)),
    english: parseEnglish(obj(root.ee)),
    etymology: str(obj(arr(obj(obj(root.etym).etyms).zh)[0]).value),
  };

  const hasContent
    = detail.meanings.length > 0
      || detail.collins.length > 0
      || detail.sentences.length > 0
      || detail.english.length > 0
      || detail.webTranslations.length > 0;
  return hasContent ? detail : null;
}

async function requestJson(url: string): Promise<unknown> {
  const resp = await fasty.httpRequest({ url, method: 'GET', timeout: ONLINE_TIMEOUT_MS });
  if (resp.status !== 200)
    throw new Error(`HTTP ${resp.status}`);
  return JSON.parse(resp.body) as unknown;
}

/**
 * 获取单词在线详情（有道）
 * @returns 无词典内容时返回 null；网络/解析错误向上抛出由调用方展示重试
 */
export async function fetchYoudaoDetail(word: string): Promise<OnlineDetail | null> {
  const w = word.trim();
  if (!w)
    return null;
  return parseYoudaoDetail(w, await requestJson(`${YOUDAO_DETAIL_URL}${encodeURIComponent(w)}`));
}

const CHINESE_RE = /[\u4E00-\u9FA5]/;
/** 单个英文词（候选条目只保留单词，短语不参与单词详情查询） */
const SINGLE_WORD_RE = /^[a-z][a-z'-]*$/i;

/**
 * 将有道联想结果转为候选词条
 * - 英文输入：entry 为英文词，explain 为中文释义
 * - 中文输入：entry 为中文词，explain 为英文译词（取其中的单词作为候选）
 */
export function parseYoudaoSuggest(raw: unknown, query: string): WordDefinition[] {
  const entries = arr(obj(obj(raw).data).entries);
  const isChinese = CHINESE_RE.test(query);
  const result: WordDefinition[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const entry = str(obj(e).entry);
    const explain = str(obj(e).explain);
    if (!entry)
      continue;
    const candidates = isChinese
      ? explain
          .split(/[;；,，]/)
          .map(s => s.trim())
          .filter(s => SINGLE_WORD_RE.test(s))
          .slice(0, 2)
      : SINGLE_WORD_RE.test(entry)
        ? [entry]
        : [];
    for (const word of candidates) {
      const key = word.toLowerCase();
      if (seen.has(key))
        continue;
      seen.add(key);
      const brief = isChinese ? entry : explain;
      result.push({ word, phonetic: '', brief_cn: brief, definition: brief });
    }
  }
  return result;
}

/** 在线联想候选；失败时返回空数组（不打断离线结果） */
export async function fetchYoudaoSuggest(query: string): Promise<WordDefinition[]> {
  const q = query.trim();
  if (!q)
    return [];
  try {
    return parseYoudaoSuggest(
      await requestJson(`${YOUDAO_SUGGEST_URL}${SUGGEST_MAX_COUNT}&q=${encodeURIComponent(q)}`),
      q,
    );
  }
  catch (e: unknown) {
    logger.warn('dictionary', '有道联想请求失败', e);
    return [];
  }
}
