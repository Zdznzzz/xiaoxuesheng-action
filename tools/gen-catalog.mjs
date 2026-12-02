#!/usr/bin/env node
/**
 * 生成题包目录 catalog.json（需求文档 §7.1）。
 *
 * 扫描 godot/data/packs/*.json，按 subject / grade / semester 排序，
 * 汇总 units 与 count，写出 catalog.json。
 *
 * 用法: node tools/gen-catalog.mjs [--dry-run]
 */

import {readFileSync, readdirSync, writeFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS_DIR = path.join(REPO, 'godot', 'data', 'packs');
const CATALOG = path.join(PACKS_DIR, 'catalog.json');

const SUBJECT_ORDER = {chinese: 0, math: 1};

export function buildCatalog(dir = PACKS_DIR) {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter(f => f.endsWith('.json') && f !== 'catalog.json' && f !== 'archived-words.json')
    .sort();

  const entries = [];
  for (const f of files) {
    let pack;
    try {
      pack = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    } catch {
      continue;
    }
    if (!pack || !pack.id || !Array.isArray(pack.questions)) continue;

    entries.push({
      id: pack.id,
      name: pack.name,
      subject: pack.subject,
      grade: pack.grade,
      semester: pack.semester,
      count: pack.questions.length,
      ...(pack.batchDefault !== undefined ? {batchDefault: pack.batchDefault} : {}),
      units: (pack.units || []).map(u => ({
        id: u.id,
        name: u.name,
        count: u.count,
        ...(u.codename ? {codename: u.codename} : {}),
      })),
    });
  }

  entries.sort(
    (a, b) =>
      (SUBJECT_ORDER[a.subject] ?? 9) - (SUBJECT_ORDER[b.subject] ?? 9) ||
      a.grade - b.grade ||
      a.semester - b.semester ||
      a.id.localeCompare(b.id),
  );

  return entries;
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  const entries = buildCatalog();

  console.log();
  for (const e of entries) {
    console.log(`  ${e.id}  ${e.name}  ${e.count} 题  ${e.units.length} 单元`);
  }
  console.log(`  共 ${entries.length} 个题包，${entries.reduce((s, e) => s + e.count, 0)} 题`);

  if (dryRun) {
    console.log('\n  --dry-run：未写文件。');
    return 0;
  }
  writeFileSync(CATALOG, JSON.stringify(entries, null, 1) + '\n', 'utf8');
  console.log(`\n  已写入 ${path.relative(REPO, CATALOG)}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
