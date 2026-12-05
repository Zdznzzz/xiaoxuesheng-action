#!/usr/bin/env node
/**
 * 题目品级（rarity）可视化测试。
 *
 * 对应「玩法比对报告」的 P0 第 1 项：题库里 100% 的题都带 rarity
 * （绿 1248 / 蓝 465 / 紫 237），但界面 0 处渲染。
 *
 * 本测试分两层：
 *   A. 数据链路 —— rarity 必须真的随快照抵达客户端（否则界面无从渲染）
 *   B. 渲染接线 —— 三个答题面板都要画出品级徽章
 *
 * 用法: node tools/rarity.test.mjs
 */

import assert from 'node:assert';
import {readFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {register} from 'node:module';
import {pathToFileURL} from 'node:url';

register('file:///D:/xiaoxuesheng-action/godot/bridge/loader.mjs', pathToFileURL('/'));
const {Session} = await import('../godot/bridge/session.mjs');
const {loadPack} = await import('../godot/bridge/packs-node.mjs');
const {RARITIES} = await import('./validate-pack.mjs');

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

const dir = path.join(os.tmpdir(), 'rarity-' + Date.now());
mkdirSync(dir, {recursive: true});
let seq = 0;
const newSession = () => new Session(path.join(dir, `s${seq++}.json`));

/** 读取 GDScript 源码，供「渲染接线」断言使用 */
const gd = name => readFileSync(new URL(`../godot/scripts/${name}`, import.meta.url), 'utf8');

// ============================================================
// A. 数据链路
// ============================================================

t('rarity 词表与校验器一致（white/green/blue/purple/gold/red）', () => {
  const src = gd('rarity_ui.gd');
  const m = src.match(/const TIERS\s*=\s*\[([^\]]+)\]/);
  assert.ok(m, 'rarity_ui.gd 必须有 TIERS 常量');
  const tiers = m[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
  assert.deepStrictEqual(tiers, RARITIES, 'TIERS 顺序必须与 validate-pack.mjs 的 RARITIES 完全一致');
});

t('题库实际产出的每一档 rarity 都被 TIERS 覆盖', () => {
  const src = gd('rarity_ui.gd');
  const m = src.match(/const TIERS\s*=\s*\[([^\]]+)\]/);
  const tiers = new Set(m[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean));
  const seen = new Set();
  for (const id of ['yw-g1-s1', 'sx-g1-s1']) {
    const {pack} = loadPack(id);
    for (const q of pack.questions) if (q.rarity) seen.add(q.rarity);
  }
  assert.ok(seen.size > 0, '题包必须带 rarity');
  for (const r of seen) assert.ok(tiers.has(r), `题包里的 rarity "${r}" 不在 TIERS 中`);
});

t('快照的 word 对象带 rarity（界面可从 data.word 取到）', () => {
  const s = newSession();
  s.startBook('yw-g1-s1', false, false, 'all');
  const snap = s.snapshot();
  assert.ok(snap.word, '快照必须含当前题目');
  assert.ok(snap.word.rarity, '快照的 word.rarity 不能为空');
  assert.ok(RARITIES.includes(snap.word.rarity), `word.rarity 非法: ${snap.word.rarity}`);
});

t('选择题对象不带 rarity 时必须回落到 data.word', () => {
  const s = newSession();
  s.startBook('yw-g1-s1', false, false, 'all');
  const q = s.choice();
  assert.ok(q, '必须能取到选择题');
  // createPackChoice 构造的题目对象没有 rarity 字段
  assert.strictEqual(q.rarity, undefined, '前提：选择题对象本身不带 rarity');
  assert.ok(s.snapshot().word?.rarity, '前提：data.word 仍带 rarity，供界面回落');
});

t('三种题型的当前题都能拿到品级', () => {
  const s = newSession();
  s.startBook('yw-g1-s1', false, false, 'all');
  const snapshotHas = () => {
    const w = s.snapshot().word;
    return !!w && RARITIES.includes(w.rarity);
  };
  // 遍历整个池，确认每种 inputMode 都有可用品级
  const modes = new Set();
  for (let i = 0; i < Math.min(s.pool.length, 60); i++) {
    s.index = i;
    s.choiceQuestion = null;
    const q = s.choice();
    if (!q) continue;
    modes.add(q.inputMode ?? 'spelling');
    assert.ok(snapshotHas(), `第 ${i} 题（${q.inputMode}）没有 rarity`);
  }
  assert.ok(modes.size >= 2, `应覆盖多种题型，实际只有: ${[...modes].join(',')}`);
});

// ============================================================
// B. 渲染接线
// ============================================================

t('rarity_ui.gd 提供 current() 与 badge() 两个入口', () => {
  const src = gd('rarity_ui.gd');
  assert.match(src, /static func current\(h\)/, '必须有 current(h) 取当前题品级');
  assert.match(src, /static func badge\(h,rarity:String,rect:Rect2\)/, '必须有 badge() 画徽章');
});

t('选择题面板画出品级徽章', () => {
  const src = gd('choice_ui.gd');
  assert.match(src, /const Rarity\s*=\s*preload/, 'choice_ui.gd 必须 preload rarity_ui.gd');
  assert.match(src, /Rarity\.(current|badge)\(/, 'choice_ui.draw() 必须调用品级渲染');
});

t('数字键盘面板画出品级徽章', () => {
  const src = gd('numkey_ui.gd');
  assert.match(src, /const Rarity\s*=\s*preload/, 'numkey_ui.gd 必须 preload rarity_ui.gd');
  assert.match(src, /Rarity\.(current|badge)\(/, 'numkey_ui.draw() 必须调用品级渲染');
});

t('拖拽面板画出品级徽章', () => {
  const src = gd('drag_ui.gd');
  assert.match(src, /const Rarity\s*=\s*preload/, 'drag_ui.gd 必须 preload rarity_ui.gd');
  assert.match(src, /Rarity\.(current|badge)\(/, 'drag_ui.draw() 必须调用品级渲染');
});

t('手机端战斗界面也显示品级', () => {
  const src = gd('mobile_ui.gd');
  assert.match(src, /Rarity\.(current|badge)\(/, 'mobile_ui.draw_battle() 必须调用品级渲染');
});

t('品级只做展示，不参与判题与数值', () => {
  // 品级是可视化层：不得出现在判题、奖励、存档校验里
  const guarded = ['choice-questions.mjs', 'duel-engine.ts', 'study.mjs', 'recruitment.mjs'];
  for (const name of guarded) {
    const file = name.endsWith('.ts')
      ? readFileSync(new URL(`../godot/legacy/packages/client/src/academy/${name}`, import.meta.url), 'utf8')
      : readFileSync(new URL(`../godot/bridge/${name}`, import.meta.url), 'utf8');
    assert.ok(!/rarity/.test(file), `${name} 不应引用 rarity（品级是纯展示层）`);
  }
});

// ============================================================
console.log(`\n通过 ${pass} / ${pass + fails.length}`);
if (fails.length) {
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('全部通过');
