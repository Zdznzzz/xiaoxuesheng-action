#!/usr/bin/env node
/**
 * 拖拽题测试：drag_build（按槽位拼装）与 drag_sort（排序）。
 *
 * 关键陷阱：drag_sort 的 items 可能含重复项（如「横、横、撇、捺」），
 * 判题必须按位置逐位比较，不能用 indexOf。
 *
 * 用法: node tools/drag.test.mjs
 */

import assert from 'node:assert';
import {createDrag, judgeDrag, publicDrag} from '../godot/bridge/choice-questions.mjs';
import {loadPack} from '../godot/bridge/packs-node.mjs';
import {toWordRecord, TYPE_SUPPORT} from '../godot/bridge/packs.mjs';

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

const buildQ = {
  id: 'yw-g1-0105',
  type: 'drag_build',
  stem: '拼出“天”的拼音',
  slots: ['声母', '韵母', '声调'],
  options: {声母: ['t', 'sh', 'zh'], 韵母: ['ian', 'ou', 'iao'], 声调: ['1', '2', '3', '4']},
  answer: ['t', 'ian', '1'],
};

const sortQ = {
  id: 'yw-g1-0157',
  type: 'drag_sort',
  stem: '把“天”字的笔画按笔顺排好',
  items: ['横', '横', '撇', '捺'],
  answer: ['横', '横', '撇', '捺'],
};

// ---------- 出题 ----------
t('drag_build 出题结构正确', () => {
  const q = createDrag(buildQ, 'tok');
  assert.strictEqual(q.mode, 'drag_build');
  assert.strictEqual(q.inputMode, 'drag');
  assert.deepStrictEqual(q.slots, ['声母', '韵母', '声调']);
  assert.deepStrictEqual(q.placement, [null, null, null], '初始应为空槽位');
  assert.strictEqual(q.answered, false);
});

t('drag_build 候选池只含该槽位的选项', () => {
  const q = createDrag(buildQ, 'tok');
  assert.deepStrictEqual(q.pool, buildQ.options);
});

t('drag_sort 出题结构正确', () => {
  const q = createDrag(sortQ, 'tok');
  assert.strictEqual(q.mode, 'drag_sort');
  assert.strictEqual(q.inputMode, 'drag');
  assert.deepStrictEqual(q.items, ['横', '横', '撇', '捺']);
  assert.deepStrictEqual(q.placement, [], '排序题初始为空');
  assert.strictEqual(q.answered, false);
});

t('出题不带答案（防作弊）', () => {
  for (const q of [createDrag(buildQ, 'tok'), createDrag(sortQ, 'tok')]) {
    assert.strictEqual('answer' in q, false, `${q.mode} 泄露了 answer`);
  }
});

t('未知题型抛错', () => {
  assert.throws(() => createDrag({id: 'x', type: 'choice'}, 'tok'), /不支持的拖拽题型/);
});

// ---------- 判题：drag_build ----------
t('drag_build 全对', () => {
  assert.strictEqual(judgeDrag(buildQ, ['t', 'ian', '1']), true);
});

t('drag_build 声母错', () => {
  assert.strictEqual(judgeDrag(buildQ, ['sh', 'ian', '1']), false);
});

t('drag_build 声调错', () => {
  assert.strictEqual(judgeDrag(buildQ, ['t', 'ian', '2']), false);
});

t('drag_build 未填满不算对', () => {
  assert.strictEqual(judgeDrag(buildQ, ['t', 'ian', null]), false);
  assert.strictEqual(judgeDrag(buildQ, []), false);
});

t('drag_build 长度不符不算对', () => {
  assert.strictEqual(judgeDrag(buildQ, ['t', 'ian']), false);
});

// ---------- 判题：drag_sort ----------
t('drag_sort 顺序正确', () => {
  assert.strictEqual(judgeDrag(sortQ, ['横', '横', '撇', '捺']), true);
});

