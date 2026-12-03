#!/usr/bin/env node
/**
 * 引擎接线回归测试：题包接入后，原有英语词书必须完全不受影响。
 *
 * 用法: node tools/wordbooks.test.mjs
 */

import assert from 'node:assert';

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

// wordbooks.mjs 依赖 TS 源（words.ts），Node 直接 import 会失败，
// 因此这里只验证纯数据面：题包加载与 id 隔离。
import {loadAllPacks, loadPack} from '../godot/bridge/packs-node.mjs';
import {toWordRecord} from '../godot/bridge/packs.mjs';

const ENGLISH_BOOK_IDS = ['zk', 'gk', 'cet4', 'cet6', 'ky'];

t('题包加载无错误', () => {
  const {errors} = loadAllPacks();
  assert.deepStrictEqual(errors, []);
});

t('题包 id 与英语词书 id 完全不相交', () => {
  const {books} = loadAllPacks();
  const packIds = new Set(books.map(b => b.id));
  for (const e of ENGLISH_BOOK_IDS) {
    assert.ok(!packIds.has(e), `冲突: ${e}`);
  }
});

t('题包词条 id 不落入英语词条命名空间', () => {
  const {pools} = loadAllPacks();
  for (const [packId, rows] of pools) {
    for (const w of rows) {
      // 题包 id 形如 yw-g1-0001（一册一学期）或 sx-g2-s1-0001（同学年多册，
      // 必须带学期位才能全局唯一）
      assert.ok(
        /^(yw|sx)-g\d(-s\d)?-\d{4}$/.test(w.id),
        `题包 ${packId} 的词条 id「${w.id}」不符合题包命名`,
      );
    }
  }
});

t('题包词条 id 全局唯一', () => {
  const {pools} = loadAllPacks();
  const seen = new Set();
  for (const rows of pools.values()) {
    for (const w of rows) {
      assert.ok(!seen.has(w.id), `重复 id: ${w.id}`);
      seen.add(w.id);
    }
  }
});

t('所有题包词条的 meaning 均非空（否则选择题无正确答案）', () => {
  const {pools} = loadAllPacks();
  for (const [packId, rows] of pools) {
    for (const w of rows) {
      // 选择题需要 meaning 作为正确答案文本；数字键盘题用 answer 判题
      if (w.playable && w.engineMode === 'choose_meaning') {
        assert.ok(
          typeof w.meaning === 'string' && w.meaning.trim(),
          `${packId}/${w.id} 可玩但 meaning 为空`,
        );
      }
      if (w.playable && w.engineMode === 'numkey') {
        assert.ok(
          typeof w.answer === 'string' && w.answer.trim(),
          `${packId}/${w.id} 数字键盘题缺 answer`,
        );
      }
    }
  }
});

t('可玩题目标的 engineMode 均为引擎已有模式', () => {
  const modes = ['spelling', 'choose_meaning', 'choose_word'];
  const {pools} = loadAllPacks();
  for (const rows of pools.values()) {
    for (const w of rows) {
      if (w.playable && w.engineMode === 'numkey') {
        // 数字键盘：不走三枚举，但必须有答案
        assert.ok(w.answer, `${w.id} numkey 缺 answer`);
      } else if (w.playable && w.engineMode === 'drag') {
        // 拖拽：不走三枚举，但必须有答案
        assert.ok(w.answer, `${w.id} drag 缺 answer`);
      } else if (w.playable) {
        assert.ok(modes.includes(w.engineMode), `${w.id} 的 mode 非法: ${w.engineMode}`);
      } else {
        assert.strictEqual(w.engineMode, null, `${w.id} 不可玩却带 mode`);
      }
    }
  }
});

t('题包 units 与 catalog 一致', () => {
  const {books} = loadAllPacks();
  for (const b of books) {
    const {pack} = loadPack(b.id);
    assert.strictEqual(b.units.length, pack.units.length);
    for (let i = 0; i < b.units.length; i++) {
      assert.strictEqual(b.units[i].id, pack.units[i].id);
    }
  }
});

t('投影不修改源题目对象', () => {
  const {pack} = loadPack('yw-g1-s1');
  const before = JSON.stringify(pack.questions[0]);
  toWordRecord(pack.questions[0], pack.id);
  assert.strictEqual(JSON.stringify(pack.questions[0]), before);
});

console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 引擎接线回归 ${pass} 项全过。`);
