#!/usr/bin/env node
/**
 * 生成器测试：确定性、题量、必填字段、答案正确性。
 *
 * 用法: node tools/gen-calc.test.mjs
 */

import assert from 'node:assert';
import {buildPack, makeRng, PACK_ID} from './gen-calc.mjs';
import {validatePack} from './validate-pack.mjs';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try {
    fn();
    pass++;
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
  }
};

// ---------- 确定性 ----------
t('同一 seed 产出完全一致', () => {
  const a = JSON.stringify(buildPack(42));
  const b = JSON.stringify(buildPack(42));
  assert.strictEqual(a, b);
});

t('不同 seed 产出不同', () => {
  const a = JSON.stringify(buildPack(1));
  const b = JSON.stringify(buildPack(2));
  assert.notStrictEqual(a, b);
});

t('rng 本身可复现', () => {
  const r1 = makeRng(7);
  const r2 = makeRng(7);
  for (let i = 0; i < 20; i++) assert.strictEqual(r1(), r2());
});

// ---------- 结构 ----------
const pack = buildPack(20261202);

t('题包 id 正确', () => {
  assert.strictEqual(pack.id, PACK_ID);
  assert.strictEqual(pack.subject, 'math');
  assert.strictEqual(pack.grade, 1);
  assert.strictEqual(pack.semester, 1);
});

t('题量为 192', () => {
  assert.strictEqual(pack.questions.length, 192);
});

t('u1–u5 五个单元齐全', () => {
  assert.deepStrictEqual(pack.units.map(u => u.id), ['u1', 'u2', 'u3', 'u4', 'u5']);
});

t('单元 count 与实际题数一致', () => {
  for (const u of pack.units) {
    const actual = pack.questions.filter(q => q.unit === u.id).length;
    assert.strictEqual(u.count, actual, `${u.id} 声明 ${u.count} 实际 ${actual}`);
  }
});

t('题目 id 全局唯一', () => {
  const ids = pack.questions.map(q => q.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});

t('默认每轮题数为 10（数学，§13.3）', () => {
  assert.strictEqual(pack.batchDefault, 10);
});

// ---------- 内容正确性 ----------
t('calc 题的 answer 与算式一致', () => {
  const calcs = pack.questions.filter(q => q.type === 'calc');
  assert.ok(calcs.length > 0);
  for (const q of calcs) {
    const m = q.stem.match(/^(\d+)\s*([+−])\s*(\d+)\s*=\s*\?$/);
    assert.ok(m, `无法解析算式: ${q.stem}`);
    const a = Number(m[1]);
    const b = Number(m[3]);
    const expect = m[2] === '+' ? a + b : a - b;
    assert.strictEqual(Number(q.answer), expect, `${q.stem} 应为 ${expect}`);
  }
});

t('calc 结果都在 0–20 内', () => {
  for (const q of pack.questions.filter(x => x.type === 'calc')) {
    const n = Number(q.answer);
    assert.ok(n >= 0 && n <= 20, `${q.stem} 结果 ${n} 越界`);
  }
});

t('compare 题的答案与数值一致', () => {
  const cmps = pack.questions.filter(q => q.type === 'compare');
  assert.ok(cmps.length > 0);
  for (const q of cmps) {
    const m = q.stem.match(/^(\d+)\s*○\s*(\d+)$/);
    assert.ok(m, `无法解析比大小: ${q.stem}`);
    const a = Number(m[1]);
    const b = Number(m[2]);
    const expect = a > b ? '>' : a < b ? '<' : '=';
    assert.strictEqual(q.answer, expect, `${q.stem} 应为 ${expect}`);
  }
});

t('choice 题的 answer 指向正确答案', () => {
  const choices = pack.questions.filter(q => q.type === 'choice');
  assert.ok(choices.length > 0);
  for (const q of choices) {
    assert.ok(Number.isInteger(q.answer), `${q.id} answer 不是整数`);
    assert.ok(q.answer >= 0 && q.answer < q.options.length, `${q.id} answer 越界`);
  }
});

t('分与合题：所选答案确实能凑成目标数', () => {
  const u1 = pack.questions.filter(q => q.unit === 'u1');
  assert.ok(u1.length > 0);
  for (const q of u1) {
    const m = q.stem.match(/^(\d+) 和几合起来是 (\d+)？$/);
    assert.ok(m, `无法解析分与合: ${q.stem}`);
    const a = Number(m[1]);
    const target = Number(m[2]);
    const chosen = Number(q.options[q.answer]);
    assert.strictEqual(a + chosen, target, `${q.stem} 选 ${chosen} 不成立`);
  }
});

t('每题都有 explain', () => {
  for (const q of pack.questions) {
    assert.ok(typeof q.explain === 'string' && q.explain.trim(), `${q.id} 缺 explain`);
  }
});

t('每题都有 point 与 rarity', () => {
  for (const q of pack.questions) {
    assert.ok(q.point, `${q.id} 缺 point`);
    assert.ok(q.rarity, `${q.id} 缺 rarity`);
  }
});

t('选项无重复', () => {
  for (const q of pack.questions.filter(x => x.type === 'choice')) {
    assert.strictEqual(new Set(q.options).size, q.options.length, `${q.id} 选项重复`);
  }
});

// ---------- 与校验器联动 ----------
t('生成结果能通过 validatePack', () => {
  const {errors} = validatePack(pack);
  assert.deepStrictEqual(errors, []);
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 生成器自测 ${pass} 项全过。`);
