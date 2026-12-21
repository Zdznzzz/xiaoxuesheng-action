#!/usr/bin/env python3
"""仓库布局校验：demo/ 参考区、dist/ 代码区产物、忽略规则、两个启动脚本。

这是本次「git 托管 + demo/dist 拆分」的验收脚本。
任何一条不满足都会以非零退出码结束，便于在提交前当闸门用。

用法:
    python tools/verify_layout.py
    python tools/verify_layout.py --verbose
"""

from __future__ import annotations

import argparse
import contextlib
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
FAILS: list[str] = []
PASSES: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    if ok:
        PASSES.append(name)
    else:
        FAILS.append(f"{name}" + (f" — {detail}" if detail else ""))


def git(*args: str) -> tuple[int, str]:
    p = subprocess.run(
        ["git", *args],
        cwd=REPO,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return p.returncode, (p.stdout or "").strip()


def tracked(prefix: str) -> int:
    code, out = git("ls-files", prefix)
    if code != 0 or not out:
        return 0
    return len(out.splitlines())


def ignored(path: str) -> bool:
    code, _ = git("check-ignore", "-q", path)
    return code == 0


def read(path: str) -> str:
    f = REPO / path
    if not f.is_file():
        return ""
    return f.read_text(encoding="utf-8", errors="replace")


# ---------------------------------------------------------------- demo/ 参考区
def check_demo() -> None:
    demo = REPO / "demo"
    check("demo/ 存在于磁盘", demo.is_dir())
    check("demo/index.html 存在", (demo / "index.html").is_file())
    check("demo/index.js 存在", (demo / "index.js").is_file())

    # v58 原版用的是压缩的 .data 包，而不是 HEAD 的 index.pck / index.wasm
    check(
        "demo/ 为 v58 原版导出（.data 包）",
        (demo / "data.03c593d240fe1321.data").is_file()
        and (demo / "wasm.afc6a3d4c975b539.data").is_file(),
        "缺少 v58 的 data/wasm 包",
    )
    check(
        "demo/ 不含改版产物 index.pck",
        not (demo / "index.pck").exists(),
        "demo/ 仍残留改版导出",
    )
    check("demo/ 已脱离 git 跟踪", tracked("demo") == 0, f"仍有 {tracked('demo')} 个文件被跟踪")
    check("demo/ 被 .gitignore 忽略", ignored("demo/index.html") and ignored("demo/speech"))
    check("demo/ 语音文件完整（6156 个）", len(list((demo / "speech").glob("*.ogg"))) == 6156)
    check("demo/ 自带启动脚本", (demo / "启动demo.bat").is_file())


# ---------------------------------------------------------------- dist/ 代码区
def check_dist() -> None:
    dist = REPO / "dist"
    check("dist/ 存在于磁盘", dist.is_dir())
    check("dist/index.html 存在", (dist / "index.html").is_file())
    check("dist/ 被 git 跟踪", tracked("dist") > 0)
    check("docs/ 目录已不存在", not (REPO / "docs").exists())
    check("docs/ 无跟踪记录", tracked("docs") == 0)


# ---------------------------------------------------------------- 忽略规则
def check_gitignore() -> None:
    must_ignore = [
        "demo/index.html",
        "godot/.godot/x.tmp",
        "node_modules/x.js",
        "tools/__pycache__/x.pyc",
        ".venv/x",
        ".vscode/settings.json",
        ".idea/workspace.xml",
        "a.log",
        "a.tmp",
        ".env",
        "a.zip",
        "_extract/x",
        "_rel.json",
        "Thumbs.db",
    ]
    for p in must_ignore:
        check(f".gitignore 覆盖 {p}", ignored(p))

    # 合法文件不能被误伤
    # 根 index.html 是 gh-pages 的站点入口（base href="dist/"），必须入库，
    # 否则 Pages 根地址没有页面可发。
    must_track = ["dist/index.html", "index.html", "godot/project.godot", "web/build.mjs", "tools/serve.py"]
    for p in must_track:
        check(f".gitignore 不误伤 {p}", not ignored(p))


# ---------------------------------------------------------------- 启动脚本
def check_launchers() -> None:
    root_bat = read("启动游戏.bat")
    demo_bat = read("demo/启动demo.bat")

    check("根启动脚本存在", bool(root_bat.strip()))
    check("根启动脚本服务 dist/", "dist" in root_bat.lower())
    check("根启动脚本指向端口 8000", "8000" in root_bat)
    check("根启动脚本不再引用 docs/", "docs" not in root_bat.lower())

    check("demo 启动脚本存在", bool(demo_bat.strip()))
    check("demo 启动脚本指向端口 8001", "8001" in demo_bat)
    check("demo 启动脚本服务 demo/", "demo" in demo_bat.lower())

    # cmd.exe 用控制台代码页解析 .bat：非 ASCII 会把命令从中间劈开
    for name in ("启动游戏.bat", "demo/启动demo.bat"):
        f = REPO / name
        if not f.is_file():
            continue
        raw = f.read_bytes()
        try:
            bad = [
                i + 1
                for i, line in enumerate(raw.decode("utf-8").splitlines())
                if any(ord(ch) > 127 for ch in line)
            ]
            non_ascii = bool(bad)
        except UnicodeDecodeError:
            bad, non_ascii = ["<非 UTF-8>"], True
        check(f"{name} 为纯 ASCII", not non_ascii, f"第 {bad} 行含非 ASCII 字符")
        check(
            f"{name} 使用 CRLF 行尾",
            raw.count(b"\r\n") > 0 and raw.count(b"\n") == raw.count(b"\r\n"),
            "存在裸 LF，cmd 下可能出现解析问题",
        )

    serve = read("tools/serve.py")
    check("tools/serve.py 默认服务 dist/", 'repo / "dist"' in serve or "repo / 'dist'" in serve)


# ---------------------------------------------------------------- 工具链一致性
def check_toolchain() -> None:
    build = read("web/build.mjs")
    check("web/build.mjs 输出到 dist/", "../dist/" in build, "仍指向 docs/")
    check("web/build.mjs 不再输出到 docs/", "../docs/" not in build)

    wf = read(".github/workflows/deploy-pages.yml")
    check("Pages 工作流上传 dist/", re.search(r"path:\s*dist\s*$", wf, re.M) is not None)
    check("Pages 工作流不再上传 docs/", re.search(r"path:\s*docs\s*$", wf, re.M) is None)

    cfg = read("godot/export_presets.cfg")
    check("Godot 导出预设输出到 dist/", "../dist/" in cfg, "export_path 仍指向 docs/")


# ---------------------------------------------------------------- 总闸门
def check_packs() -> None:
    """题包闸门：目录、catalog、必填文件、Node 侧校验器与测试。"""
    packs = REPO / "godot" / "data" / "packs"
    check("godot/data/packs 存在", packs.is_dir())
    check("packs/catalog.json 存在", (packs / "catalog.json").is_file())
    check("语文题包存在", (packs / "yw-g1-s1.json").is_file())
    check("数学题包存在", (packs / "sx-g1-s1.json").is_file())

    for script in ("validate-pack.mjs", "gen-calc.mjs", "gen-chinese.mjs", "gen-catalog.mjs",
                   "packs-bridge.test.mjs", "wordbooks.test.mjs", "build.test.mjs",
                   "numkey.test.mjs", "drag.test.mjs", "units.test.mjs",
                   "wrong-retry.test.mjs", "question-switch.test.mjs",
                   "version-stamp.test.mjs", "v1-acceptance.test.mjs",
                   "rarity.test.mjs", "loot-drop.test.mjs", "loot-settle.test.mjs"):
        check(f"tools/{script} 存在", (REPO / "tools" / script).is_file())

    # 原词书不能被误删（引擎仍依赖）
    check("原词书 catalog 保留", (REPO / "godot" / "data" / "books" / "catalog.json").is_file())

    # 桥接层必须接进 wordbooks
    bridge = REPO / "godot" / "bridge" / "packs.mjs"
    check("bridge/packs.mjs 存在", bridge.is_file())
    check("bridge/packs-node.mjs 存在", (REPO / "godot" / "bridge" / "packs-node.mjs").is_file())

    # 数字键盘 UI
    nk = REPO / "godot" / "scripts" / "numkey_ui.gd"
    check("scripts/numkey_ui.gd 存在", nk.is_file())
    cup = read("godot/scripts/choice_ui.gd")
    check("choice_ui 已转发 numkey", "NumKeyUI" in cup)

    # 拖拽 UI
    dg = REPO / "godot" / "scripts" / "drag_ui.gd"
    check("scripts/drag_ui.gd 存在", dg.is_file())
    check("choice_ui 已转发 drag", "DragUI" in cup)

    # 战区
    check("bridge/units.mjs 存在", (REPO / "godot" / "bridge" / "units.mjs").is_file())
    bl = read("godot/scripts/book_library.gd")
    check("book_library 有战区选择", "units_of" in bl and "unit_select" in bl)
    wb = read("godot/bridge/wordbooks.mjs")
    check("wordbooks 已接入题包", "loadAllPacks" in wb and "packData.books" in wb)


def check_node_suite() -> None:
    """跑 Node 测试；找不到 node 时给明确失败而不是静默跳过。"""
    node = find_node()
    if not node:
        check("找到 node 可执行文件", False, "PATH 与 DSH 运行时中均未找到 node.exe")
        return
    check("找到 node 可执行文件", True)

    for script, label in (
        ("tools/validate-pack.test.mjs", "校验器自测"),
        ("tools/gen-calc.test.mjs", "生成器自测"),
        ("tools/packs-bridge.test.mjs", "桥接层自测"),
        ("tools/wordbooks.test.mjs", "引擎接线回归"),
        ("tools/build.test.mjs", "构建回归"),
        ("tools/version-stamp.test.mjs", "资源版本号"),
        ("tools/numkey.test.mjs", "数字键盘题"),
        ("tools/drag.test.mjs", "拖拽题"),
        ("tools/units.test.mjs", "战区推进"),
        ("tools/wrong-retry.test.mjs", "答错重答"),
        ("tools/question-switch.test.mjs", "切题一致性"),
        ("tools/rarity.test.mjs", "题目品级可视化"),
        ("tools/loot-drop.test.mjs", "物资掉落"),
        ("tools/loot-settle.test.mjs", "结算掉落"),
        ("tools/v1-acceptance.test.mjs", "v1 验收"),
    ):
        code, out = run([node, script], cwd=REPO)
        check(f"{label}通过", code == 0, out.strip().splitlines()[-1] if out.strip() else f"exit {code}")

    code, out = run([node, "tools/validate-pack.mjs"], cwd=REPO)
    check("题包校验通过", code == 0, out.strip().splitlines()[-1] if out.strip() else f"exit {code}")


def find_node() -> str | None:
    for name in ("node", "node.exe"):
        code, _ = run([name, "--version"], cwd=REPO)
        if code == 0:
            return name
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "nodejs" / "node.exe",
        Path(os.environ.get("ProgramFiles", "")) / "nodejs" / "node.exe",
        Path(os.environ.get("USERPROFILE", ""))
        / ".dsh" / "dsh-runtimes" / "dsh-primary-runtime"
        / "dependencies" / "node" / "bin" / "node.exe",
    ]
    for c in candidates:
        if c.is_file():
            return str(c)
    return None


