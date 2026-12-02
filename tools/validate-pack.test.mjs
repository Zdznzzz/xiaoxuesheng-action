#!/usr/bin/env node
/**
 * 校验器自身的测试：故意造坏题包，确认每条规则都能抓到。
 *
 * 用法: node tools/validate-pack.test.mjs
 * 退出码 0 = 全部通过。
 */

import assert from 'node:assert';
import {validatePack, SUBJECT_TYPES, RARITIES, SOURCES} from './validate-pack.mjs';

let pass = 0;
const fails = [];

function t(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
  }
}

const goodMath = () => ({
  id: 'sx-g1-s1',
  name: '数学·一年级上册',
  subject: 'math',
  grade: 1,
  semester: 1,
  units: [{id: 'u1', name: '20以内加法', count: 2}],
  questions: [
    {id: 'sx-g1-0001', pack: 'sx-g1-s1', unit: 'u1', subject: 'math', point: 'add_20',
     type: 'calc', stem: '8 + 7 = ?', answer: '15', explain: '8+2=10，还剩5，所以15。',
     input: 'numeric_keypad', difficulty: 2, rarity: 'green', source: 'new'},
    {id: 'sx-g1-0002', pack: 'sx-g1-s1', unit: 'u1', subject: 'math', point: 'compare_20',
     type: 'compare', stem: '9 ○ 7', answer: '>', explain: '9比7大。', difficulty: 1, rarity: 'green'},
  ],
});

const goodChinese = () => ({
  id: 'yw-g1-s1',
  name: '语文·一年级上册',
  subject: 'chinese',
  grade: 1,
  semester: 1,
  units: [{id: 'u1', name: '汉语拼音（一）', count: 2}],
  questions: [
    {id: 'yw-g1-0001', pack: 'yw-g1-s1', unit: 'u1', subject: 'chinese', point: 'pinyin',
     type: 'choice', stem: '给“天”选择正确拼音', options: ['tiān', 'tān', 'tián', 'tǎn'],
     answer: 0, explain: '“天”读tiān，第一声。', difficulty: 1, rarity: 'green'},
    {id: 'yw-g1-0002', pack: 'yw-g1-s1', unit: 'u1', subject: 'chinese', point: 'pinyin_build',
     type: 'drag_build', stem: '拼出“妈”的拼音', slots: ['声母', '韵母', '声调'],
     options: {声母: ['m', 'n', 'b'], 韵母: ['a', 'o', 'e'], 声调: ['1', '2', '3', '4']},
     answer: ['m', 'a', '1'], explain: '妈读mā。', difficulty: 2, rarity: 'blue'},
  ],
});

// ---------- 绿灯基座 ----------
t('合法数学题包应无错误', () => {
  const {errors} = validatePack(goodMath());
  assert.deepStrictEqual(errors, []);
});

t('合法语文题包应无错误', () => {
  const {errors} = validatePack(goodChinese());
  assert.deepStrictEqual(errors, []);
});

// ---------- 必填字段 ----------
t('缺 explain 必须报错', () => {
  const p = goodMath();
  delete p.questions[0].explain;
  assert.ok(validatePack(p).errors.some(e => e.includes('explain')));
});

t('缺 point 必须报错', () => {
  const p = goodMath();
  delete p.questions[0].point;
  assert.ok(validatePack(p).errors.some(e => e.includes('point')));
});

t('选择题 answer 越界必须报错', () => {
  const p = goodChinese();
  p.questions[0].answer = 9;
  assert.ok(validatePack(p).errors.some(e => e.includes('answer 越界')));
});

t('选择题 options 少于 2 个必须报错', () => {
  const p = goodChinese();
  p.questions[0].options = ['只有一个'];
  assert.ok(validatePack(p).errors.some(e => e.includes('≥2')));
});

// ---------- 题干一致性 ----------
t('id 重复必须报错', () => {
  const p = goodMath();
  p.questions[1].id = p.questions[0].id;
  assert.ok(validatePack(p).errors.some(e => e.includes('id 重复')));
});

