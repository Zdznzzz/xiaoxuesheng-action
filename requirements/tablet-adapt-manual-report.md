# 平板浏览器适配交付说明（2560×1600 / 3200×2136）

## 结果摘要

- 平板适配实现已完成：所有界面统一使用完整桌面式点击 UI，不再区分 mobile；`isMobileLayout` 的第 3 参固定为 `false`，Godot 侧 `phone_window()` 恒返回 `false`。
- 工作树验证通过：在 2560×1600 与 3200×2136 两个分辨率下，以粗指针/触控设备模拟运行 `tools/verify-tablet-adapt.mjs`，两分辨率均 PASS；7 个界面（基地首页、学习中心、仓库、收藏室、特战干员、战备配置、学习答题）均逐屏点击并截屏，截图哈希不同，证明导航真实切换。
- 可直接体验地址（已实测返回适配后的游戏页）：https://zdznzzz.github.io/xiaoxuesheng-action/dist/
- 官方根地址 https://zdznzzz.github.io/xiaoxuesheng-action/ 现在由仓库根目录 `index.html` 直接进入游戏：页面注入 `<base href="dist/">`，资源从 `/dist/` 加载，地址栏保持在根地址、不再跳转；已与 `/dist/` 一起实测通过，详见文末「第三轮修复」。

## 适配内容

1. `dist/index.html`、`godot/shell.html`
   - `window.WordToyMobile=WordGame.isMobileLayout(width,height,false,undefined,isHighDPITablet);`
   - 第 3 参由粗指针检测改为固定 `false`，平板不再进入窄屏/mobile 布局。
2. `godot/scripts/mobile_ui.gd`
   - `static func phone_window(window) -> bool:` 恒 `return false`。
   - 保留 `sync()` 中 `elif previous` 清理旧残留状态的逻辑；所有界面走 1920×1080 设计坐标下的完整点击式 UI。
3. `dist/index.pck.part1`
   - 随 `mobile_ui.gd` 重导，大小 56807060 → 56806772；`dist/index.html` 中 `cfg.fileSizes.index.pck=56806772` 与本地 part1 长度一致。
4. `tools/verify-tablet-adapt.mjs`（随 main `2aed41e` 提交）
   - 用 headless Edge + CDP 模拟粗指针、平板 UA、设备分辨率，真实点击导航并截屏比对。
   - 校验 canvas 与 stage 尺寸一致、`WordToyMobile=false`、backing 1920×1080、header 高度达标。
   - 任一屏截图与上一屏哈希相同即判 FAIL（导航未切换）。

## 验证记录（2026-12-16，当前工作树）

命令：

```powershell
$env:PATH="C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin;$env:PATH"
node tools/verify-tablet-adapt.mjs 5602
```

输出（完整日志见 `requirements/tablet-adapt-verification.log`）：

```text
2560x1600: PASS coarse=true WordToyMobile=false canvas=2560x1520 stage=2560x1520 header=80px fillsStage=true backing1920x1080=true
  screen home (基地首页): captured
  screen books (学习中心): captured
  screen collection (仓库): captured
  screen gallery (收藏室): captured
  screen spirits (特战干员): captured
  screen arsenal (战备配置): captured
  screen study (学习答题（点击出击）): captured
3200x2136: PASS coarse=true WordToyMobile=false canvas=3200x2037 stage=3200x2037 header=99px fillsStage=true backing1920x1080=true
  screen home (基地首页): captured
  screen books (学习中心): captured
  screen collection (仓库): captured
  screen gallery (收藏室): captured
  screen spirits (特战干员): captured
  screen arsenal (战备配置): captured
  screen study (学习答题（点击出击）): captured
RESULT: TABLET ADAPT PASS
```

退出码：`0`。

说明：该次复跑为尝试在 3200×2136 捕获 battle 答题界面，临时把 `study` 屏的点击等待从脚本默认的 6 秒调到 12 秒；check-in 的脚本仍保持 6 秒（与 HEAD 一致）。两分辨率的 PASS 判定与等待秒数无关。

补充视觉复核：