def run(cmd: list[str], cwd: Path) -> tuple[int, str]:
    try:
        p = subprocess.run(
            cmd, cwd=cwd, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=180,
            shell=False,
        )
        return p.returncode, (p.stdout or "") + (p.stderr or "")
    except FileNotFoundError:
        return 127, "command not found"
    except subprocess.TimeoutExpired:
        return 124, "timeout"


def check_no_bom() -> None:
    """被跟踪的文本文件不得带 UTF-8 BOM。

    BOM 会让 Godot 的 export_presets.cfg 解析失败（[preset.0] 变成非法键），
    也会让 GitHub Actions 的 YAML 解析异常。这类问题由 PowerShell 的
    Set-Content -Encoding utf8 引入过，必须长期设防。
    """
    code, out = run(["git", "ls-files"], cwd=REPO)
    if code != 0:
        check("git ls-files 可执行（BOM 检查）", False, "git 调用失败")
        return
    pattern = re.compile(r"\.(cfg|gd|mjs|js|json|md|py|bat|html|ya?ml|ts)$", re.I)
    bad = []
    for f in out.splitlines():
        f = f.strip()
        if not f or not pattern.search(f):
            continue
        path = REPO / f
        try:
            head = path.read_bytes()[:3]
        except OSError:
            continue
        if head == b"\xef\xbb\xbf":
            bad.append(f)
    check("没有带 BOM 的被跟踪文件", not bad, f"{len(bad)} 个：{bad[:5]}")


