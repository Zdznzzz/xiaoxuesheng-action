#!/usr/bin/env node
/**
 * 题包校验器：需求文档 §6.2 / §7 / GDD §14 的验收闸门。
 *
 * 用法:
 *   node tools/validate-pack.mjs              # 校验 godot/data/packs 下全部题包
 *   node tools/validate-pack.mjs --verbose    # 逐题打印
 *   node tools/validate-pack.mjs --pack yw-g1-s1
 *
 * 退出码 0 = 全部通过；1 = 有错误。
 */

import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PACKS_DIR = path.join(REPO, 'godot', 'data', 'packs');

/** 学科 → 允许的题型（需求文档 §5.4 + §13.5 决策） */
export const SUBJECT_TYPES = {
  chinese: ['choice', 'drag_build', 'drag_sort'],
  math: ['calc', 'compare', 'choice', 'drag_sort'],
};

/** 题源五类（需求文档 §6.3） */
export const SOURCES = ['new', 'due', 'wrong', 'saved', 'all'];

/** 物资品级（GDD §7.1） */
export const RARITIES = ['white', 'green', 'blue', 'purple', 'gold', 'red'];

/** 评分口径：每学科默认轮次（§13.3） */
export const BATCH_DEFAULTS = {chinese: 5, math: 10};

const isStr = v => typeof v === 'string' && v.trim() !== '';
const isInt = v => Number.isInteger(v);

/**
 * 校验单个题包对象。
 * @returns {{errors: string[], warnings: string[]}}
 */
