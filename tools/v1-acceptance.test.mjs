#!/usr/bin/env node
/**
 * v1 验收测试：把 AC1–AC5 固化成可重复执行的检查。
 *
 * 用法: node tools/v1-acceptance.test.mjs
 */

import assert from 'node:assert';
import {register} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';

register('file:///D:/xiaoxuesheng-action/godot/bridge/loader.mjs', pathToFileURL('/'));
const {Session} = await import('../godot/bridge/session.mjs');
const {bookCatalog} = await import('../godot/bridge/wordbooks.mjs');
const {loadPack} = await import('../godot/bridge/packs-node.mjs');
const {toWordRecord} = await import('../godot/bridge/packs.mjs');
const {createPackChoice} = await import('../godot/bridge/choice-questions.mjs');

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
const tAsync = async (name, fn) => {
  try {
    await fn();
    pass++;
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
  }
};

const dir = path.join(os.tmpdir(), 'v1-acc-' + Date.now());
mkdirSync(dir, {recursive: true});
let seq = 0;
const newSession = () => new Session(path.join(dir, `s${seq++}.json`));

/** 把指定题型的题排到池首，让引擎自然取到 */
function forceFirst(s, pred) {
  const target = s.pool.find(pred);
  if (!target) return null;
  s.pool = [target, ...s.pool.filter(w => w.id !== target.id)];
  s.index = 0;
  s.choiceQuestion = null;
  return target;
}

/** 按题型作答；correct 决定答对还是答错 */
function answer(s, correct) {
  const q = s.choice();
  assert.ok(q, 'choice() 必须有题');
  const w = s.word;
  let payload;
  if (q.inputMode === 'numkey') {
    payload = {token: q.token, value: correct ? w.answer : String(Number(w.answer) + 1)};
  } else if (q.inputMode === 'drag') {
    const want = w.answer;
    const alt = [...want].reverse();
    // 回文排列无法构造错误答案，换一个值
    const wrong = JSON.stringify(alt) === JSON.stringify(want)
      ? [String(want[0]), ...want.slice(1)] : alt;
    payload = {token: q.token, placement: correct ? [...want] : wrong};
  } else {
    const idx = q.options.findIndex(o => o.correct);
    const pick = correct ? idx : (idx + 1) % q.options.length;
    payload = {token: q.token, option: q.options[pick].id};
  }
  s.command('choose', payload);
  return {q, w};
}