def check_no_leaks() -> None:
    # 一次调用拿全：被跟踪但同时命中忽略规则的文件
    code, out = git("ls-files", "-ci", "--exclude-standard")
    if code != 0:
        check("git ls-files -ci 可执行", False, out)
        return
    bad = [f for f in out.splitlines() if f.strip()]
    leaked = [f for f in bad if f.startswith("demo/")]
    check("没有被跟踪却应当忽略的文件", not bad, f"{len(bad)} 个，例如 {bad[:3]}")
    check("demo/ 不在跟踪列表中", not leaked, f"{len(leaked)} 个，例如 {leaked[:3]}")


def main() -> int:
    ap = argparse.ArgumentParser(description="仓库布局校验")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    for stream in (sys.stdout, sys.stderr):
        with contextlib.suppress(Exception):
            stream.reconfigure(errors="replace")

    check_demo()
    check_dist()
    check_gitignore()
    check_launchers()
    check_toolchain()
    check_packs()
    check_node_suite()
    check_no_bom()
    check_no_leaks()

    if args.verbose:
        for name in PASSES:
            print(f"  [ok]   {name}")
    print()
    print(f"  通过 {len(PASSES)} 项，失败 {len(FAILS)} 项")
    if FAILS:
        print()
        for f in FAILS:
            print(f"  [FAIL] {f}")
        print()
        return 1
    print("  布局校验通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
