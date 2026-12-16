#!/usr/bin/env node
/**
 * 语文二年级题包生成器（上、下两册）。
 *
 * 知识点来源：requirements/小学生行动-需求文档.md §5.2（不臆造）
 *   二年级上：识字（累计约 1000 字）、近反义词、量词、把字句/被字句、浅近古诗
 *   二年级下：识字（累计约 1600 字）、多音字、成语启蒙、句子仿写、看图写话、古诗
 *
 * 格式与风格对齐 yw-g1-s1：字段、题型、explain 写法、rarity/source 规则一致。
 * id 命名沿用数学题包的规范，带学期位保证全局唯一：
 *   yw-g2-s1-0001 / yw-g2-s2-0001
 *
 * 用法:
 *   node tools/gen-g2-chinese.mjs
 *   node tools/gen-g2-chinese.mjs --seed 42 --dry-run
 */

import {writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeRng} from './gen-calc.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO, 'godot', 'data', 'packs');

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const shuffle = (rng, arr) => {
  const a = [...arr];
  for (let k = a.length - 1; k > 0; k--) {
    const j = Math.floor(rng() * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
};
const rarityFor = kind =>
  ({basic: 'green', core: 'blue', tricky: 'purple', review: 'white'}[kind] || 'green');

/** 构造四选一，返回 {options, answer} */
function choices(rng, correct, pool) {
  const set = new Set([String(correct)]);
  for (const d of shuffle(rng, pool)) {
    if (set.size >= 4) break;
    if (!set.has(String(d))) set.add(String(d));
  }
  const list = shuffle(rng, [...set]);
  return {options: list, answer: list.indexOf(String(correct))};
}

// ============================================================ 字表

/** 二年级上册识字表（节选，教学常用字） */
const CHARS_G2S1 = [
  {c: '宜', p: 'yí'}, {c: '实', p: 'shí'}, {c: '色', p: 'sè'}, {c: '华', p: 'huá'},
  {c: '谷', p: 'gǔ'}, {c: '金', p: 'jīn'}, {c: '尽', p: 'jìn'}, {c: '层', p: 'céng'},
  {c: '丰', p: 'fēng'}, {c: '壮', p: 'zhuàng'}, {c: '苹', p: 'píng'}, {c: '劳', p: 'láo'},
  {c: '波', p: 'bō'}, {c: '浪', p: 'làng'}, {c: '灯', p: 'dēng'}, {c: '作', p: 'zuò'},
  {c: '字', p: 'zì'}, {c: '苹', p: 'píng'}, {c: '丽', p: 'lì'}, {c: '中', p: 'zhōng'},
  {c: '华', p: 'huá'}, {c: '山', p: 'shān'}, {c: '川', p: 'chuān'}, {c: '美', p: 'měi'},
  {c: '南', p: 'nán'}, {c: '部', p: 'bù'}, {c: '诗', p: 'shī'}, {c: '词', p: 'cí'},
  {c: '园', p: 'yuán'}, {c: '林', p: 'lín'}, {c: '桥', p: 'qiáo'}, {c: '湖', p: 'hú'},
  {c: '海', p: 'hǎi'}, {c: '岛', p: 'dǎo'}, {c: '岸', p: 'àn'}, {c: '滩', p: 'tān'},
  {c: '沙', p: 'shā'}, {c: '石', p: 'shí'}, {c: '树', p: 'shù'}, {c: '花', p: 'huā'},
  {c: '草', p: 'cǎo'}, {c: '叶', p: 'yè'}, {c: '果', p: 'guǒ'}, {c: '秋', p: 'qiū'},
  {c: '冬', p: 'dōng'}, {c: '春', p: 'chūn'}, {c: '夏', p: 'xià'}, {c: '雪', p: 'xuě'},
  {c: '雨', p: 'yǔ'}, {c: '云', p: 'yún'}, {c: '风', p: 'fēng'}, {c: '星', p: 'xīng'},
];

/** 二年级下册识字表（节选） */
const CHARS_G2S2 = [
  {c: '脱', p: 'tuō'}, {c: '冰', p: 'bīng'}, {c: '溪', p: 'xī'}, {c: '棉', p: 'mián'},
  {c: '探', p: 'tàn'}, {c: '摇', p: 'yáo'}, {c: '野', p: 'yě'}, {c: '芽', p: 'yá'},
  {c: '解', p: 'jiě'}, {c: '冻', p: 'dòng'}, {c: '柳', p: 'liǔ'}, {c: '枝', p: 'zhī'},
  {c: '杜', p: 'dù'}, {c: '鹃', p: 'juān'}, {c: '郵', p: 'yóu'}, {c: '递', p: 'dì'},
  {c: '员', p: 'yuán'}, {c: '原', p: 'yuán'}, {c: '堆', p: 'duī'}, {c: '礼', p: 'lǐ'},
  {c: '邮', p: 'yóu'}, {c: '局', p: 'jú'}, {c: '快', p: 'kuài'}, {c: '乐', p: 'lè'},
  {c: '醒', p: 'xǐng'}, {c: '雷', p: 'léi'}, {c: '锋', p: 'fēng'}, {c: '叔', p: 'shū'},
  {c: '屋', p: 'wū'}, {c: '滴', p: 'dī'}, {c: '泉', p: 'quán'}, {c: '瓦', p: 'wǎ'},
  {c: '泉', p: 'quán'}, {c: '然', p: 'rán'}, {c: '结', p: 'jié'}, {c: '实', p: 'shí'},
  {c: '灿', p: 'càn'}, {c: '烂', p: 'làn'}, {c: '朝', p: 'zhāo'}, {c: '霞', p: 'xiá'},
  {c: '夕', p: 'xī'}, {c: '岭', p: 'lǐng'}, {c: '峰', p: 'fēng'}, {c: '迷', p: 'mí'},
];

// ============================================================ 二年级上

/** u1：识字（读准字音） */
function g2s1u1(rng, st, N = 52) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const item = CHARS_G2S1[i % CHARS_G2S1.length];
    const pool = CHARS_G2S1.filter(x => x.p !== item.p).map(x => x.p);
    const c = choices(rng, item.p, pool);
    qs.push({
      id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s1', unit: 'u1', subject: 'chinese', grade: 2,
      type: 'choice', point: 'literacy_g2s1',
      stem: `“${item.c}”读音正确的是哪个？`,
      options: c.options, answer: c.answer,
      explain: `“${item.c}”读 ${item.p}。`,
      difficulty: 1,
      rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['识字', '二年级上册'],
    });
  }
  return qs;
}

