# 小学生行动

把小学语文和数学变成闯关战斗。答题推进关卡，答对的攒经验挣哈夫币，答错的自动留级到下一轮复习。

家庭自用项目，先服务一个孩子的一个学期，不做公开运营。

- 需求文档：[requirements/小学生行动-需求文档.md](requirements/小学生行动-需求文档.md)
- 上游项目：[gityuanbao/liuxiaoyan-action](https://github.com/gityuanbao/liuxiaoyan-action)（《刘晓艳行动》v58）

> **当前状态：已上线语文、数学闯关内容。**
> 导航页签为 行动基地 / 学习中心 / 仓库 / 收藏室 / 特战干员 / 战备配置；
> 根地址 <https://zdznzzz.github.io/xiaoxuesheng-action/> 直接进入游戏，`/dist/` 同样可访问。

## 目录结构

```
.
├── godot/                    Godot 4.5.1 工程（游戏主体）
│   ├── project.godot         入口，F5 直接运行
│   ├── scripts/              GDScript，delta_ui.gd 是主 UI 单体
│   ├── scenes/               场景
│   ├── data/packs/           语文（yw-*）/ 数学（sx-*）一、二年级题包与 catalog.json
│   ├── data/books/           上游英语词表（保留未删）
│   ├── bridge/               浏览器适配桥接（mjs）
│   ├── legacy/               上游遗留 TS 包，web 构建时被 esbuild 引用
│   ├── assets/               美术、音频、字体
│   └── export_presets.cfg    Web 导出预设
├── web/                      浏览器适配层与打包脚本（esbuild）
├── dist/                     本项目代码区的 Web 构建产物 = GitHub Pages 发布目录
├── demo/                     上游 v58 原版参考导出（不托管、只读参考）
│   └── 启动demo.bat          单独起 demo 预览（端口 8001）
├── requirements/             需求文档
├── tools/                    题库转换、校验等脚本
└── .github/workflows/        Pages 自动构建发布
```

## 本地运行

### 一键启动（推荐）

双击仓库根目录的 **`启动游戏.bat`**。

它自己完成三件事：找一个能用的 Python → 在 `dist/` 上起静态服务 → 打开浏览器。

跑起来之后**别关那个黑窗口**，关掉就等于停服务。

```bat
启动游戏.bat              :: 默认 127.0.0.1:8000
启动游戏.bat --port 9000  :: 换端口
启动游戏.bat --no-open    :: 不自动开浏览器
```

Python 查找顺序：`py -3` → `python` → 常见安装目录（含 DSH 自带运行时）。全都没有时会提示用 `winget install Python.Python.3.12` 装一个。

> 只要 Python ≥ 3.8，**不需要 pip 装任何东西**——`tools/serve.py` 全部用标准库。

### 手动起服务

```bash
python tools/serve.py                                        # 带 MIME 修正与禁缓存，默认 dist/ + 8000
python tools/serve.py --root demo --port 8001                 # 起 demo 参考版
python -m http.server 8000 --bind 127.0.0.1 --directory dist  # 最朴素的版本
```

然后打开 <http://127.0.0.1:8000/>。

> 必须走 HTTP。双击 `dist/index.html` 一定白屏——Godot 的 Web 版要用 `fetch` 加载 46MB 引擎包，`file://` 协议下会被浏览器拦掉。

### demo/ 参考版

`demo/` 是《刘晓艳行动》v58 原版的 Web 导出，**只作参考**，不纳入 git 托管（见 `.gitignore`）。
要对照上游实现或素材时看它；需要复用的内容请**复制到本项目代码区**（`godot/`、`web/`），不要直接改 `demo/`。

双击 `demo/启动demo.bat` 可单独预览它，固定端口 **8001**，可与主项目的 8000 同时开。

### 自检

改过 `serve.py` 或重新导出过 `dist/` 之后，跑一遍：

```bash
python tools/selftest.py
python tools/verify_layout.py   # 仓库布局/忽略规则/启动脚本自检
```

它会自己起一个服务，逐条验证首页、`learning.js`、`index.js`、引擎包的 HTTP 状态码与 MIME，再确认端口能正常释放。退出码 0 才算过。

`verify_layout.py` 除布局外还会依次跑 `tools/` 下的 Node 回归套件（构建、题包、数字键盘、拖拽、战区、资源版本号、v1 验收），任何一项非零都会让整条闸门失败。

### 跑 Godot 工程

1. 安装 **Godot 4.5.1 标准版**（不需要 .NET 版）。
2. 导入 `godot/project.godot`，等资源导入完成，按 **F5**。
3. 需要指定 Node.js 路径时，设置环境变量 `WORD_GAME_NODE`。

### 改浏览器适配层之后

```bash
cd web
npm ci
npm run build
```

这一步会把 `web/entry.mjs` 打包成 `dist/learning.js`，并刷新 `dist/index.html` 里的资源版本号：

```html
<script src="learning.js?v=f685c4cfe21c435b"></script><script src="index.js?v=8a7c7d57f7da69bb"></script>
```

版本号是产物内容的 sha256 前 16 位（`web/stamp-html.mjs` 负责写入）。构建脚本同时认 Godot 4.5.1 的 `<script src>` 写法和旧版的 `learningFile='learning.js?v=...'` 变量写法；内容没变时不会改写 `index.html`（mtime 不动，Pages 不会无谓重传）。回归测试：`node tools/version-stamp.test.mjs`。

> 只有重新导出 Godot 工程（`dist/index.html`、`index.js`、`*.wasm`、`*.pck`）才需要装 Godot 和导出模板；只改 `web/` 不用。

## 发布

线上地址：<https://zdznzzz.github.io/xiaoxuesheng-action/>

站点直接由 **`gh-pages` 分支**发布（GitHub Pages 的 Source 为 `Deploy from a branch → gh-pages / root`）。
当前仓库令牌没有 `workflow` 权限，`deploy-pages.yml` 已移除，`main` 推送不会自动上线；发布时把最新
`dist/` 内容提交到 `gh-pages` 并推送。发布步骤（保留 gh-pages 上已有的 operator-art、screenshots 等额外文件）：

1. 重导或构建 `dist/`：`cd web && npm run build`（给 `learning.js`/`index.js` 打内容哈希版本号）。
   `dist/index.html` 有变动时，再跑 `node tools/gen-root-index.mjs` 重新生成仓库根目录的 `index.html`
   （它在 `<head>` 后插入 `<base href="dist/">`，根地址直接进入游戏，不做跳转；该脚本幂等）。
2. 检查数据包分片：GitHub Pages 单文件上限 100 MB，前端把 `index.pck` 按 80 MiB 切片成
   `dist/index.pck.part1..N`（加载器 `godot/shell.html` 的 `loadPackBuffer`，`DEFAULT_PACK_PART_SIZE=80*1024*1024`）。
   当前包约 56.8 MB，只有 `part1`，旧的 `part2..4` 必须删除；`.gitignore` 忽略 `dist/index.pck` 原包。
3. 只把 `dist/` 跟踪的文件和根目录 `index.html` 同步到 `gh-pages` 的对应位置（`index.html` 与 `dist/`），
   提交并 `git push origin gh-pages`。
4. 等 Pages 部署完成后跑 `node tools/verify-online.mjs` 做线上真浏览器验收（首次加载会下载分片并写入 Cache Storage，
   二次进入走本地缓存；Pages 的 CDN 缓存约 10 分钟过期，必要时禁用缓存或等过期再复核）。
   回归：`node tools/pack-loader.test.mjs`、`node tools/version-stamp.test.mjs`、`node tools/room-naming.test.mjs`。

### 首次发布

1. 在 GitHub 上新建仓库 `xiaoxuesheng-action`（**不要**勾选自动生成 README，本地已有提交）。
2. 本地已经建好 `origin`，直接推：

   ```bash
   git push -u origin main
   ```

3. 把带 `dist/` 与根 `index.html` 的提交推到 `gh-pages` 分支：
   `git push origin gh-pages`。
4. 仓库 **Settings → Pages → Source** 选 **Deploy from a branch — gh-pages / (root)**，
   等 Pages 构建完成（`GET /repos/<owner>/<repo>/pages` 的 `status` 为 `built`）后访问上面的地址。
   当前仓库令牌没有 `workflow` 权限，不存在 GitHub Actions 发布流水线。

> `dist/` 是提交进仓库的，所以发布不需要装 Godot，只重建 `web/` 的浏览器适配层。
> 只有重开 Godot 导出时，才需要本机装 Godot 4.5.1 和导出模板。

### 仓库体积

`dist/` 约 115 MB 被跟踪 —— 引擎数据包（`index.pck.part1`）约 56.8 MB，wasm 38 MB，`learning.js` 约 1.3 MB。

`demo/` 是参考版，已排除在 git 之外，不会增加仓库体积；它仍然占用本地磁盘，不需要时可直接删除。

物资图标源 PNG（约 291 MB）同样不入库，只在 Godot 导入时生成压缩纹理进入数据包。

## 改造范围

完整清单在[需求文档](requirements/小学生行动-需求文档.md)，这里只列主线：

| 阶段 | 内容 |
| --- | --- |
| M0 | 骨架落地、改名、Pages 跑通（已完成） |
| M1 | 题包 Schema 与加载链路：`data/books/` → `data/packs/` |
| M2 | 语文题包：拼音、识字、组词、阅读理解 |
| M3 | 数学题包：口算生成器 + 应用题 |
| M4 | 界面文案与题型组件改造 |
| M5 | 错题复习、轻剧情、干员台词 |

## 素材与版权

本项目是《刘晓艳行动》的**非商业二次创作**，仅家庭自用。上游代码与美术素材的版权归 Git源宝团队，详见 [COPYRIGHT.md](COPYRIGHT.md)。

三方素材来源：

- [godot/ASSET_SOURCES.md](godot/ASSET_SOURCES.md) — 美术与音频出处
- [godot/OPEN_SOURCE.md](godot/OPEN_SOURCE.md) — 开源依赖
- [dist/licenses/](dist/licenses/) — 第三方许可原文

计划引入的外部题库与其许可，记录在需求文档 §5.5 与附录 C。
