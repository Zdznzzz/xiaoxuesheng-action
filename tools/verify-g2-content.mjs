/**
 * 二年级题包内容正确性自查：
 * 逐题重算答案，确算数与题干一致、选项含正确答案、无空白单元。
 *
 * 用法: node tools/verify-g2-content.mjs
 */
import {readFileSync} from 'node:fs';

const PACKS = ['sx-g2-s1', 'sx-g2-s2'];
let bad = 0;
let checked = 0;

for (const id of PACKS) {
  const p = JSON.parse(readFileSync(`godot/data/packs/${id}.json`, 'utf8'));
  console.log(`\n=== ${p.id} ${p.name}（${p.questions.length} 题 / ${p.units.length} 单元）===`);

  // 1) 无空白单元
  for (const u of p.units) {
    const n = p.questions.filter(q => q.unit === u.id).length;
    if (n === 0) { console.log(`  [FAIL] 空白单元 ${u.id} ${u.name}`); bad++; }
    if (n !== u.count) { console.log(`  [FAIL] ${u.id} count 声明 ${u.count} 实际 ${n}`); bad++; }
  }

  // 2) 每个单元至少两种题型或足够题量
  for (const u of p.units) {
    const qs = p.questions.filter(q => q.unit === u.id);
    const types = new Set(qs.map(q => q.type));
    if (qs.length < 20) { console.log(`  [WARN] ${u.id} 题量偏少 ${qs.length}`); }
    console.log(`  ${u.id} ${u.name}: ${qs.length} 题, 题型 ${[...types].join('/')}`);
  }

  // 3) 逐题重算
  for (const q of p.questions) {
    checked++;
    const fail = m => { console.log(`  [FAIL] ${q.id} ${m} | ${q.stem}`); bad++; };

    if (q.type === 'calc') {
      // 纯算式
      let m = q.stem.match(/^(\d+)\s*([+−×÷])\s*(\d+)\s*=\s*\?$/);
      if (m) {
        const a = +m[1], b = +m[3], op = m[2];
        let expect;
        if (op === '+') expect = a + b;
        else if (op === '−') expect = a - b;
        else if (op === '×') expect = a * b;
        else expect = Math.floor(a / b);
        if (Number(q.answer) !== expect) fail(`算式应为 ${expect}`);
      }
      // 单位换算：X 米 = ? 厘米 / X 千克 = ? 克
      m = q.stem.match(/^(\d+) 米 = \? 厘米$/);
      if (m) {
        const expect = +m[1] * 100;
        if (Number(q.answer) !== expect) fail(`应为 ${expect} 厘米`);
      }
      m = q.stem.match(/^(\d+) 千克 = \? 克$/);
      if (m) {
        const expect = +m[1] * 1000;
        if (Number(q.answer) !== expect) fail(`应为 ${expect} 克`);
      }
      // 有余数除法：a ÷ b = ?（填余数）
      m = q.stem.match(/^(\d+) ÷ (\d+) = \?（填余数）$/);
      if (m) {
        const expect = +m[1] % +m[2];
        const r = Number(q.answer);
        if (r !== expect) fail(`余数应为 ${expect}`);
        if (r >= +m[2]) fail(`余数 ${r} 不小于除数 ${m[2]}`);
      }
      // 统计求和
      m = q.stem.match(/一共多少人？$/);
      if (m && q.unit === 'u6') {
        const nums = [...q.stem.matchAll(/(\d+) 人/g)].map(x => +x[1]);
        const expect = nums.reduce((s, x) => s + x, 0);
        if (Number(q.answer) !== expect) fail(`总和应为 ${expect}`);
      }
    }

    if (q.type === 'choice') {
      if (!Array.isArray(q.options) || q.options.length < 2) fail('选项不足');
      else {
        if (q.answer < 0 || q.answer >= q.options.length) fail(`answer 越界 ${q.answer}`);
        const dup = q.options.filter((o, i) => q.options.indexOf(o) !== i);
        if (dup.length) fail(`选项重复 ${JSON.stringify([...new Set(dup)])}`);
      }
      // 表内乘法：题干里出现 a × b
      let m = q.stem.match(/(\d+) × (\d+) 等于多少/);
      if (m) {
        const expect = +m[1] * +m[2];
        const got = q.options[q.answer];
        if (String(got) !== String(expect)) fail(`应为 ${expect}，实际选项 ${got}`);
      }
      // 表内除法：题干里出现 a ÷ b
      m = q.stem.match(/(\d+) ÷ (\d+) 等于多少/);
      if (m) {
        const expect = +m[1] / +m[2];
        const got = q.options[q.answer];
        if (String(got) !== String(expect)) fail(`应为 ${expect}，实际选项 ${got}`);
      }
      // 万以内：百位
      m = q.stem.match(/^(\d+) 的百位上是几？$/);
      if (m) {
        const n = +m[1];
        const expect = Math.floor(n / 100) % 10;
        const got = Number(q.options[q.answer]);
        if (got !== expect) fail(`百位应为 ${expect}，实际 ${got}`);
      }
      // 数的组成
      m = q.stem.match(/^(\d+) 个千和 (\d+) 个百组成的数是多少？$/);
      if (m) {
        const expect = +m[1] * 1000 + +m[2] * 100;
        const got = Number(q.options[q.answer]);
        if (got !== expect) fail(`应为 ${expect}，实际 ${got}`);
      }
    }

    // 每题必须有解析
    if (!q.explain || !String(q.explain).trim()) fail('缺 explain');
    // 学科题型合法性
    const OK = ['calc', 'compare', 'choice', 'drag_sort'];
    if (!OK.includes(q.type)) fail(`题型非法 ${q.type}`);
    // grade/semester 一致性
    if (q.grade !== 2) fail(`grade 应为 2，实际 ${q.grade}`);
  }
}

console.log(`\n共检查 ${checked} 题，问题 ${bad} 个`);
console.log(bad === 0 ? '[PASS] 二年级题包内容自查全部通过' : '[FAIL] 存在问题');
process.exit(bad ? 1 : 0);
