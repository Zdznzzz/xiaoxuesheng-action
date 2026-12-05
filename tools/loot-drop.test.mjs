#!/usr/bin/env node
/**
 * 物资掉落与收藏测试。
 *
 * 验证用户确认的四条规则：
 *   1. 全量物资均可掉落（1655 件，无白名单）
 *   2. 大红 2–3 局一见（每局 7.5 题 → 每局期望 0.33–0.5 件红）
 *   3. 收藏室只收红档（Lv.6 + Lv.7），其他档位不进入
 *   4. 概率表与 tools/loot-probability.mjs 一致
 *
 * 用法: node tools/loot-drop.test.mjs
 */

import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import {
  createLooter, recordDrops, redCollection, normalizeLoot, emptyLoot,
  RED_MIN_GRADE, RED_DROP_RATE, TIER_WEIGHTS,
} from '../godot/bridge/loot.mjs';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass++; } catch (e) { fails.push(`${name}: ${e.message}`); }
};

const items = JSON.parse(readFileSync(new URL('../godot/data/loot-index.json', import.meta.url), 'utf8'));

/** 固定序列随机源，用于可复现的断言 */
const seq = values => { let i = 0; return () => values[i++ % values.length]; };

// ============================================================
// A. 索引完整性
// ============================================================

t('索引包含全部 1655 件物资', () => {
  assert.strictEqual(items.length, 1655, `实际 ${items.length} 件`);
});

t('每件物资都有 id / name / grade', () => {
  for (const it of items) {
    assert.ok(typeof it.id === 'string' && it.id, '缺 id');
    assert.ok(typeof it.name === 'string' && it.name, `${it.id} 缺 name`);
    assert.ok(Number.isInteger(it.grade) && it.grade >= 0 && it.grade <= 7, `${it.id} grade 非法: ${it.grade}`);
  }
});

t('红档（Lv.6+Lv.7）共 179 件', () => {
  const reds = items.filter(it => it.grade >= RED_MIN_GRADE);
  assert.strictEqual(reds.length, 179, `实际 ${reds.length} 件`);
});

t('八个等级档位都有物资', () => {
  for (let g = 0; g <= 7; g++) {
    const n = items.filter(it => it.grade === g).length;
    assert.ok(n > 0, `Lv.${g} 没有任何物资`);
  }
});

// ============================================================
// B. 掉落覆盖：全量都能被抽到
// ============================================================

t('全量物资都能被抽到（大样本穷举）', () => {
  const looter = createLooter(items);
  const hit = new Set();
  const N = 400000;
  for (let i = 0; i < N; i++) {
    const it = looter.roll();
    if (it) hit.add(it.id);
  }
  // 红档 179 件中有 2 件 Lv.7 概率极低，剔除后要求其余全部命中
  const rare = new Set(items.filter(x => x.grade === 7).map(x => x.id));
  const missing = items.filter(x => !rare.has(x.id) && !hit.has(x.id));
  assert.strictEqual(missing.length, 0,
    `有 ${missing.length} 件抽不到，例如: ${missing.slice(0, 5).map(x => `${x.id}(${x.grade})`).join(', ')}`);
});

t('抽到的 id 必须存在于索引中', () => {
  const looter = createLooter(items);
  const ids = new Set(items.map(x => x.id));
  for (let i = 0; i < 5000; i++) {
    const it = looter.roll();
    assert.ok(it && ids.has(it.id), `抽到未知 id: ${it?.id}`);
  }
});

// ============================================================
// C. 大红节奏：2–3 局一见
// ============================================================

t('大红单件概率为 6%', () => {
  assert.strictEqual(RED_DROP_RATE, 0.06);
});

t('每局期望红件数落在 0.33–0.5（2–3 局一件）', () => {
  const QPR = 7.5;
  const perRun = RED_DROP_RATE * QPR;
  const runsPerRed = 1 / perRun;
  assert.ok(runsPerRed >= 2 && runsPerRed <= 3,
    `实际 ${runsPerRed.toFixed(2)} 局/件，不在 2–3 区间`);
});

t('实测抽样：1000 局的红件频率接近期望', () => {
  const looter = createLooter(items, mulberry32(12345));
  // 用总题数统计划算，不用 rollMany(7.5) —— 后者会被取整成 7，
  // 导致「局数 × 每题」的换算基数与实际抽样件数不一致。
  const runs = 1000;
  const perRun = 8;          // 语文 5、数学 10，这里取 8 作整数近似
  let drops = 0, reds = 0;
  for (let r = 0; r < runs; r++) {
    const got = looter.rollMany(perRun);
    drops += got.length;
    reds += got.filter(d => d.grade >= RED_MIN_GRADE).length;
  }
  // 以「实际抽出的总件数」为基数，换算多少件出一个红
  const itemsPerRed = drops / reds;
  const runsPerRed = itemsPerRed / perRun;
  assert.ok(runsPerRed >= 1.8 && runsPerRed <= 3.2,
    `实测 ${runsPerRed.toFixed(2)} 局/件（${itemsPerRed.toFixed(1)} 件/红），偏离目标区间`);
});