t('pack 字段与题包不一致必须报错', () => {
  const p = goodMath();
  p.questions[0].pack = 'other-pack';
  assert.ok(validatePack(p).errors.some(e => e.includes('不一致')));
});

t('unit 不在 units 中必须报错', () => {
  const p = goodMath();
  p.questions[0].unit = 'u99';
  assert.ok(validatePack(p).errors.some(e => e.includes('不在题包 units')));
});

// ---------- 学科题型约束 ----------
t('语文题用了 calc 题型必须报错', () => {
  const p = goodChinese();
  p.questions[0].type = 'calc';
  assert.ok(validatePack(p).errors.some(e => e.includes('不属于 chinese')));
});

t('数学题用了 drag_build 必须报错（数学不允许）', () => {
  const p = goodMath();
  p.questions[0].type = 'drag_build';
  assert.ok(validatePack(p).errors.some(e => e.includes('不属于 math')));
});

// ---------- 各题型专属 ----------
t('compare 答案非法必须报错', () => {
  const p = goodMath();
  p.questions[1].answer = '>=';
  assert.ok(validatePack(p).errors.some(e => e.includes('compare')));
});

t('calc 答案非数字必须报错', () => {
  const p = goodMath();
  p.questions[0].answer = '十五';
  assert.ok(validatePack(p).errors.some(e => e.includes('必须是数字')));
});

t('drag_build answer 长度与 slots 不符必须报错', () => {
  const p = goodChinese();
  p.questions[1].answer = ['m', 'a'];
  assert.ok(validatePack(p).errors.some(e => e.includes('长度')));
});

// ---------- 枚举 ----------
t('非法 rarity 必须报错', () => {
  const p = goodMath();
  p.questions[0].rarity = 'rainbow';
  assert.ok(validatePack(p).errors.some(e => e.includes('rarity')));
});

t('非法 source 必须报错', () => {
  const p = goodMath();
  p.questions[0].source = 'nope';
  assert.ok(validatePack(p).errors.some(e => e.includes('source')));
});

t('非法 difficulty 必须报错', () => {
  const p = goodMath();
  p.questions[0].difficulty = 9;
  assert.ok(validatePack(p).errors.some(e => e.includes('difficulty')));
});

// ---------- 题包级 ----------
t('questions 非数组必须报错', () => {
  const p = goodMath();
  p.questions = {};
  assert.ok(validatePack(p).errors.some(e => e.includes('必须是数组')));
});

t('questions 为空必须报错', () => {
  const p = goodMath();
  p.questions = [];
  assert.ok(validatePack(p).errors.some(e => e.includes('为空')));
});

t('units 为空必须报错', () => {
  const p = goodMath();
  p.units = [];
  assert.ok(validatePack(p).errors.some(e => e.includes('units')));
});

t('subject 非法必须报错', () => {
  const p = goodMath();
  p.subject = 'english';
  assert.ok(validatePack(p).errors.some(e => e.includes('subject')));
});

// ---------- catalog 一致性 ----------
t('catalog count 不符应给警告', () => {
  const {warnings} = validatePack(goodMath(), {count: 99, name: '数学·一年级上册'});
  assert.ok(warnings.some(w => w.includes('catalog.count')));
});

t('catalog 无条目应给警告', () => {
  const {warnings} = validatePack(goodMath(), undefined);
  assert.ok(warnings.some(w => w.includes('catalog.json')));
});

// ---------- 常量自检 ----------
t('SUBJECT_TYPES 覆盖两个学科', () => {
  assert.deepStrictEqual(Object.keys(SUBJECT_TYPES).sort(), ['chinese', 'math']);
});

t('RARITIES 为六档', () => {
  assert.strictEqual(RARITIES.length, 6);
  assert.strictEqual(RARITIES[0], 'white');
  assert.strictEqual(RARITIES[5], 'red');
});

t('SOURCES 为五类', () => {
  assert.strictEqual(SOURCES.length, 5);
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 校验器自测 ${pass} 项全过。`);