/** u2：近反义词 */
function g2s1u2(rng, st, N = 52) {
  const ANTONYMS = [
    {w: '高兴', a: '难过', wrong: ['快乐', '开心', '愉快']},
    {w: '寒冷', a: '温暖', wrong: ['凉快', '冰冷', '严寒']},
    {w: '明亮', a: '昏暗', wrong: ['光亮', '透彻', '清晰']},
    {w: '勇敢', a: '胆小', wrong: ['大胆', '无畏', '勇猛']},
    {w: '宽阔', a: '狭窄', wrong: ['宽广', '广大', '辽阔']},
    {w: '柔软', a: '坚硬', wrong: ['松软', '绵软', '温柔']},
    {w: '干燥', a: '潮湿', wrong: ['干旱', '干枯', '枯燥']},
    {w: '热闹', a: '冷清', wrong: ['喧闹', '繁华', '红火']},
  ];
  const SYNONYMS = [
    {w: '美丽', a: '漂亮', wrong: ['丑陋', '难看', '丑恶']},
    {w: '高兴', a: '快乐', wrong: ['难过', '悲伤', '忧愁']},
    {w: '忽然', a: '突然', wrong: ['慢慢', '渐渐', '缓缓']},
    {w: '著名', a: '有名', wrong: ['普通', '平凡', '无名']},
    {w: '仔细', a: '认真', wrong: ['马虎', '粗心', '草率']},
    {w: '如果', a: '假如', wrong: ['因为', '所以', '但是']},
    {w: '安静', a: '寂静', wrong: ['吵闹', '喧哗', '嘈杂']},
    {w: '立即', a: '马上', wrong: ['以后', '将来', '过去']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const isAnt = i % 2 === 0;
    const t = pick(rng, isAnt ? ANTONYMS : SYNONYMS);
    const c = choices(rng, t.a, t.wrong);
    qs.push({
      id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s1', unit: 'u2', subject: 'chinese', grade: 2,
      type: 'choice', point: isAnt ? 'antonym_g2s1' : 'synonym_g2s1',
      stem: `与“${t.w}”${isAnt ? '意思相反' : '意思相近'}的词语是？`,
      options: c.options, answer: c.answer,
      explain: `“${t.w}”${isAnt ? '的反义词' : '的近义词'}是“${t.a}”。`,
      difficulty: isAnt ? 2 : 1,
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic'), source: 'new',
      tags: [isAnt ? '反义词' : '近义词', '二年级上册'],
    });
  }
  return qs;
}

/** u3：量词 */
function g2s1u3(rng, st, N = 52) {
  const ITEMS = [
    {n: '马', q: '匹', wrong: ['头', '只', '条', '张']},
    {n: '牛', q: '头', wrong: ['匹', '只', '条', '座']},
    {n: '鱼', q: '条', wrong: ['匹', '头', '只', '朵']},
    {n: '鸟', q: '只', wrong: ['头', '匹', '条', '座']},
    {n: '花', q: '朵', wrong: ['片', '条', '座', '匹']},
    {n: '树叶', q: '片', wrong: ['朵', '条', '头', '匹']},
    {n: '山', q: '座', wrong: ['朵', '片', '条', '匹']},
    {n: '桥', q: '座', wrong: ['条', '片', '朵', '匹']},
    {n: '纸', q: '张', wrong: ['片', '条', '朵', '匹']},
    {n: '河', q: '条', wrong: ['座', '朵', '片', '头']},
    {n: '房子', q: '间', wrong: ['座', '条', '片', '朵']},
    {n: '书', q: '本', wrong: ['张', '片', '座', '朵']},
    {n: '伞', q: '把', wrong: ['张', '条', '朵', '座']},
    {n: '铅笔', q: '支', wrong: ['把', '张', '条', '朵']},
    {n: '船', q: '艘', wrong: ['条', '座', '匹', '朵']},
    {n: '星星', q: '颗', wrong: ['朵', '片', '条', '座']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const it = pick(rng, ITEMS);
    const c = choices(rng, it.q, it.wrong);
    qs.push({
      id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s1', unit: 'u3', subject: 'chinese', grade: 2,
      type: 'choice', point: 'measure_word',
      stem: `一（　）${it.n}`,
      options: c.options, answer: c.answer,
      explain: `${it.n}用“${it.q}”，所以是“一${it.q}${it.n}”。`,
      difficulty: 1,
      rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
      tags: ['量词', '二年级上册'],
    });
  }
  return qs;
}

/** u4：把字句 / 被字句 */
function g2s1u4(rng, st, N = 52) {
  const PAIRS = [
    {b: '小明把作业写完了。', p: '作业被小明写完了。', who: '小明', what: '作业'},
    {b: '妈妈把衣服洗干净了。', p: '衣服被妈妈洗干净了。', who: '妈妈', what: '衣服'},
    {b: '我把窗户关上了。', p: '窗户被我关上了。', who: '我', what: '窗户'},
    {b: '姐姐把书包整理好了。', p: '书包被姐姐整理好了。', who: '姐姐', what: '书包'},
    {b: '爸爸把车修好了。', p: '车被爸爸修好了。', who: '爸爸', what: '车'},
    {b: '弟弟把玩具收起来了。', p: '玩具被弟弟收起来了。', who: '弟弟', what: '玩具'},
    {b: '老师把题目讲清楚了。', p: '题目被老师讲清楚了。', who: '老师', what: '题目'},
    {b: '奶奶把饭菜做好了。', p: '饭菜被奶奶做好了。', who: '奶奶', what: '饭菜'},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const pr = pick(rng, PAIRS);
    const toPassive = i % 2 === 0;
    if (toPassive) {
      const wrong = PAIRS.filter(x => x.p !== pr.p).map(x => x.p);
      const c = choices(rng, pr.p, wrong);
      qs.push({
        id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g2-s1', unit: 'u4', subject: 'chinese', grade: 2,
        type: 'choice', point: 'sentence_ba_bei',
        stem: `把“${pr.b}”改成被字句，正确的是？`,
        options: c.options, answer: c.answer,
        explain: `把字句改被字句：“${pr.who}把${pr.what}…”改成“…被${pr.who}…”，即“${pr.p}”。`,
        difficulty: 2,
        rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
        tags: ['把字句被字句', '二年级上册'],
      });
    } else {
      const wrong = PAIRS.filter(x => x.b !== pr.b).map(x => x.b);
      const c = choices(rng, pr.b, wrong);
      qs.push({
        id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g2-s1', unit: 'u4', subject: 'chinese', grade: 2,
        type: 'choice', point: 'sentence_ba_bei',
        stem: `把“${pr.p}”改成把字句，正确的是？`,
        options: c.options, answer: c.answer,
        explain: `被字句改把字句：“${pr.what}被${pr.who}…”改成“${pr.who}把${pr.what}…”，即“${pr.b}”。`,
        difficulty: 2,
        rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
        tags: ['把字句被字句', '二年级上册'],
      });
    }
  }
  return qs;
}

/** u5：浅近古诗 */
function g2s1u5(rng, st, N = 52) {
  const POEMS = [
    {title: '《咏鹅》', author: '骆宾王', lines: ['鹅，鹅，鹅', '曲项向天歌', '白毛浮绿水', '红掌拨清波']},
    {title: '《静夜思》', author: '李白', lines: ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡']},
    {title: '《春晓》', author: '孟浩然', lines: ['春眠不觉晓', '处处闻啼鸟', '夜来风雨声', '花落知多少']},
    {title: '《登鹳雀楼》', author: '王之涣', lines: ['白日依山尽', '黄河入海流', '欲穷千里目', '更上一层楼']},
    {title: '《悯农》', author: '李绅', lines: ['锄禾日当午', '汗滴禾下土', '谁知盘中餐', '粒粒皆辛苦']},
    {title: '《村居》', author: '高鼎', lines: ['草长莺飞二月天', '拂堤杨柳醉春烟', '儿童散学归来早', '忙趁东风放纸鸢']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const poem = pick(rng, POEMS);
    const idx = Math.floor(rng() * poem.lines.length);
    const correct = poem.lines[idx];
    // 干扰项从其他诗里取同样位置的行
    const pool = POEMS.filter(p => p.title !== poem.title).map(p => p.lines[idx % p.lines.length]);
    const c = choices(rng, correct, pool);
    qs.push({
      id: `yw-g2-s1-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s1', unit: 'u5', subject: 'chinese', grade: 2,
      type: 'choice', point: 'poem_g2s1',
      stem: `${poem.title}（${poem.author}）中，第 ${idx + 1} 句是？`,
      options: c.options, answer: c.answer,
      explain: `${poem.title}${poem.author}：${poem.lines.join('，')}。第 ${idx + 1} 句是“${correct}”。`,
      difficulty: 2,
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['古诗', '二年级上册'],
    });
  }
  return qs;
}

// ============================================================ 二年级下

/** u1：识字 */
function g2s2u1(rng, st, N = 44) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const item = CHARS_G2S2[i % CHARS_G2S2.length];
    const pool = CHARS_G2S2.filter(x => x.p !== item.p).map(x => x.p);
    const c = choices(rng, item.p, pool);
    qs.push({
      id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s2', unit: 'u1', subject: 'chinese', grade: 2,
      type: 'choice', point: 'literacy_g2s2',
      stem: `“${item.c}”读音正确的是哪个？`,
      options: c.options, answer: c.answer,
      explain: `“${item.c}”读 ${item.p}。`,
      difficulty: 1,
      rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['识字', '二年级下册'],
    });
  }
  return qs;
}

/** u2：多音字 */
function g2s2u2(rng, st, N = 44) {
  const POLY = [
    {c: '长', readings: [{p: 'cháng', in: '长短'}, {p: 'zhǎng', in: '长大'}]},
    {c: '行', readings: [{p: 'xíng', in: '行走'}, {p: 'háng', in: '银行'}]},
    {c: '乐', readings: [{p: 'lè', in: '快乐'}, {p: 'yuè', in: '音乐'}]},
    {c: '大', readings: [{p: 'dà', in: '大小'}, {p: 'dài', in: '大夫'}]},
    {c: '发', readings: [{p: 'fā', in: '发现'}, {p: 'fà', in: '头发'}]},
    {c: '好', readings: [{p: 'hǎo', in: '好人'}, {p: 'hào', in: '爱好'}]},
    {c: '还', readings: [{p: 'hái', in: '还有'}, {p: 'huán', in: '归还'}]},
    {c: '数', readings: [{p: 'shǔ', in: '数数'}, {p: 'shù', in: '数学'}]},
    {c: '少', readings: [{p: 'shǎo', in: '多少'}, {p: 'shào', in: '少年'}]},
    {c: '种', readings: [{p: 'zhǒng', in: '种子'}, {p: 'zhòng', in: '种树'}]},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const it = pick(rng, POLY);
    const target = pick(rng, it.readings);
    const other = it.readings.find(r => r.p !== target.p);
    const pool = [other.p, ...POLY.filter(x => x.c !== it.c).map(x => x.readings[0].p)];
    const c = choices(rng, target.p, pool);
    qs.push({
      id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s2', unit: 'u2', subject: 'chinese', grade: 2,
      type: 'choice', point: 'polyphone',
      stem: `“${target.in}”中的“${it.c}”读什么？`,
      options: c.options, answer: c.answer,
      explain: `“${target.in}”里“${it.c}”读 ${target.p}；另一个读音是 ${other.p}（${other.in}）。`,
      difficulty: 3,
      rarity: rarityFor(i % 3 === 0 ? 'tricky' : 'core'), source: 'new',
      tags: ['多音字', '二年级下册'],
    });
  }
  return qs;
}

/** u3：成语启蒙 */
function g2s2u3(rng, st, N = 44) {
  const IDIOMS = [
    {w: '一心一意', m: '做事专心，没有别的想法。', wrong: ['三心二意', '半途而废', '心不在焉']},
    {w: '三心二意', m: '心里想这个又想那个，不专心。', wrong: ['一心一意', '全神贯注', '聚精会神']},
    {w: '一字千金', m: '形容文字非常有价值。', wrong: ['一文不值', '一字不识', '半途而废']},
    {w: '五光十色', m: '形容颜色鲜艳，样式繁多。', wrong: ['一贫如洗', '黑白分明', '平淡无奇']},
    {w: '七上八下', m: '形容心里慌乱不安。', wrong: ['平平静静', '心安理得', '若无其事']},
    {w: '百发百中', m: '每次都能射中目标，形容本领高。', wrong: ['百无一用', '一无是处', '屡战屡败']},
    {w: '千军万马', m: '形容人马众多，声势浩大。', wrong: ['单枪匹马', '人烟稀少', '门可罗雀']},
    {w: '守株待兔', m: '比喻不主动努力，只想侥幸得到。', wrong: ['勤劳致富', '自力更生', '努力奋斗']},
    {w: '画蛇添足', m: '比喻做了多余的事，反而不合适。', wrong: ['恰到好处', '锦上添花', '画龙点睛']},
    {w: '亡羊补牢', m: '比喻出了问题及时补救。', wrong: ['一错再错', '听之任之', '将错就错']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const it = pick(rng, IDIOMS);
    const askMeaning = i % 2 === 0;
    if (askMeaning) {
      const pool = IDIOMS.filter(x => x.w !== it.w).map(x => x.m);
      const c = choices(rng, it.m, pool);
      qs.push({
        id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g2-s2', unit: 'u3', subject: 'chinese', grade: 2,
        type: 'choice', point: 'idiom_meaning',
        stem: `“${it.w}”的意思是？`,
        options: c.options, answer: c.answer,
        explain: `“${it.w}”：${it.m}`,
        difficulty: 2,
        rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
        tags: ['成语', '二年级下册'],
      });
    } else {
      const c = choices(rng, it.w, IDIOMS.filter(x => x.w !== it.w).map(x => x.w));
      qs.push({
        id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g2-s2', unit: 'u3', subject: 'chinese', grade: 2,
        type: 'choice', point: 'idiom_fill',
        stem: `“${it.m}”说的是哪个成语？`,
        options: c.options, answer: c.answer,
        explain: `“${it.m}”——这个成语是“${it.w}”。`,
        difficulty: 2,
        rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
        tags: ['成语', '二年级下册'],
      });
    }
  }
  return qs;
}

/** u4：句子仿写 */
function g2s2u4(rng, st, N = 44) {
  const PATTERNS = [
    {src: '弯弯的月儿像小船。', ask: '照样子写句子：____像____。',
     right: '圆圆的太阳像皮球。',
     wrong: ['太阳是圆的。', '月儿弯弯的。', '皮球很圆。']},
    {src: '小树长高了。', ask: '照样子写句子：____长____了。',
     right: '小草长绿了。',
     wrong: ['小草很绿。', '绿绿的小草。', '草是绿色的。']},
    {src: '白云在天上飘。', ask: '照样子写句子：____在____。',
     right: '小鱼在水里游。',
     wrong: ['小鱼游得快。', '水里有鱼。', '小鱼是鱼。']},
    {src: '春天来了，花儿开了。', ask: '照样子写句子：____来了，____了。',
     right: '秋天来了，果子熟了。',
     wrong: ['秋天很好。', '果子熟了很好吃。', '秋天来了。']},
    {src: '他一边唱歌，一边跳舞。', ask: '照样子写句子：一边____，一边____。',
     right: '弟弟一边写作业，一边听音乐。',
     wrong: ['弟弟写作业。', '弟弟听音乐。', '弟弟很认真。']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const p = pick(rng, PATTERNS);
    const c = choices(rng, p.right, p.wrong);
    qs.push({
      id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s2', unit: 'u4', subject: 'chinese', grade: 2,
      type: 'choice', point: 'sentence_imitate',
      stem: `${p.ask}（例句：${p.src}）`,
      options: c.options, answer: c.answer,
      explain: `例句“${p.src}”用了这个句式，仿写应为“${p.right}”。`,
      difficulty: 3,
      rarity: rarityFor(i % 3 === 0 ? 'tricky' : 'core'), source: 'new',
      tags: ['句子仿写', '二年级下册'],
    });
  }
  return qs;
}

/** u5：看图写话 */
function g2s2u5(rng, st, N = 44) {
  const SCENES = [
    {pic: '图上是一个小朋友在帮妈妈洗碗。',
     right: '小明吃完饭后帮妈妈洗碗，妈妈夸他真懂事。',
     wrong: ['小朋友在吃饭。', '妈妈在洗碗。', '小朋友在看电视。']},
    {pic: '图上是一群小朋友在操场上打球。',
     right: '下课了，同学们在操场上打球，玩得真开心。',
     wrong: ['同学们在教室里读书。', '操场很大。', '同学们回家了。']},
    {pic: '图上是一个小朋友扶老奶奶过马路。',
     right: '小红看到老奶奶过马路，赶紧上前扶着她。',
     wrong: ['老奶奶在散步。', '小红在马路上走。', '马路上车很多。']},
    {pic: '图上是一个小朋友在给花浇水。',
     right: '小花每天给花浇水，花儿开得更艳了。',
     wrong: ['花很漂亮。', '小朋友在浇花的水。', '花园里有花。']},
    {pic: '图上是一个小朋友在图书馆看书。',
     right: '周末，小刚去图书馆看书，看得入迷了。',
     wrong: ['图书馆很大。', '小刚在家里。', '书很多。']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const s = pick(rng, SCENES);
    const c = choices(rng, s.right, s.wrong);
    qs.push({
      id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s2', unit: 'u5', subject: 'chinese', grade: 2,
      type: 'choice', point: 'picture_writing',
      stem: `${s.pic}下面哪句话最合适？`,
      options: c.options, answer: c.answer,
      explain: `图意是“${s.pic}”，最合适的表达是“${s.right}”。`,
      difficulty: 2,
      rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['看图写话', '二年级下册'],
    });
  }
  return qs;
}

/** u6：古诗 */
function g2s2u6(rng, st, N = 44) {
  const POEMS = [
    {title: '《村居》', author: '高鼎', lines: ['草长莺飞二月天', '拂堤杨柳醉春烟', '儿童散学归来早', '忙趁东风放纸鸢']},
    {title: '《咏柳》', author: '贺知章', lines: ['碧玉妆成一树高', '万条垂下绿丝绦', '不知细叶谁裁出', '二月春风似剪刀']},
    {title: '《晓出净慈寺送林子方》', author: '杨万里', lines: ['毕竟西湖六月中', '风光不与四时同', '接天莲叶无穷碧', '映日荷花别样红']},
    {title: '《绝句》', author: '杜甫', lines: ['两个黄鹂鸣翠柳', '一行白鹭上青天', '窗含西岭千秋雪', '门泊东吴万里船']},
    {title: '《赠汪伦》', author: '李白', lines: ['李白乘舟将欲行', '忽闻岸上踏歌声', '桃花潭水深千尺', '不及汪伦送我情']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const poem = pick(rng, POEMS);
    const idx = Math.floor(rng() * poem.lines.length);
    const correct = poem.lines[idx];
    const pool = POEMS.filter(p => p.title !== poem.title).map(p => p.lines[idx % p.lines.length]);
    const c = choices(rng, correct, pool);
    qs.push({
      id: `yw-g2-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g2-s2', unit: 'u6', subject: 'chinese', grade: 2,
      type: 'choice', point: 'poem_g2s2',
      stem: `${poem.title}（${poem.author}）中，第 ${idx + 1} 句是？`,
      options: c.options, answer: c.answer,
      explain: `${poem.title}${poem.author}：${poem.lines.join('，')}。第 ${idx + 1} 句是“${correct}”。`,
      difficulty: 2,
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['古诗', '二年级下册'],
    });
  }
  return qs;
}

// ============================================================ 组装

function buildPack(semester, seed) {
  const rng = makeRng(seed + 200 + semester);
  const st = { n: 1 };
  const isS1 = semester === 1;
  const packId = isS1 ? 'yw-g2-s1' : 'yw-g2-s2';

  const questions = isS1
    ? [g2s1u1(rng, st), g2s1u2(rng, st), g2s1u3(rng, st), g2s1u4(rng, st), g2s1u5(rng, st)].flat()
    : [g2s2u1(rng, st), g2s2u2(rng, st), g2s2u3(rng, st), g2s2u4(rng, st), g2s2u5(rng, st), g2s2u6(rng, st)].flat();

  const UNITS = isS1
    ? [
        {id: 'u1', name: '识字', codename: '代号：字库侦查'},
        {id: 'u2', name: '近反义词', codename: '代号：词义对位'},
        {id: 'u3', name: '量词', codename: '代号：计量匹配'},
        {id: 'u4', name: '把字句和被字句', codename: '代号：句式转换'},
        {id: 'u5', name: '古诗', codename: '代号：诗行锁定'},
      ]
    : [
        {id: 'u1', name: '识字', codename: '代号：字库纵深'},
        {id: 'u2', name: '多音字', codename: '代号：异读识别'},
        {id: 'u3', name: '成语启蒙', codename: '代号：成语解码'},
        {id: 'u4', name: '句子仿写', codename: '代号：句式复刻'},
        {id: 'u5', name: '看图写话', codename: '代号：图意研判'},
        {id: 'u6', name: '古诗', codename: '代号：诗文校验'},
      ];

  return {
    id: packId,
    name: `语文·二年级${isS1 ? '上' : '下'}册`,
    subject: 'chinese',
    grade: 2,
    semester,
    batchDefault: 5,
    units: UNITS.map(u => ({...u, count: questions.filter(q => q.unit === u.id).length})),
    questions,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const seedIdx = argv.indexOf('--seed');
  const seed = seedIdx >= 0 ? Number(argv[seedIdx + 1]) : 20261203;
  const dryRun = argv.includes('--dry-run');

  const packs = [buildPack(1, seed), buildPack(2, seed)];
  let total = 0;

  for (const p of packs) {
    console.log();
    console.log(`  题包 ${p.id}（${p.name}）共 ${p.questions.length} 题`);
    for (const u of p.units) {
      const types = {};
      for (const q of p.questions.filter(x => x.unit === u.id)) {
        types[q.type] = (types[q.type] || 0) + 1;
      }
      console.log(`    ${u.id} ${u.name}: ${u.count} 题  ${JSON.stringify(types)}`);
    }
    const empty = p.units.filter(u => u.count === 0);
    if (empty.length) console.log(`    [WARN] 空白单元: ${empty.map(u => u.id).join(', ')}`);
    total += p.questions.length;
  }
  console.log();
  console.log(`  合计 ${total} 题，seed=${seed}`);

  if (dryRun) {
    console.log('  --dry-run：未写文件。');
    return 0;
  }
  mkdirSync(OUT_DIR, {recursive: true});
  for (const p of packs) {
    const target = path.join(OUT_DIR, `${p.id}.json`);
    writeFileSync(target, JSON.stringify(p, null, 1) + '\n', 'utf8');
    console.log(`  已写入 ${path.relative(REPO, target)}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
