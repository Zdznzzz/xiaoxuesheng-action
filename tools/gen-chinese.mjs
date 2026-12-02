#!/usr/bin/env node
/**
 * 语文题包生成器（需求文档 §5.4 语文 9 类题型，M1 首批）。
 *
 * 生成「语文·一年级上册」的 5 个单元：
 *   u1 汉语拼音（一）    u2 汉语拼音（二）   u3 识字（一）
 *   u4 笔画笔顺          u5 偏旁部首
 *
 * 题库来源（§13.7）：手工自建字表 + 程序化组卷。
 * 字表取自一年级上册常用字，拼音为教材标准读音。
 *
 * 用法:
 *   node tools/gen-chinese.mjs
 *   node tools/gen-chinese.mjs --seed 42 --dry-run
 */

import {writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeRng} from './gen-calc.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO, 'godot', 'data', 'packs');
export const PACK_ID = 'yw-g1-s1';

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

/** 一年级上册识字表（节选，含拼音） */
const CHARS = [
  {c: '天', p: 'tiān', tone: 1, shengmu: 't', yunmu: 'ian'},
  {c: '地', p: 'dì', tone: 4, shengmu: 'd', yunmu: 'i'},
  {c: '人', p: 'rén', tone: 2, shengmu: 'r', yunmu: 'en'},
  {c: '你', p: 'nǐ', tone: 3, shengmu: 'n', yunmu: 'i'},
  {c: '我', p: 'wǒ', tone: 3, shengmu: 'w', yunmu: 'o'},
  {c: '他', p: 'tā', tone: 1, shengmu: 't', yunmu: 'a'},
  {c: '一', p: 'yī', tone: 1, shengmu: 'y', yunmu: 'i'},
  {c: '二', p: 'èr', tone: 4, shengmu: '', yunmu: 'er'},
  {c: '三', p: 'sān', tone: 1, shengmu: 's', yunmu: 'an'},
  {c: '上', p: 'shàng', tone: 4, shengmu: 'sh', yunmu: 'ang'},
  {c: '下', p: 'xià', tone: 4, shengmu: 'x', yunmu: 'ia'},
  {c: '大', p: 'dà', tone: 4, shengmu: 'd', yunmu: 'a'},
  {c: '小', p: 'xiǎo', tone: 3, shengmu: 'x', yunmu: 'iao'},
  {c: '多', p: 'duō', tone: 1, shengmu: 'd', yunmu: 'uo'},
  {c: '少', p: 'shǎo', tone: 3, shengmu: 'sh', yunmu: 'ao'},
  {c: '口', p: 'kǒu', tone: 3, shengmu: 'k', yunmu: 'ou'},
  {c: '手', p: 'shǒu', tone: 3, shengmu: 'sh', yunmu: 'ou'},
  {c: '足', p: 'zú', tone: 2, shengmu: 'z', yunmu: 'u'},
  {c: '日', p: 'rì', tone: 4, shengmu: 'r', yunmu: 'i'},
  {c: '月', p: 'yuè', tone: 4, shengmu: 'y', yunmu: 'ue'},
  {c: '水', p: 'shuǐ', tone: 3, shengmu: 'sh', yunmu: 'ui'},
  {c: '火', p: 'huǒ', tone: 3, shengmu: 'h', yunmu: 'uo'},
  {c: '山', p: 'shān', tone: 1, shengmu: 'sh', yunmu: 'an'},
  {c: '石', p: 'shí', tone: 2, shengmu: 'sh', yunmu: 'i'},
  {c: '田', p: 'tián', tone: 2, shengmu: 't', yunmu: 'ian'},
  {c: '土', p: 'tǔ', tone: 3, shengmu: 't', yunmu: 'u'},
  {c: '木', p: 'mù', tone: 4, shengmu: 'm', yunmu: 'u'},
  {c: '禾', p: 'hé', tone: 2, shengmu: 'h', yunmu: 'e'},
  {c: '竹', p: 'zhú', tone: 2, shengmu: 'zh', yunmu: 'u'},
  {c: '花', p: 'huā', tone: 1, shengmu: 'h', yunmu: 'ua'},
  {c: '鸟', p: 'niǎo', tone: 3, shengmu: 'n', yunmu: 'iao'},
  {c: '虫', p: 'chóng', tone: 2, shengmu: 'ch', yunmu: 'ong'},
  {c: '马', p: 'mǎ', tone: 3, shengmu: 'm', yunmu: 'a'},
  {c: '牛', p: 'niú', tone: 2, shengmu: 'n', yunmu: 'iu'},
  {c: '羊', p: 'yáng', tone: 2, shengmu: 'y', yunmu: 'ang'},
  {c: '猫', p: 'māo', tone: 1, shengmu: 'm', yunmu: 'ao'},
  {c: '狗', p: 'gǒu', tone: 3, shengmu: 'g', yunmu: 'ou'},
  {c: '鱼', p: 'yú', tone: 2, shengmu: 'y', yunmu: 'u'},
  {c: '白', p: 'bái', tone: 2, shengmu: 'b', yunmu: 'ai'},
  {c: '黑', p: 'hēi', tone: 1, shengmu: 'h', yunmu: 'ei'},
  {c: '红', p: 'hóng', tone: 2, shengmu: 'h', yunmu: 'ong'},
  {c: '黄', p: 'huáng', tone: 2, shengmu: 'h', yunmu: 'uang'},
  {c: '蓝', p: 'lán', tone: 2, shengmu: 'l', yunmu: 'an'},
  {c: '绿', p: 'lǜ', tone: 4, shengmu: 'l', yunmu: 'v'},
  {c: '爸', p: 'bà', tone: 4, shengmu: 'b', yunmu: 'a'},
  {c: '妈', p: 'mā', tone: 1, shengmu: 'm', yunmu: 'a'},
  {c: '爷', p: 'yé', tone: 2, shengmu: 'y', yunmu: 'e'},
  {c: '奶', p: 'nǎi', tone: 3, shengmu: 'n', yunmu: 'ai'},
  {c: '哥', p: 'gē', tone: 1, shengmu: 'g', yunmu: 'e'},
  {c: '姐', p: 'jiě', tone: 3, shengmu: 'j', yunmu: 'ie'},
  {c: '弟', p: 'dì', tone: 4, shengmu: 'd', yunmu: 'i'},
  {c: '妹', p: 'mèi', tone: 4, shengmu: 'm', yunmu: 'ei'},
  {c: '书', p: 'shū', tone: 1, shengmu: 'sh', yunmu: 'u'},
  {c: '本', p: 'běn', tone: 3, shengmu: 'b', yunmu: 'en'},
  {c: '笔', p: 'bǐ', tone: 3, shengmu: 'b', yunmu: 'i'},
  {c: '纸', p: 'zhǐ', tone: 3, shengmu: 'zh', yunmu: 'i'},
  {c: '尺', p: 'chǐ', tone: 3, shengmu: 'ch', yunmu: 'i'},
  {c: '飞', p: 'fēi', tone: 1, shengmu: 'f', yunmu: 'ei'},
  {c: '走', p: 'zǒu', tone: 3, shengmu: 'z', yunmu: 'ou'},
  {c: '跑', p: 'pǎo', tone: 3, shengmu: 'p', yunmu: 'ao'},
  {c: '跳', p: 'tiào', tone: 4, shengmu: 't', yunmu: 'iao'},
  {c: '看', p: 'kàn', tone: 4, shengmu: 'k', yunmu: 'an'},
  {c: '听', p: 'tīng', tone: 1, shengmu: 't', yunmu: 'ing'},
  {c: '说', p: 'shuō', tone: 1, shengmu: 'sh', yunmu: 'uo'},
  {c: '读', p: 'dú', tone: 2, shengmu: 'd', yunmu: 'u'},
  {c: '写', p: 'xiě', tone: 3, shengmu: 'x', yunmu: 'ie'},
];

