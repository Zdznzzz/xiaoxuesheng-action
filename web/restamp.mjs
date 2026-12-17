// 无 esbuild 依赖地恢复 dist/index.html 的资源版本戳。
// 用途：Godot 重新导出 Web 后会把 <script src="learning.js"> 的版本号覆盖掉，
// 这里用 stamp-html.mjs 的纯字符串函数按仓库 blob（LF）的哈希重新写入，
// 与 web/build.mjs 的 stamp 结果保持一致（工作区 CRLF 不会改变 blob 哈希）。
import {readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stampHtml, STAMPED_ASSETS} from './stamp-html.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const htmlPath = path.join(root, 'dist/index.html');
const html = readFileSync(htmlPath, 'utf8');
const versions = Object.fromEntries(STAMPED_ASSETS.map((name) => {
  const blob = execFileSync('git', ['show', `HEAD:dist/${name}`], {cwd: root, maxBuffer: 64 * 1024 * 1024});
  return [name, createHash('sha256').update(blob).digest('hex').slice(0, 16)];
}));
const updated = stampHtml(html, versions);
if (updated !== html) writeFileSync(htmlPath, updated);
console.log(STAMPED_ASSETS.map((n) => `${n}?v=${versions[n]}`).join('，'));
console.log(updated === html ? '内容未变' : '已更新 index.html 版本戳');
