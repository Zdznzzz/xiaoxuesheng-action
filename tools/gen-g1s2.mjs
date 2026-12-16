#!/usr/bin/env node
/**
 * 一年级下册题包生成器（语文 + 数学）。
 *
 * 知识点来源：requirements/小学生行动-需求文档.md §5.2 / §5.3（不臆造）
 *   语文一年级下：拼音巩固、识字（累计约 700 字）、词语搭配、简单句子、朗读背诵
 *   数学一年级下：100 以内数的认识、100 以内加减、认识人民币、找规律
 *
 * id 带学期位保证全局唯一：yw-g1-s2-0001 / sx-g1-s2-0001
 *
 * 用法:
 *   node tools/gen-g1s2.mjs
 *   node tools/gen-g1s2.mjs --seed 42 --dry-run
 */

import {writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeRng} from './gen-calc.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO, 'godot', 'data', 'packs');

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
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

function choices(rng, correct, pool) {
  const set = new Set([String(correct)]);
  for (const d of shuffle(rng, pool)) {
    if (set.size >= 4) break;
    if (!set.has(String(d))) set.add(String(d));
  }
  const list = shuffle(rng, [...set]);
  return {options: list, answer: list.indexOf(String(correct))};
}

// ============================================================ 语文一年级下

/** 识字表（一年级下册常用字） */
const CHARS = [
  {c: '春', p: 'chūn'}, {c: '风', p: 'fēng'}, {c: '花', p: 'huā'}, {c: '草', p: 'cǎo'},
  {c: '柳', p: 'liǔ'}, {c: '树', p: 'shù'}, {c: '鸟', p: 'niǎo'}, {c: '虫', p: 'chóng'},
  {c: '牛', p: 'niú'}, {c: '羊', p: 'yáng'}, {c: '马', p: 'mǎ'}, {c: '鱼', p: 'yú'},
  {c: '猫', p: 'māo'}, {c: '狗', p: 'gǒu'}, {c: '兔', p: 'tù'}, {c: '鸡', p: 'jī'},
  {c: '河', p: 'hé'}, {c: '江', p: 'jiāng'}, {c: '海', p: 'hǎi'}, {c: '湖', p: 'hú'},
  {c: '红', p: 'hóng'}, {c: '黄', p: 'huáng'}, {c: '蓝', p: 'lán'}, {c: '绿', p: 'lǜ'},
  {c: '白', p: 'bái'}, {c: '黑', p: 'hēi'}, {c: '高', p: 'gāo'}, {c: '矮', p: 'ǎi'},
  {c: '快', p: 'kuài'}, {c: '慢', p: 'màn'}, {c: '多', p: 'duō'}, {c: '少', p: 'shǎo'},
];