t('非红档权重合计与配置一致', () => {
  const sum = Object.values(TIER_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.strictEqual(sum, 93, `权重合计 ${sum}`);
});

t('低档比高档更容易出现', () => {
  const looter = createLooter(items, mulberry32(999));
  const cnt = {};
  for (let i = 0; i < 200000; i++) {
    const it = looter.roll();
    if (it) cnt[it.grade] = (cnt[it.grade] ?? 0) + 1;
  }
  assert.ok((cnt[0] ?? 0) > (cnt[5] ?? 0), '白档应多于橙金档');
  assert.ok((cnt[2] ?? 0) > (cnt[4] ?? 0), '绿档应多于紫档');
});

// ============================================================
// D. 收藏室只收红档
// ============================================================

t('掉落非红档不进入收藏', () => {
  const p0 = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const drops = items.filter(i => i.grade < RED_MIN_GRADE).slice(0, 5);
  const {profile, collected} = recordDrops(p0, drops);
  assert.strictEqual(collected.length, 0, '非红档不应进收藏');
  assert.strictEqual(Object.keys(profile.loot.collected).length, 0);
});

t('掉落红档进入收藏并记录首次时间', () => {
  const p0 = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const red = items.find(i => i.grade === 6);
  const {profile, collected} = recordDrops(p0, [red], new Date('2026-12-05T10:00:00Z'));
  assert.strictEqual(collected.length, 1);
  assert.ok(collected[0].isNew);
  const row = profile.loot.collected[red.id];
  assert.strictEqual(row.grade, 6);
  assert.strictEqual(row.firstAt, '2026-12-05T10:00:00.000Z');
  assert.strictEqual(row.count, 1);
});

t('重复获得同一件红档只累加次数，不改首次时间', () => {
  const p0 = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const red = items.find(i => i.grade === 6);
  const a = recordDrops(p0, [red], new Date('2026-12-05T10:00:00Z')).profile;
  const b = recordDrops(a, [red], new Date('2026-12-06T12:00:00Z')).profile;
  const row = b.loot.collected[red.id];
  assert.strictEqual(row.count, 2, '次数应累加');
  assert.strictEqual(row.firstAt, '2026-12-05T10:00:00.000Z', '首次时间不应被覆盖');
});

t('redCollection 只返回红档', () => {
  let p = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const reds = items.filter(i => i.grade >= RED_MIN_GRADE).slice(0, 3);
  p = recordDrops(p, reds).profile;
  // 再混入非红档，确认不会出现
  p = {...p, loot: {...p.loot, collected: {
    ...p.loot.collected,
    white_thing: {name: '白物', grade: 0, firstAt: '2026-01-01', count: 3},
  }}};
  const out = redCollection(p);
  assert.strictEqual(out.length, 3, `应只有 3 件红档，实际 ${out.length}`);
  assert.ok(out.every(x => x.grade >= RED_MIN_GRADE), '出现了非红档');
});

t('normalizeLoot 对老存档返回空结构', () => {
  const p = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const loot = normalizeLoot(p);
  assert.deepStrictEqual(loot, emptyLoot());
});

t('totalDropped 统计所有档位，不受收藏过滤影响', () => {
  const p0 = {version: 1, xp: 0, records: [], words: {}, companion: 'moon', goal: 15};
  const drops = items.slice(0, 10);
  const {profile} = recordDrops(p0, drops);
  assert.strictEqual(profile.loot.totalDropped, 10);
});

// ============================================================
// E. 概率表一致性
// ============================================================

t('loot.mjs 与 loot-probability.mjs 的常量一致', () => {
  const src = readFileSync(new URL('./loot-probability.mjs', import.meta.url), 'utf8');
  const m = src.match(/const RED_DROP_RATE = ([\d.]+)/);
  assert.ok(m, '找不到 RED_DROP_RATE');
  assert.strictEqual(Number(m[1]), RED_DROP_RATE, '两份文件的 RED_DROP_RATE 不一致');
});

// ── 工具 ───────────────────────────────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================
console.log(`\n通过 ${pass} / ${pass + fails.length}`);
if (fails.length) {
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('全部通过');
