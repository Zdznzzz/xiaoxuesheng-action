#!/usr/bin/env node
/**
 * 二年级数学题包生成器（上、下两册）。
 *
 * 知识点来源：requirements/小学生行动-需求文档.md §5.3
 *   二年级上：100 以内加减（进位/退位）、表内乘法、长度单位、角、观察物体、认识时间
 *   二年级下：表内除法、有余数除法、万以内数、克与千克、图形运动、数据整理
 *
 * 格式与风格对齐已有的 sx-g1-s1：字段、题型、explain 写法、rarity/source 规则一致。
 * 确定性：同一 seed 产出完全相同的题包。
 *
 * 用法:
 *   node tools/gen-g2.mjs                 # 生成两册
 *   node tools/gen-g2.mjs --seed 42
 *   node tools/gen-g2.mjs --dry-run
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

/** 按题源定品级，与 g1 一致 */
const rarityFor = kind =>
  ({basic: 'green', core: 'blue', tricky: 'purple', review: 'white'}[kind] || 'green');

/** 生成四选一（含正确答案），返回 {options, answer} */
function buildChoices(rng, correct, distractors, asText = true) {
  const opts = new Set([asText ? String(correct) : correct]);
  const pool = shuffle(rng, distractors);
  for (const d of pool) {
    const v = asText ? String(d) : d;
    if (opts.size >= 4) break;
    if (!opts.has(v)) opts.add(v);
  }
  const list = shuffle(rng, [...opts]);
  return {options: list, answer: list.indexOf(asText ? String(correct) : correct)};
}

// ============================================================ 二年级上

/** u1：100 以内加减（进位/退位） */
function g2s1u1(rng, st, N = 60) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const isAdd = rng() < 0.55;
    let a, b, ans, point, explain, kind;
    if (isAdd) {
      // 进位加法：个位相加 >= 10
      do {
        a = randInt(rng, 11, 89);
        b = randInt(rng, 2, 99 - a);
      } while ((a % 10) + (b % 10) < 10 || a + b > 100);
      ans = a + b;
      point = 'add_100_carry';
      const a1 = a % 10, need = 10 - a1;
      explain = `${a} + ${b}：个位 ${a1} 再加 ${need} 凑成 10，` +
        `${b} 拿出 ${need} 后还剩 ${b - need}，所以是 ${ans}。`;
      kind = ans > 80 ? 'tricky' : i % 4 === 0 ? 'core' : 'basic';
    } else {
      // 退位减法：个位不够减
      do {
        a = randInt(rng, 21, 99);
        b = randInt(rng, 2, a - 1);
      } while ((a % 10) >= (b % 10) || a - b < 0);
      ans = a - b;
      point = 'sub_100_borrow';
      const a1 = a % 10;
      explain = `${a} − ${b}：个位 ${a1} 不够减 ${b % 10}，向十位借 1 当 10，` +
        `${a1 + 10} − ${b % 10} = ${(a1 + 10) - (b % 10)}，所以是 ${ans}。`;
      kind = ans < 20 ? 'tricky' : i % 4 === 0 ? 'core' : 'basic';
    }
    qs.push({
      id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g2-s1', unit: 'u1', subject: 'math', grade: 2,
      type: 'calc', point,
      stem: `${a} ${isAdd ? '+' : '−'} ${b} = ?`,
      answer: String(ans), explain,
      difficulty: 2, input: 'numeric_keypad',
      rarity: rarityFor(kind), source: 'new',
      tags: [isAdd ? '100以内加法' : '100以内减法', '二年级上册'],
    });
  }
  return qs;
}

/** u2：表内乘法 */
function g2s1u2(rng, st, N = 60) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const a = randInt(rng, 2, 9);
    const b = randInt(rng, 2, 9);
    const ans = a * b;
    const kind = (a >= 7 && b >= 7) ? 'tricky' : i % 5 === 0 ? 'core' : 'basic';
    // 一半用 calc（口算乘法），一半用 choice（口诀填空）
    if (i % 2 === 0) {
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u2', subject: 'math', grade: 2,
        type: 'calc', point: 'multiplication_table',
        stem: `${a} × ${b} = ?`,
        answer: String(ans),
        explain: `口诀：${cnNum(a)}${cnNum(b)}${cnNum(ans)}，所以 ${a} × ${b} = ${ans}。`,
        difficulty: a >= 7 && b >= 7 ? 3 : 2, input: 'numeric_keypad',
        rarity: rarityFor(kind), source: 'new',
        tags: ['表内乘法', '二年级上册'],
      });
    } else {
      const c = buildChoices(rng, ans, [ans + a, ans - a, ans + b, ans + 1, ans - 1, a + b]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u2', subject: 'math', grade: 2,
        type: 'choice', point: 'multiplication_table',
        stem: `${a} × ${b} 等于多少？`,
        options: c.options, answer: c.answer,
        explain: `口诀：${cnNum(a)}${cnNum(b)}${cnNum(ans)}，所以等于 ${ans}。`,
        difficulty: a >= 7 && b >= 7 ? 3 : 2,
        rarity: rarityFor(kind), source: 'new',
        tags: ['表内乘法', '二年级上册'],
      });
    }
  }
  return qs;
}

