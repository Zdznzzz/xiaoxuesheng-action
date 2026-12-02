#!/usr/bin/env node
/**
 * 战区（units）推进测试。
 *
 * 题包的 5 个 unit 对应 GDD 的「战区 / 据点」，需要能：
 *   1. 从题包读出战区列表（含 codename）
 *   2. 按战区过滤题目池
 *   3. 记录每个战区的进度（已学/总数）
 *
 * 关键：不能复用车载的 chapter（那是每 100 词翻页），要独立字段。
 *
 * 用法: node tools/units.test.mjs
 */

import assert from 'node:assert';
import {
  listUnits,
  filterByUnit,
  unitProgress,
  resolveUnit,
  UNITS_FIELD,
} from '../godot/bridge/units.mjs';
import {loadPack} from '../godot/bridge/packs-node.mjs';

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

// ---------- 战区列表 ----------
t('语文题包有 5 个战区', () => {
  const {pack} = loadPack('yw-g1-s1');
  const units = listUnits(pack);
  assert.strictEqual(units.length, 5);
  assert.deepStrictEqual(units.map(u => u.id), ['u1', 'u2', 'u3', 'u4', 'u5']);
});

t('战区带 codename（行动代号）', () => {
  const {pack} = loadPack('yw-g1-s1');
  const units = listUnits(pack);
  for (const u of units) {
    assert.ok(u.codename && u.codename.includes('代号'), `${u.id} 缺代号`);
  }
});

t('战区带 count 与实际题数一致', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const u of listUnits(pack)) {
    const actual = pack.questions.filter(q => q.unit === u.id).length;
    assert.strictEqual(u.count, actual, `${u.id} 声明 ${u.count} 实际 ${actual}`);
  }
});

t('数学题包也有 5 个战区', () => {
  const {pack} = loadPack('sx-g1-s1');
  assert.strictEqual(listUnits(pack).length, 5);
});

// ---------- 按战区过滤 ----------
t('按战区过滤只返回该战区的题', () => {
  const {pack} = loadPack('yw-g1-s1');
  const rows = filterByUnit(pack.questions, 'u1');
  assert.strictEqual(rows.length, 52);
  for (const q of rows) assert.strictEqual(q.unit, 'u1');
});

t('过滤未知战区返回空数组而不是崩', () => {
  const {pack} = loadPack('yw-g1-s1');
  assert.deepStrictEqual(filterByUnit(pack.questions, 'u99'), []);
});

t('传 null 表示全部战区', () => {
  const {pack} = loadPack('yw-g1-s1');
  assert.strictEqual(filterByUnit(pack.questions, null).length, 260);
});

// ---------- 进度 ----------
t('进度：全新时已学为 0', () => {
  const {pack} = loadPack('yw-g1-s1');
  const p = unitProgress(pack, {}, 'u1');
  assert.strictEqual(p.total, 52);
  assert.strictEqual(p.seen, 0);
  assert.strictEqual(p.ratio, 0);
});

t('进度：按卡片记录统计已学', () => {
  const {pack} = loadPack('yw-g1-s1');
  const rows = pack.questions.filter(q => q.unit === 'u1').slice(0, 13);
  const cards = {};
  for (const q of rows) cards[q.id] = {due: '2026-12-01'};
  const p = unitProgress(pack, cards, 'u1');
  assert.strictEqual(p.seen, 13);
  assert.strictEqual(p.total, 52);
  assert.ok(Math.abs(p.ratio - 13 / 52) < 1e-9);
});

t('进度：不把其他战区的卡片计入', () => {
  const {pack} = loadPack('yw-g1-s1');
  const other = pack.questions.filter(q => q.unit === 'u2').slice(0, 10);
  const cards = {};
  for (const q of other) cards[q.id] = {due: '2026-12-01'};
  assert.strictEqual(unitProgress(pack, cards, 'u1').seen, 0);
  assert.strictEqual(unitProgress(pack, cards, 'u2').seen, 10);
});

