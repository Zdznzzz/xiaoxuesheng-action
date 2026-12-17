#!/usr/bin/env node
/**
 * 平板答题输入契约测试。
 *
 * 背景（用户反馈）：平板上答题时会自动弹出系统软键盘。
 * 根因：桌面战场分支无条件创建 LineEdit 并在 rebuild 后聚焦（main.gd 的
 * `resume_word_input()` 调用 `field.grab_focus()` + `field.edit()`），
 * 而题包题（choice / numkey / drag）全部是点击作答，不需要任何键盘。
 *
 * 本测试把该约束固化下来：点击类题型不得创建或聚焦文本输入框。
 *
 * 用法: node tools/tablet-input-contract.test.mjs
 */

import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const mainGd = readFileSync(path.join(root, 'godot/scripts/main.gd'), 'utf8');
const deltaGd = readFileSync(path.join(root, 'godot/scripts/delta_ui.gd'), 'utf8');

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try {
    fn();
    pass++;
    console.log(`  ok   ${name}`);
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
    console.log(`  FAIL ${name}`);
    console.log(`       ${e.message}`);
  }
};

// ---------- 1. 存在可覆写的「是否需要键盘输入」判定 ----------
t('main.gd 定义 needs_word_input() 供子类覆写', () => {
  assert.match(
    mainGd,
    /func\s+needs_word_input\s*\(\s*\)\s*->\s*bool/,
    '缺少 needs_word_input()：无法按题型关闭键盘输入',
  );
});

// ---------- 2. 战场重建时按判定决定是否创建输入框 ----------
t('战场分支不再无条件创建 LineEdit', () => {
  const battleSection = mainGd.slice(
    mainGd.indexOf('"battle":'),
    mainGd.indexOf('"collection":'),
  );
  assert.ok(battleSection.length > 0, '未找到 battle 分支');
  assert.match(
    battleSection,
    /needs_word_input\s*\(\s*\)/,
    'battle 分支没有用 needs_word_input() 守卫 LineEdit 的创建/聚焦',
  );
});

// ---------- 3. 聚焦函数自身也要守卫 ----------
t('resume_word_input 在不需要键入时直接返回', () => {
  const fnStart = mainGd.indexOf('func resume_word_input()');
  assert.ok(fnStart >= 0, '未找到 resume_word_input');
  const fnBody = mainGd.slice(fnStart, fnStart + 400);
  assert.match(
    fnBody,
    /if\s+not\s+needs_word_input\s*\(\s*\)\s*:\s*return/,
    'resume_word_input 未守卫：点击类题型仍会 grab_focus 弹出软键盘',
  );
});

// ---------- 4. 点击类题型必须判定为不需要键入 ----------
t('delta_ui 对 ChoiceUI.active 的题目返回不需要键入', () => {
  const overrideStart = deltaGd.indexOf('func needs_word_input()');
  assert.ok(overrideStart >= 0, 'delta_ui 未覆写 needs_word_input()');
  const overrideBody = deltaGd.slice(overrideStart, overrideStart + 300);
  assert.match(
    overrideBody,
    /ChoiceUI\.active\s*\(/,
    'delta_ui 的 needs_word_input() 没有依据 ChoiceUI.active 判断',
  );
});

console.log(`\n${pass}/${pass + fails.length} 通过`);
if (fails.length) {
  console.log('\n失败项：');
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
process.exit(0);