t('drag_sort 顺序错误', () => {
  assert.strictEqual(judgeDrag(sortQ, ['捺', '撇', '横', '横']), false);
});

t('drag_sort 重复项按位置比较，不能靠 indexOf', () => {
  // 「横、横」互换后结果相同（值相等），这是合法且应判对
  assert.strictEqual(judgeDrag(sortQ, ['横', '横', '撇', '捺']), true);
  // 但「横、撇、横、捺」必须判错
  assert.strictEqual(judgeDrag(sortQ, ['横', '撇', '横', '捺']), false);
});

t('drag_sort 长度不足不算对', () => {
  assert.strictEqual(judgeDrag(sortQ, ['横', '横']), false);
});

t('drag_sort 元素对但数量不对不算对', () => {
  assert.strictEqual(judgeDrag(sortQ, ['横', '横', '撇', '捺', '点']), false);
});

// ---------- 快照 ----------
t('publicDrag 不泄露答案', () => {
  const q = createDrag(buildQ, 'tok');
  const pub = publicDrag(q);
  assert.strictEqual('answer' in pub, false);
  assert.strictEqual(pub.mode, 'drag_build');
  assert.ok(Array.isArray(pub.placement));
});

t('publicDrag 保留 placement 供回显', () => {
  const q = createDrag(buildQ, 'tok');
  q.placement = ['t', 'ian', '1'];
  q.answered = true;
  q.correct = true;
  const pub = publicDrag(q);
  assert.deepStrictEqual(pub.placement, ['t', 'ian', '1']);
  assert.strictEqual(pub.correct, true);
});

// ---------- 与真实题包联动 ----------
t('语文题包 104 道拖拽题全部可解析', () => {
  const {pack} = loadPack('yw-g1-s1');
  const drags = pack.questions.filter(q => q.type.startsWith('drag'));
  assert.strictEqual(drags.length, 104);
  for (const q of drags) {
    const cq = createDrag(q, 'tok');
    assert.ok(cq.mode === 'drag_build' || cq.mode === 'drag_sort');
  }
});

t('每道拖拽题的答案都能判对', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type.startsWith('drag'))) {
    assert.strictEqual(judgeDrag(q, q.answer), true, `${q.id} 自己的答案判错`);
  }
});

t('每道 drag_build 的答案都在候选池内', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type === 'drag_build')) {
    for (let i = 0; i < q.slots.length; i++) {
      const slot = q.slots[i];
      assert.ok(
        q.options[slot].includes(q.answer[i]),
        `${q.id} 槽位「${slot}」的答案 ${q.answer[i]} 不在候选中`,
      );
    }
  }
});

t('每道 drag_sort 的 items 与 answer 元素一致', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type === 'drag_sort')) {
    const a = [...q.items].sort();
    const b = [...q.answer].sort();
    assert.deepStrictEqual(a, b, `${q.id} items 与 answer 元素不一致`);
  }
});

t('投影后拖拽题标记为可玩', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type.startsWith('drag'))) {
    const w = toWordRecord(q, pack.id);
    assert.strictEqual(w.playable, true, `${q.id} 应可玩`);
    assert.strictEqual(w.inputMode, 'drag');
  }
});

t('从投影后的词记录也能出题并判题', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type.startsWith('drag'))) {
    const w = toWordRecord(q, pack.id);
    const cq = createDrag(w, 'tok');
    assert.strictEqual(cq.mode, q.type, `${q.id} 投影后题型解析错误`);
    assert.strictEqual(judgeDrag(w, q.answer), true, `${q.id} 投影后判题失败`);
  }
});

t('语文可玩率提升到 260/260', () => {
  const {pack} = loadPack('yw-g1-s1');
  const playable = pack.questions.filter(q => TYPE_SUPPORT[q.type]?.playable).length;
  assert.strictEqual(playable, 260, `实际 ${playable}`);
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 拖拽题 ${pass} 项全过。`);