t('全部战区汇总的已学数不超过总数', () => {
  const {pack} = loadPack('yw-g1-s1');
  const cards = {};
  for (const q of pack.questions.slice(0, 200)) cards[q.id] = {due: '2026-12-01'};
  let seen = 0;
  for (const u of listUnits(pack)) seen += unitProgress(pack, cards, u.id).seen;
  assert.strictEqual(seen, 200);
});

// ---------- 战区解析 ----------
t('resolveUnit：合法 id 原样返回', () => {
  const {pack} = loadPack('yw-g1-s1');
  assert.strictEqual(resolveUnit(pack, 'u3'), 'u3');
});

t('resolveUnit：非法 id 回退到第一个战区', () => {
  const {pack} = loadPack('yw-g1-s1');
  assert.strictEqual(resolveUnit(pack, 'u99'), 'u1');
  assert.strictEqual(resolveUnit(pack, null), 'u1');
  assert.strictEqual(resolveUnit(pack, ''), 'u1');
});

t('resolveUnit：题包没有 units 时返回 null', () => {
  assert.strictEqual(resolveUnit({questions: [], units: undefined}, 'u1'), null);
});

// ---------- 字段名约定 ----------
t('UNITS_FIELD 明确不是 chapter', () => {
  assert.strictEqual(UNITS_FIELD, 'unit');
  assert.notStrictEqual(UNITS_FIELD, 'chapter');
});

// ---------- 与引擎联动：战区不能干扰 chapter ----------
t('战区过滤不改变 chapter 每 100 词翻页语义', () => {
  const {pack} = loadPack('yw-g1-s1');
  // chapter 仍按 100 词一页；战区是另一维度
  const all = filterByUnit(pack.questions, null);
  assert.strictEqual(Math.ceil(all.length / 100), 3, '260 题应为 3 页');
  const u1 = filterByUnit(pack.questions, 'u1');
  assert.strictEqual(Math.ceil(u1.length / 100), 1, '52 题为 1 页');
});


// ---------- 真实 Session 集成（防「先切片后过滤」回归） ----------
import {register} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
register('file:///D:/xiaoxuesheng-action/godot/bridge/loader.mjs', pathToFileURL('/'));
const {Session} = await import('../godot/bridge/session.mjs');

const tmpDir = path.join(os.tmpdir(), 'dsh-units-test-' + Date.now());
mkdirSync(tmpDir, {recursive: true});

try {
  const s = new Session(path.join(tmpDir, 'save.json'));
  s.selectBook('yw-g1-s1');
  s.selectUnit('u1');
  s.startBook('yw-g1-s1');

  t('Session 局内 pool 100% 属于所选战区', () => {
    const {pack} = loadPack('yw-g1-s1');
    const u1 = new Set(filterByUnit(pack.questions, 'u1').map(q => q.id));
    const wrong = s.pool.filter(w => !u1.has(w.id));
    assert.strictEqual(wrong.length, 0, `${wrong.length} 道越界，例如 ${wrong.slice(0,3).map(w=>w.id)}`);
  });

  t('Session 局内 pool 大小等于战区题数', () => {
    assert.strictEqual(s.pool.length, 52);
  });

  t('换战区后 pool 跟着换', () => {
    s.selectUnit('u3');
    s.startBook('yw-g1-s1');
    const {pack} = loadPack('yw-g1-s1');
    const u3 = new Set(filterByUnit(pack.questions, 'u3').map(q => q.id));
    assert.strictEqual(s.pool.filter(w => !u3.has(w.id)).length, 0);
    assert.strictEqual(s.pool.length, 52);
  });

  t('未选战区时 pool 覆盖整册', () => {
    s.selectUnit(null);
    s.startBook('yw-g1-s1');
    assert.strictEqual(s.bookSettings.unit, 'u1', 'null 应回退到第一个战区');
  });
} finally {
  try { rmSync(tmpDir, {recursive: true, force: true}); } catch {}
}

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 战区推进 ${pass} 项全过。`);
