/**
 * 语文二年级题包内容自查：题干、选项、答案是否一致。
 *
 * 用法: node tools/verify-g2-chinese.mjs
 */
import {readFileSync} from 'node:fs';

const PACKS = ['yw-g2-s1', 'yw-g2-s2'];
let bad = 0, checked = 0;

for (const id of PACKS) {
  const p = JSON.parse(readFileSync(`godot/data/packs/${id}.json`, 'utf8'));
  console.log(`\n=== ${p.id} ${p.name}（${p.questions.length} 题 / ${p.units.length} 单元）===`);

  // 1) 无空白单元 + count 一致
  for (const u of p.units) {
    const n = p.questions.filter(q => q.unit === u.id).length;
    if (n === 0) { console.log(`  [FAIL] 空白单元 ${u.id} ${u.name}`); bad++; }
    if (n !== u.count) { console.log(`  [FAIL] ${u.id} count 声明 ${u.count} 实际 ${n}`); bad++; }
    const types = new Set(p.questions.filter(q => q.unit === u.id).map(q => q.type));
    console.log(`  ${u.id} ${u.name}: ${n} 题, 题型 ${[...types].join('/')}`);
  }

  // 2) 逐题自查
  for (const q of p.questions) {
    checked++;
    const fail = m => { console.log(`  [FAIL] ${q.id} ${m}`); bad++; };

    // 必填
    if (!q.stem || !q.stem.trim()) fail('缺 stem');
    if (!q.explain || !q.explain.trim()) fail('缺 explain');
    if (q.grade !== 2) fail(`grade=${q.grade}`);
    if (!['choice', 'drag_build', 'drag_sort'].includes(q.type)) fail(`题型非法 ${q.type}`);

    // 选项
    if (!Array.isArray(q.options) || q.options.length < 2) { fail('选项不足'); continue; }
    if (q.answer < 0 || q.answer >= q.options.length) { fail(`answer 越界 ${q.answer}`); continue; }
    const dup = q.options.filter((o, i) => q.options.indexOf(o) !== i);
    if (dup.length) fail(`选项重复 ${JSON.stringify([...new Set(dup)])}`);

    const correct = q.options[q.answer];

    // 各题型的语义一致性
    switch (q.point) {
      case 'literacy_g2s1':
      case 'literacy_g2s2': {
        // 题干里的字必须出现在 explain 里，且 explain 含该字读音 = 正确选项
        const m = q.stem.match(/“(.+?)”读音正确的是哪个？/);
        if (!m) { fail('stem 格式不符'); break; }
        const ch = m[1];
        if (!q.explain.includes(ch)) fail(`explain 未提到字「${ch}」`);
        if (!q.explain.includes(correct)) fail(`explain 未包含正确读音「${correct}」`);
        // 正确选项必须是拼音形式
        if (!/^[a-zǎáàāēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/i.test(correct)) fail(`正确项不是拼音「${correct}」`);
        break;
      }
      case 'antonym_g2s1':
      case 'synonym_g2s1': {
        // explain 必须含正确词，且不能把正确词写成反义
        if (!q.explain.includes(correct)) fail(`explain 未包含答案「${correct}」`);
        const wm = q.stem.match(/与“(.+?)”/);
        if (wm && wm[1] === correct) fail('答案与题干词语相同');
        break;
      }
      case 'measure_word': {
        const m = q.stem.match(/^一（　）(.+)$/);
        if (!m) { fail('stem 格式不符'); break; }
        const noun = m[1];
        if (!q.explain.includes(correct)) fail(`explain 未包含量词「${correct}」`);
        if (!q.explain.includes(noun)) fail(`explain 未提到「${noun}」`);
        break;
      }
      case 'sentence_ba_bei': {
        // 把字句 <-> 被字句：答案必须与题干句式相反
        const isBa = q.stem.includes('改成被字句');
        if (isBa) {
          if (!correct.includes('被')) fail(`改被字句但答案不含“被”：${correct}`);
        } else {
          if (!correct.includes('把')) fail(`改把字句但答案不含“把”：${correct}`);
        }
        if (!q.explain.includes(correct)) fail('explain 未包含答案');
        break;
      }
      case 'poem_g2s1':
      case 'poem_g2s2': {
        // 题干给出诗名与句序，答案必须是该句
        const m = q.stem.match(/^(.+?)（(.+?)）中，第 (\d+) 句是？$/);
        if (!m) { fail('stem 格式不符'); break; }
        if (!q.explain.includes(correct)) fail(`explain 未包含该句「${correct}」`);
        if (!q.explain.includes(m[1])) fail(`explain 未包含诗名「${m[1]}」`);
        break;
      }
      case 'polyphone': {
        const m = q.stem.match(/^“(.+?)”中的“(.+?)”读什么？$/);
        if (!m) { fail('stem 格式不符'); break; }
        if (!q.explain.includes(correct)) fail(`explain 未包含读音「${correct}」`);
        break;
      }
      case 'idiom_meaning':
      case 'idiom_fill': {
        if (!q.explain.includes(correct)) fail(`explain 未包含答案「${correct}」`);
        break;
      }
      case 'sentence_imitate':
      case 'picture_writing': {
        if (!q.explain.includes(correct)) fail(`explain 未包含答案「${correct}」`);
        break;
      }
      default:
        fail(`未知 point ${q.point}`);
    }

    // 选项里不应出现与正确项完全相同的文本（除自身外已由 dup 覆盖）
    // 答案文本不能为空
    if (!String(correct).trim()) fail('正确选项为空');
  }
}

console.log(`\n共检查 ${checked} 题，问题 ${bad} 个`);
console.log(bad === 0 ? '[PASS] 语文二年级题包内容自查全部通过' : '[FAIL] 存在问题');
process.exit(bad ? 1 : 0);
