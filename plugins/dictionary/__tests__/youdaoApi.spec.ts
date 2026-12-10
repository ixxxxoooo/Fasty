// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/fasty-api', () => ({ fasty: { httpRequest: vi.fn() } }));

const { parseYoudaoDetail, parseYoudaoSuggest, toSegments, youdaoAudioUrl } = await import('../youdaoApi');

/** 精简后的 jsonapi_s 响应样本（字段结构与线上一致） */
const SAMPLE = {
  simple: { word: [{ ukphone: 'rʌn', usphone: 'rʌn' }] },
  ec: {
    exam_type: ['CET4', '考研'],
    web_trans: ['运行', '跑'],
    word: {
      ukphone: 'rʌn',
      usphone: 'rʌn',
      trs: [
        { pos: 'v.', tran: '跑，奔跑' },
        { pos: 'n.', tran: '跑步' },
      ],
      wfs: [{ wf: { name: '过去式', value: 'ran' } }],
    },
  },
  collins: {
    collins_entries: [
      {
        entries: {
          entry: [
            {
              tran_entry: [
                {
                  pos_entry: { pos: 'V-I', pos_tips: '不及物动词' },
                  tran: 'When you <b>run</b>, you move fast. 跑',
                  // 有道会把单个例句写成对象而非数组
                  exam_sents: { sent: { eng_sent: 'I <b>ran</b> back.', chn_sent: '我跑了回去。' } },
                },
              ],
            },
          ],
        },
      },
    ],
  },
  blng_sents_part: {
    'sentence-pair': [{ 'sentence-eng': 'Let her <b>run</b> wild.', 'sentence-translation': '让她尽情奔跑。' }],
  },
  phrs: { phrs: [{ headword: 'run away', translation: '逃跑' }] },
  syno: { synos: [{ pos: 'vi.', ws: ['go', 'fare'], tran: '奔跑' }] },
  rel_word: { rels: [{ rel: { pos: 'n.', words: [{ word: 'runner', tran: '跑步者' }] } }] },
  ee: { word: { trs: [{ pos: 'n.', tr: [{ tran: 'a race on foot', examples: ['a half-mile run'] }] }] } },
  etym: { etyms: { zh: [{ value: '源自古英语 rinnan' }] } },
};

describe('youdaoApi 解析', () => {
  it('完整解析各分区', () => {
    const d = parseYoudaoDetail('run', SAMPLE);
    expect(d).not.toBeNull();
    expect(d?.phoneticUk).toBe('rʌn');
    expect(d?.meanings).toEqual([
      { pos: 'v.', text: '跑，奔跑' },
      { pos: 'n.', text: '跑步' },
    ]);
    expect(d?.examTags).toEqual(['CET4', '考研']);
    expect(d?.wordForms).toEqual([{ name: '过去式', value: 'ran' }]);
    expect(d?.collins[0].examples).toEqual([{ en: 'I ran back.', zh: '我跑了回去。' }]);
    expect(d?.collins[0].definition.some(s => s.bold && s.text === 'run')).toBe(true);
    expect(d?.sentences[0].translation).toBe('让她尽情奔跑。');
    expect(d?.phrases).toEqual([{ phrase: 'run away', translation: '逃跑' }]);
    expect(d?.synonyms[0].words).toEqual(['go', 'fare']);
    expect(d?.related[0]).toEqual({ pos: 'n.', word: 'runner', translation: '跑步者' });
    expect(d?.english[0].examples).toEqual(['a half-mile run']);
    expect(d?.etymology).toContain('rinnan');
  });

  it('没有任何词典内容时返回 null', () => {
    expect(parseYoudaoDetail('zzzz', { le: 'eng' })).toBeNull();
    expect(parseYoudaoDetail('zzzz', null)).toBeNull();
  });

  it('toSegments 保留 <b> 高亮并丢弃其他标签', () => {
    expect(toSegments('a <b>b</b> <i>c</i>')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c', bold: false },
    ]);
  });

  it('真人发音地址区分英美音并转义', () => {
    expect(youdaoAudioUrl('a b', 1)).toContain('audio=a%20b&type=1');
    expect(youdaoAudioUrl('run', 2)).toContain('type=2');
  });
});

describe('youdaoApi 联想', () => {
  it('英文输入：保留单词候选，过滤短语', () => {
    const raw = {
      data: {
        entries: [
          { entry: 'serene', explain: 'adj. 平静的' },
          { entry: 'serene sky', explain: '晴空' },
        ],
      },
    };
    expect(parseYoudaoSuggest(raw, 'seren')).toEqual([
      { word: 'serene', phonetic: '', brief_cn: 'adj. 平静的', definition: 'adj. 平静的' },
    ]);
  });

  it('中文输入：从英文释义中取单词作为候选并去重', () => {
    const raw = {
      data: {
        entries: [
          { entry: '健康', explain: 'health; fitness' },
          { entry: '健康的', explain: 'healthy; health' },
        ],
      },
    };
    const list = parseYoudaoSuggest(raw, '健康');
    expect(list.map(w => w.word)).toEqual(['health', 'fitness', 'healthy']);
    expect(list[0].brief_cn).toBe('健康');
  });
});
