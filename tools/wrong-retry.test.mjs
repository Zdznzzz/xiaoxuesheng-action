#!/usr/bin/env node
/**
 * 答错后的答题流程：必须清空当前题的已选答案/输入，停留在同一道题要求重答。
 *
 * 覆盖的选择题流程来自题包（yw-g1-s1 的 choice / sx-g1-s1 的 calc），
 * 拖拽题来自 yw-g1-s1 的 drag_build / drag_sort。
 *
 * 用法: node tools/wrong-retry.test.mjs
 */

import assert from 'node:assert';
import {register} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
register(pathToFileURL(path.join(HERE, '..', 'godot', 'bridge', 'loader.mjs')).href, pathToFileURL('/'));
const {Session} = await import('../godot/bridge/session.mjs');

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

const dir = path.join(os.tmpdir(), 'wrong-retry-' + Date.now());
mkdirSync(dir, {recursive: true});
let seq = 0;
const newSession = () => new Session(path.join(dir, `s${seq++}.json`));

/** 开一局并把指定题型的题排到池首 */
function open(book = 'yw-g1-s1', unit = 'u1', pred = w => w.questionType === 'choice') {
  const s = newSession();
  s.selectBook(book);
  s.selectUnit(unit);
  s.startBook(book);
  const target = s.pool.find(pred);
  assert.ok(target, '池中没有目标题型');
  s.pool = [target, ...s.pool.filter(w => w.id !== target.id)];
  s.index = 0;
  s.choiceQuestion = null;
  return {s, target};
}

/** 答错当前题；返回作答前的题目对象 */
function answerWrong(s) {
  const q = s.choice();
  assert.ok(q, 'choice() 必须有题');
  const w = s.word;
  if (q.inputMode === 'numkey') {
    s.command('choose', {token: q.token, value: String(Number(w.answer) + 1)});
  } else if (q.inputMode === 'drag') {
    const want = [...w.answer];
    const reversed = [...want].reverse();
    const wrong = JSON.stringify(reversed) === JSON.stringify(want)
      ? [String(want[0]), ...want.slice(1)] : reversed;
    s.command('choose', {token: q.token, placement: wrong});
  } else {
    const option = q.options.find(o => !o.correct);
    s.command('choose', {token: q.token, option: option.id});
  }
  return q;
}

/** 答对当前题 */
function answerRight(s) {
  const q = s.choice();
  const w = s.word;
  if (q.inputMode === 'numkey') s.command('choose', {token: q.token, value: String(w.answer)});
  else if (q.inputMode === 'drag') s.command('choose', {token: q.token, placement: [...w.answer]});
  else s.command('choose', {token: q.token, option: q.options.find(o => o.correct).id});
  return q;
}

/** 走完反馈冷却 */
function settle(s, ms = 1200) {
  for (let t = 0; t < ms; t += 100) s.command('tick', {delta: 100});
}