/** u1 拼音巩固：声母/韵母/整体认读 */
function ywU1(rng, st, N = 48) {
  const qs = [];
  const SHENGMU = ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's', 'y', 'w'];
  const YUNMU = ['a', 'o', 'e', 'i', 'u', 'ü', 'ai', 'ei', 'ui', 'ao', 'ou', 'iu', 'ie', 'üe', 'er', 'an', 'en', 'in', 'un', 'ün', 'ang', 'eng', 'ing', 'ong'];
  const ZHENGTI = ['zhi', 'chi', 'shi', 'ri', 'zi', 'ci', 'si', 'yi', 'wu', 'yu', 'ye', 'yue', 'yuan', 'yin', 'yun', 'ying'];

  for (let i = 0; i < N; i++) {
    const kind = i % 3;
    if (kind === 0) {
      const correct = pick(rng, SHENGMU);
      const c = choices(rng, correct, SHENGMU.filter(x => x !== correct));
      qs.push({
        id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g1-s2', unit: 'u1', subject: 'chinese', grade: 1,
        type: 'choice', point: 'shengmu',
        stem: `下面哪个是声母？`,
        options: c.options, answer: c.answer,
        explain: `「${correct}」是声母。声母共 23 个。`,
        difficulty: 1,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['拼音巩固', '一年级下册'],
      });
    } else if (kind === 1) {
      const correct = pick(rng, YUNMU);
      const c = choices(rng, correct, YUNMU.filter(x => x !== correct));
      qs.push({
        id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g1-s2', unit: 'u1', subject: 'chinese', grade: 1,
        type: 'choice', point: 'yunmu',
        stem: `下面哪个是韵母？`,
        options: c.options, answer: c.answer,
        explain: `「${correct}」是韵母。韵母共 24 个。`,
        difficulty: 1,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['拼音巩固', '一年级下册'],
      });
    } else {
      const correct = pick(rng, ZHENGTI);
      const c = choices(rng, correct, ZHENGTI.filter(x => x !== correct));
      qs.push({
        id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'yw-g1-s2', unit: 'u1', subject: 'chinese', grade: 1,
        type: 'choice', point: 'zhengtiren',
        stem: `下面哪个是整体认读音节？`,
        options: c.options, answer: c.answer,
        explain: `「${correct}」是整体认读音节，整体认读共 16 个。`,
        difficulty: 2,
        rarity: rarityFor('core'), source: 'new',
        tags: ['拼音巩固', '一年级下册'],
      });
    }
  }
  return qs;
}

/** u2 识字 */
function ywU2(rng, st, N = 48) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const item = CHARS[i % CHARS.length];
    const c = choices(rng, item.p, CHARS.filter(x => x.p !== item.p).map(x => x.p));
    qs.push({
      id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g1-s2', unit: 'u2', subject: 'chinese', grade: 1,
      type: 'choice', point: 'literacy_g1s2',
      stem: `“${item.c}”读音正确的是哪个？`,
      options: c.options, answer: c.answer,
      explain: `“${item.c}”读 ${item.p}。`,
      difficulty: 1,
      rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['识字', '一年级下册'],
    });
  }
  return qs;
}

