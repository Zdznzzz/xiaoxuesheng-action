#!/usr/bin/env node
/**
 * 结算掉落集成测试：确认 session.settle() 真的产生物资并写入存档。
 *
 * 用法: node tools/loot-settle.test.mjs
 */

import assert from 'node:assert';
import {register} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';

register('file:///D:/xiaoxuesheng-action/godot/bridge/loader.mjs', pathToFileURL('/'));
const {Session} = await import('../godot/bridge/session.mjs');
const {RED_MIN_GRADE} = await import('../godot/bridge/loot.mjs');

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass++; } catch (e) { fails.push(`${name}: ${e.message}`); }
};

const dir = path.join(os.tmpdir(), 'loot-settle-' + Date.now());
mkdirSync(dir, {recursive: true});
let seq = 0;
const newSession = () => new Session(path.join(dir, `s${seq++}.json`));

/** 跑完一局并返回 result.loot */
function runRound(s, answers = 5) {
  s.startBook('yw-g1-s1', false, false, 'all');
  s.stage = {...s.stage, studyMode: true};
  for (let i = 0; i < answers; i++) {
    const q = s.choice();
    if (!q) break;
    const right = q.options?.find(o => o.correct) ?? q.options?.[0];
    s.command('choose', {token: q.token, option: right?.id, value: q.expected});
    // 跳过反馈冷却
    s.cooldown = 0;
    if (s.state?.outcome) break;
    s.index++;
    s.choiceQuestion = null;
  }
  // 强制结算
  s.state = {...s.state, outcome: s.state?.outcome ?? 'victory'};
  s.settle();
  return s.result?.loot;
}

// ============================================================
t('settle() 产出 loot 字段', () => {
  const s = newSession();
  const loot = runRound(s);
  assert.ok(loot && typeof loot === 'object', 'settle 结果必须含 loot');
  assert.ok(Array.isArray(loot.dropped), 'loot.dropped 必须是数组');
});

t('掉件数等于答对题数', () => {
  const s = newSession();
  const loot = runRound(s, 5);
  const correct = s.result.words.filter(w => w.correct).length;
  assert.strictEqual(loot.dropped.length, correct,
    `抽到 ${loot.dropped.length} 件，答对 ${correct} 题`);
});

t('掉落写入 profile.loot.collected（仅红档）', () => {
  const s = newSession();
  const loot = runRound(s, 5);
  const collected = s.profile.loot?.collected ?? {};
  const nonRed = Object.entries(collected).filter(([, r]) => r.grade < RED_MIN_GRADE);
  assert.strictEqual(nonRed.length, 0, '收藏里不应出现非红档');
  assert.strictEqual(s.profile.loot.totalDropped, loot.dropped.length);
});

t('一局掉落多为非红档（大红稀有）', () => {
  const s = newSession();
  const loot = runRound(s, 5);
  const reds = loot.dropped.filter(d => d.grade >= RED_MIN_GRADE).length;
  assert.ok(reds <= 2, `一局出现 ${reds} 件红，过于集中`);
});

t('多次结算累积 totalDropped', () => {
  const s = newSession();
  runRound(s, 5);
  const first = s.profile.loot.totalDropped;
  runRound(s, 5);
  assert.ok(s.profile.loot.totalDropped > first, 'totalDropped 应累加');
});

t('存档里 loot 结构可被 normalize 接受', () => {
  const s = newSession();
  runRound(s, 5);
  const loot = s.profile.loot;
  assert.strictEqual(loot.version, 1);
  assert.ok(loot.collected && typeof loot.collected === 'object');
  for (const [id, row] of Object.entries(loot.collected)) {
    assert.ok(row.grade >= RED_MIN_GRADE, `${id} 的等级 ${row.grade} 不是红档`);
    assert.ok(row.count >= 1, `${id} 次数非法`);
    assert.ok(typeof row.firstAt === 'string', `${id} 缺首次时间`);
  }
});

// ============================================================
console.log(`\n通过 ${pass} / ${pass + fails.length}`);
if (fails.length) {
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('全部通过');
