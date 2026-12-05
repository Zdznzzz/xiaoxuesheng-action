#!/usr/bin/env node
/**
 * 掉落概率表生成与校验。
 *
 * 规则来源（用户已确认）：
 *   - 每题答对掉落 1 件（一局 5–10 题 → 5–10 件）；
 *   - 大红（Lv.6 + Lv.7，共 179 件）要「2–3 局出一件」；
 *   - 红档内部随机。
 *
 * 一局平均按 7.5 题计（语文默认 5、数学默认 10，取中位）。
 * 目标：2–3 局一件红 → 每局红件数期望 ≈ 0.33–0.5。
 * 每局件数 7.5，则单件红概率 p 满足 7.5p ≈ 0.42 → p ≈ 0.056。
 * 取 p = 6%（每局期望 0.45 件红 → 平均 2.2 局一件，落在 2–3 局区间）。
 *
 * 用法: node tools/loot-probability.mjs [--check]
 */

import {readFileSync} from 'node:fs';

const INDEX = 'godot/data/loot-index.json';
const items = JSON.parse(readFileSync(INDEX, 'utf8'));

/** 每局平均题数：语文 5、数学 10 的中位 */
const QUESTIONS_PER_RUN = 7.5;

/** 红档单件掉落概率（用户要求：2–3 局出一件红） */
const RED_DROP_RATE = 0.06;

/**
 * 非红档之间的相对权重（按官方等级）。
 * 越低档越常见，形成「白绿多、金紫少」的梯度。
 */
const TIER_WEIGHTS = {
  0: 26,  // 白
  1: 22,  // 灰
  2: 17,  // 绿
  3: 13,  // 蓝
  4: 9,   // 紫
  5: 6,   // 橙金
};

const RED_MIN = 6;  // Lv.6 起算红档（含 Lv.7）

function countByGrade() {
  const map = {};
  for (const it of items) map[it.grade] = (map[it.grade] ?? 0) + 1;
  return map;
}

const counts = countByGrade();
const total = items.length;
const redCount = (counts[6] ?? 0) + (counts[7] ?? 0);

/**
 * 单件掉落落到「具体某件物品」的概率。
 * 先决定档位（红档 p，其余按 TIER_WEIGHTS 归一化），再在档位内均匀抽取。
 */
function buildTable() {
  const nonRedGrades = Object.keys(TIER_WEIGHTS).map(Number);
  const weightSum = nonRedGrades.reduce((s, g) => s + TIER_WEIGHTS[g], 0);
  const nonRedPool = 1 - RED_DROP_RATE;

  const rows = [];

  // 红档：先合并成一个整体概率，再按 Lv.6 / Lv.7 的件数比例分
  const redGrades = [6, 7].filter(g => (counts[g] ?? 0) > 0);
  for (const g of redGrades) {
    const gradeShare = counts[g] / redCount;            // 档内占比
    const perItem = RED_DROP_RATE * gradeShare / counts[g]; // 每件概率
    const gradeTotal = RED_DROP_RATE * gradeShare;
    rows.push({grade: g, count: counts[g], gradeTotal, perItem, isRed: true});
  }

  // 非红档
  for (const g of nonRedGrades) {
    if (!counts[g]) continue;
    const gradeTotal = nonRedPool * (TIER_WEIGHTS[g] / weightSum);
    const perItem = gradeTotal / counts[g];
    rows.push({grade: g, count: counts[g], gradeTotal, perItem, isRed: false});
  }

  return rows.sort((a, b) => a.grade - b.grade);
}

const table = buildTable();

// ── 校验 ──────────────────────────────────────────────────
const sumGrade = table.reduce((s, r) => s + r.gradeTotal, 0);
const sumPerItem = table.reduce((s, r) => s + r.perItem * r.count, 0);
const redTotal = table.filter(r => r.isRed).reduce((s, r) => s + r.gradeTotal, 0);

const runsPerRed = 1 / (redTotal * QUESTIONS_PER_RUN);
const redPerRun = redTotal * QUESTIONS_PER_RUN;

const errors = [];
if (Math.abs(sumGrade - 1) > 1e-9) errors.push(`档位概率合计 ${sumGrade} ≠ 1`);
if (Math.abs(sumPerItem - 1) > 1e-9) errors.push(`单件概率合计 ${sumPerItem} ≠ 1`);
if (runsPerRed < 2 || runsPerRed > 3) errors.push(`大红出件节奏 ${runsPerRed.toFixed(2)} 局/件，不在 2–3 局区间`);

// ── 输出 ──────────────────────────────────────────────────
const NAMES = {0: '白', 1: '灰', 2: '绿', 3: '蓝', 4: '紫', 5: '橙金', 6: '大红', 7: '深红'};

console.log('物资掉落概率表');
console.log('='.repeat(74));
console.log(`物品总数 ${total}，其中红档 ${redCount} 件（Lv.6 ${counts[6] ?? 0} + Lv.7 ${counts[7] ?? 0}）`);
console.log(`每局平均 ${QUESTIONS_PER_RUN} 题 → 每局期望 ${redPerRun.toFixed(2)} 件红 → 平均 ${runsPerRed.toFixed(2)} 局出一件大红`);
console.log('');
console.log('档位'.padEnd(8) + '件数'.padStart(6) + '档位概率'.padStart(12) + '单件概率'.padStart(14) + '  说明');
console.log('-'.repeat(74));
for (const r of table) {
  console.log(
    (NAMES[r.grade] + `(Lv.${r.grade})`).padEnd(10) +
    String(r.count).padStart(4) +
    (r.gradeTotal * 100).toFixed(3).padStart(11) + '%' +
    (r.perItem * 100).toFixed(4).padStart(12) + '%' +
    (r.isRed ? '  ← 收藏室收录' : '')
  );
}
console.log('-'.repeat(74));
console.log('合计'.padEnd(10) + String(total).padStart(4) + (sumGrade * 100).toFixed(3).padStart(11) + '%' + (sumPerItem * 100).toFixed(4).padStart(12) + '%');
console.log('');

if (errors.length) {
  console.log('校验失败：');
  for (const e of errors) console.log('  ✗ ' + e);
  process.exit(1);
}
console.log('校验通过：概率归一、大红 2–3 局一见。');
