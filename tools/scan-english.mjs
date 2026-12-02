/**
 * 英语内容残留扫描：检查源码、构建产物、Godot 导出包三处。
 *
 * 用法: node tools/scan-english.mjs [--verbose]
 *
 * 判定规则：
 *   - 短 id（zk/gk/ky）按「独立字符串字面量」匹配，避免误命中 lucky/sticky
 *   - 长标识（cet4/cet6/中考英语/大学英语…）按子串匹配
 *   - 代码标识符（export/interface/inputMode 等）不视为英语内容
 */

import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const verbose = process.argv.includes('--verbose');

/** 英语词书长标识（子串匹配） */
const LONG_TOKENS = [
  'cet4', 'cet6',
  '中考英语', '高考英语', '大学英语', '考研英语',
  '词汇行动', '拼写单词', '看单词选意思', '看意思选单词',
  '四级 · 六级 · 考研', 'POSTGRAD',
];

/** 英语词书短键（必须作为独立字符串字面量出现） */
const SHORT_KEYS = ['zk', 'gk', 'ky'];

/**
 * 界面英文文案关键词（英语学习语境）。
 * 注意：「拼写」单独出现时可能只是中文动词（如「按拼写规则」），
 * 因此这里只收明确带英语学习语义的复合词，避免误报。
 */
const UI_PHRASES = [
  '背单词', '单词朗读', '收藏单词', '学习新词', '到期词', '词书',
  '看词选意', '看意选词', '拼写单词', '拼写任务', '单词跟打',
];

const isLong = t => LONG_TOKENS.filter(k => t.includes(k));
const isShort = t => {
  const found = [];
  for (const k of SHORT_KEYS) {
    if (new RegExp(`['"]${k}['"]`).test(t)) found.push(`'${k}'`);
  }
  return found;
};
const isUi = t => UI_PHRASES.filter(k => t.includes(k));

/** 递归收集文件 */
function walk(dir, out = [], filter) {
  let entries;
  try { entries = readdirSync(dir, {withFileTypes: true}); } catch { return out; }
  for (const f of entries) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) {
      if (/^(node_modules|\.git|\.godot|demo|_godot)$/.test(f.name)) continue;
      walk(p, out, filter);
    } else if (!filter || filter.test(f.name)) {
      out.push(p);
    }
  }
  return out;
}

function scanFile(p) {
  let t;
  try {
    if (statSync(p).size > 8_000_000) return null;
    t = readFileSync(p, 'utf8');
  } catch { return null; }
  const long = isLong(t);
  const short = isShort(t);
  const ui = isUi(t);
  if (!long.length && !short.length && !ui.length) return null;
  return {file: path.relative(REPO, p), long, short, ui};
}

const groups = [
  {name: 'Godot 源码 (gd/mjs/ts)', dirs: ['godot'], filter: /\.(gd|mjs|ts)$/},
  {name: 'Web 构建层', dirs: ['web'], filter: /\.(mjs|js|json)$/},
  {name: '题包数据', dirs: ['godot/data'], filter: /\.json$/},
  {name: '构建产物 dist', dirs: ['dist'], filter: /\.(js|html|json)$/},
  {name: '工具脚本', dirs: ['tools'], filter: /\.mjs$/},
];

let total = 0;
const summary = [];

for (const g of groups) {
  const files = g.dirs.flatMap(d => walk(path.join(REPO, d), [], g.filter))
    .filter(f => !f.includes('scan-english.mjs'))
    .filter(f => !f.includes('_probe_manifest'));
  const hits = files.map(scanFile).filter(Boolean);
  total += hits.length;
  summary.push({name: g.name, scanned: files.length, hits: hits.length});
  console.log(`\n=== ${g.name}（扫描 ${files.length} 个文件）===`);
  if (hits.length === 0) {
    console.log('  无命中 ✓');
  } else {
    for (const h of hits.slice(0, verbose ? 100 : 12)) {
      const parts = [];
      if (h.long.length) parts.push('长:' + h.long.join(','));
      if (h.short.length) parts.push('短:' + h.short.join(','));
      if (h.ui.length) parts.push('文案:' + h.ui.join(','));
      console.log(`  ${h.file}  [${parts.join(' | ')}]`);
    }
    if (hits.length > 12 && !verbose) console.log(`  … 另有 ${hits.length - 12} 个文件`);
  }
}

console.log('\n=== 汇总 ===');
for (const s of summary) console.log(`  ${s.name}: ${s.hits} / ${s.scanned} 个文件命中`);
console.log();
if (total === 0) {
  console.log('  [PASS] 三处均无英语词书标识与英文界面文案。');
  process.exit(0);
}
console.log(`  [FAIL] 仍有 ${total} 个文件命中。`);
process.exit(1);
