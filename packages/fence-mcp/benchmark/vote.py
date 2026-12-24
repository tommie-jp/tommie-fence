#!/usr/bin/env python3
"""図を 1 枚ずつ見て、「良い・惜しい・だめ」をボタンで付ける。評価は votes.json に残る。

使い方: ./vote.py               ブラウザが開く。終わりは Ctrl+C
        ./vote.py --set hard    題の組を選ぶ (circuit・boards・hard など。既定は全部)

AI の名前と機械の点は、押すまで見せない。つなげるのはこの PC の中だけ。
"""
import argparse
import hashlib
import http.server
import io
import json
import pathlib
import random
import re
import shutil
import subprocess
import threading
import webbrowser

from PIL import Image

import votes
from caption import BAND
from rank import GROUPS, SETS
from run import FENCES, PROMPTS
from scoring import load_prompts
from sheet import NAMES, latest

PAGE = pathlib.Path(__file__).resolve().parent / "vote.html"
PORT, BIGGEST = 8797, 4096


def looks(markdown):
    """番号 → 題の「見る所」。"""
    sections = re.split(r"^## (?=\d+\. )", markdown, flags=re.M)[1:]
    return {int(text.split(".")[0]): found[1].replace("**", "") for text in sections
            if (found := re.search(r"^\*\*見る所\*\*: (.+)$", text, re.M))}


def cards(found, markdown):
    """札 → 図 1 枚。札から AI を読めないように、名前のハッシュにする。"""
    titles, notes = load_prompts(markdown, FENCES), looks(markdown)
    return {hashlib.sha256(votes.key_of(row["stem"]).encode()).hexdigest()[:16]: {
        "key": votes.key_of(row["stem"]), "png": row["stem"].with_suffix(".png"), "title": f"題 {number}. {titles[number][0]}",
        "look": notes.get(number, ""), "after": f"{NAMES[ai]}・機械の点 {row['total']} / 80"}
        for (number, ai), row in found.items() if row["worked"] and row["stem"].with_suffix(".png").exists()}


def without_name(path):
    """下の AI の名前の帯を切り落とした PNG。"""
    image = Image.open(path)
    out = io.BytesIO()
    image.crop((0, 0, image.width, image.height - BAND)).save(out, "PNG")
    return out.getvalue()


def handler(deck, path=votes.FILE):
    lock = threading.Lock()

    class Handler(http.server.BaseHTTPRequestHandler):
        def reply(self, body, kind="application/json", status=200):
            data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def is_local(self):
            """よそのページからの書き込みと、名前を付け替えた接続を断る。"""
            here = f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"
            origin = self.headers.get("Origin")
            return self.headers.get("Host") in here and (origin is None or origin.removeprefix("http://") in here)

        def do_GET(self):
            if not self.is_local():
                return self.reply({"error": "この PC の中からだけ開けます"}, status=403)
            if self.path == "/":
                return self.reply(PAGE.read_bytes(), "text/html; charset=utf-8")
            if self.path == "/cards":
                done = votes.read(path)
                waiting = [{"id": tag, "title": c["title"], "look": c["look"]} for tag, c in deck.items() if c["key"] not in done]
                random.shuffle(waiting)
                return self.reply({"waiting": waiting, "total": len(deck), "marks": votes.MARKS, "reasons": votes.REASONS})
            card = deck.get(self.path.removeprefix("/image/"))
            return self.reply(without_name(card["png"]), "image/png") if card else self.reply({"error": "ありません"}, status=404)

        def do_POST(self):
            size = int(self.headers.get("Content-Length") or 0)
            if not self.is_local() or self.headers.get("Content-Type") != "application/json" or size > BIGGEST:
                return self.reply({"error": "受け取れません"}, status=403)
            try:
                sent = json.loads(self.rfile.read(size))
                card = deck[sent["id"]]
                vote = votes.checked(sent["mark"], sent.get("reasons", [])) if self.path == "/vote" else None
            except (ValueError, KeyError, TypeError):
                return self.reply({"error": "評価を読めません"}, status=400)
            if self.path not in ("/vote", "/undo"):
                return self.reply({"error": "ありません"}, status=404)
            with lock:
                rest = {key: old for key, old in votes.read(path).items() if key != card["key"]}
                votes.write({**rest, card["key"]: vote} if vote else rest, path)
            return self.reply({"after": card["after"]})

        def log_message(self, *_):
            pass

    return Handler


def show(url):
    """WSL では Windows の既定のブラウザ、ほかでは手元のブラウザで開く。"""
    if shutil.which("explorer.exe"):
        subprocess.run(["explorer.exe", url], capture_output=True)
    else:
        webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--set", choices=GROUPS, help="題の組。書かなければ全部")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--no-open", action="store_true", help="ブラウザを開かず、番地だけ出す")
    args = parser.parse_args()
    print("図を集めています…", flush=True)
    numbers = GROUPS[args.set] if args.set else [n for one in SETS.values() for n in one]
    deck = cards(latest(numbers=numbers), PROMPTS.read_text())
    if not deck:
        parser.error("見る図がありません (先に ./run.py)")
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), handler(deck))
    except OSError:
        parser.error(f"{args.port} 番は使われています。--port でほかの番号を選びます")
    url = f"http://localhost:{args.port}/"
    print(f"{url}  図 {len(deck)} 枚。終わりは Ctrl+C", flush=True)
    if not args.no_open:
        show(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print(f"\n{len(votes.read())} 枚の評価が votes.json にあります。./sheet.py で結果のページに載ります")


if __name__ == "__main__":
    main()
