/**
 * 一年级下册题包内容自查：逐题核对题干、选项、答案一致性。
 *
 * 用法: node tools/verify-g1s2.mjs
 */
import {readFileSync} from 'node:fs';

let bad = 0, checked = 0;

for (const id of ['yw-g1-s2', 'sx-g1-s2']) {
  const p = JSON.parse(readFileSync(`godot/data/packs/${id}.json`, 'utf8'));
  console.log(`\n=== ${p.id} ${p.name}（${p.questions.length} 题 / ${p.units.length} 单元）===`);

  for (const u of p.units) {
    const n = p.questions.filter(q => q.unit === u.id).length;
    if (n === 0) { console.log(`  [FAIL] 空白单元 ${u.id} ${u.name}`); bad++; }
    if (n !== u.count) { console.log(`  [FAIL] ${u.id} count 不一致`); bad++; }
    console.log(`  ${u.id} ${u.name}: ${n} 题`);
  }

  for (const q of p.questions) {
    checked++;
    const fail = m => { console.log(`  [FAIL] ${q.id} ${m} | ${q.stem}`); bad++; };

    if (!q.stem?.trim()) fail('缺 stem');
    if (!q.explain?.trim()) fail('缺 explain');
    if (q.grade !== 1) fail(`grade=${q.grade}`);
    if (!['choice', 'calc', 'compare', 'drag_sort', 'drag_build'].includes(q.type)) fail(`题型非法 ${q.type}`);

    if (q.type === 'choice') {
      if (!Array.isArray(q.options) || q.options.length < 2) { fail('选项不足'); continue; }
      if (q.answer < 0 || q.answer >= q.options.length) { fail('answer 越界'); continue; }
      const dup = q.options.filter((o, i) => q.options.indexOf(o) !== i);
      if (dup.length) fail(`选项重复 ${JSON.stringify([...new Set(dup)])}`);
      const correct = q.options[q.answer];
      if (!q.explain.includes(correct)) fail(`explain 未包含答案「${correct}」`);

      // 题型专项
      if (q.point === 'literacy_g1s2') {
        const m = q.stem.match(/“(.+?)”读音正确的是哪个？/);
        if (!m) fail('stem 格式不符');
        else if (!/^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/i.test(correct)) fail(`答案非拼音 ${correct}`);
      }
      if (q.point === 'number_100_tens') {
        const m = q.stem.match(/^(\d+) 的十位上是几？$/);
        if (!m) fail('stem 格式不符');
        else {
          const expect = Math.floor(Number(m[1]) / 10);
          if (Number(correct) !== expect) fail(`十位应为 ${expect}，实际 ${correct}`);
        }
      }
      if (q.point === 'number_100_compose') {
        const m = q.stem.match(/^(\d+) 个十和 (\d+) 个一组成的数是多少？$/);
        if (!m) fail('stem 格式不符');
        else {
          const expect = Number(m[1]) * 10 + Number(m[2]);
          if (Number(correct) !== expect) fail(`应为 ${expect}，实际 ${correct}`);
        }
      }
      if (q.point === 'change_calc') {
        const m = q.stem.match(/要 (\d+) 元，付了 (\d+) 元/);
        if (!m) fail('stem 格式不符');
        else {
          const expect = Number(m[2]) - Number(m[1]);
          if (Number(correct) !== expect) fail(`找零应为 ${expect}，实际 ${correct}`);
        }
      }
      if (q.point.startsWith('pattern_number')) {
        const m = q.stem.match(/^([\d、]+)、（　）$/);
        if (!m) fail('stem 格式不符');
        else {
          const nums = m[1].split('、').map(Number);
          const diff = nums[1] - nums[0];
          const expect = nums[nums.length - 1] + diff;
          if (Number(correct) !== expect) fail(`规律应为 ${expect}，实际 ${correct}`);
        }
      }
    }

    if (q.type === 'calc') {
      let m = q.stem.match(/^(\d+)\s*([+−])\s*(\d+)\s*=\s*\?$/);
      if (m) {
        const a = Number(m[1]), b = Number(m[3]);
        const expect = m[2] === '+' ? a + b : a - b;
        if (Number(q.answer) !== expect) fail(`应为 ${expect}，实际 ${q.answer}`);
      }
      m = q.stem.match(/^(\d+) 元 = \? 角$/);
      if (m) {
        const expect = Number(m[1]) * 10;
        if (Number(q.answer) !== expect) fail(`应为 ${expect} 角，实际 ${q.answer}`);
      }
    }
  }
}

console.log(`\n共检查 ${checked} 题，问题 ${bad} 个`);
console.log(bad === 0 ? '[PASS] 一年级下册内容自查全部通过' : '[FAIL] 存在问题');
process.exit(bad ? 1 : 0);