try {
  // ================================================ 1. 答错不跳题
  t('答错后 index 不变、仍是同一道题', () => {
    const {s, target} = open();
    const token = s.choice().token;
    answerWrong(s);
    assert.strictEqual(s.index, 0, `答错后 index 变成了 ${s.index}`);
    assert.strictEqual(s.word.id, target.id, '答错后换题了');
    assert.strictEqual(s.choice().token, token, '答错后题目对象被换掉了');
  });

  t('答错且反馈走完后仍停在同一道题', () => {
    const {s, target} = open();
    const token = s.choice().token;
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.index, 0, `冷却结束后跳到了 ${s.index}`);
    assert.strictEqual(s.word.id, target.id, '冷却结束后换题了');
    assert.strictEqual(s.choice().token, token, '冷却结束后重新生成了题目');
  });

  // ================================================ 2. 答错清空已选答案
  t('答错反馈期间保留对错标记（便于讲解析）', () => {
    const {s} = open();
    answerWrong(s);
    const pdf = s.snapshot().choice;
    assert.strictEqual(pdf.answered, true, '答完的题应标记 answered');
    assert.strictEqual(pdf.correct, false, '答错应标记 correct=false');
  });

  t('答错冷却结束后清空已选答案并允许重答', () => {
    const {s} = open();
    answerWrong(s);
    settle(s);
    const q = s.choice();
    const pub = s.snapshot().choice;
    assert.strictEqual(q.answered, false, '重答前 answered 必须为 false');
    assert.strictEqual(pub.answered, false, '快照里的 answered 必须为 false');
    assert.strictEqual(pub.selected, null, `已选答案未清空：${pub.selected}`);
    assert.strictEqual('correctId' in pub, false, '未作答的快照不应带正确答案');
    assert.strictEqual(q.selected, null, '服务端仍留着上一题的选择');
  });

  t('答错重答：同一道题可以再作答，答对后才进入下一题', () => {
    const {s, target} = open();
    answerWrong(s);
    settle(s);
    const token = s.choice().token;
    answerRight(s);
    assert.strictEqual(s.choice().correct, true, '重答应判对');
    assert.strictEqual(s.word.id, target.id, '重答时换了题');
    assert.strictEqual(s.choice().token, token, '重答时重新生成了题目');
    settle(s);
    assert.strictEqual(s.index, 1, `答对后应前进 1 题，实际 ${s.index}`);
    assert.notStrictEqual(s.word.id, target.id, '答对后应换到下一题');
  });

  t('连续答错两次仍停在同一道题，不会跳过该题', () => {
    const {s, target} = open();
    const token = s.choice().token;
    answerWrong(s);
    settle(s);
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.index, 0, `连续答错后 index=${s.index}`);
    assert.strictEqual(s.word.id, target.id, '连续答错后换题了');
    assert.strictEqual(s.choice().token, token, '连续答错后题目变了');
  });

  // ================================================ 3. 数字键盘 / 拖拽题清空输入
  t('数字键盘题答错后清空已输入内容', () => {
    const {s} = open('sx-g1-s1', 'u2', w => w.questionType === 'calc');
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.choice().answered, false, '数字题未重置为可作答');
    assert.strictEqual(s.snapshot().choice.entered, '', `输入未清空：${s.snapshot().choice.entered}`);
  });

  t('数字键盘题重开时 revision 变化（客户端据此丢弃旧输入）', () => {
    const {s} = open('sx-g1-s1', 'u2', w => w.questionType === 'calc');
    const q = s.choice();
    const submitted = String(Number(q.expected) + 1);
    const before = s.snapshot().choice;
    answerWrong(s);
    const answered = s.snapshot().choice;
    assert.strictEqual(answered.revision, before.revision,
      '答错反馈期间不该换 revision（否则界面会丢掉对错回显）');
    assert.strictEqual(answered.entered, submitted, '反馈期间应保留已输入内容供回看');
    settle(s);
    const reopened = s.snapshot().choice;
    assert.notStrictEqual(reopened.revision, before.revision,
      '重开的题目必须换 revision，客户端才知道要丢弃旧输入');
    assert.strictEqual(reopened.entered, '', '重开后 entered 应为空');
    assert.strictEqual(reopened.answered, false);
    assert.strictEqual(reopened.revision, before.revision + 1, '重开只应 +1 次 revision');
    // 重开后再次作答，判题用的是新输入而不是旧值
    s.command('choose', {token: reopened.token, value: String(q.expected)});
    assert.strictEqual(s.choice().correct, true, '重答正确答案被判错');
  });

  t('数字键盘题重开后旧输入不会成为下一次判题的输入', () => {
    const {s} = open('sx-g1-s1', 'u2', w => w.questionType === 'calc');
    const q = s.choice();
    const want = String(q.expected);
    q.entered = String(Number(want) + 1);
    answerWrong(s);
    settle(s);
    // 重开后「没输入就提交」应判错（空输入），而不是沿用旧值
    s.command('choose', {token: s.choice().token, value: ''});
    assert.notStrictEqual(s.choice().correct, true,
      '重开后空输入被判对，说明旧输入被沿用了');
  });

  t('重开后的正常作答不会被快照反复清空（客户端输入要能累积）', () => {
    const {s} = open('sx-g1-s1', 'u2', w => w.questionType === 'calc');
    const q = s.choice();
    answerWrong(s);
    settle(s);
    // 重开之后，revision 必须停在同一个值：客户端靠「revision 没变」判断
    // 这一轮输入可以保留，否则每按一个数字就被下一次 tick 清空（实测点不动）。
    const reopenedRevision = s.snapshot().choice.revision;
    for (let i = 0; i < 10; i++) {
      s.command('tick', {delta: 100});
      assert.strictEqual(s.snapshot().choice.revision, reopenedRevision,
        `第 ${i} 次 tick 又改了 revision，客户端输入会被反复清空`);
    }
    const cur = s.choice();
    cur.entered = '1';
    s.command('tick', {delta: 100});
    assert.strictEqual(s.snapshot().choice.revision, reopenedRevision);
  });

  t('拖拽题答错后清空排列', () => {
    const {s} = open('yw-g1-s1', 'u3', w => w.questionType === 'drag_build');
    answerWrong(s);
    settle(s);
    const pub = s.snapshot().choice;
    assert.strictEqual(pub.answered, false, '拖拽题未重置为可作答');
    assert.ok(Array.isArray(pub.placement) && pub.placement.every(v => v === null),
      `排列未清空：${JSON.stringify(pub.placement)}`);
  });

  // ================================================ 4. 不得打乱现有错题/结算体系
  t('答错仍写入错题（card.lastRating=Again）', () => {
    const {s, target} = open('sx-g1-s1', 'u2', w => w.questionType === 'calc');
    answerWrong(s);
    const card = s.study.data.cards?.[target.id];
    assert.ok(card, '错题未记录卡片');
    assert.strictEqual(card.lastRating, 1, `lastRating 应为 Again(1)，实际 ${card.lastRating}`);
  });

  t('答错不推进本轮完成数，重答正确后只算一次', () => {
    const {s} = open();
    s.startStudy(false);
    s.index = 0;
    s.choiceQuestion = null;
    const before = s.lesson.completed;
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.lesson.completed, before, `答错不应计入完成数，实际 ${s.lesson.completed}`);
    answerRight(s);
    assert.strictEqual(s.lesson.completed, before + 1, `重答成功应只 +1，实际 ${s.lesson.completed}`);
  });

  t('答错不再向本轮题目队列追加重复的“错题再练”副本', () => {
    const {s} = open();
    s.startStudy(false);
    s.index = 0;
    s.choiceQuestion = null;
    const total = s.mission.items.length;
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.mission.items.length, total,
      `答错后队列从 ${total} 涨到 ${s.mission.items.length}：不跳题就不该再排一份副本`);
  });

  // ================================================ 5. 总监挑战同样不重复
  t('总监挑战答错也停在同一道题，且不把题塞回池尾', () => {
    const s = newSession();
    s.selectBook('yw-g1-s1');
    s.startBoss({id: 'yw-g1-s1', recall: true});
    const target = s.pool.find(w => w.questionType === 'choice');
    assert.ok(target, '总监挑战池里没有选择题');
    s.pool = [target, ...s.pool.filter(w => w.id !== target.id)];
    s.index = 0;
    s.choiceQuestion = null;
    const token = s.choice().token;
    const poolSize = s.pool.length;
    answerWrong(s);
    settle(s);
    assert.strictEqual(s.choice().token, token, '总监挑战答错后换题了');
    assert.strictEqual(s.index, 0, `总监挑战答错后 index=${s.index}`);
    // 不能把同一道题再塞一份：那等于同一题被加载两次
    const copies = s.pool.filter(w => w.id === target.id).length;
    assert.strictEqual(copies, 1, `池里出现了 ${copies} 份同一道题`);
    assert.strictEqual(s.pool.length, poolSize, `池从 ${poolSize} 变成 ${s.pool.length}`);
  });

  t('总监挑战答错后仍可重答并推进', () => {
    const s = newSession();
    s.selectBook('yw-g1-s1');
    s.startBoss({id: 'yw-g1-s1', recall: true});
    const target = s.pool.find(w => w.questionType === 'choice');
    s.pool = [target, ...s.pool.filter(w => w.id !== target.id)];
    s.index = 0;
    s.choiceQuestion = null;
    const token = s.choice().token;
    answerWrong(s);
    settle(s);
    answerRight(s);
    assert.strictEqual(s.choice().correct, true, '总监挑战重答没判对');
    settle(s);
    assert.notStrictEqual(s.choice().token, token, '总监挑战答对后没切题');
    assert.strictEqual(s.index, 1, `总监挑战答对后 index=${s.index}`);
  });
} finally {
  try { rmSync(dir, {recursive: true, force: true}); } catch {}
}

console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 答错重答 ${pass} 项全过。`);