/** 偏旁部首归类表 */
const RADICALS = [
  {radical: '亻', name: '单人旁', chars: ['你', '他', '们', '休']},
  {radical: '氵', name: '三点水', chars: ['江', '河', '海', '汉']},
  {radical: '木', name: '木字旁', chars: ['林', '树', '枝', '根']},
  {radical: '口', name: '口字旁', chars: ['吃', '叫', '唱', '吹']},
];

/** 笔画笔顺表 */
const STROKES = [
  {c: '天', strokes: ['横', '横', '撇', '捺']},
  {c: '人', strokes: ['撇', '捺']},
  {c: '大', strokes: ['横', '撇', '捺']},
  {c: '上', strokes: ['竖', '横', '横']},
  {c: '口', strokes: ['竖', '横折', '横']},
  {c: '日', strokes: ['竖', '横折', '横', '横']},
  {c: '山', strokes: ['竖', '竖折', '竖']},
  {c: '小', strokes: ['竖钩', '撇', '点']},
];

const ALL_STROKE_NAMES = ['横', '竖', '撇', '捺', '点', '横折', '竖钩', '竖折'];

const makeId = n => `yw-g1-${String(n).padStart(4, '0')}`;

/** u1：看汉字选拼音（choice） */
function genUnit1(rng, state) {
  const qs = [];
  for (let i = 0; i < 52; i++) {
    const item = CHARS[i % CHARS.length];
    const opts = new Set([item.p]);
    while (opts.size < 4) {
      const other = pick(rng, CHARS);
      if (other.p !== item.p) opts.add(other.p);
    }
    const list = [...opts];
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u1',
      subject: 'chinese',
      grade: 1,
      type: 'choice',
      point: 'pinyin_read',
      stem: `给“${item.c}”字选择正确的拼音`,
      options: list,
      answer: list.indexOf(item.p),
      explain: `“${item.c}”读 ${item.p}，第${'一二三四'[item.tone - 1]}声。`,
      difficulty: item.tone === 3 ? 2 : 1,
      rarity: item.tone === 3 ? 'purple' : i % 3 === 0 ? 'blue' : 'green',
      source: 'new',
      tags: ['拼音', '一年级上册'],
    });
  }
  return qs;
}

