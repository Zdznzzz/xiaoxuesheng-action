#!/usr/bin/env node
/**
 * 数字键盘题测试：calc 题必须能出题、判题、并与题包答案一致。
 *
 * 用法: node tools/numkey.test.mjs
 */

import assert from 'node:assert';
import {createNumKey, judgeNumKey, publicChoice, INPUT_MODES} from '../godot/bridge/choice-questions.mjs';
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

// ---------- 出题 ----------
t('createNumKey 生成 numkey 题', () => {
  const q = createNumKey({id: 'x1', word: '8 + 7 = ?', answer: '15'}, 'tok');
  assert.strictEqual(q.mode, 'numkey');
  assert.strictEqual(q.inputMode, 'numkey');
  assert.strictEqual(q.prompt, '8 + 7 = ?');
  assert.strictEqual(q.expected, '15');
  assert.deepStrictEqual(q.options, []);
  assert.strictEqual(q.answered, false);
});

t('缺答案的题必须抛错', () => {
  assert.throws(() => createNumKey({id: 'x', word: '1+1=?'}, 'tok'), /缺少答案/);
});

// ---------- 判题 ----------
t('判题：正确', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  assert.strictEqual(judgeNumKey(q, '15'), true);
});

t('判题：错误', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  assert.strictEqual(judgeNumKey(q, '16'), false);
});

t('判题：前导零视为同一数值', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  assert.strictEqual(judgeNumKey(q, '015'), true);
});

t('判题：空输入不算对', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  assert.strictEqual(judgeNumKey(q, ''), false);
});

t('判题：0 是合法答案', () => {
  const q = createNumKey({word: '5-5=?', answer: '0'}, 'tok');
  assert.strictEqual(judgeNumKey(q, '0'), true);
  assert.strictEqual(judgeNumKey(q, '00'), true);
  assert.strictEqual(judgeNumKey(q, '1'), false);
});

// ---------- 公开快照不泄露答案 ----------
t('publicChoice 不暴露 expected', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  const pub = publicChoice(q);
  assert.strictEqual('expected' in pub, false, '快照泄露了答案');
  assert.strictEqual(pub.inputMode, 'numkey');
  assert.strictEqual(pub.prompt, '8+7=?');
});

t('publicChoice 保留 entered 用于回显', () => {
  const q = createNumKey({word: '8+7=?', answer: '15'}, 'tok');
  q.entered = '15';
  q.answered = true;
  q.correct = true;
  const pub = publicChoice(q);
  assert.strictEqual(pub.entered, '15');
  assert.strictEqual(pub.correct, true);
});

// ---------- 与真实题包联动 ----------
t('数学题包 60 道 calc 全部走 numkey', () => {
  const {pack} = loadPack('sx-g1-s1');
  const calcs = pack.questions.filter(q => q.type === 'calc');
  assert.strictEqual(calcs.length, 60);
  for (const q of calcs) {
    const w = toWordRecord(q, pack.id);
    assert.strictEqual(w.inputMode, 'numkey', `${q.id} 未标记 numkey`);
    assert.strictEqual(w.playable, true, `${q.id} 应可玩`);
  }
});

t('calc 投影后答案与题包一致', () => {
  const {pack} = loadPack('sx-g1-s1');
  for (const q of pack.questions.filter(x => x.type === 'calc')) {
    const w = toWordRecord(q, pack.id);
    const nq = createNumKey(w, 'tok');
    assert.strictEqual(nq.expected, String(q.answer), `${q.id} 答案不一致`);
    assert.strictEqual(judgeNumKey(nq, q.answer), true, `${q.id} 自己的答案判错`);
  }
});

t('拖动题标 drag，不应被误标 numkey', () => {
  const {pack} = loadPack('yw-g1-s1');
  for (const q of pack.questions.filter(x => x.type.startsWith('drag'))) {
    const w = toWordRecord(q, pack.id);
    assert.strictEqual(w.playable, true, `${q.id} 应可玩`);
    assert.strictEqual(w.inputMode, 'drag', `${q.id} 应为 drag`);
  }
});

// ---------- 可玩性 ----------
t('数学可玩率提升到 192/192', () => {
  const {pack} = loadPack('sx-g1-s1');
  const playable = pack.questions.filter(q => TYPE_SUPPORT[q.type]?.playable).length;
  assert.strictEqual(playable, 192, `实际 ${playable}`);
});

t('INPUT_MODES 含 numkey', () => {
  assert.ok(INPUT_MODES.numkey);
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 数字键盘题 ${pass} 项全过。`);