/** u3 词语搭配 */
function ywU3(rng, st, N = 48) {
  const PAIRS = [
    {a: '弯弯的', b: '月亮', wrong: ['太阳', '石头', '火']},
    {a: '红红的', b: '太阳', wrong: ['月亮', '水', '草']},
    {a: '绿绿的', b: '小草', wrong: ['太阳', '石头', '雪']},
    {a: '白白的', b: '雪花', wrong: ['小草', '石头', '火']},
    {a: '高高的', b: '大树', wrong: ['小草', '水', '云']},
    {a: '清清的', b: '河水', wrong: ['石头', '火', '雪']},
    {a: '蓝蓝的', b: '天空', wrong: ['小草', '石头', '火']},
    {a: '圆圆的', b: '皮球', wrong: ['方桌', '长凳', '门']},
    {a: '甜甜的', b: '糖果', wrong: ['辣椒', '盐', '药']},
    {a: '亮亮的', b: '星星', wrong: ['黑洞', '影子', '夜']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const p = pick(rng, PAIRS);
    const c = choices(rng, p.b, p.wrong);
    qs.push({
      id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g1-s2', unit: 'u3', subject: 'chinese', grade: 1,
      type: 'choice', point: 'word_collocation',
      stem: `${p.a}（　）`,
      options: c.options, answer: c.answer,
      explain: `应该说「${p.a}${p.b}」。`,
      difficulty: 1,
      rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
      tags: ['词语搭配', '一年级下册'],
    });
  }
  return qs;
}

/** u4 简单句子 */
function ywU4(rng, st, N = 48) {
  const SENTS = [
    {q: '下面哪句话是完整的句子？', right: '小鸟在天上飞。', wrong: ['小鸟天上。', '在天上飞。', '小鸟飞天上在。']},
    {q: '下面哪句话标点正确？', right: '你今天开心吗？', wrong: ['你今天开心吗。', '你今天开心吗！', '你今天开心吗']},
    {q: '下面哪句话用词正确？', right: '我有一只小狗。', wrong: ['我有一匹小狗。', '我有一头小狗。', '我有一张小狗。']},
    {q: '下面哪句话是问句？', right: '你去哪里？', wrong: ['我去学校。', '你去学校了。', '学校很漂亮。']},
    {q: '「花开了。」这句话写的是什么？', right: '花的状态', wrong: ['人的动作', '地点', '时间']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const s = pick(rng, SENTS);
    const c = choices(rng, s.right, s.wrong);
    qs.push({
      id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g1-s2', unit: 'u4', subject: 'chinese', grade: 1,
      type: 'choice', point: 'simple_sentence',
      stem: s.q,
      options: c.options, answer: c.answer,
      explain: `正确的是「${s.right}」。`,
      difficulty: 2,
      rarity: rarityFor(i % 4 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['简单句子', '一年级下册'],
    });
  }
  return qs;
}

/** u5 朗读背诵 */
function ywU5(rng, st, N = 48) {
  const POEMS = [
    {title: '《春晓》', author: '孟浩然', lines: ['春眠不觉晓', '处处闻啼鸟', '夜来风雨声', '花落知多少']},
    {title: '《静夜思》', author: '李白', lines: ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡']},
    {title: '《咏鹅》', author: '骆宾王', lines: ['鹅，鹅，鹅', '曲项向天歌', '白毛浮绿水', '红掌拨清波']},
    {title: '《悯农》', author: '李绅', lines: ['锄禾日当午', '汗滴禾下土', '谁知盘中餐', '粒粒皆辛苦']},
    {title: '《画》', author: '王维', lines: ['远看山有色', '近听水无声', '春去花还在', '人来鸟不惊']},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const poem = pick(rng, POEMS);
    const idx = Math.floor(rng() * poem.lines.length);
    const correct = poem.lines[idx];
    const pool = POEMS.filter(p => p.title !== poem.title).map(p => p.lines[idx % p.lines.length]);
    const c = choices(rng, correct, pool);
    qs.push({
      id: `yw-g1-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'yw-g1-s2', unit: 'u5', subject: 'chinese', grade: 1,
      type: 'choice', point: 'poem_recite',
      stem: `${poem.title}（${poem.author}）中，第 ${idx + 1} 句是？`,
      options: c.options, answer: c.answer,
      explain: `${poem.title}${poem.author}：${poem.lines.join('，')}。第 ${idx + 1} 句是「${correct}」。`,
      difficulty: 2,
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic'), source: 'new',
      tags: ['朗读背诵', '一年级下册'],
    });
  }
  return qs;
}

// ============================================================ 数学一年级下

/** u1 100以内数的认识 */
function sxU1(rng, st, N = 55) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    if (i % 2 === 0) {
      const n = randInt(rng, 10, 99);
      const tens = Math.floor(n / 10);
      const c = choices(rng, tens, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== tens));
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u1', subject: 'math', grade: 1,
        type: 'choice', point: 'number_100_tens',
        stem: `${n} 的十位上是几？`,
        options: c.options, answer: c.answer,
        explain: `${n} 的十位是 ${tens}，个位是 ${n % 10}。`,
        difficulty: 1,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['100以内数的认识', '一年级下册'],
      });
    } else {
      const tens = randInt(rng, 1, 9);
      const ones = randInt(rng, 0, 9);
      const n = tens * 10 + ones;
      const c = choices(rng, n, [n + 10, n - 10, n + 1, n - 1, n + 9]);
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u1', subject: 'math', grade: 1,
        type: 'choice', point: 'number_100_compose',
        stem: `${tens} 个十和 ${ones} 个一组成的数是多少？`,
        options: c.options, answer: c.answer,
        explain: `${tens} 个十是 ${tens * 10}，${ones} 个一是 ${ones}，合起来是 ${n}。`,
        difficulty: 2,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['100以内数的认识', '一年级下册'],
      });
    }
  }
  return qs;
}

/** u2 100以内加减 */
function sxU2(rng, st, N = 60) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const isAdd = i % 2 === 0;
    let a, b, ans;
    if (isAdd) {
      a = randInt(rng, 10, 80);
      b = randInt(rng, 1, 99 - a);
      ans = a + b;
    } else {
      a = randInt(rng, 20, 99);
      b = randInt(rng, 1, a - 1);
      ans = a - b;
    }
    qs.push({
      id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g1-s2', unit: 'u2', subject: 'math', grade: 1,
      type: 'calc', point: isAdd ? 'add_100' : 'sub_100',
      stem: `${a} ${isAdd ? '+' : '−'} ${b} = ?`,
      answer: String(ans),
      explain: isAdd
        ? `${a} + ${b}：个位 ${a % 10} + ${b % 10} = ${(a % 10) + (b % 10)}，结果是 ${ans}。`
        : `${a} − ${b}：个位 ${a % 10} − ${b % 10}${(a % 10) < (b % 10) ? '（需退位）' : ''}，结果是 ${ans}。`,
      difficulty: ans > 50 ? 2 : 1,
      input: 'numeric_keypad',
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 4 === 0 ? 'core' : 'basic'),
      source: 'new',
      tags: [isAdd ? '100以内加法' : '100以内减法', '一年级下册'],
    });
  }
  return qs;
}

/** u3 认识人民币 */
function sxU3(rng, st, N = 55) {
  const qs = [];
  const ITEMS = [
    {name: '一支铅笔', price: 2}, {name: '一块橡皮', price: 1},
    {name: '一把尺子', price: 3}, {name: '一本本子', price: 5},
    {name: '一个面包', price: 8}, {name: '一瓶水', price: 2},
  ];
  for (let i = 0; i < N; i++) {
    if (i % 3 === 2) {
      // 元角换算：1 元 = 10 角
      const yuan = randInt(rng, 1, 9);
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u3', subject: 'math', grade: 1,
        type: 'calc', point: 'yuan_jiao',
        stem: `${yuan} 元 = ? 角`,
        answer: String(yuan * 10),
        explain: `1 元 = 10 角，所以 ${yuan} 元 = ${yuan} × 10 = ${yuan * 10} 角。`,
        difficulty: 2, input: 'numeric_keypad',
        rarity: rarityFor('core'), source: 'new',
        tags: ['认识人民币', '一年级下册'],
      });
    } else {
      const it = pick(rng, ITEMS);
      const pay = it.price + randInt(rng, 1, 5);
      const change = pay - it.price;
      const c = choices(rng, change, [change + 1, change - 1, pay, it.price]);
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u3', subject: 'math', grade: 1,
        type: 'choice', point: 'change_calc',
        stem: `买${it.name}要 ${it.price} 元，付了 ${pay} 元，应找回多少元？`,
        options: c.options, answer: c.answer,
        explain: `${pay} − ${it.price} = ${change}，所以找回 ${change} 元。`,
        difficulty: 2,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['认识人民币', '一年级下册'],
      });
    }
  }
  return qs;
}

/** u4 找规律 */
function sxU4(rng, st, N = 50) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const kind = i % 3;
    if (kind === 0) {
      // 等差数列
      const start = randInt(rng, 1, 20);
      const step = randInt(rng, 2, 5);
      const seq = [start, start + step, start + step * 2, start + step * 3];
      const ans = start + step * 4;
      const c = choices(rng, ans, [ans + step, ans - step, ans + 1, ans - 1]);
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u4', subject: 'math', grade: 1,
        type: 'choice', point: 'pattern_number',
        stem: `${seq.join('、')}、（　）`,
        options: c.options, answer: c.answer,
        explain: `每次加 ${step}：${seq[seq.length - 1]} + ${step} = ${ans}。`,
        difficulty: 2,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['找规律', '一年级下册'],
      });
    } else if (kind === 1) {
      // 递减
      const start = randInt(rng, 20, 40);
      const step = randInt(rng, 2, 5);
      const seq = [start, start - step, start - step * 2, start - step * 3];
      const ans = start - step * 4;
      const c = choices(rng, ans, [ans + step, ans - step, ans + 1, ans - 1]);
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u4', subject: 'math', grade: 1,
        type: 'choice', point: 'pattern_number',
        stem: `${seq.join('、')}、（　）`,
        options: c.options, answer: c.answer,
        explain: `每次减 ${step}：${seq[seq.length - 1]} − ${step} = ${ans}。`,
        difficulty: 2,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['找规律', '一年级下册'],
      });
    } else {
      // 图形规律
      const PATTERNS = [
        {seq: '○○△○○△○', ans: '○', explain: '规律是「两个圆一个三角」循环，接下来该填「○」。'},
        {seq: '□△□△□', ans: '△', explain: '规律是「方、三角」交替，接下来该填「△」。'},
        {seq: '○□○□○', ans: '□', explain: '规律是「圆、方」交替，接下来该填「□」。'},
        {seq: '△△○△△', ans: '○', explain: '规律是「两个三角一个圆」循环，接下来该填「○」。'},
      ];
      const p = pick(rng, PATTERNS);
      const c = choices(rng, p.ans, ['○', '△', '□', '☆'].filter(x => x !== p.ans));
      qs.push({
        id: `sx-g1-s2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g1-s2', unit: 'u4', subject: 'math', grade: 1,
        type: 'choice', point: 'pattern_shape',
        stem: `${p.seq}（　）`,
        options: c.options, answer: c.answer,
        explain: p.explain,
        difficulty: 1,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['找规律', '一年级下册'],
      });
    }
  }
  return qs;
}

// ============================================================ 组装

function buildChinese(seed) {
  const rng = makeRng(seed + 300);
  const st = {n: 1};
  const questions = [ywU1(rng, st), ywU2(rng, st), ywU3(rng, st), ywU4(rng, st), ywU5(rng, st)].flat();
  const UNITS = [
    {id: 'u1', name: '拼音巩固', codename: '代号：音节复核'},
    {id: 'u2', name: '识字', codename: '代号：字库补录'},
    {id: 'u3', name: '词语搭配', codename: '代号：搭配校准'},
    {id: 'u4', name: '简单句子', codename: '代号：句式整备'},
    {id: 'u5', name: '朗读背诵', codename: '代号：诗文复诵'},
  ];
  return {
    id: 'yw-g1-s2',
    name: '语文·一年级下册',
    subject: 'chinese', grade: 1, semester: 2, batchDefault: 5,
    units: UNITS.map(u => ({...u, count: questions.filter(q => q.unit === u.id).length})),
    questions,
  };
}

function buildMath(seed) {
  const rng = makeRng(seed + 400);
  const st = {n: 1};
  const questions = [sxU1(rng, st), sxU2(rng, st), sxU3(rng, st), sxU4(rng, st)].flat();
  const UNITS = [
    {id: 'u1', name: '100以内数的认识', codename: '代号：数位侦测'},
    {id: 'u2', name: '100以内加减', codename: '代号：百数推演'},
    {id: 'u3', name: '认识人民币', codename: '代号：币值核算'},
    {id: 'u4', name: '找规律', codename: '代号：序列识别'},
  ];
  return {
    id: 'sx-g1-s2',
    name: '数学·一年级下册',
    subject: 'math', grade: 1, semester: 2, batchDefault: 10,
    units: UNITS.map(u => ({...u, count: questions.filter(q => q.unit === u.id).length})),
    questions,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const seedIdx = argv.indexOf('--seed');
  const seed = seedIdx >= 0 ? Number(argv[seedIdx + 1]) : 20261203;
  const dryRun = argv.includes('--dry-run');

  const packs = [buildChinese(seed), buildMath(seed)];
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
