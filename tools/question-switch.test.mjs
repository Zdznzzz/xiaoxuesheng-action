#!/usr/bin/env node
/**
 * 切题一致性：每次切题只加载并显示一道当前题目。
 *
 * 以答题服务的快照为唯一事实来源，检查：
 *   1. 快照里的题目（choice.token / prompt）与当前题号、当前题目成对出现；
 *   2. 题目只在「答对」时切换一次，重复的 tick 不会二次切题；
 *   3. 同一道题只生成一次，重复取快照不会重新出题（不重复加载）；
 *   4. 每次切题 revision 恰好 +1，客户端据此只重建一次界面。
 *
 * 用法: node tools/question-switch.test.mjs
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

const dir = path.join(os.tmpdir(), 'switch-' + Date.now());
mkdirSync(dir, {recursive: true});
let seq = 0;
const newSession = () => new Session(path.join(dir, `s${seq++}.json`));

function openChoice() {
  const s = newSession();
  s.selectBook('yw-g1-s1');
  s.selectUnit('u1');
  s.startBook('yw-g1-s1');
  s.pool = s.pool.filter(w => w.questionType === 'choice').slice(0, 5);
  s.startStudy(false);
  s.index = 0;
  s.choiceQuestion = null;
  return s;
}

function answerWrong(s) {
  const q = s.choice();
  s.command('choose', {token: q.token, option: q.options.find(o => !o.correct).id});
}
function answerRight(s) {
  const q = s.choice();
  s.command('choose', {token: q.token, option: q.options.find(o => o.correct).id});
}
function settle(s, ms = 1200) {
  for (let t = 0; t < ms; t += 100) s.command('tick', {delta: 100});
}

try {
  // ================================================ 1. 快照里的题与题号成对
  t('每次取快照都只有一道题，且 token 与题号一致', () => {
    const s = openChoice();
    for (let step = 0; step < 4; step++) {
      const snap = s.snapshot();
      assert.ok(snap.choice, `第 ${step} 步没有题目`);
      assert.strictEqual(snap.choice.token, `${s.id}:${snap.index}`,
        `token 与题号不一致：${snap.choice.token} vs ${s.id}:${snap.index}`);
      assert.strictEqual(snap.choice.prompt, snap.word.word,
        '题干与当前题目不是同一道');
      assert.strictEqual(snap.choice.options.length, 4, '选项数不是 4');
      answerRight(s);
      settle(s);
    }
  });

  // ================================================ 2. 重复 tick 不二次切题
  t('切题后重复 tick 不会再次切题', () => {
    const s = openChoice();
    answerRight(s);
    settle(s);
    const index = s.index;
    const token = s.snapshot().choice.token;
    for (let i = 0; i < 30; i++) s.command('tick', {delta: 500});
    assert.strictEqual(s.index, index, `重复 tick 后又切题了：${s.index}`);
    assert.strictEqual(s.snapshot().choice.token, token, '重复 tick 后题目变了');
  });

  // ================================================ 3. 同一道题只生成一次
  t('同一道题重复取快照不会重新出题（不重复加载）', () => {
    const s = openChoice();
    const first = s.choice();
    const startIndex = s.index;
    const tokens = new Set();
    for (let i = 0; i < 20; i++) tokens.add(s.snapshot().choice.token);
    assert.strictEqual(tokens.size, 1, `同一道题出现了 ${tokens.size} 个 token`);
    assert.strictEqual(s.index, startIndex, '取快照把题号推进了');
    assert.strictEqual(s.choice(), first, '同一道题被重新生成了一次');
  });

  // ================================================ 4. revision 每切题恰好 +1
  t('revision 每次切题恰好 +1，答题反馈不额外增长', () => {
    const s = openChoice();
    const seen = [];
    for (let step = 0; step < 3; step++) {
      const before = s.snapshot().choice.revision;
      seen.push(before);
      answerRight(s);
      settle(s);
      const after = s.snapshot().choice.revision;
      assert.strictEqual(after, before + 1, `第 ${step} 次切题 revision ${before} → ${after}`);
    }
    assert.deepStrictEqual(seen, [0, 1, 2], `revision 序列异常：${seen}`);
  });

  t('答错不清空题目身份：token 不变、revision 只 +1', () => {
    const s = openChoice();
    const before = s.snapshot();
    answerWrong(s);
    settle(s);
    const after = s.snapshot();
    assert.strictEqual(after.choice.token, before.choice.token, '重答时换了题');
    assert.strictEqual(after.choice.revision, before.choice.revision + 1,
      `重答应只刷新一次界面，实际 ${before.choice.revision} → ${after.choice.revision}`);
    assert.strictEqual(after.index, before.index, '重答时题号变了');
  });

  // ================================================ 5. 旧题不能被再次提交
  t('切题后旧 token 的作答被拒绝，不会污染新题', () => {
    const s = openChoice();
    const stale = s.choice().token;
    answerRight(s);
    settle(s);
    assert.throws(() => s.command('choose', {token: stale, option: `${stale}:0`}),
      /题目已更新|请选择当前题目/);
    const fresh = s.snapshot().choice;
    assert.strictEqual(fresh.answered, false, '新题被旧作答标记成已答');
    assert.strictEqual(fresh.selected, null, '新题带上了旧题的选择');
  });

  // ================================================ 6. 连续切题不叠加
  t('连续切 5 题后，快照里始终只有一道题且选项与题号匹配', () => {
    const s = openChoice();
    for (let step = 0; step < 5; step++) {
      const snap = s.snapshot();
      assert.strictEqual(snap.index, step, `第 ${step} 步题号异常：${snap.index}`);
      assert.strictEqual(snap.choice.token, `${s.id}:${step}`);
      assert.strictEqual(snap.choice.prompt, snap.word.word);
      assert.ok(snap.choice.options.every(o => o.id.startsWith(`${s.id}:${step}:`)),
        '出现了上一题的选项');
      if (snap.state?.outcome || s.stage?.studyMode && s.lesson?.completed >= s.lesson?.total) break;
      answerRight(s);
      settle(s);
    }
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
console.log(`  [PASS] 切题一致性 ${pass} 项全过。`);
