#!/usr/bin/env python3
"""小学生行动 · 本地静态服务器

Godot 的 Web 导出版必须走 HTTP 才能加载：双击 index.html 会因为
fetch 与 CORS 限制直接白屏。这个脚本只做三件事——

  1. 把构建产物目录（默认 dist/）用 HTTP 提供出来
  2. 给 .wasm / .data / .js 之类补上正确的 MIME
  3. 顺手打开浏览器

用法:
    python tools/serve.py              # 服务 dist/，端口 8000
    python tools/serve.py --port 9000
    python tools/serve.py --no-open    # 不自动开浏览器
    python tools/serve.py --root demo --port 8001
    python tools/serve.py --root dist --verbose

只用标准库，不需要 pip 安装任何东西。
"""

from __future__ import annotations

import argparse
import contextlib
import functools
import http.server
import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path

MIME = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".data": "application/octet-stream",
    ".pck": "application/octet-stream",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    """静态文件处理器：补 MIME、禁缓存、安静日志。"""

    verbose = False
    # HTTP/1.1 + keep-alive：46MB 的引擎包和 44MB 音频不会被拆成一堆新连接
    protocol_version = "HTTP/1.1"
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **MIME}

    def end_headers(self) -> None:
        # 本地预览永远拿最新的 learning.js，避免改了代码还看到旧的
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        if self.verbose:
            super().log_message(fmt, *args)

    def log_error(self, fmt: str, *args) -> None:
        # 缺少 speech/ 里的音频属于正常情况，不要刷屏
        if self.verbose:
            super().log_error(fmt, *args)


def free_port(preferred: int, host: str) -> int:
    for port in range(preferred, preferred + 30):
        with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_STREAM)) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind((host, port))
                return port
            except OSError:
                continue
    # 全部占用就让系统随便给一个
    with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_STREAM)) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def main() -> int:
    # 控制台代码页可能是 GBK，也可能是 UTF-8：编码不了就替换，别让中文提示把服务搞崩
    for stream in (sys.stdout, sys.stderr):
        with contextlib.suppress(Exception):
            stream.reconfigure(errors="replace")

    repo = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description="小学生行动 本地预览服务器")
    ap.add_argument("--root", default=str(repo / "dist"), help="服务目录，默认 dist/")
    ap.add_argument("--port", type=int, default=8000, help="端口，默认 8000")
    ap.add_argument("--host", default="127.0.0.1", help="监听地址，默认 127.0.0.1")
    ap.add_argument("--no-open", action="store_true", help="不自动打开浏览器")
    ap.add_argument("--verbose", action="store_true", help="打印每个请求")
    args = ap.parse_args()

    root = Path(args.root).resolve()
    index = root / "index.html"
    if not index.is_file():
        print(f"[错误] 找不到 {index}", file=sys.stderr)
        print("       请先确认该目录里有 Godot 的 Web 导出产物。", file=sys.stderr)
        return 1

    Handler.verbose = args.verbose
    port = free_port(args.port, args.host)
    url = f"http://{args.host}:{port}/"

    handler = functools.partial(Handler, directory=str(root))
    httpd = http.server.ThreadingHTTPServer((args.host, port), handler)
    httpd.daemon_threads = True

    print()
    print("  ┌──────────────────────────────────────────────┐")
    print("  │  小学生行动 · 本地预览                       │")
    print("  └──────────────────────────────────────────────┘")
    print()
    print(f"  地址   {url}")
    print(f"  目录   {root}")
    print()
    print("  关闭这个窗口即停止服务。")
    print()

    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  已停止。")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