/** 中文数字（1–81，够口诀用） */
function cnNum(n) {
  const d = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n < 10) return d[n];
  if (n === 10) return '十';
  if (n < 20) return '十' + d[n % 10];
  const t = Math.floor(n / 10), r = n % 10;
  return d[t] + '十' + (r ? d[r] : '');
}

/** u3：长度单位（厘米/米） */
function g2s1u3(rng, st, N = 40) {
  const qs = [];
  const ITEMS = [
    {name: '铅笔', unit: '厘米', val: [12, 18, 20, 15], wrong: [12, 18, 20]},
    {name: '橡皮', unit: '厘米', val: [3, 4, 5], wrong: [3, 5]},
    {name: '教室的门高', unit: '米', val: [2], wrong: [2]},
    {name: '课桌高', unit: '厘米', val: [70, 75, 80], wrong: [70, 75, 80]},
    {name: '一支粉笔长', unit: '厘米', val: [7, 8, 9], wrong: [7, 8, 9]},
    {name: '操场跑道长', unit: '米', val: [200, 400], wrong: [200, 400]},
  ];
  for (let i = 0; i < N; i++) {
    if (i % 3 === 2) {
      // 单位换算：1 米 = 100 厘米
      const m = randInt(rng, 1, 5);
      const ans = m * 100;
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u3', subject: 'math', grade: 2,
        type: 'calc', point: 'unit_convert_cm_m',
        stem: `${m} 米 = ? 厘米`,
        answer: String(ans),
        explain: `1 米 = 100 厘米，所以 ${m} 米 = ${m} × 100 = ${ans} 厘米。`,
        difficulty: 2, input: 'numeric_keypad',
        rarity: rarityFor('core'), source: 'new',
        tags: ['长度单位', '二年级上册'],
      });
    } else {
      const it = pick(rng, ITEMS);
      const correct = pick(rng, it.val);
      const c = buildChoices(rng, correct, [...it.wrong.filter(v => v !== correct), ...it.val, 1, 10, 100]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u3', subject: 'math', grade: 2,
        type: 'choice', point: 'length_unit',
        stem: `${it.name}大约是（　）${it.unit}？`,
        options: c.options.map(v => `${v} ${it.unit}`),
        answer: c.options.findIndex(v => v === String(correct)),
        explain: `${it.name}大约是 ${correct} ${it.unit}。`,
        difficulty: 1,
        rarity: rarityFor(i % 6 === 5 ? 'core' : 'basic'), source: 'new',
        tags: ['长度单位', '二年级上册'],
      });
    }
  }
  return qs;
}

/** u4：角（直角/锐角/钝角） */
function g2s1u4(rng, st, N = 36) {
  const qs = [];
  const KINDS = [
    {name: '锐角', hint: '比直角小'},
    {name: '直角', hint: '正好是 90 度'},
    {name: '钝角', hint: '比直角大'},
  ];
  for (let i = 0; i < N; i++) {
    if (i % 3 === 0) {
      // 判定：给出角度描述，问是什么角
      const k = pick(rng, KINDS);
      const c = buildChoices(rng, k.name, KINDS.map(x => x.name));
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u4', subject: 'math', grade: 2,
        type: 'choice', point: 'angle_kind',
        stem: `一个角${k.hint}，它是什么角？`,
        options: c.options, answer: c.answer,
        explain: `${k.hint}，所以是${k.name}。`,
        difficulty: 1,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['角', '二年级上册'],
      });
    } else {
      // 常识：三角尺上有几个直角
      const FACTS = [
        {stem: '一块三角尺上有几个直角？', ans: '1', wrong: ['2', '3', '0'],
         explain: '一块三角尺上有 1 个直角，另外两个是锐角。'},
        {stem: '长方形有几个直角？', ans: '4', wrong: ['2', '3', '1'],
         explain: '长方形有 4 个角，每个都是直角。'},
        {stem: '正方形有几个直角？', ans: '4', wrong: ['2', '3', '1'],
         explain: '正方形有 4 个角，每个都是直角。'},
        {stem: '一个三角形最多有几个直角？', ans: '1', wrong: ['2', '3', '0'],
         explain: '一个三角形最多有 1 个直角。'},
      ];
      const f = pick(rng, FACTS);
      const c = buildChoices(rng, f.ans, f.wrong);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s1', unit: 'u4', subject: 'math', grade: 2,
        type: 'choice', point: 'angle_count',
        stem: f.stem,
        options: c.options, answer: c.answer,
        explain: f.explain,
        difficulty: 2,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['角', '二年级上册'],
      });
    }
  }
  return qs;
}