/** u2：看拼音选汉字（choice） */
function genUnit2(rng, state) {
  const qs = [];
  for (let i = 0; i < 52; i++) {
    const item = CHARS[(i * 7) % CHARS.length];
    const opts = new Set([item.c]);
    while (opts.size < 4) {
      const other = pick(rng, CHARS);
      if (other.c !== item.c) opts.add(other.c);
    }
    const list = [...opts];
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u2',
      subject: 'chinese',
      grade: 1,
      type: 'choice',
      point: 'pinyin_write',
      stem: `“${item.p}”是哪个字？`,
      options: list,
      answer: list.indexOf(item.c),
      explain: `${item.p} 对应“${item.c}”字。`,
      difficulty: 1,
      rarity: i % 4 === 0 ? 'blue' : 'green',
      source: 'new',
      tags: ['拼音', '识字', '一年级上册'],
    });
  }
  return qs;
}

/** u3：拼音拼一拼（drag_build：声母 + 韵母 + 声调） */
function genUnit3(rng, state) {
  const withShengmu = CHARS.filter(c => c.shengmu);
  const qs = [];
  const shengmuPool = [...new Set(CHARS.map(c => c.shengmu).filter(Boolean))];
  const yunmuPool = [...new Set(CHARS.map(c => c.yunmu))];
  for (let i = 0; i < 52; i++) {
    const item = withShengmu[i % withShengmu.length];
    const sm = new Set([item.shengmu]);
    while (sm.size < 3) sm.add(pick(rng, shengmuPool));
    const ym = new Set([item.yunmu]);
    while (ym.size < 3) ym.add(pick(rng, yunmuPool));
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u3',
      subject: 'chinese',
      grade: 1,
      type: 'drag_build',
      point: 'pinyin_build',
      stem: `拼出“${item.c}”的拼音`,
      slots: ['声母', '韵母', '声调'],
      options: {
        声母: [...sm],
        韵母: [...ym],
        声调: ['1', '2', '3', '4'],
      },
      answer: [item.shengmu, item.yunmu, String(item.tone)],
      explain: `“${item.c}”读 ${item.p}：声母 ${item.shengmu} + 韵母 ${item.yunmu} + 第${'一二三四'[item.tone - 1]}声。`,
      difficulty: 2,
      rarity: i % 5 === 0 ? 'purple' : 'blue',
      source: 'new',
      tags: ['拼音拼读', '一年级上册'],
    });
  }
  return qs;
}

