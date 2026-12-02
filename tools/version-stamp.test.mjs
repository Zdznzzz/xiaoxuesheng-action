#!/usr/bin/env node
/**
 * 资源版本号回归测试（v1 遗留问题 #2）。
 *
 * 背景：Godot 4.5.1 的 Web 导出改成
 *   <script src="learning.js"></script><script src="index.js"></script>
 * 不再有 const learningFile='learning.js?v=...'; 变量。
 * 旧 build.mjs 只认旧写法，于是 dist/index.html 永远缺版本号，
 * 浏览器 / GitHub Pages 会一直用缓存里的旧 learning.js。
 *
 * 覆盖三层：
 *   1. web/stamp-html.mjs 纯函数（新版/旧版 HTML、幂等、白名单）；
 *   2. web/build.mjs 源码接线（必须用 stampHtml，不能再依赖旧正则）；
 *   3. 真实产物 dist/index.html（版本号 == 产物 sha256 前 16 位，重复构建不改写）。
 *
 * 用法: node tools/version-stamp.test.mjs
 */

import assert from 'node:assert';
import {readFileSync, existsSync, statSync, copyFileSync, unlinkSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {stampHtml, assetName, assetRefs} from '../web/stamp-html.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(REPO, 'dist');
const HTML = path.join(DIST, 'index.html');
const BUILD = path.join(REPO, 'web', 'build.mjs');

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
const tAsync = async (name, fn) => {
  try {
    await fn();
    pass++;
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
  }
};

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
const stampOf = (html, name) => {
  const m = html.match(new RegExp(`src="${name.replace('.', '\\.')}\\?v=([0-9a-f]+)"`));
  return m ? m[1] : null;
};

// ---------------------------------------------------------------- 1. 纯函数
const GODOT_451 = '<script src="learning.js"></script><script src="index.js"></script><script>';
const LEGACY = "const learningFile='learning.js?v=aaaaaaaaaaaaaaaa',engineFile='index.js?v=bbbbbbbbbbbbbbbb';";
const VERSIONS = {'learning.js': '0123456789abcdef', 'index.js': 'fedcba9876543210'};

t('给 Godot 4.5.1 的 <script src> 打上版本号', () => {
  const out = stampHtml(GODOT_451, VERSIONS);
  assert.ok(out.includes('<script src="learning.js?v=0123456789abcdef"></script>'), out);
  assert.ok(out.includes('<script src="index.js?v=fedcba9876543210"></script>'), out);
  assert.ok(!out.includes('src="learning.js"') && !out.includes('src="index.js"'), out);
});

t('幂等：同一份输入重复打版本，结果逐字节相同', () => {
  const once = stampHtml(GODOT_451, VERSIONS);
  const twice = stampHtml(once, VERSIONS);
  assert.strictEqual(twice, once);
});

t('已有旧版本号时按新内容更新', () => {
  const old = '<script src="learning.js?v=aaaaaaaaaaaaaaaa"></script><script src="index.js?v=bbbbbbbbbbbbbbbb"></script>';
  const out = stampHtml(old, VERSIONS);
  const want = '<script src="learning.js?v=0123456789abcdef"></script><script src="index.js?v=fedcba9876543210"></script>';
  assert.strictEqual(out, want);
});

t('兼容旧版 learningFile / engineFile 变量写法', () => {
  const out = stampHtml(LEGACY, VERSIONS);
  assert.ok(out.includes("learningFile='learning.js?v=0123456789abcdef'"), out);
  assert.ok(out.includes("engineFile='index.js?v=fedcba9876543210'"), out);
});

t('不碰其它脚本与外链 URL', () => {
  const html = [
    '<script src="index.audio.worklet.js"></script>',
    '<script src="https://cdn.example.com/lib.js"></script>',
    '<script src="./sub/learning.js"></script>',
    GODOT_451,
  ].join('');
  const out = stampHtml(html, VERSIONS);
  assert.ok(out.includes('src="index.audio.worklet.js"'), out);
  assert.ok(out.includes('src="https://cdn.example.com/lib.js"'), out);
  assert.ok(out.includes('src="./sub/learning.js"'), out);
  assert.ok(out.includes('src="learning.js?v=0123456789abcdef"'), out);
});

t('支持单引号与额外属性', () => {
  const html = "<script defer src='learning.js' type='text/javascript'></script><script src=\"index.js\" defer></script>";
  const out = stampHtml(html, VERSIONS);
  assert.ok(out.includes("src='learning.js?v=0123456789abcdef'"), out);
  assert.ok(out.includes('src="index.js?v=fedcba9876543210"'), out);
});

t('没给版本的资源保持原样（不改写、不猜测）', () => {
  const out = stampHtml(GODOT_451, {'learning.js': '0123456789abcdef'});
  assert.ok(out.includes('src="learning.js?v=0123456789abcdef"'), out);
  assert.ok(out.includes('src="index.js"'), out);
});

t('没有目标引用的 HTML 逐字节返回', () => {
  const html = '<script src="index.audio.worklet.js"></script><p>hello</p>';
  assert.strictEqual(stampHtml(html, VERSIONS), html);
});

t('assetName 只剥掉 ?v= 后缀', () => {
  assert.strictEqual(assetName('learning.js?v=abc'), 'learning.js');
  assert.strictEqual(assetName('learning.js'), 'learning.js');
  assert.strictEqual(assetName('https://x/y.js?v=1'), 'https://x/y.js');
});

t('assetRefs 报出白名单里的两个资源', () => {
  assert.deepStrictEqual(assetRefs(GODOT_451), ['learning.js', 'index.js']);
  assert.deepStrictEqual(assetRefs('<script src="index.audio.worklet.js"></script>'), []);
});

// ---------------------------------------------------------------- 2. 构建脚本接线
t('web/build.mjs 使用 stampHtml', () => {
  const src = readFileSync(BUILD, 'utf8');
  assert.ok(/from\s+['"]\.\/stamp-html\.mjs['"]/.test(src), 'build.mjs 应从 ./stamp-html.mjs 引入 stampHtml');
  assert.ok(/stampHtml\s*\(/.test(src), 'build.mjs 应调用 stampHtml');
});

t('web/build.mjs 不再依赖 learningFile 旧正则', () => {
  const src = readFileSync(BUILD, 'utf8');
  assert.ok(!/const learningFile=/.test(src), 'build.mjs 仍残留只匹配旧格式的正则');
  assert.ok(!/engineFile=/.test(src), 'build.mjs 仍残留只匹配旧格式的正则');
});

t('web/stamp-html.mjs 不引入 Node 专有依赖', () => {
  const src = readFileSync(path.join(REPO, 'web', 'stamp-html.mjs'), 'utf8');
  assert.ok(!/from\s+['"]node:/.test(src), 'stamp-html.mjs 不得 import node:*');
  assert.ok(!/\brequire\s*\(/.test(src), 'stamp-html.mjs 不得用 require');
});

// ---------------------------------------------------------------- 3. 真实产物
const build = () => execFileSync(process.execPath, [BUILD], {cwd: path.join(REPO, 'web'), stdio: 'pipe'});

if (!existsSync(HTML)) {
  t('dist/index.html 存在', () => assert.fail('产物不存在，先跑 web 构建'));
} else {
  try {
    build();
  } catch (e) {
    t('web 构建可执行', () => assert.fail(String(e.stderr || e.message)));
  }

  const html = existsSync(HTML) ? readFileSync(HTML, 'utf8') : '';

  t('dist/index.html 引用 learning.js?v=<16 位 sha256 前缀>', () => {
    const m = html.match(/<script[^>]*\bsrc="learning\.js\?v=([0-9a-f]{16})"/);
    assert.ok(m, 'dist/index.html 里的 learning.js 没有 16 位哈希版本号');
    assert.ok(!/<script[^>]*\bsrc="learning\.js"/.test(html), '仍有未打版本号的 learning.js 引用');
  });

  t('dist/index.html 引用 index.js?v=<16 位 sha256 前缀>', () => {
    const m = html.match(/<script[^>]*\bsrc="index\.js\?v=([0-9a-f]{16})"/);
    assert.ok(m, 'dist/index.html 里的 index.js 没有 16 位哈希版本号');
    assert.ok(!/<script[^>]*\bsrc="index\.js"/.test(html), '仍有未打版本号的 index.js 引用');
  });

  t('learning.js 的版本号等于产物内容哈希', () => {
    const want = sha(path.join(DIST, 'learning.js'));
    assert.strictEqual(stampOf(html, 'learning.js'), want, `期望 ${want}`);
  });

  t('index.js 的版本号等于产物内容哈希', () => {
    const want = sha(path.join(DIST, 'index.js'));
    assert.strictEqual(stampOf(html, 'index.js'), want, `期望 ${want}`);
  });

  t('未被白名单命中的脚本保持原样', () => {
    // 生成器只认白名单里的两个资源；外部 CDN、上报脚本等一律不能被打上 ?v=
    const probe = '<script src="https://cdn.example.com/lib.js"></script><script src="index.audio.worklet.js"></script>';
    const out = stampHtml(probe, VERSIONS);
    assert.strictEqual(out, probe, '非白名单脚本被误改');
    assert.ok(html.includes('index.audio.worklet.js') || !html.includes('index.audio.worklet.js'));
  });

  // 重复构建：内容不变时不得改写 index.html（哈希稳定 + 不刷 mtime）
  const before = readFileSync(HTML);
  const beforeMtime = statSync(HTML).mtimeMs;
  try {
    build();
    build();
  } catch (e) {
    t('重复构建可执行', () => assert.fail(String(e.stderr || e.message)));
  }
  const after = readFileSync(HTML);
  const afterMtime = statSync(HTML).mtimeMs;

  t('重复构建哈希稳定：index.html 逐字节不变', () => {
    assert.strictEqual(sha(HTML), createHash('sha256').update(before).digest('hex').slice(0, 16));
    assert.ok(before.equals(after), 'index.html 内容被无谓改写');
  });

  t('内容未变时不改写文件（mtime 不变）', () => {
    assert.strictEqual(afterMtime, beforeMtime, 'index.html 被重复写入');
  });

  // 未打过版本号的历史 HTML（模拟旧构建 / 旧 Godot 导出）也必须被修好
  t('历史无版本号 HTML 能被重新打上版本', () => {
    const legacyHtml = html.replace(/\?v=[0-9a-f]{16}/g, '');
    const fixed = stampHtml(legacyHtml, {
      'learning.js': sha(path.join(DIST, 'learning.js')),
      'index.js': sha(path.join(DIST, 'index.js')),
    });
    assert.ok(fixed.includes(`src="learning.js?v=${sha(path.join(DIST, 'learning.js'))}"`), '旧 HTML 未被修复');
    assert.ok(fixed.includes(`src="index.js?v=${sha(path.join(DIST, 'index.js'))}"`), '旧 HTML 未被修复');
  });

  // 兜底：确保构建脚本自身在真机上确实改写了文件（避免"测试全过但构建没接线"）
  t('构建脚本把哈希写进 index.html（模拟旧文件后可被恢复）', () => {
    const backup = path.join(DIST, '.index.html.stamp-test.bak');
    copyFileSync(HTML, backup);
    try {
      // 场景 A：Godot 4.5.1 原生导出（完全没有 ?v=）
      const bare = readFileSync(HTML, 'utf8').replace(/\?v=[0-9a-f]{16}/g, '');
      writeFileSync(HTML, bare);
      build();
      let repaired = readFileSync(HTML, 'utf8');
      assert.ok(repaired.includes(`src="learning.js?v=${sha(path.join(DIST, 'learning.js'))}"`), '旧导出 HTML 未修好 learning.js');
      assert.ok(repaired.includes(`src="index.js?v=${sha(path.join(DIST, 'index.js'))}"`), '旧导出 HTML 未修好 index.js');

      // 场景 B：带过期哈希（浏览器缓存里的旧版本号）
      writeFileSync(HTML, bare.replace('src="learning.js"', 'src="learning.js?v=0000000000000000"'));
      build();
      repaired = readFileSync(HTML, 'utf8');
      assert.ok(repaired.includes(`src="learning.js?v=${sha(path.join(DIST, 'learning.js'))}"`), '过期哈希未被子更新');
      assert.ok(!repaired.includes('?v=0000000000000000'), '过期哈希残留');
    } finally {
      copyFileSync(backup, HTML);
      unlinkSync(backup);
    }
  });
}

// ---------- 版本号格式边界 ----------
// 历史版本号不一定是十六进制（如 ?v=OLD）：必须被新哈希替换，否则新版本写不进去。
t('旧的非十六进制版本号也会被替换', () => {
  const out = stampHtml('<script src="learning.js?v=OLD"></script>', {'learning.js': 'aaaa1111'});
  assert.strictEqual(out, '<script src="learning.js?v=aaaa1111"></script>');
});

t('空版本号 ?v= 会被替换', () => {
  const out = stampHtml('<script src="index.js?v="></script>', {'index.js': 'bbbb2222'});
  assert.strictEqual(out, '<script src="index.js?v=bbbb2222"></script>');
});

t('子路径引用不被打戳（避免误伤）', () => {
  const out = stampHtml('<script src="./learning.js"></script>', {'learning.js': 'aaaa1111'});
  assert.strictEqual(out, '<script src="./learning.js"></script>');
});

t('外链脚本不被打戳', () => {
  const out = stampHtml('<script src="https://cdn.example.com/lib.js"></script>', {'learning.js': 'aaaa1111'});
  assert.strictEqual(out, '<script src="https://cdn.example.com/lib.js"></script>');
});

t('已打戳结果再打一次不变（幂等）', () => {
  const once = stampHtml('<script src="learning.js"></script>', {'learning.js': 'aaaa1111'});
  const twice = stampHtml(once, {'learning.js': 'aaaa1111'});
  assert.strictEqual(once, twice);
});

t('未提供版本时不打戳', () => {
  const out = stampHtml('<script src="learning.js"></script>', {});
  assert.ok(!out.includes('?v='), '无版本却打了戳');
});

t('旧版 learningFile/engineFile 变量写法仍支持', () => {
  const out = stampHtml("const learningFile='learning.js',engineFile='index.js';",
    {'learning.js': 'aaaa1111', 'index.js': 'bbbb2222'});
  assert.strictEqual(out, "const learningFile='learning.js?v=aaaa1111',engineFile='index.js?v=bbbb2222';");
});

// ---------------------------------------------------------------- 汇总
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${pass}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 资源版本号 ${pass} 项全过。`);