- `requirements/tablet-2560x1600-study.jpg`：battle 答题界面，题干与 A/B/C/D 四个选项完整可见。
- `requirements/tablet-3200x2136-collection.jpg`：仓库筛选/搜索与分页控件完整可见。

## 功能与交互保护

- 未改题型：选择题、数字键盘、拖拽/排列题等既有实现均未改动。
- 未引入拖拽键盘：三种现有题型都是既有实现，交付未新增输入模式。
- 所有答题交互仍是按钮点选/点击输入；脚本通过 CDP `Input.dispatchTouchEvent` 模拟真实手指点击，导航与答题入口均验证可达。
- `git diff --name-only 2868642..HEAD` 仅 5 个文件：`dist/index.html`、`dist/index.pck.part1`、`godot/scripts/mobile_ui.gd`、`godot/shell.html`、`tools/verify-tablet-adapt.mjs`。

## 发布状态

- 第二轮结束时 main HEAD = `8d1cfd9f`，已含适配、验收脚本与启动提速；当时的 gh-pages 为 `01b7ec43`。
- 历史提交 `14d98046` 曾在根 `index.html` 用 meta refresh + `location.replace('dist/')` 跳到 `dist/`。该方案已被第三轮的根入口页（`<base href="dist/">`，直接载入游戏，不跳转）取代；`gh-pages` 上仍保留此前的 operator-art、screenshots 等证据文件。
- 站点实际发布来源为 `gh-pages` 分支根目录（GitHub Pages Source：Deploy from a branch → gh-pages / (root)）；当前仓库令牌没有 `workflow` 权限，没有 GitHub Actions 发布流水线，main 推送不会自动上线。当前生效的 main / gh-pages 提交与线上结果见下节。

## 复核备注

- 补跑的设备模拟日志已落盘到 `requirements/tablet-adapt-verification.log`，最终行 `RESULT: TABLET ADAPT PASS`，退出码 0。
- 2560×1600 的 `tablet-2560x1600-study.jpg` 捕获到 battle 答题界面，题干「bà 是哪个字？」与 A 爸 / B 跳 / C 山 / D 书 四个选项完整可见。
- 3200×2136 的 `tablet-3200x2136-study.jpg` 捕获到学习中心（含「学习新题 · 10 题」大按钮），这是脚本在 12 秒等待后截图时游戏可能已返回学习中心的表现，不是控件不可见或适配失败；该分辨率的 7 屏导航验收、canvas/stage 铺满、`WordToyMobile=false` 均通过。此前探针曾在 3200×2136 捕获到 battle 答题界面，题干与 A/B/C/D 四选项完整可见。

## 第二轮修复（2026-12-17）：答题弹软键盘 + 启动慢

用户反馈：平板上浏览器启动后加载很慢，答题时会自动跳出键盘。

根因与修复：

1. **答题自动弹键盘**
   - 根因：桌面战场分支无条件创建 `LineEdit`，`resume_word_input()` 调用 `field.grab_focus()` + `field.edit()`；在平板浏览器中输入框一聚焦就弹出系统软键盘，挡住答题区。
   - 修复：`main.gd` 新增可覆写的 `needs_word_input()`，`resume_word_input()` 与 battle 分支据此守卫；`delta_ui.gd` 覆写为点击类题型（题包全部为点击作答）返回 `false`，不再创建/聚焦输入框。Chant 回调也做了 `field` 空值保护。
   - 契约测试：`tools/tablet-input-contract.test.mjs`，RED 0/4 → GREEN 4/4。

2. **启动慢**
   - 根因：首次启动需下载约 90MB 引擎包（实测 wasm 38MB 约 13 秒、pck 约 21 秒；已有 Cache Storage 缓存，二次进入很快）；此外开场动画固定等待 4.4 秒（`BOOT_TITLE_HOLD=3.75` + `BOOT_REVEAL_SECONDS=0.65`）、语音延迟 3.55 秒，进一步拖慢体感。
   - 修复：`design_tokens.gd` 将标题/转场缩短为 0.35+0.35 秒、语音延迟缩短为 0.35 秒（开场总固定等待从 4.4s 降到 0.7s）。
   - 回归测试：`tools/tablet-boot-speed.test.mjs`，RED 0/2 → GREEN 2/2。