/** u5：观察物体 */
function g2s1u5(rng, st, N = 30) {
  const FACTS = [
    {stem: '从正面看一个正方体，看到的是什么形状？', ans: '正方形', wrong: ['长方形', '三角形', '圆形'],
     explain: '正方体从正面看是正方形。'},
    {stem: '从上面看一个圆柱，看到的是什么形状？', ans: '圆形', wrong: ['正方形', '长方形', '三角形'],
     explain: '圆柱从上面看是圆形。'},
    {stem: '从正面看一个球，看到的是什么形状？', ans: '圆形', wrong: ['正方形', '三角形', '长方形'],
     explain: '球从任何方向看都是圆形。'},
    {stem: '从正面看一个长方体，可能看到什么形状？', ans: '长方形', wrong: ['圆形', '三角形', '梯形'],
     explain: '长方体从正面看是长方形。'},
    {stem: '两个同样的正方体拼在一起，从正面看可能是什么形状？', ans: '长方形', wrong: ['正方形', '三角形', '圆形'],
     explain: '两个同样的正方体并排拼起来，从正面看是长方形。'},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const f = pick(rng, FACTS);
    const c = buildChoices(rng, f.ans, f.wrong);
    qs.push({
      id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g2-s1', unit: 'u5', subject: 'math', grade: 2,
      type: 'choice', point: 'observe_shape',
      stem: f.stem,
      options: c.options, answer: c.answer, explain: f.explain,
      difficulty: 1,
      rarity: rarityFor(i % 6 === 5 ? 'core' : 'basic'), source: 'new',
      tags: ['观察物体', '二年级上册'],
    });
  }
  return qs;
}

/** u6：认识时间 */
function g2s1u6(rng, st, N = 34) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const h = randInt(rng, 1, 12);
    const half = i % 3 === 0;
    const correct = half ? `${h}:30` : `${h}:00`;
    const pool = [];
    for (let k = 0; k < 12; k++) {
      const hh = randInt(rng, 1, 12);
      pool.push(`${hh}:00`, `${hh}:30`);
    }
    const c = buildChoices(rng, correct, pool);
    qs.push({
      id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g2-s1', unit: 'u6', subject: 'math', grade: 2,
      type: 'choice', point: half ? 'clock_half_g2' : 'clock_hour_g2',
      stem: half
        ? `时针在 ${h} 和 ${h % 12 + 1} 之间，分针指向 6，是几时几分？`
        : `分针指向 12，时针指向 ${h}，是几时？`,
      options: c.options, answer: c.answer,
      explain: half
        ? `分针指向 6 是 30 分，时针在 ${h} 和 ${h % 12 + 1} 之间，所以是 ${h} 时 30 分（${correct}）。`
        : `分针指向 12 是整时，时针指向 ${h}，所以是 ${h} 时（${correct}）。`,
      difficulty: half ? 2 : 1,
      rarity: rarityFor(half ? 'tricky' : 'basic'), source: 'new',
      tags: ['认识时间', '二年级上册'],
    });
  }
  return qs;
}

// ============================================================ 二年级下

