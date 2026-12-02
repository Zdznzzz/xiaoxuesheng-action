#!/usr/bin/env node
/**
 * 数学题包程序化生成器（需求文档 §5.4 数学 9 类题型）。
 *
 * 生成「数学·一年级上册」的 5 个单元：
 *   u1 10以内分与合    u2 20以内加减    u3 比大小
 *   u4 认识图形        u5 认识钟表
 *
 * 用法:
 *   node tools/gen-calc.mjs                 # 生成到 godot/data/packs
 *   node tools/gen-calc.mjs --seed 42       # 固定随机种子（可复现）
 *   node tools/gen-calc.mjs --dry-run       # 只打印统计，不写文件
 *
 * 设计约束：
 *   - 每题必须带 explain（需求 §6.2）
 *   - 带 point（知识点）、rarity（品级）、source（题源）
 *   - 确定性：同一 seed 必须产出完全相同的题包
 */

import {writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO, 'godot', 'data', 'packs');
export const PACK_ID = 'sx-g1-s1';

/** 可复现的伪随机数（mulberry32） */
export function makeRng(seed = 20261202) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

/** 按题源定品级（GDD §7.1：白=已熟练，绿=新题，蓝=核心，紫=易错，金=错题，红=综合） */
const rarityFor = (kind) =>
  ({basic: 'green', core: 'blue', tricky: 'purple', review: 'white'}[kind] || 'green');

function makeId(n) {
  return `sx-g1-${String(n).padStart(4, '0')}`;
}

/**
 * 单元 1：10 以内分与合（drag_sort 形式：把数字拖进两个框）
 * 交互简化为 choice：选出能凑成 10 的数
 */
function genUnit1(rng, state) {
  const qs = [];
  const points = ['decompose_10', 'compose_10'];
  for (let i = 0; i < 36; i++) {
    const target = pick(rng, [5, 6, 7, 8, 9, 10]);
    const a = randInt(rng, 1, target - 1);
    const b = target - a;
    const kind = i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic';
    // 干扰项：与正确答案相邻的数
    const opts = new Set([b]);
    while (opts.size < 4) {
      const d = b + randInt(rng, -2, 2);
      if (d >= 0 && d !== b && d <= 10) opts.add(d);
      else opts.add(randInt(rng, 0, 10));
    }
    const list = [...opts];
    // 打乱
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u1',
      subject: 'math',
      grade: 1,
      type: 'choice',
      point: pick(rng, points),
      stem: `${a} 和几合起来是 ${target}？`,
      options: list.map(String),
      answer: list.indexOf(b),
      explain: `${a} + ${b} = ${target}，所以 ${a} 和 ${b} 合起来是 ${target}。`,
      difficulty: target >= 9 ? 2 : 1,
      rarity: rarityFor(kind),
      source: 'new',
      tags: ['10以内分与合', '一年级上册'],
    });
  }
  return qs;
}

/**
 * 单元 2：20 以内加减（calc，数字键盘）
 */
function genUnit2(rng, state) {
  const qs = [];
  for (let i = 0; i < 60; i++) {
    const isAdd = rng() < 0.55;
    let a, b, ans;
    if (isAdd) {
      a = randInt(rng, 1, 15);
      b = randInt(rng, 1, 20 - a);
      ans = a + b;
    } else {
      a = randInt(rng, 5, 20);
      b = randInt(rng, 1, a);
      ans = a - b;
    }
    const kind = ans > 15 ? 'tricky' : i % 4 === 0 ? 'core' : 'basic';
    const point = isAdd ? (a + b > 10 ? 'add_20_carry' : 'add_20') : 'sub_20';
    const explain = isAdd
      ? a + b > 10
        ? `${a} + ${b}：先凑十，${a} + ${10 - a} = 10，还剩 ${b - (10 - a)}，所以是 ${ans}。`
        : `${a} + ${b} = ${ans}。`
      : `${a} - ${b} = ${ans}。`;
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u2',
      subject: 'math',
      grade: 1,
      type: 'calc',
      point,
      stem: `${a} ${isAdd ? '+' : '−'} ${b} = ?`,
      answer: String(ans),
      explain,
      difficulty: ans > 10 ? 2 : 1,
      input: 'numeric_keypad',
      rarity: rarityFor(kind),
      source: 'new',
      tags: [isAdd ? '20以内加法' : '20以内减法', '一年级上册'],
    });
  }
  return qs;
}

/**
 * 单元 3：比大小（compare，选 > < =）
 */
function genUnit3(rng, state) {
  const qs = [];
  for (let i = 0; i < 36; i++) {
    const a = randInt(rng, 0, 20);
    let b;
    const r = rng();
    if (r < 0.4) b = a;
    else if (r < 0.7) b = Math.max(0, a - randInt(rng, 1, 5));
    else b = Math.min(20, a + randInt(rng, 1, 5));
    const ans = a > b ? '>' : a < b ? '<' : '=';
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u3',
      subject: 'math',
      grade: 1,
      type: 'compare',
      point: 'compare_20',
      stem: `${a} ○ ${b}`,
      answer: ans,
      explain:
        ans === '='
          ? `${a} 和 ${b} 一样大，所以填 =。`
          : `${a} 比 ${b} ${ans === '>' ? '大' : '小'}，所以填 ${ans}。`,
      difficulty: a === b ? 2 : 1,
      rarity: rarityFor(a === b ? 'tricky' : 'basic'),
      source: 'new',
      tags: ['比大小', '一年级上册'],
    });
  }
  return qs;
}