/** u4：笔画笔顺排序（drag_sort） */
function genUnit4(rng, state) {
  const qs = [];
  for (let i = 0; i < 52; i++) {
    const item = STROKES[i % STROKES.length];
    // 打乱作为题面 items，答案为正确顺序
    const shuffled = [...item.strokes];
    for (let k = shuffled.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u4',
      subject: 'chinese',
      grade: 1,
      type: 'drag_sort',
      point: 'stroke_order',
      stem: `把“${item.c}”字的笔画按笔顺排好`,
      items: shuffled,
      answer: item.strokes,
      explain: `“${item.c}”共 ${item.strokes.length} 画，笔顺是：${item.strokes.join('、')}。`,
      difficulty: item.strokes.length > 3 ? 2 : 1,
      rarity: item.strokes.length > 3 ? 'purple' : 'green',
      source: 'new',
      tags: ['笔画笔顺', '一年级上册'],
    });
  }
  return qs;
}

/** u5：偏旁部首归类（choice：选出属于某偏旁的字） */
function genUnit5(rng, state) {
  const qs = [];
  for (let i = 0; i < 52; i++) {
    const group = RADICALS[i % RADICALS.length];
    const correct = pick(rng, group.chars);
    const opts = new Set([correct]);
    // 干扰项从其他偏旁组取，保证只有一个属于目标偏旁
    for (const other of RADICALS) {
      if (other.radical === group.radical) continue;
      for (const ch of other.chars) {
        if (opts.size < 4) opts.add(ch);
      }
    }
    const list = [...opts];
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u5',
      subject: 'chinese',
      grade: 1,
      type: 'choice',
      point: 'radical_group',
      stem: `下面哪个字是${group.name}（${group.radical}）？`,
      options: list,
      answer: list.indexOf(correct),
      explain: `“${correct}”是${group.name}（${group.radical}）。`,
      difficulty: 2,
      rarity: i % 4 === 0 ? 'purple' : 'green',
      source: 'new',
      tags: ['偏旁部首', '一年级上册'],
    });
  }
  return qs;
}

export function buildPack(seed = 20261202) {
  const rng = makeRng(seed);
  const state = {n: 1};
  const questions = [
    ...genUnit1(rng, state),
    ...genUnit2(rng, state),
    ...genUnit3(rng, state),
    ...genUnit4(rng, state),
    ...genUnit5(rng, state),
  ];

  const units = [
    {id: 'u1', name: '汉语拼音（一）', codename: '代号：拼音突袭'},
    {id: 'u2', name: '汉语拼音（二）', codename: '代号：音节校准'},
    {id: 'u3', name: '拼一拼', codename: '代号：声调破译'},
    {id: 'u4', name: '笔画笔顺', codename: '代号：笔顺突进'},
    {id: 'u5', name: '偏旁部首', codename: '代号：部首归位'},
  ].map(u => ({...u, count: questions.filter(q => q.unit === u.id).length}));

  return {
    id: PACK_ID,
    name: '语文·一年级上册',
    subject: 'chinese',
    grade: 1,
    semester: 1,
    batchDefault: 5,
    units,
    questions,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const seedIdx = argv.indexOf('--seed');
  const seed = seedIdx >= 0 ? Number(argv[seedIdx + 1]) : 20261202;
  const dryRun = argv.includes('--dry-run');
  const pack = buildPack(seed);

  console.log();
  console.log(`  题包 ${pack.id}（${pack.name}）`);
  console.log(`  总计 ${pack.questions.length} 题`);
  for (const u of pack.units) console.log(`    ${u.id} ${u.name}: ${u.count} 题`);
  const byType = {};
  for (const q of pack.questions) byType[q.type] = (byType[q.type] || 0) + 1;
  console.log(`    题型: ${JSON.stringify(byType)}`);
  console.log(`    seed: ${seed}`);

  if (dryRun) {
    console.log('\n  --dry-run：未写文件。');
    return 0;
  }
  mkdirSync(OUT_DIR, {recursive: true});
  const target = path.join(OUT_DIR, `${pack.id}.json`);
  writeFileSync(target, JSON.stringify(pack, null, 1) + '\n', 'utf8');
  console.log(`\n  已写入 ${path.relative(REPO, target)}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