/** u1：表内除法 */
function g2s2u1(rng, st, N = 56) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const b = randInt(rng, 2, 9);
    const q = randInt(rng, 2, 9);
    const a = b * q;
    const kind = (b >= 7 && q >= 7) ? 'tricky' : i % 5 === 0 ? 'core' : 'basic';
    if (i % 2 === 0) {
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u1', subject: 'math', grade: 2,
        type: 'calc', point: 'division_table',
        stem: `${a} ÷ ${b} = ?`,
        answer: String(q),
        explain: `想口诀：${cnNum(b)}几得${cnNum(a)}？${cnNum(b)}${cnNum(q)}得${cnNum(a)}，所以 ${a} ÷ ${b} = ${q}。`,
        difficulty: b >= 7 && q >= 7 ? 3 : 2, input: 'numeric_keypad',
        rarity: rarityFor(kind), source: 'new',
        tags: ['表内除法', '二年级下册'],
      });
    } else {
      const c = buildChoices(rng, q, [q + 1, q - 1, b, q + 2, a - q]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u1', subject: 'math', grade: 2,
        type: 'choice', point: 'division_table',
        stem: `${a} ÷ ${b} 等于多少？`,
        options: c.options, answer: c.answer,
        explain: `${cnNum(b)}${cnNum(q)}得${cnNum(a)}，所以 ${a} ÷ ${b} = ${q}。`,
        difficulty: 2,
        rarity: rarityFor(kind), source: 'new',
        tags: ['表内除法', '二年级下册'],
      });
    }
  }
  return qs;
}

/** u2：有余数除法 */
function g2s2u2(rng, st, N = 48) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    const b = randInt(rng, 2, 9);
    const q = randInt(rng, 1, 9);
    const r = randInt(rng, 1, b - 1);   // 余数必须小于除数
    const a = b * q + r;
    qs.push({
      id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g2-s2', unit: 'u2', subject: 'math', grade: 2,
      type: 'calc', point: 'division_remainder',
      stem: `${a} ÷ ${b} = ?（填余数）`,
      answer: String(r),
      explain: `${b} × ${q} = ${b * q}，${a} − ${b * q} = ${r}，余数 ${r} 小于除数 ${b}，所以余数是 ${r}。`,
      difficulty: r >= b - 2 ? 3 : 2, input: 'numeric_keypad',
      rarity: rarityFor(i % 5 === 4 ? 'tricky' : i % 3 === 0 ? 'core' : 'basic'),
      source: 'new',
      tags: ['有余数除法', '二年级下册'],
    });
  }
  return qs;
}

/** u3：万以内数的认识 */
function g2s2u3(rng, st, N = 44) {
  const qs = [];
  for (let i = 0; i < N; i++) {
    if (i % 3 === 2) {
      // 数的组成：由几个千、几个百组成
      const thousands = randInt(rng, 1, 9);
      const hundreds = randInt(rng, 0, 9);
      const n = thousands * 1000 + hundreds * 100;
      const c = buildChoices(rng, n, [n + 100, n - 100, n + 1000, n - 1000, n + 10]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u3', subject: 'math', grade: 2,
        type: 'choice', point: 'number_compose_10000',
        stem: `${thousands} 个千和 ${hundreds} 个百组成的数是多少？`,
        options: c.options, answer: c.answer,
        explain: `${thousands} 个千是 ${thousands * 1000}，${hundreds} 个百是 ${hundreds * 100}，合起来是 ${n}。`,
        difficulty: 2,
        rarity: rarityFor(i % 6 === 5 ? 'core' : 'basic'), source: 'new',
        tags: ['万以内数的认识', '二年级下册'],
      });
    } else {
      // 读写数：给出数字，问读法中的某个位
      const n = randInt(rng, 1000, 9999);
      const hundredsDigit = Math.floor(n / 100) % 10;
      const c = buildChoices(rng, hundredsDigit, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== hundredsDigit));
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u3', subject: 'math', grade: 2,
        type: 'choice', point: 'number_digit',
        stem: `${n} 的百位上是几？`,
        options: c.options, answer: c.answer,
        explain: `${n} 中，千位是 ${Math.floor(n / 1000)}，百位是 ${hundredsDigit}，十位是 ${Math.floor(n / 10) % 10}，个位是 ${n % 10}。`,
        difficulty: 2,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['万以内数的认识', '二年级下册'],
      });
    }
  }
  return qs;
}

