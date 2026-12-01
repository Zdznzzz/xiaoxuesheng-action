#!/usr/bin/env python3
"""引擎内文案检查：docs/ 里的引擎包必须已经不叫「刘晓艳行动」。

背景：HTML 那张落地页删掉之后，画面里还剩第二层首页——Godot 引擎自己的
启动动画。那部分文字编译在 docs/data.*.data（约 46MB 的 pck）里，改
godot/scripts/*.gd 不会生效，**必须用 Godot 重新导出**。

这个脚本扫描引擎包里是否还有旧品牌字符串：
  - 找不到 → 引擎已是新版本，退出 0
  - 找到   → 引擎还是旧包，退出 1 并给出重导出指引

用法:
    python tools/check_engine_strings.py
"""

from __future__ import annotations

import gzip
import sys
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DOCS = REPO / "docs"

NEEDLES = [
    "刘晓艳行动".encode("utf-8"),
    "英语总监".encode("utf-8"),
    "属于刘晓艳".encode("utf-8"),
    "四级".encode("utf-8"),
]


def load_payload(path: Path) -> bytes:
    """docs/*.data 是 gzip 压缩的 pck，必须解压后再搜字符串。

    直接在压缩字节上搜会全部落空，从而给出假的「干净」结论。
    """
    raw = path.read_bytes()
    for attempt in (
        lambda b: gzip.decompress(b),
        lambda b: zlib.decompress(b),
        lambda b: zlib.decompress(b, -zlib.MAX_WBITS),
        lambda b: b,
    ):
        try:
            return attempt(raw)
        except Exception:  # noqa: BLE001
            continue
    return raw


def main() -> int:
    packs = sorted(DOCS.glob("*.data"), key=lambda p: p.stat().st_size, reverse=True)
    if not packs:
        print("[FATAL] docs/ 里没有 .data 引擎包")
        return 1

    big = packs[0]
    payload = load_payload(big)
    print(f"扫描 {big.name}  {len(payload) / 1048576:.0f} MB（解压后）")

    hits: list[str] = []
    for needle in NEEDLES:
        if needle in payload:
            hits.append(needle.decode("utf-8"))

    if not hits:
        print("  ok   引擎包里没有旧品牌字符串")
        print("\n[PASS] 引擎已是新版本")
        return 0

    print(f"  FAIL 引擎包里仍有旧文案: {', '.join(hits)}")
    print()
    print("[FAIL] docs/ 是上游导出的旧引擎包，改 .gd 源码不会生效。")
    print()
    print("重新导出（需要 Godot 4.5.1 标准版 + 对应 Web 导出模板）：")
    print("  1. 安装 Godot 4.5.1（标准版，非 .NET）")
    print("  2. 导入 godot/project.godot，等资源导入完成")
    print("  3. 项目 → 导出 → Web 预设 → 导出项目")
    print("     预设里 export_path 已指向 ../docs/index.html")
    print("  4. cd web && npm install && npm run build")
    print("  5. python tools/selftest.py 与 python tools/check_engine_strings.py")
    return 1


if __name__ == "__main__":
    sys.exit(main())
