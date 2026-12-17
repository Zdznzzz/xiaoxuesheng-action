#!/usr/bin/env node
/**
 * 启动耗时契约测试（平板加载慢）。
 *
 * 背景：首次启动需下载约 90MB 引擎包（wasm 38MB + pck 56MB），
 * 下载完成后还要等一段固定开场动画才能进入游戏。
 * 固定等待 BOOT_TITLE_HOLD=3.75 + BOOT_REVEAL_SECONDS=0.65 ≈ 4.4s，
 * 在慢网络上进一步放大「加载很慢」的体感。
 *
 * 约束：开场动画总固定等待必须 <= 1.0 秒。
 *
 * 用法: node tools/tablet-boot-speed.test.mjs
 */

import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const tokens = readFileSync(path.join(root, 'godot/scripts/design_tokens.gd'), 'utf8');

const constNum = (name) => {
  const m = tokens.match(new RegExp(`const\\s+${name}\\s*=\\s*([0-9.]+)`));
  return m ? Number(m[1]) : null;
};

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fails.push(`${name}: ${e.message}`); console.log(`  FAIL ${name}\n       ${e.message}`); }
};

const titleHold = constNum('BOOT_TITLE_HOLD');
const reveal = constNum('BOOT_REVEAL_SECONDS');
const voiceDelay = constNum('BOOT_VOICE_DELAY');

t('开场固定等待（标题+转场）不超过 1.0 秒', () => {
  assert.ok(titleHold !== null && reveal !== null, '缺少开场时长常量');
  const total = titleHold + reveal;
  assert.ok(total <= 1.0, `开场固定等待 ${total}s > 1.0s（标题 ${titleHold}s + 转场 ${reveal}s）`);
});

t('开场语音不再强制等待（<= 0.5 秒）', () => {
  assert.ok(voiceDelay !== null, '缺少 BOOT_VOICE_DELAY');
  assert.ok(voiceDelay <= 0.5, `语音延迟 ${voiceDelay}s，仍会拖慢进入游戏`);
});

console.log(`\n${pass}/${pass + fails.length} 通过`);
if (fails.length) {
  console.log('\n失败项：');
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
process.exit(0);
