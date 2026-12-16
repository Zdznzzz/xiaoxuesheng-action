/**
 * 给 dist/index.html 里对 learning.js / index.js 的引用打上内容哈希版本号。
 *
 * 为什么要有这个文件：Godot 4.5.1 的 Web 导出已经不再写
 *   const learningFile='learning.js?v=...',engineFile='index.js?v=...';
 * 而是直接生成
 *   <script src="learning.js"></script><script src="index.js"></script>
 * 旧构建脚本只认前一种写法，于是 dist/index.html 永远拿不到新版本号，
 * 浏览器/GitHub Pages 就会一直用缓存里的旧 learning.js（v1 遗留问题 #2）。
 *
 * 这里做成纯字符串函数（不 import node:*），构建脚本和测试都能直接调用：
 *   - 新版 <script src> 与旧版 learningFile/engineFile 变量写法都支持；
 *   - 幂等：版本没变时输出与输入逐字节相同（构建脚本据此决定不写文件）；
 *   - 只动白名单里的两个资源，其它脚本、外链 URL 一律不碰。
 */

const ASSETS = ['learning.js', 'index.js'];
const ASSET_SET = new Set(ASSETS);
// 版本号一律视为「问号后到末尾」：不假设它是十六进制，
// 否则 ?v=OLD 这类历史值会残留，导致新哈希写不进去。
const VERSION_SUFFIX = /\?v=[^&?#]*$/;

/** 取 <script src> / 变量赋值里的资源引用（每次新建正则，避免 g 标志的 lastIndex 串扰）。 */
const scriptSrcRe = () => /(<script\b[^>]*?\bsrc\s*=\s*)(["'])([^"']*)\2/gi;
const legacyVarRe = () => /(\b(?:learningFile|engineFile)\s*=\s*)(["'])([^"']*)\2/g;

/** 去掉已有的 ?v=…，得到稳定的资源名；URL 等不在白名单里的引用会原样返回。 */
export function assetName(ref) {
  return typeof ref === 'string' ? ref.replace(VERSION_SUFFIX, '') : ref;
}

/**
 * 按 versions（{'learning.js': 'f685…', 'index.js': '8a7c…'}）重写引用。
 * 没有提供版本的资源保持原样；HTML 里没有这两种引用时逐字节返回输入。
 */
export function stampHtml(html, versions = {}) {
  if (typeof html !== 'string') throw new TypeError('stampHtml 需要字符串形式的 HTML');
  const versioned = ref => {
    const base = assetName(ref);
    if (!ASSET_SET.has(base)) return null;
    const v = versions[base];
    return typeof v === 'string' && v ? `${base}?v=${v}` : null;
  };
  const rewrite = (match, pre, quote, ref) => {
    const next = versioned(ref);
    return next === null ? match : pre + quote + next + quote;
  };
  return html.replace(scriptSrcRe(), rewrite).replace(legacyVarRe(), rewrite);
}

/** 列出 HTML 里出现的白名单资源名（用于构建时报告「没找到引用」）。 */
export function assetRefs(html) {
  const found = [];
  const add = ref => {
    const base = assetName(ref);
    if (ASSET_SET.has(base) && !found.includes(base)) found.push(base);
  };
  for (const m of String(html).matchAll(scriptSrcRe())) add(m[3]);
  for (const m of String(html).matchAll(legacyVarRe())) add(m[3]);
  return found;
}

export const STAMPED_ASSETS = [...ASSETS];