/** u4：克与千克 */
function g2s2u4(rng, st, N = 34) {
  const qs = [];
  const ITEMS = [
    {name: '一枚鸡蛋', unit: '克', val: [50, 60, 70]},
    {name: '一本书', unit: '克', val: [200, 300, 500]},
    {name: '一袋盐', unit: '克', val: [500]},
    {name: '一个西瓜', unit: '千克', val: [3, 4, 5]},
    {name: '一名学生', unit: '千克', val: [25, 30, 35]},
    {name: '一袋大米', unit: '千克', val: [10, 25, 50]},
  ];
  for (let i = 0; i < N; i++) {
    if (i % 3 === 2) {
      // 换算：1 千克 = 1000 克
      const kg = randInt(rng, 1, 9);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u4', subject: 'math', grade: 2,
        type: 'calc', point: 'unit_convert_g_kg',
        stem: `${kg} 千克 = ? 克`,
        answer: String(kg * 1000),
        explain: `1 千克 = 1000 克，所以 ${kg} 千克 = ${kg} × 1000 = ${kg * 1000} 克。`,
        difficulty: 2, input: 'numeric_keypad',
        rarity: rarityFor('core'), source: 'new',
        tags: ['克与千克', '二年级下册'],
      });
    } else {
      const it = pick(rng, ITEMS);
      const correct = pick(rng, it.val);
      const c = buildChoices(rng, correct, [...it.val, 1, 10, 100, 1000]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u4', subject: 'math', grade: 2,
        type: 'choice', point: 'mass_unit',
        stem: `${it.name}大约重（　）${it.unit}？`,
        options: c.options.map(v => `${v} ${it.unit}`),
        answer: c.options.findIndex(v => v === String(correct)),
        explain: `${it.name}大约重 ${correct} ${it.unit}。`,
        difficulty: 1,
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['克与千克', '二年级下册'],
      });
    }
  }
  return qs;
}

/** u5：图形运动（平移/旋转/对称） */
function g2s2u5(rng, st, N = 36) {
  const FACTS = [
    {stem: '推开窗户，窗户的运动是什么？', ans: '平移', wrong: ['旋转', '对称', '翻转'],
     explain: '窗户沿直线运动，形状和方向不变，是平移。'},
    {stem: '转动的电风扇叶片是什么运动？', ans: '旋转', wrong: ['平移', '对称', '翻转'],
     explain: '电风扇叶片绕中心转动，是旋转。'},
    {stem: '电梯上下的运动是什么？', ans: '平移', wrong: ['旋转', '对称', '翻转'],
     explain: '电梯沿直线上下移动，是平移。'},
    {stem: '汽车方向盘转动是什么运动？', ans: '旋转', wrong: ['平移', '对称', '翻转'],
     explain: '方向盘绕中心转动，是旋转。'},
    {stem: '把一张纸对折后两边完全重合，这叫什么？', ans: '对称', wrong: ['平移', '旋转', '翻转'],
     explain: '对折后两边完全重合，是对称。'},
    {stem: '拉抽屉的运动是什么？', ans: '平移', wrong: ['旋转', '对称', '翻转'],
     explain: '抽屉沿直线抽出，是平移。'},
    {stem: '钟表指针的运动是什么？', ans: '旋转', wrong: ['平移', '对称', '翻转'],
     explain: '钟表指针绕中心转动，是旋转。'},
    {stem: '蝴蝶的左右翅膀通常是什么关系？', ans: '对称', wrong: ['平移', '旋转', '翻转'],
     explain: '蝴蝶左右翅膀是对称的。'},
  ];
  const qs = [];
  for (let i = 0; i < N; i++) {
    const f = pick(rng, FACTS);
    const c = buildChoices(rng, f.ans, f.wrong);
    qs.push({
      id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
      pack: 'sx-g2-s2', unit: 'u5', subject: 'math', grade: 2,
      type: 'choice', point: 'motion_kind',
      stem: f.stem,
      options: c.options, answer: c.answer, explain: f.explain,
      difficulty: 1,
      rarity: rarityFor(i % 6 === 5 ? 'core' : 'basic'), source: 'new',
      tags: ['图形运动', '二年级下册'],
    });
  }
  return qs;
}