export function validatePack(pack, catalogEntry) {
  const errors = [];
  const warnings = [];
  const E = m => errors.push(m);
  const W = m => warnings.push(m);

  // ---- 题包级 ----
  if (!isStr(pack.id)) E('pack.id 缺失');
  if (!isStr(pack.name)) E('pack.name 缺失');
  if (!['chinese', 'math'].includes(pack.subject)) {
    E(`pack.subject 非法: ${pack.subject}（应为 chinese / math）`);
  }
  if (!isInt(pack.grade) || pack.grade < 1 || pack.grade > 6) {
    E(`pack.grade 非法: ${pack.grade}（应为 1–6）`);
  }
  if (![1, 2].includes(pack.semester)) E(`pack.semester 非法: ${pack.semester}（应为 1 / 2）`);

  const questions = pack.questions;
  if (!Array.isArray(questions)) {
    E('pack.questions 必须是数组');
    return {errors, warnings};
  }
  if (questions.length === 0) E('pack.questions 为空');

  const allowed = SUBJECT_TYPES[pack.subject] || [];
  const seenIds = new Set();
  const unitIds = new Set((pack.units || []).map(u => u.id));
  const pointCount = new Map();

  questions.forEach((q, i) => {
    const at = `questions[${i}]${q && q.id ? ` (${q.id})` : ''}`;

    // ---- 必填字段 ----
    if (!isStr(q.id)) E(`${at}: id 缺失`);
    else if (seenIds.has(q.id)) E(`${at}: id 重复（${q.id}）`);
    else seenIds.add(q.id);

    if (!isStr(q.pack)) E(`${at}: pack 缺失`);
    else if (q.pack !== pack.id) E(`${at}: pack 字段 ${q.pack} 与题包 ${pack.id} 不一致`);

    if (!isStr(q.unit)) E(`${at}: unit 缺失`);
    else if (unitIds.size && !unitIds.has(q.unit)) {
      E(`${at}: unit ${q.unit} 不在题包 units 中`);
    }

    if (!isStr(q.point)) E(`${at}: point（知识点）缺失`);
    else pointCount.set(q.point, (pointCount.get(q.point) || 0) + 1);

    if (!isStr(q.type)) E(`${at}: type 缺失`);
    else if (!allowed.includes(q.type)) {
      E(`${at}: type ${q.type} 不属于 ${pack.subject} 允许的题型 [${allowed.join(', ')}]`);
    }

    // ---- 解析必填（需求文档 §6.2「解析必填」）----
    if (!isStr(q.explain)) E(`${at}: explain 缺失（每题必须有解析）`);

    // ---- 品级与题源（GDD §7.1 / 需求 §6.3）----
    if (q.rarity !== undefined && !RARITIES.includes(q.rarity)) {
      E(`${at}: rarity 非法: ${q.rarity}（应为 ${RARITIES.join('/')}）`);
    }
    if (q.source !== undefined && !SOURCES.includes(q.source)) {
      E(`${at}: source 非法: ${q.source}（应为 ${SOURCES.join('/')}）`);
    }

    // ---- 按题型校验答案 ----
    if (q.type === 'choice') {
      if (!Array.isArray(q.options) || q.options.length < 2) {
        E(`${at}: choice 题必须有 ≥2 个 options`);
      } else {
        if (q.options.some(o => !isStr(String(o)))) E(`${at}: options 含空选项`);
        if (!isInt(q.answer) || q.answer < 0 || q.answer >= q.options.length) {
          E(`${at}: answer 越界（${q.answer}，选项数 ${q.options.length}）`);
        }
        const dup = q.options.filter((o, idx) => q.options.indexOf(o) !== idx);
        if (dup.length) W(`${at}: options 有重复项 ${JSON.stringify([...new Set(dup)])}`);
      }
    }

    if (q.type === 'calc') {
      if (q.answer === undefined || q.answer === '') E(`${at}: calc 题 answer 缺失`);
      const n = Number(q.answer);
      if (!Number.isFinite(n)) E(`${at}: calc 题 answer 必须是数字（当前 ${JSON.stringify(q.answer)}）`);
      if (q.input !== undefined && q.input !== 'numeric_keypad') {
        E(`${at}: calc 题 input 应为 numeric_keypad，当前 ${q.input}`);
      }
    }

    if (q.type === 'compare') {
      if (!['>', '<', '='].includes(q.answer)) {
        E(`${at}: compare 题 answer 必须是 > < = 之一，当前 ${JSON.stringify(q.answer)}`);
      }
    }

    if (q.type === 'drag_build') {
      if (!Array.isArray(q.slots) || q.slots.length === 0) E(`${at}: drag_build 缺 slots`);
      if (!Array.isArray(q.answer)) E(`${at}: drag_build 的 answer 必须是数组`);
      else if (Array.isArray(q.slots) && q.answer.length !== q.slots.length) {
        E(`${at}: drag_build answer 长度 ${q.answer.length} ≠ slots 长度 ${q.slots.length}`);
      }
      if (q.options && typeof q.options === 'object' && !Array.isArray(q.options)) {
        for (const slot of q.slots || []) {
          if (!Array.isArray(q.options[slot]) || q.options[slot].length === 0) {
            W(`${at}: drag_build 缺少 slot「${slot}」的候选池`);
          }
        }
      }
    }

    if (q.type === 'drag_sort') {
      if (!Array.isArray(q.items) || q.items.length < 2) E(`${at}: drag_sort 缺 items（≥2）`);
      if (!Array.isArray(q.answer)) E(`${at}: drag_sort 的 answer 必须是数组`);
    }

    // ---- 难度 ----
    if (q.difficulty !== undefined && (!isInt(q.difficulty) || q.difficulty < 1 || q.difficulty > 5)) {
      E(`${at}: difficulty 非法: ${q.difficulty}（应为 1–5）`);
    }
  });

  // ---- units 覆盖 ----
  if (!Array.isArray(pack.units) || pack.units.length === 0) {
    E('pack.units 缺失或为空');
  } else {
    const perUnit = new Map();
    questions.forEach(q => perUnit.set(q.unit, (perUnit.get(q.unit) || 0) + 1));
    for (const u of pack.units) {
      if (!isStr(u.id)) E('units 中存在缺失 id 的单元');
      if (!isStr(u.name)) E(`units.${u.id}: name 缺失`);
      const n = perUnit.get(u.id) || 0;
      if (n === 0) W(`units.${u.id}（${u.name}）没有任何题目`);
      if (isInt(u.count) && u.count !== n) {
        W(`units.${u.id}: 声明 count=${u.count}，实际 ${n} 题`);
      }
    }
  }

  // ---- catalog 一致性 ----
  if (catalogEntry) {
    if (isInt(catalogEntry.count) && catalogEntry.count !== questions.length) {
      W(`catalog.count=${catalogEntry.count} 与题包实际 ${questions.length} 题不一致`);
    }
    if (catalogEntry.name && catalogEntry.name !== pack.name) {
      W(`catalog.name「${catalogEntry.name}」与题包名「${pack.name}」不一致`);
    }
  } else {
    W('catalog.json 中没有对应条目');
  }

  return {errors, warnings};
}