try {
  // ============================================================ AC1
  t('AC1 题包目录含 5 个战区，且带 seen/count', () => {
    const cat = bookCatalog({words: {}}, null);
    for (const id of ['yw-g1-s1', 'sx-g1-s1']) {
      const b = cat.find(x => x.id === id);
      assert.ok(b, `${id} 不在目录`);
      assert.strictEqual(b.units.length, 5, `${id} 战区数`);
      for (const u of b.units) {
        assert.ok(typeof u.seen === 'number', `${id}/${u.id} 缺 seen`);
        assert.ok(typeof u.count === 'number' && u.count > 0, `${id}/${u.id} 缺 count`);
      }
    }
  });

  t('AC1 英语词书不出现战区（不被误伤）', () => {
    const cat = bookCatalog({words: {}}, null);
    for (const id of ['zk', 'gk', 'cet4', 'cet6', 'ky']) {
      const b = cat.find(x => x.id === id);
      assert.ok(b, `${id} 丢失`);
      assert.strictEqual((b.units ?? []).length, 0, `${id} 不应有战区`);
    }
  });

  t('AC1 战区进度随答题增长', () => {
    const s = newSession();
    s.selectBook('sx-g1-s1');
    s.selectUnit('u2');
    s.startBook('sx-g1-s1');
    forceFirst(s, w => w.questionType === 'calc');
    answer(s, true);
    const cat = bookCatalog(s.profile, s.study);
    const b = cat.find(x => x.id === 'sx-g1-s1');
    const u2 = b.units.find(u => u.id === 'u2');
    assert.ok(u2.seen >= 1, `u2 已学应 >=1，实际 ${u2.seen}`);
  });

  // ============================================================ AC2
  t('AC2 选定战区后题池 100% 来自该战区', () => {
    for (const book of ['yw-g1-s1', 'sx-g1-s1']) {
      const {pack} = loadPack(book);
      for (const u of pack.units) {
        const s = newSession();
        s.selectBook(book);
        s.selectUnit(u.id);
        s.startBook(book);
        const want = new Set(pack.questions.filter(q => q.unit === u.id).map(q => q.id));
        assert.ok(s.pool.length > 0, `${book}/${u.id} 题池为空`);
        const leaked = s.pool.filter(w => !want.has(w.id));
        assert.strictEqual(leaked.length, 0,
          `${book}/${u.id} 越界 ${leaked.length} 道，例如 ${leaked.slice(0, 3).map(w => w.id)}`);
      }
    }
  });

  // ============================================================ AC3
  const typeCases = [
    ['yw-g1-s1', 'u1', w => w.questionType === 'choice', 'choice'],
    ['sx-g1-s1', 'u2', w => w.questionType === 'calc', 'calc'],
    ['yw-g1-s1', 'u3', w => w.questionType === 'drag_build', 'drag_build'],
    ['yw-g1-s1', 'u4', w => w.questionType === 'drag_sort', 'drag_sort'],
  ];

  for (const [book, unit, pred, label] of typeCases) {
    t(`AC3 ${label} 答对判对`, () => {
      const s = newSession();
      s.selectBook(book);
      s.selectUnit(unit);
      s.startBook(book);
      assert.ok(forceFirst(s, pred), `${label} 在该战区不存在`);
      const {q} = answer(s, true);
      assert.strictEqual(q.correct, true, `${label} 正确答案被判错`);
    });

    t(`AC3 ${label} 答错判错`, () => {
      const s = newSession();
      s.selectBook(book);
      s.selectUnit(unit);
      s.startBook(book);
      assert.ok(forceFirst(s, pred), `${label} 在该战区不存在`);
      const {q} = answer(s, false);
      assert.strictEqual(q.correct, false, `${label} 错误答案被判对`);
    });
  }

  t('AC3 题目确实会显示（choiceMode 不为 false）', () => {
    const s = newSession();
    s.selectBook('sx-g1-s1');
    s.selectUnit('u2');
    s.startBook('sx-g1-s1');
    forceFirst(s, w => w.questionType === 'calc');
    assert.strictEqual(s.choiceMode, true, 'calc 题 choiceMode 必须为 true');
    assert.ok(s.choice(), 'choice() 不得为 null');
  });

  // ============================================================ AC4
  t('AC4 答错后进入错题题源', () => {
    const s = newSession();
    s.selectBook('sx-g1-s1');
    s.selectUnit('u2');
    s.startBook('sx-g1-s1');
    const target = forceFirst(s, w => w.questionType === 'calc');
    answer(s, false);
    const card = s.study.data.cards?.[target.id];
    assert.ok(card, '卡片未记录');
    assert.strictEqual(card.lastRating, 1, `lastRating 应为 Again(1)，实际 ${card.lastRating}`);
    const wrongSel = s.study.selection('sx-g1-s1', s.profile, {source: 'wrong', pos: 'all', chapter: 0});
    const ids = wrongSel.pool.map(x => x.id);
    assert.ok(ids.includes(target.id), '答错的题未进入 wrong 题源');
  });

  t('AC4 答对的题不进错题题源', () => {
    const s = newSession();
    s.selectBook('sx-g1-s1');
    s.selectUnit('u2');
    s.startBook('sx-g1-s1');
    const target = forceFirst(s, w => w.questionType === 'calc');
    answer(s, true);
    const wrongSel = s.study.selection('sx-g1-s1', s.profile, {source: 'wrong', pos: 'all', chapter: 0});
    const ids = wrongSel.pool.map(x => x.id);
    assert.ok(!ids.includes(target.id), '答对的题不应进入错题');
  });

  // ============================================================ AC5
  t('AC5 英文词书仍走三枚举模式选择', async () => {
    const s = newSession();
    s.selectBook('cet4');
    const cat = s.books?.() ?? bookCatalog(s.profile, s.study);
    const cet4 = cat.find(b => b.id === 'cet4');
    assert.strictEqual((cet4.units ?? []).length, 0, 'cet4 不应有 units（应走英文模式）');
  });

  t('AC5 题包被识别为 pack book（GDScript is_pack_book 的依据）', () => {
    const cat = bookCatalog({words: {}}, null);
    const yw = cat.find(b => b.id === 'yw-g1-s1');
    // study_center.is_pack_book 的判据：units 数组非空
    assert.ok(Array.isArray(yw.units) && yw.units.length > 0);
  });

  // ============================================================ 题包选项
  t('题包选择题使用自带选项，答案必在选项中', () => {
    const {pack} = loadPack('yw-g1-s1');
    for (const q of pack.questions.filter(x => x.type === 'choice')) {
      const w = toWordRecord(q, pack.id);
      const cq = createPackChoice(w, 'tok');
      const correct = cq.options.find(o => o.correct);
      assert.ok(correct, `${q.id} 没有正确项`);
      assert.strictEqual(correct.label, String(q.options[q.answer]),
        `${q.id} 正确项标签不符`);
      // 选项必须与题包完全一致（不允许引擎另造干扰项）
      assert.deepStrictEqual(cq.options.map(o => o.label), q.options.map(String),
        `${q.id} 选项被篡改`);
    }
  });

  t('题包选择题判题：点正确项判对', () => {
    const {pack} = loadPack('yw-g1-s1');
    const probe = newSession();
    probe.selectBook('yw-g1-s1');
    probe.selectUnit('u1');
    probe.startBook('yw-g1-s1');
    const ids = probe.pool.filter(w => w.questionType === 'choice').map(w => w.id);
    let checked = 0;
    for (const id of ids.slice(0, 20)) {
      const s = newSession();
      s.selectBook('yw-g1-s1');
      s.selectUnit('u1');
      s.startBook('yw-g1-s1');
      const target = s.pool.find(w => w.id === id);
      if (!target) continue;
      s.pool = [target, ...s.pool.filter(w => w.id !== id)];
      s.index = 0;
      s.choiceQuestion = null;
      const q = s.choice();
      const correct = q.options.find(o => o.correct);
      s.command('choose', {token: q.token, option: correct.id});
      assert.strictEqual(q.correct, true, `${id} 正确项被判错`);
      checked++;
    }
    assert.ok(checked >= 10, `实际只检查了 ${checked} 题`);
  });

  // ============================================================ 默认书
  t('首次启动默认进入语文题包（不再是 cet4）', () => {
    const s = newSession();
    assert.strictEqual(s.bookSettings.selected, 'yw-g1-s1',
      `默认书应为 yw-g1-s1，实际 ${s.bookSettings.selected}`);
    assert.ok(s.units().length > 0, '默认书必须是带战区的题包');
  });

  t('用户手动切到英文词书后重启仍保留', () => {
    const shared = path.join(dir, 'persist.json');
    const a = new Session(shared);
    a.selectBook('cet4');
    const b = new Session(shared);
    assert.strictEqual(b.bookSettings.selected, 'cet4', '用户选择被默认值覆盖');
  });

  // ============================================================ 英文回归
  t('英文词书选择题仍正常出题', () => {
    const s = newSession();
    s.selectBook('cet4');
    s.startBook('cet4');
    s.stage.answerMode = 'choose_meaning';
    s.choiceQuestion = null;
    const q = s.choice();
    assert.ok(q, '英文选择题不得为 null');
    assert.strictEqual(q.options.length, 4, '应为 4 个选项');
  });

  t('英文词书拼写模式不受影响', () => {
    const s = newSession();
    s.selectBook('zk');
    s.startBook('zk');
    assert.strictEqual(s.choiceMode, false, '拼写模式不应进入选择题 UI');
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
console.log(`  [PASS] v1 验收 ${pass} 项全过。`);
