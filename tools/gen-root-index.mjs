// 生成 gh-pages 根目录的 index.html：让 https://<user>.github.io/xiaoxuesheng-action/
// 直接就是游戏页，而不是先跳一次 /dist/。
//
// 做法：取 dist/index.html 原文，在 <head> 后插入 <base href="dist/">。
// 这样页面里所有相对引用（learning.js、index.js、index.pck.part1、图标）
// 都解析到 dist/ 下，但地址栏仍停在站点根地址。资源版本戳、缓存名推导
// （从 script[src^="learning.js"] 读 ?v=）都按原样保留，不需要改加载器。
//
// 为什么不用 meta refresh 跳转：跳转会让地址栏变成 /dist/，且多一次整页重载；
// 直接以根地址加载可以让「打开根地址即进入游戏」这件事成立的更彻底。
//
// 用法: node tools/gen-root-index.mjs [输出路径，默认仓库根 index.html]

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const distHtml = path.join(root, 'dist', 'index.html');
const outFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'index.html');

const html = readFileSync(distHtml, 'utf8');
if (!/<head[^>]*>/i.test(html)) {
  console.error('dist/index.html 里找不到 <head>，无法插入 <base>');
  process.exit(1);
}

// 幂等：已经有 base 时先去掉旧的，避免重复插入。
const stripped = html.replace(/<base\s+href="[^"]*"\s*>/gi, '');
const powered = stripped.replace(/<head([^>]*)>/i, '<head$1>\n<base href="dist/">');

// 根页面不应该自带 meta refresh（否则会跳去 /dist/，地址栏不再停在根路径）。
const finalHtml = powered.replace(/<meta\s+http-equiv="refresh"[^>]*>/gi, '');

writeFileSync(outFile, finalHtml);
console.log(`已生成根入口页：${path.relative(root, outFile)}（base href="dist/"）`);