/** 读取并校验全部题包 */
export function validateAll({packFilter, verbose} = {}) {
  const results = [];
  const packsDir = PACKS_DIR;

  if (!existsSync(packsDir)) {
    return {results: [{pack: '<dir>', errors: [`题包目录不存在: ${packsDir}`], warnings: []}], ok: false};
  }

  let catalog = [];
  const catalogPath = path.join(packsDir, 'catalog.json');
  if (existsSync(catalogPath)) {
    try {
      catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
      if (!Array.isArray(catalog)) {
        results.push({pack: 'catalog.json', errors: ['catalog.json 必须是数组'], warnings: []});
        catalog = [];
      }
    } catch (e) {
      results.push({pack: 'catalog.json', errors: [`解析失败: ${e.message}`], warnings: []});
    }
  } else {
    results.push({pack: 'catalog.json', errors: ['catalog.json 不存在'], warnings: []});
  }

  const byId = new Map(catalog.filter(c => c && c.id).map(c => [c.id, c]));

  const files = readdirSync(packsDir)
    .filter(f => f.endsWith('.json') && f !== 'catalog.json' && f !== 'archived-words.json')
    .sort();

  for (const f of files) {
    const full = path.join(packsDir, f);
    if (!statSync(full).isFile()) continue;
    const expectedId = path.basename(f, '.json');
    if (packFilter && expectedId !== packFilter) continue;

    let pack;
    try {
      pack = JSON.parse(readFileSync(full, 'utf8'));
    } catch (e) {
      results.push({pack: expectedId, errors: [`JSON 解析失败: ${e.message}`], warnings: []});
      continue;
    }

    if (pack.id !== expectedId) {
      results.push({
        pack: expectedId,
        errors: [`文件名 ${f} 与 pack.id「${pack.id}」不一致`],
        warnings: [],
      });
      continue;
    }

    const {errors, warnings} = validatePack(pack, byId.get(pack.id));
    results.push({pack: pack.id, errors, warnings, count: pack.questions?.length ?? 0});
  }

  if (files.length === 0 && !packFilter) {
    results.push({pack: '<none>', errors: ['没有找到任何题包 JSON'], warnings: []});
  }

  // catalog 指向但文件缺失
  for (const entry of catalog) {
    if (!entry || !entry.id) continue;
    if (packFilter && entry.id !== packFilter) continue;
    if (!existsSync(path.join(packsDir, `${entry.id}.json`))) {
      results.push({pack: entry.id, errors: ['catalog.json 引用了不存在的题包文件'], warnings: []});
    }
  }

  const ok = results.every(r => r.errors.length === 0);
  return {results, ok};
}

// ---------------------------------------------------------------- CLI
function main() {
  const argv = process.argv.slice(2);
  const verbose = argv.includes('--verbose');
  const packIdx = argv.indexOf('--pack');
  const packFilter = packIdx >= 0 ? argv[packIdx + 1] : undefined;

  const {results, ok} = validateAll({packFilter, verbose});

  let totalQ = 0;
  let totalErr = 0;
  let totalWarn = 0;

  for (const r of results) {
    totalErr += r.errors.length;
    totalWarn += r.warnings.length;
    totalQ += r.count || 0;
    const mark = r.errors.length ? 'FAIL' : r.warnings.length ? 'WARN' : ' ok ';
    console.log(`[${mark}] ${r.pack}${r.count !== undefined ? `  (${r.count} 题)` : ''}`);
    for (const e of r.errors) console.log(`         ✗ ${e}`);
    for (const w of r.warnings) console.log(`         ! ${w}`);
  }

  console.log();
  console.log(`  题包 ${results.length} 个，题目 ${totalQ} 道，错误 ${totalErr}，警告 ${totalWarn}`);
  if (!ok) {
    console.log();
    console.log('  [FAIL] 题包校验未通过。');
    return 1;
  }
  console.log('  [PASS] 题包校验通过。');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
