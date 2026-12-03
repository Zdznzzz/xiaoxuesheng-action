#!/usr/bin/env node
/**
 * 题包桥接层测试。
 *
 * 用法: node tools/packs-bridge.test.mjs
 */

import assert from 'node:assert';
import {loadPack, loadCatalog, listPackIds, loadAllPacks} from '../godot/bridge/packs-node.mjs';
import {
  toWordRecord,
  toBookEntry,
  playability,
  TYPE_SUPPORT,
  ENGINE_MODES,
} from '../godot/bridge/packs.mjs';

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

// ---------- 加载 ----------
t('能列出两个题包', () => {
  const ids = listPackIds();
  assert.ok(ids.includes('yw-g1-s1'), '缺语文题包');
  assert.ok(ids.includes('sx-g1-s1'), '缺数学题包');
});

t('catalog.json 可读且为数组', () => {
  const cat = loadCatalog();
  assert.ok(Array.isArray(cat));
  assert.ok(cat.length >= 2, `至少 2 个题包，实际 ${cat.length}`);
  // 目录条目必须与磁盘上的题包一一对应
  assert.strictEqual(cat.length, listPackIds().length);
});

t('加载语文题包成功', () => {
  const {pack, error} = loadPack('yw-g1-s1');
  assert.strictEqual(error, null);
  assert.strictEqual(pack.questions.length, 260);
});

t('加载不存在的题包返回错误而不是抛异常', () => {
  const {pack, error} = loadPack('nope-pack');
  assert.strictEqual(pack, null);
  assert.ok(error && error.includes('不存在'));
});

// ---------- 投影 ----------
t('choice 题投影后有 word 与 meaning', () => {
  const {pack} = loadPack('yw-g1-s1');
  const q = pack.questions.find(x => x.type === 'choice');
  const w = toWordRecord(q, pack.id);
  assert.strictEqual(w.id, q.id);
  assert.strictEqual(w.word, q.stem);
  assert.strictEqual(w.meaning, q.options[q.answer]);
  assert.strictEqual(w.playable, true);
  assert.strictEqual(w.engineMode, 'choose_meaning');
});

t('calc 题投影后标记为 numkey 可玩', () => {
  const {pack} = loadPack('sx-g1-s1');
  const q = pack.questions.find(x => x.type === 'calc');
  const w = toWordRecord(q, pack.id);
  assert.strictEqual(w.playable, true);
  assert.strictEqual(w.engineMode, 'numkey');
  assert.strictEqual(w.inputMode, 'numkey');
});

t('compare 题投影后 meaning 为比较符', () => {
  const {pack} = loadPack('sx-g1-s1');
  const q = pack.questions.find(x => x.type === 'compare');
  const w = toWordRecord(q, pack.id);
  assert.strictEqual(w.meaning, q.answer);
  assert.strictEqual(w.playable, true);
});

t('投影保留 point / rarity / difficulty', () => {
  const {pack} = loadPack('yw-g1-s1');
  const q = pack.questions[0];
  const w = toWordRecord(q, pack.id);
  assert.strictEqual(w.point, q.point);
  assert.strictEqual(w.rarity, q.rarity);
  assert.strictEqual(w.difficulty, q.difficulty);
});

t('投影出的 word 记录具备引擎必备字段', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions) {
    const w = toWordRecord(q, pack.id);
    assert.ok('id' in w && 'word' in w && 'meaning' in w && 'frequency' in w);
    assert.ok(Number.isFinite(w.frequency), `${w.id} frequency 非数字`);
  }
});

// ---------- 书目录 ----------
t('toBookEntry 形状符合引擎 BOOKS 元素', () => {
  const {pack} = loadPack('yw-g1-s1');
  const b = toBookEntry(pack);
  assert.strictEqual(b.id, 'yw-g1-s1');
  assert.strictEqual(b.name, '语文·一年级上册');
  assert.strictEqual(b.count, 260);
  assert.strictEqual(b.subject, 'chinese');
  assert.ok(Array.isArray(b.units) && b.units.length === 5);
});

t('loadAllPacks 返回全部题包与词池', () => {
  const {books, pools, errors} = loadAllPacks();
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(books.length, listPackIds().length);
  assert.strictEqual(pools.size, books.length);
  assert.strictEqual(pools.get('yw-g1-s1').length, 260);
  assert.strictEqual(pools.get('sx-g1-s1').length, 192);
  assert.strictEqual(pools.get('sx-g2-s1').length, 260);
  assert.strictEqual(pools.get('sx-g2-s2').length, 254);
  assert.strictEqual(pools.get('yw-g1-s2').length, 240);
  assert.strictEqual(pools.get('sx-g1-s2').length, 220);
  assert.strictEqual(pools.get('yw-g2-s1').length, 260);
  assert.strictEqual(pools.get('yw-g2-s2').length, 264);
});

t('题包 id 与英语词书不冲突', () => {
  const {books} = loadAllPacks();
  const ids = books.map(b => b.id);
  for (const englishId of ['zk', 'gk', 'cet4', 'cet6', 'ky']) {
    assert.ok(!ids.includes(englishId), `与英语词书 ${englishId} 冲突`);
  }
});

// ---------- 可玩性统计 ----------
t('语文题包全部可玩（含拖拽题）', () => {
  const {pack} = loadPack('yw-g1-s1');
  const p = playability(pack);
  assert.strictEqual(p.total, 260);
  // 156 choice + 52 drag_build + 52 drag_sort
  assert.strictEqual(p.playable, 260);
  assert.strictEqual(p.blocked, 0);
  assert.strictEqual(p.byType.choice.playable, 156);
  assert.strictEqual(p.byType.drag_build.playable, 52);
  assert.strictEqual(p.byType.drag_sort.playable, 52);
});

t('数字题包全部可玩（calc 走数字键盘）', () => {
  const {pack} = loadPack('sx-g1-s1');
  const p = playability(pack);
  assert.strictEqual(p.total, 192);
  // 96 choice + 36 compare + 60 calc = 192
  assert.strictEqual(p.playable, 192);
  assert.strictEqual(p.blocked, 0);
  assert.strictEqual(p.byType.calc.playable, 60);
});

// ---------- 枚举自检 ----------
t('ENGINE_MODES 与原引擎一致', () => {
  assert.deepStrictEqual([...ENGINE_MODES], ['spelling', 'choose_meaning', 'choose_word']);
});

t('TYPE_SUPPORT 覆盖全部五种题型', () => {
  assert.deepStrictEqual(Object.keys(TYPE_SUPPORT).sort(), [
    'calc', 'choice', 'compare', 'drag_build', 'drag_sort',
  ]);
});

t('所有引擎模式都合法', () => {
  // numkey 是本项目新增的输入模式（数字键盘），不属于原引擎三枚举
  const EXTRA = ['numkey', 'drag'];
  for (const [type, s] of Object.entries(TYPE_SUPPORT)) {
    if (s.mode) {
      assert.ok(
        ENGINE_MODES.includes(s.mode) || EXTRA.includes(s.mode),
        `${type} 的 mode 非法: ${s.mode}`,
      );
    }
  }
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 桥接层自测 ${pass} 项全过。`);