/** u6：数据整理（统计表 / 条形图） */
function g2s2u6(rng, st, N = 36) {
  const qs = [];
  const CATS = ['苹果', '香蕉', '橘子', '梨'];
  for (let i = 0; i < N; i++) {
    const data = CATS.map(c => ({name: c, n: randInt(rng, 1, 9)}));
    const total = data.reduce((s, x) => s + x.n, 0);
    // 分成三类轮转：求和 / 找最多 / 找最少，保证每个知识点题量均衡且 >= 10
    const slot = i % 3;
    if (slot === 0) {
      // 求和
      const c = buildChoices(rng, total, [total + 1, total - 1, total + 2, total - 2]);
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u6', subject: 'math', grade: 2,
        type: 'calc', point: 'data_total',
        stem: `统计表：${data.map(d => `${d.name} ${d.n} 人`).join('，')}。一共多少人？`,
        answer: String(total),
        explain: `${data.map(d => d.n).join(' + ')} = ${total}，所以一共 ${total} 人。`,
        difficulty: 2, input: 'numeric_keypad',
        rarity: rarityFor(i % 5 === 4 ? 'core' : 'basic'), source: 'new',
        tags: ['数据整理', '二年级下册'],
      });
    } else {
      // 找最多（slot 1）/ 找最少（slot 2），固定分配保证题量
      const sorted = [...data].sort((a, b) => b.n - a.n);
      const askMost = slot === 1;
      const target = askMost ? sorted[0] : sorted[sorted.length - 1];
      const c = buildChoices(rng, target.name, CATS.filter(x => x !== target.name));
      qs.push({
        id: `sx-g2-${String(st.n++).padStart(4, '0')}`,
        pack: 'sx-g2-s2', unit: 'u6', subject: 'math', grade: 2,
        type: 'choice', point: askMost ? 'data_most' : 'data_least',
        stem: `统计表：${data.map(d => `${d.name} ${d.n} 人`).join('，')}。喜欢哪种的人${askMost ? '最多' : '最少'}？`,
        options: c.options, answer: c.answer,
        explain: `${target.name}有 ${target.n} 人，是${askMost ? '最多' : '最少'}的。`,
        difficulty: 2,
        rarity: rarityFor('basic'), source: 'new',
        tags: ['数据整理', '二年级下册'],
      });
    }
  }
  return qs;
}

// ============================================================ 组装

function buildPack(semester, seed) {
  const rng = makeRng(seed + semester);
  const st = { n: 1 };
  const isS1 = semester === 1;
  const packId = isS1 ? 'sx-g2-s1' : 'sx-g2-s2';

  const questions = isS1
    ? [
        ...g2s1u1(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s1u2(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s1u3(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s1u4(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s1u5(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s1u6(rng, st).map(q => ({ ...q, pack: packId })),
      ]
    : [
        ...g2s2u1(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s2u2(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s2u3(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s2u4(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s2u5(rng, st).map(q => ({ ...q, pack: packId })),
        ...g2s2u6(rng, st).map(q => ({ ...q, pack: packId })),
      ];

  // id 必须全局唯一：同学年上下册若都用 sx-g2-0001 会撞号（实测触发
  // wordbooks 的全局唯一断言）。需求文档附录 B 的规范缺学期位，
  // 这里补上：sx-g2-s1-0001 / sx-g2-s2-0001。
  const idPrefix = `sx-g2-s${semester}`;
  questions.forEach((q, i) => {
    q.id = `${idPrefix}-${String(i + 1).padStart(4, '0')}`;
  });

  const UNITS = isS1
    ? [
        { id: 'u1', name: '100以内加减', codename: '代号：进退进位' },
        { id: 'u2', name: '表内乘法', codename: '代号：口诀矩阵' },
        { id: 'u3', name: '长度单位', codename: '代号：尺度校准' },
        { id: 'u4', name: '角', codename: '代号：转角工事' },
        { id: 'u5', name: '观察物体', codename: '代号：多面侦查' },
        { id: 'u6', name: '认识时间', codename: '代号：时刻同步' },
      ]
    : [
        { id: 'u1', name: '表内除法', codename: '代号：均分行动' },
        { id: 'u2', name: '有余数除法', codename: '代号：余数追踪' },
        { id: 'u3', name: '万以内数的认识', codename: '代号：数位纵深' },
        { id: 'u4', name: '克与千克', codename: '代号：重量标定' },
        { id: 'u5', name: '图形运动', codename: '代号：位移变换' },
        { id: 'u6', name: '数据整理', codename: '代号：情报汇总' },
      ];

  return {
    id: packId,
    name: `数学·二年级${isS1 ? '上' : '下'}册`,
    subject: 'math',
    grade: 2,
    semester,
    batchDefault: 10,
    units: UNITS.map(u => ({ ...u, count: questions.filter(q => q.unit === u.id).length })),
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
  mkdirSync(OUT_DIR, { recursive: true });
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