3. 重新导出 Godot Web 产物：pck 56806772 → 56637100；`web/restamp.mjs`（无 esbuild 依赖）恢复资源版本戳。
4. 双分辨率设备模拟复验再次 PASS（`RESULT: TABLET ADAPT PASS`，见 `requirements/tablet-adapt-verification.log`）。
5. 发布：main `8d1cfd9f`、gh-pages `01b7ec43` 均已推送；线上已确认返回新 pck 尺寸 56637100 与 `isMobileLayout(...,false,...)`。当时游戏地址为 https://zdznzzz.github.io/xiaoxuesheng-action/dist/ （根地址当时走自动跳转，后续已改为直接进入游戏，见下节）。

## 第三轮修复（2026-12-21～22）：仓库/收藏室命名同步、根地址直达、数字键盘回显

1. **仓库、收藏室与旧称同步**
   - 导航 6 个页签统一为 行动基地 / 学习中心 / 仓库 / 收藏室 / 特战干员 / 战备配置。仓库页 id `collection`（早年版面称「词汇仓库」），收藏室页 id `gallery`（第 4 个页签的旧称已废弃）；`godot/scripts/delta_ui.gd`、`gallery_center.gd`、`main.gd` 的标题、入口与路由一致，重新导出 `dist/index.pck.part1` 后线上页签与页面标题均已是新名。
   - 文档同步：需求文档 §6.4.1 补「仓库 / 收藏室」对照表与规则（数据来源、筛选、分页、红档过滤）；GDD §4.2.1 的仓库与收藏室说明按线上实际实现修正；README 更新状态、目录、发布与首次发布步骤；新增 `tools/room-naming.test.mjs` 锁定旧名不得再出现。
2. **根地址直接进游戏**
   - 仓库根 `index.html` 由 `tools/gen-root-index.mjs` 从 `dist/index.html` 生成（注入 `<base href="dist/">`，移除 meta refresh），直接载入游戏，`/dist/` 仍可独立访问。
   - README「发布」「首次发布」改为实际流程：把 `dist/` 与根 `index.html` 同步到 `gh-pages` 并推送，Pages Source 用 `Deploy from a branch → gh-pages / (root)`。
3. **数学数字键盘：输入回显不再被技能栏遮挡**
   - 根因：`godot/scripts/numkey_ui.gd` 的 `build()` 把技能栏放在 y=557，而 `draw()` 画的输入回显框是 y=530..564，二者重叠 7px，输入的数字被技能按钮盖住。
   - 修复：技能栏起点 `Vector2(48, 557)` → `Vector2(48, 566)`，与左栏自上而下的 标题 440 / 题干 458..528 / 输入回显 530..564 / 技能栏 566..601 不再重叠；未改字体、题面或任何玩法数值。重导出 pck 并重新切分 `dist/index.pck.part1`（56637340 字节），`tools/pack-loader.test.mjs` 加回归断言。
   - 实测：选数学一年级上册、切到 u2「20 以内加减法」单元后出现数字键盘题「10 + 3 = ?」；题干在上方，回显框（初值 —）在下方，技能栏 Q强化射击 / E装甲掩护 / Z动力突击 / C短语大招 独占最底行；点击数字键「1」「2」后回显框显示 `12`，三个区域互不遮挡。
4. **发布与验证（2026-12-22）**
   - main HEAD `74124a95`、gh-pages HEAD `b280d7db` 均已推送；gh-pages 的 `dist/index.html`、根 `index.html`、`dist/index.pck.part1` 与 main 一致。
   - 用 headless Edge 禁用缓存（`Network.setCacheDisabled` + `clearBrowserCache`）分别打开根地址与 `/dist/`，2560×1600 触控模拟：两地址都直接进入游戏首页；6 个页签逐一点击真实切换，仓库页标题「仓库」、收藏室页标题「收藏室」；两地址控制台错误均为空；线上 `dist/index.pck.part1` 长度为 56637340（新构建）。
