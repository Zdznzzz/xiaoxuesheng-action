#!/usr/bin/env node
/**
 * 构建回归测试：确保题包能真正打进浏览器产物。
 *
 * 背景：packs.mjs 早期直接在顶层 import node:fs，esbuild 打包时
 * node:fs 被替换成 storage.mjs（浏览器 shim），导致构建失败。
 * 这个测试就是防止该类问题再次发生。
 *
 * 用法: node tools/build.test.mjs
 */

import assert from 'node:assert';
import {readFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = path.join(REPO, 'dist', 'learning.js');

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

// ---------- 源码层：浏览器安全的模块不能碰 node:fs ----------
t('packs.mjs 不含顶层 node:fs import', () => {
  const src = readFileSync(path.join(REPO, 'godot', 'bridge', 'packs.mjs'), 'utf8');
  const topLevelFs = /^\s*import\s+[^;]*from\s+['"]node:fs['"]/m.test(src);
  assert.strictEqual(topLevelFs, false, 'packs.mjs 又出现了顶层 node:fs import');
});

t('packs.mjs 不调用 readdirSync / readFileSync', () => {
  const src = readFileSync(path.join(REPO, 'godot', 'bridge', 'packs.mjs'), 'utf8');
  assert.ok(!/\breaddirSync\s*\(/.test(src), 'packs.mjs 出现 readdirSync');
  assert.ok(!/\breadFileSync\s*\(/.test(src), 'packs.mjs 出现 readFileSync');
});

t('读盘逻辑集中在 packs-node.mjs', () => {
  const src = readFileSync(path.join(REPO, 'godot', 'bridge', 'packs-node.mjs'), 'utf8');
  assert.ok(/from\s+['"]node:fs['"]/.test(src), 'packs-node.mjs 应显式依赖 node:fs');
  assert.ok(/readdirSync/.test(src), 'packs-node.mjs 应负责读目录');
});

// ---------- 产物层 ----------
t('dist/learning.js 存在', () => {
  assert.ok(existsSync(BUNDLE), '产物不存在，先跑 web 构建');
});

const bundle = existsSync(BUNDLE) ? readFileSync(BUNDLE, 'utf8') : '';

t('产物不含 node:fs 引用（否则浏览器会崩）', () => {
  assert.ok(!bundle.includes('node:fs'), '产物里残留 node:fs');
});

t('产物不含 readdirSync', () => {
  assert.ok(!bundle.includes('readdirSync'), '产物里残留 readdirSync');
});

t('产物不含 packs-node（Node 专用模块不得进浏览器包）', () => {
  assert.ok(!bundle.includes('packs-node'), '产物里残留 packs-node');
});

t('session.mjs 不得静态 import packs-node', () => {
  const src = readFileSync(path.join(REPO, 'godot', 'bridge', 'session.mjs'), 'utf8');
  const bad = /^\s*import\s+[^;]*from\s+['"]\.\/packs-node\.mjs['"]/m.test(src);
  assert.strictEqual(bad, false, 'session.mjs 又静态引入了 packs-node');
});

t('产物含两个题包 id', () => {
  assert.ok(bundle.includes('yw-g1-s1'), '产物缺语文题包');
  assert.ok(bundle.includes('sx-g1-s1'), '产物缺数学题包');
});

t('产物含全部语文题（260）', () => {
  const ids = new Set(bundle.match(/yw-g1-\d{4}/g) || []);
  assert.strictEqual(ids.size, 260, `语文题 id 数 ${ids.size}，应为 260`);
});

t('产物含全部数学题（192）', () => {
  const ids = new Set(bundle.match(/sx-g1-\d{4}/g) || []);
  assert.strictEqual(ids.size, 192, `数学题 id 数 ${ids.size}，应为 192`);
});

t('产物保留题型字段（供 M2 使用）', () => {
  for (const kw of ['drag_build', 'drag_sort', 'numeric_keypad', 'rarity']) {
    assert.ok(bundle.includes(kw), `产物缺字段 ${kw}`);
  }
});

t('产物仍含英语词书（未被题包挤掉）', () => {
  for (const id of ['cet4', 'cet6', 'zk', 'gk', 'ky']) {
    assert.ok(bundle.includes(id), `产物缺英语词书 ${id}`);
  }
});

// ---------- 汇总 ----------
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 构建回归 ${pass} 项全过。`);
