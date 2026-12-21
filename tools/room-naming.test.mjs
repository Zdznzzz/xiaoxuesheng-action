// 命名同步回归：导航页签、页面标题、文档里都不得再出现旧名「缴获室」，
// 且「仓库」「收藏室」两个入口必须真实存在于源码里并可被点击到达。
//
// 这里检查的是「源码契约」，不依赖构建产物：
//   1. delta_ui.gd 的 tabs/pages 两个数组必须一一对应，且页签文案里不能有旧名；
//   2. 每个页签必须能被 go() 的目标页接住（delta_ui.gd 的 match 里要有对应分支）；
//   3. 收藏室页自己的标题文字不能是旧名；
//   4. 仓库页标题必须叫「仓库」（不是「词汇仓库」/「题包仓库」这种半旧名）；
//   5. 平板验收脚本与文档不得引用旧名。
//
// 用法: node tools/room-naming.test.mjs

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

let failed = 0;
let passed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`);
  }
}

const read = rel => readFileSync(path.join(root, rel), 'utf8');

console.log('room-naming: 页签与页面标题');
const deltaUi = read('godot/scripts/delta_ui.gd');

const tabsMatch = deltaUi.match(/var tabs=\[([^\]]+)\]/);
const pagesMatch = deltaUi.match(/var pages=\[([^\]]+)\]/);
check('delta_ui.gd 里有 tabs 数组', Boolean(tabsMatch));
check('delta_ui.gd 里有 pages 数组', Boolean(pagesMatch));

const tabs = tabsMatch ? tabsMatch[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')) : [];
const pages = pagesMatch ? pagesMatch[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')) : [];

check('页签与页面 id 数量一致', tabs.length === pages.length, `tabs=${tabs.length} pages=${pages.length}`);
check('页签里不再出现旧名「缴获室」', !tabs.includes('缴获室'), `实际：${tabs.join(' / ')}`);
check('页签里不再出现错字「收缴室」', !tabs.includes('收缴室'), `实际：${tabs.join(' / ')}`);
check('页签里有「仓库」', tabs.includes('仓库'), `实际：${tabs.join(' / ')}`);
check('页签里有「收藏室」', tabs.includes('收藏室'), `实际：${tabs.join(' / ')}`);
check('仓库页签指向 collection 页', pages[tabs.indexOf('仓库')] === 'collection', `实际：${pages[tabs.indexOf('仓库')] ?? '(无)'}`);
check('收藏室页签指向 gallery 页', pages[tabs.indexOf('收藏室')] === 'gallery', `实际：${pages[tabs.indexOf('收藏室')] ?? '(无)'}`);

// 每个页签都必须有对应的绘制分支，否则点进去是空白页。
const drawMatch = deltaUi.match(/match page:\s*\n([\s\S]*?)\n\n/);
const drawBlock = drawMatch ? drawMatch[1] : deltaUi;
check('gallery 页有绘制分支', /"gallery"\s*:/.test(drawBlock) || /"gallery"\s*:/.test(deltaUi));
check('collection 页有绘制分支', /"collection"\s*:/.test(deltaUi));
check('gallery 页有构建分支（按钮/翻页）', /page=="gallery"[\s\S]{0,80}GalleryCenter\.build/.test(deltaUi));

console.log('room-naming: 页面内标题');
const gallery = read('godot/scripts/gallery_center.gd');
check('收藏室页标题已改为「收藏室」', /text_at\("收藏室"/.test(gallery), 'gallery_center.gd 里仍有旧标题');
check('收藏室页不再出现旧名', !/缴获室/.test(gallery), 'gallery_center.gd 仍含「缴获室」');
check('收藏室页不再出现错字', !/收缴室/.test(gallery), 'gallery_center.gd 仍含「收缴室」');

const mainGd = read('godot/scripts/main.gd');
check('仓库页标题已改为「仓库」', /text_at\([^)]*"仓库"/.test(mainGd) && !/"词汇仓库"/.test(mainGd), 'main.gd 里仍写作「词汇仓库」');
check('main.gd 不再出现旧名', !/缴获室|收缴室/.test(mainGd));

console.log('room-naming: 全源码 / 工具 / 文档');
const scanned = [
  'godot/scripts/delta_ui.gd',
  'godot/scripts/main.gd',
  'godot/scripts/gallery_center.gd',
  'godot/scripts/mobile_ui.gd',
  'godot/scripts/version_notes.gd',
  'tools/verify-tablet-adapt.mjs',
  'README.md',
  'requirements/小学生行动-需求文档.md',
  'requirements/游戏内容规划-GDD.md',
  'requirements/tablet-adapt-manual-report.md',
];
for (const rel of scanned) {
  let text;
  try {
    text = read(rel);
  } catch {
    check(`${rel} 可读`, false);
    continue;
  }
  check(`${rel} 不含旧名「缴获室」`, !text.includes('缴获室'));
  check(`${rel} 不含错字「收缴室」`, !text.includes('收缴室'));
}

console.log('room-naming: 文档收录');
const gdd = read('requirements/游戏内容规划-GDD.md');
check('GDD 收录「收藏室」', gdd.includes('收藏室'));
check('GDD 收录「仓库」玩法说明', /仓库/.test(gdd), 'GDD 未描述仓库');
const req = read('requirements/小学生行动-需求文档.md');
check('需求文档收录「仓库」', req.includes('仓库'));
check('需求文档收录「收藏室」', req.includes('收藏室'));

console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  room-naming: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
