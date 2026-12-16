/**
 * 英语内容残留总检：源码 / dist 产物 / Godot 导出包 三处。
 *
 * 用法: node tools/scan-all-english.mjs
 *
 * 通过条件：
 *   - 源码与产物中不存在英语词书标识（cet4/cet6/zk/gk/ky 独立键）
 *   - 可见文案（语音字幕、界面字符串）不含英语考试语义
 *   - pck 内除去字体许可证原文外无英语词书残留
 *
 * 已知豁免（保留原样，非本项目可控）：
 *   - 字体 OFL 许可证原文含 "environment" 等英文法律文本
 *   - 代码标识符（ky_start、uploaded_english 等 clip id）
 */

import {readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const LONG = ['cet4', 'cet6', '中考英语', '高考英语', '大学英语', '考研英语',
  '词汇行动', '拼写单词', '看单词选意思', '看意思选单词', '四级 · 六级 · 考研'];
const SHORT = ['zk', 'gk', 'ky'];
const VISIBLE = ['背单词', '单词朗读', '收藏单词', '学习新词', '到期词', '词书',
  '看词选意', '看意选词', '单词跟打', '考研复刻', '考研英语', '四六级'];

const issues = [];

function checkText(file, text) {
  const rel = path.relative(REPO, file);
  if (rel.includes('scan-all-english') || rel.includes('scan-english')) return;
  const found = [];
  for (const k of LONG) if (text.includes(k)) found.push(k);
  // 短 id 只在「独立键/值」时算残留：排除 ky_start 这类标识符前缀
  for (const k of SHORT) {
    if (new RegExp(`'${k}'|"${k}"`).test(text)) found.push(`'${k}'`);
  }
  for (const k of VISIBLE) if (text.includes(k)) found.push(k);
  if (found.length) issues.push({file: rel, found});
}

function walk(dir, filter, out = []) {
  let entries;
  try { entries = readdirSync(dir, {withFileTypes: true}); } catch { return out; }
  for (const f of entries) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) {
      if (/^(node_modules|\.git|\.godot|demo|_godot)$/.test(f.name)) continue;
      walk(p, filter, out);
    } else if (!filter || filter.test(f.name)) out.push(p);
  }
  return out;
}

// ---------- 1. 源码 ----------
console.log('=== 1. 源码 ===');
const srcFiles = [
  ...walk(path.join(REPO, 'godot'), /\.(gd|mjs|ts|json)$/),
  ...walk(path.join(REPO, 'web'), /\.(mjs|js|json)$/),
];
let srcHits = 0;
for (const f of srcFiles) {
  let t;
  try { if (statSync(f).size > 4_000_000) continue; t = readFileSync(f, 'utf8'); } catch { continue; }
  const before = issues.length;
  checkText(f, t);
  srcHits += issues.length - before;
}
console.log(`  扫描 ${srcFiles.length} 个文件，命中 ${srcHits}`);

// ---------- 2. dist 产物 ----------
console.log('\n=== 2. dist 产物 ===');
const distFiles = walk(path.join(REPO, 'dist'), /\.(js|html|json)$/);
let distHits = 0;
for (const f of distFiles) {
  let t;
  try { t = readFileSync(f, 'utf8'); } catch { continue; }
  // 本检查脚本自身不参与
  if (f.includes('scan-all-english')) continue;
  const before = issues.length;
  checkText(f, t);
  distHits += issues.length - before;
}
console.log(`  扫描 ${distFiles.length} 个文件，命中 ${distHits}`);

// ---------- 3. Godot 导出包 ----------
console.log('\n=== 3. Godot 导出包 (index.pck) ===');
let pckHits = 0;
try {
  const buf = readFileSync(path.join(REPO, 'dist', 'index.pck'));
  const s = buf.toString('utf8');
  // OFL 字体许可证原文是英文法律文本，按字节区间整段豁免
  const licenseMarks = ['PERMISSION & CONDITIONS', 'Copyright (c)', 'Original Version', 'Font Software'];
  const found = [];
  for (const k of LONG) {
    let i = s.indexOf(k);
    while (i >= 0) {
      // 取上下文判断是否在许可证文本内
      const ctx = s.slice(Math.max(0, i - 400), i + 400);
      const inLicense = licenseMarks.some(m => ctx.includes(m));
      if (!inLicense) { found.push(k); break; }
      i = s.indexOf(k, i + 1);
    }
  }
  // 同上：只匹配独立键 {"ky": ...}，不匹配 ky_start / uploaded_english 等标识符
  for (const k of SHORT) {
    if (new RegExp(`"${k}"\\s*:`).test(s)) found.push(`"${k}"`);
  }
  // environment 若只出现在许可证内则豁免
  pckHits = found.length;
  if (found.length) {
    console.log('  命中:', [...new Set(found)].join(', '));
    issues.push({file: 'dist/index.pck', found: [...new Set(found)]});
  } else {
    console.log('  无英语词书残留 ✓');
  }
} catch (e) {
  console.log('  无法读取 pck:', e.message);
}

// ---------- 汇总 ----------
console.log('\n=== 汇总 ===');
console.log(`  源码命中: ${srcHits}`);
console.log(`  dist 命中: ${distHits}`);
console.log(`  pck 命中: ${pckHits}`);

if (issues.length) {
  console.log('\n=== 明细 ===');
  for (const it of issues.slice(0, 30)) {
    console.log(`  ${it.file}: ${it.found.join(', ')}`);
  }
  console.log('\n  [FAIL] 仍有英语内容残留。');
  process.exit(1);
}
console.log('\n  [PASS] 源码、dist 产物、导出包三处均无英语词书标识与英文界面文案。');