/**
 * 单元 4：认识图形（choice）
 */
function genUnit4(rng, state) {
  const shapes = [
    {name: '圆形', hint: '没有角，边是弯的'},
    {name: '正方形', hint: '四条边一样长，四个角都是直角'},
    {name: '长方形', hint: '对边一样长，四个角都是直角'},
    {name: '三角形', hint: '有三条边、三个角'},
  ];
  const others = shapes.map(s => s.name);
  const qs = [];
  for (let i = 0; i < 30; i++) {
    const correct = pick(rng, shapes);
    const opts = new Set([correct.name]);
    for (const o of others) if (o !== correct.name && opts.size < 4) opts.add(o);
    const list = [...opts];
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    qs.push({
      id: makeId(state.n++),
      pack: PACK_ID,
      unit: 'u4',
      subject: 'math',
      grade: 1,
      type: 'choice',
      point: 'shape_recognize',
      stem: `哪种图形${correct.hint}？`,
      options: list,
      answer: list.indexOf(correct.name),
      explain: `${correct.name}${correct.hint}。`,
      difficulty: 1,
      rarity: rarityFor(i % 6 === 5 ? 'core' : 'basic'),
      source: 'new',
      tags: ['认识图形', '一年级上册'],
    });
  }
  return qs;
}

/**
 * 单元 5：认识钟表（choice：整点与半点）
 */
function genUnit5(rng, state) {
  const qs = [];
  for (let i = 0; i < 30; i++) {
    const hour = randInt(rng, 1, 12);
    const half = i % 3 === 0;
    const text = half ? `${hour} 点半` : `${hour} 点整`;
    const correct = half ? `${hour}:30` : `${hour}:00`;
    const opts = new Set([correct]);
    while (opts.size < 4) {
      const h = randInt(rng, 1, 12);
      const m = rng() < 0.5 ? '00' : '30';
      opts.add(`${h}:${m}`);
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
      subject: 'math',
      grade: 1,
      type: 'choice',
      point: half ? 'clock_half' : 'clock_hour',
      stem: `钟面上时针指在 ${hour}${half ? ' 和 ' + (hour % 12 + 1) + ' 之间，分针指向 6' : '，分针指向 12'}，是几点？`,
      options: list,
      answer: list.indexOf(correct),
      explain: half
        ? `分针指向 6 表示 30 分，时针在 ${hour} 和 ${hour % 12 + 1} 之间，所以是 ${text}（${correct}）。`
        : `分针指向 12 表示整点，时针指向 ${hour}，所以是 ${text}（${correct}）。`,
      difficulty: half ? 2 : 1,
      rarity: rarityFor(half ? 'tricky' : 'basic'),
      source: 'new',
      tags: ['认识钟表', '一年级上册'],
    });
  }
  return qs;
}

/** 生成完整题包 */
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
    {id: 'u1', name: '10以内分与合', codename: '代号：拆解阵地'},
    {id: 'u2', name: '20以内加减法', codename: '代号：减法阵地'},
    {id: 'u3', name: '比大小', codename: '代号：天平衡量'},
    {id: 'u4', name: '认识图形', codename: '代号：轮廓侦察'},
    {id: 'u5', name: '认识钟表', codename: '代号：时间校准'},
  ].map(u => ({...u, count: questions.filter(q => q.unit === u.id).length}));

  return {
    id: PACK_ID,
    name: '数学·一年级上册',
    subject: 'math',
    grade: 1,
    semester: 1,
    batchDefault: 10,
    units,
    questions,
  };
}

// ---------------------------------------------------------------- CLI
function main() {
  const argv = process.argv.slice(2);
  const seedIdx = argv.indexOf('--seed');
  const seed = seedIdx >= 0 ? Number(argv[seedIdx + 1]) : 20261202;
  const dryRun = argv.includes('--dry-run');

  const pack = buildPack(seed);

  const byUnit = pack.units.map(u => `    ${u.id} ${u.name}: ${u.count} 题`).join('\n');
  const byType = {};
  const byRarity = {};
  for (const q of pack.questions) {
    byType[q.type] = (byType[q.type] || 0) + 1;
    byRarity[q.rarity] = (byRarity[q.rarity] || 0) + 1;
  }

  console.log();
  console.log(`  题包 ${pack.id}（${pack.name}）`);
  console.log(`  总计 ${pack.questions.length} 题`);
  console.log(byUnit);
  console.log(`    题型: ${JSON.stringify(byType)}`);
  console.log(`    品级: ${JSON.stringify(byRarity)}`);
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
