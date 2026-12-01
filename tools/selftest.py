#!/usr/bin/env python3
"""本地预览自检。

起一个 tools/serve.py，按需求文档的验收标准逐条打勾：

  1. 首页 200，MIME 是 text/html; charset=utf-8
  2. learning.js / index.js / *.worklet.js 的 MIME 是 text/javascript; charset=utf-8
  3. *.data（引擎包）的 MIME 是 application/octet-stream
  4. 走 HTTP/1.1
  5. 关闭服务后端口能立刻重新绑定

用法:
    python tools/selftest.py

退出码 0 = 全过，1 = 有失败项。
"""

from __future__ import annotations

import http.client
import socket
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DOCS = REPO / "docs"
SERVE = REPO / "tools" / "serve.py"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_up(port: int, timeout: float = 20.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.3)
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return True
        time.sleep(0.1)
    return False


def probe(port: int, path: str) -> tuple[int, int, str]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    try:
        conn.request("GET", path)
        resp = conn.getresponse()
        ctype = resp.getheader("Content-Type", "") or ""
        resp.read(64)
        return resp.status, resp.version, ctype
    finally:
        conn.close()


def main() -> int:
    if not (DOCS / "index.html").is_file():
        print("[FATAL] docs/index.html 不存在")
        return 1

    data_files = sorted(DOCS.glob("*.data"), key=lambda p: p.stat().st_size, reverse=True)
    if not data_files:
        print("[FATAL] docs/ 里没有 .data 引擎包")
        return 1
    big_data = "/" + data_files[0].name

    expected = [
        ("/", "text/html; charset=utf-8"),
        ("/learning.js", "text/javascript; charset=utf-8"),
        ("/index.js", "text/javascript; charset=utf-8"),
        ("/index.audio.worklet.js", "text/javascript; charset=utf-8"),
        ("/release.json", "application/json; charset=utf-8"),
        (big_data, "application/octet-stream"),
    ]

    port = free_port()
    proc = subprocess.Popen(
        [sys.executable, str(SERVE), "--no-open", "--port", str(port)],
        cwd=str(REPO),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    failures: list[str] = []
    try:
        if not wait_up(port):
            print("[FATAL] 服务 20 秒内没有起来")
            return 1

        for path, want in expected:
            try:
                status, version, ctype = probe(port, path)
            except Exception as exc:  # noqa: BLE001
                failures.append(f"{path}: 请求失败 {exc!r}")
                print(f"  FAIL {path:34} 请求异常 {exc!r}")
                continue

            problems = []
            if status != 200:
                problems.append(f"status={status}")
            if ctype != want:
                problems.append(f"mime={ctype!r} want {want!r}")
            if version != 11:
                problems.append(f"http=1.{version - 10 if version >= 10 else 0}")

            if problems:
                failures.append(f"{path}: " + ", ".join(problems))
                print(f"  FAIL {path:34} " + ", ".join(problems))
            else:
                print(f"  ok   {path:34} 200 {ctype}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()

    # 端口是否释放
    time.sleep(0.5)
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(("127.0.0.1", port))
            s.listen(1)
        print(f"  ok   port {port} released")
    except OSError as exc:
        failures.append(f"端口 {port} 未释放: {exc}")
        print(f"  FAIL port {port} 未释放: {exc}")

    print()
    if failures:
        print(f"[FAIL] {len(failures)} 项未通过")
        for f in failures:
            print("   - " + f)
        return 1
    print(f"[PASS] {len(expected) + 1} 项全过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
