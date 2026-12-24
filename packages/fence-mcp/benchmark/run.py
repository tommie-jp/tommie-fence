#!/usr/bin/env python3
"""tommie-fence MCP ベンチマーク。プロンプトを AI の CLI に流し、手元版の fence-mcp で採点して HTML に並べる。

使い方: ./run.py                          入門の 3 題を claude と copilot で 1 回ずつ
        ./run.py --ai codex --prompts 1   AI と題を選ぶ (カンマ区切り)
"""
import argparse
import base64
import collections
import datetime
import html
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time

from active import ACTIVE
from drawing import drawing_flaws
from figures import FENCES, check_figure, figure_flaws
from caption import captioned
from scoring import check_spec, extract_fence, load_prompts, parts_of, points
from wiring import check_wiring

HERE = pathlib.Path(__file__).resolve().parent
SERVER = pathlib.Path(os.environ.get("FENCE_MCP_SERVER", HERE.parent / "dist/server.cjs"))
PROMPTS = HERE / "README.ja.md"
NAME = "tommie-fence"
MCP = {"mcpServers": {NAME: {"command": "node", "args": [str(SERVER)]}}}
TIMEOUT_SEC = 600
FLAWS = {"wire-part": "線が部品を横切る", "crossing": "線の十字", "diagonal": "斜めの線", "wire-overlap": "線の重なり",
         "overlap": "部品の重なり", "caption": "名札の衝突", "detour": "遠回りの線", "power-branch": "電源の線の曲がり",
         "wire-pin": "線がほかの穴の上を通る", "device-side": "機器の線が溝をまたぐ"}


# テストに使ったアカウントの種類 (2026-12-24)。自分のアカウントに合わせて直す
PLANS = {"claude": "有料", "claude-opus": "有料", "claude-fable": "有料", "claude-haiku": "有料",
         "copilot": "無料", "codex": "無料", "gemini": "未確認", "grok": "無料"}
CODEX_MODEL = "gpt-6-luna"
YEN_PER_USD = 161.76  # 2026-12-23 の欧州中央銀行の参照レート。点が日ごとに動かないように固定する
PRODUCTS = {"claude": "Claude Code", "claude-opus": "Claude Code", "claude-fable": "Claude Code",
            "claude-haiku": "Claude Code", "copilot": "GitHub Copilot CLI",
            "codex": "Codex CLI", "gemini": "Gemini CLI", "grok": "Grok CLI"}


def model_of(ai, log):
    """記録に一番多く出てくるモデルの名前。Codex は記録に出さないので、指定した名前を返す。"""
    if ai == "codex":
        return CODEX_MODEL
    names = re.findall(r'"model": ?"([^"]+)"', log) or re.findall(r'"modelUsage": ?\{"([^"]+)"', log)
    return next((name for name, _ in collections.Counter(names).most_common() if name != "auto"), None)


def cost_of(ai, log):
    """その回にかかった費用 (円)。無料の AI は 0。有料で記録に額が無ければ None。

    額は CLI が使ったトークンから出して記録に書く、API の料金 (ドル) を円に直した値。月額のプランで実際に払う額ではない。
    """
    if PLANS[ai] == "無料":
        return 0
    found = re.findall(r'"total_cost_usd": ?([0-9.eE+-]+)', log)
    return float(found[-1]) * YEN_PER_USD if found else None


def signature(ai, model):
    """図の下に入れる名前。例: Codex CLI / gpt-6-luna"""
    return " / ".join(filter(None, (PRODUCTS[ai], model)))


def draw(fence, ai, model):
    """下に AI とモデルの名前を入れた図の PNG (base64)。描けなければ None。"""
    content = call_tool("fence_render", {"markdown": fence})["content"]
    png = next((c["data"] for c in content if c["type"] == "image"), None)
    return png and base64.b64encode(captioned(base64.b64decode(png), signature(ai, model))).decode()


def json_lines(text):
    rows = []
    for line in text.splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            continue
    return [row for row in rows if isinstance(row, dict)]


def claude_answer(out):
    return next((r.get("result", "") for r in json_lines(out) if r.get("type") == "result"), "")


def codex_answer(out):
    items = [r.get("item", {}) for r in json_lines(out) if r.get("type") == "item.completed"]
    return "\n".join(i.get("text", "") for i in items if i.get("type") == "agent_message")


def copilot_answer(out):
    return "\n".join(r["data"].get("content", "") for r in json_lines(out) if r.get("type") == "assistant.message")


def grok_answer(out):
    return "".join(r.get("data", "") for r in json_lines(out) if r.get("type") == "text")


def gemini_answer(out):
    rows = json_lines(out)
    return "".join(r.get("content", "") for r in rows if r.get("type") == "message" and r.get("role") == "assistant")


def claude_command(model):
    return lambda p: ["claude", "-p", p, "--model", model, "--setting-sources", "", "--strict-mcp-config",
                      "--mcp-config", json.dumps(MCP), "--tools", "", "--allowedTools", f"mcp__{NAME}",
                      "--output-format", "stream-json", "--verbose"]


# 名前 → (コマンド, 返事の取り出し方, 作業フォルダーに置く設定)。利用者の設定は書き換えない
AIS = {
    "claude": (claude_command("claude-sonnet-5-6"), claude_answer, {}),
    "claude-opus": (claude_command("claude-opus-5-6"), claude_answer, {}),
    "claude-fable": (claude_command("claude-fable-5-2"), claude_answer, {}),
    "claude-haiku": (claude_command("claude-haiku-5-5"), claude_answer, {}),
    "copilot": (lambda p: ["copilot", "-p", p, "--model", "auto", "--no-custom-instructions", "--disable-builtin-mcps",
                           "--additional-mcp-config", json.dumps(MCP), "--allow-tool", NAME,
                           "--available-tools", NAME, "--output-format", "json"], copilot_answer, {}),
    "codex": (lambda p: ["codex", "exec", "--json", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
                         "-s", "read-only", "-m", CODEX_MODEL, "-c", f'mcp_servers.{NAME}.command="node"',
                         "-c", f"mcp_servers.{NAME}.args={json.dumps([str(SERVER)])}", p], codex_answer, {}),
    "gemini": (lambda p: ["gemini", "-p", p, "-m", os.environ.get("GEMINI_TEST_MODEL", "flash"), "--skip-trust",
                          "--allowed-mcp-server-names", NAME, "--allowed-tools", f"mcp_{NAME}_*",
                          "-o", "stream-json"], gemini_answer, {".gemini/settings.json": json.dumps(MCP)}),
    "grok": (lambda p: ["grok", "-p", p, "--no-auto-update", "--no-memory", "--no-subagents", "--disable-web-search",
                        "--tools", "search_tool,use_tool", "--permission-mode", "dontAsk", "--allow", "MCPTool",
                        "--output-format", "streaming-json"],
             grok_answer, {".claude.json": json.dumps(MCP)}),
}


def environment(ai, work):
    """grok は ~/.claude の skill や MCP まで読むので、空のホームを見せる。ログインは本来の場所を使う。"""
    if ai != "grok":
        return None
    home = os.environ.get("GROK_HOME", str(pathlib.Path.home() / ".grok"))
    return {**os.environ, "HOME": work, "GROK_HOME": home}


def ask(ai, prompt):
    command, answer_of, files = AIS[ai]
    started = time.monotonic()
    # 空のフォルダーで動かし、このリポジトリの CLAUDE.md や skill を読ませない
    with tempfile.TemporaryDirectory(prefix="fence-mcp-ai-") as work:
        for name, text in files.items():
            path = pathlib.Path(work, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        try:
            done = subprocess.run(command(prompt), cwd=work, env=environment(ai, work), stdin=subprocess.DEVNULL, capture_output=True,
                                  text=True, timeout=TIMEOUT_SEC)
            out, err, code = done.stdout, done.stderr, done.returncode
        except subprocess.TimeoutExpired as e:
            out, err, code = (e.stdout or b"").decode(errors="replace"), f"{TIMEOUT_SEC} 秒で打ち切り", -1
        except FileNotFoundError:
            out, err, code = "", f"{ai} の CLI がありません", -1
    return {"answer": answer_of(out), "log": out, "stderr": err, "code": code,
            "seconds": round(time.monotonic() - started)}


def call_tool(tool, arguments):
    """手元版の fence-mcp の道具を 1 回呼ぶ。"""
    with subprocess.Popen(["node", str(SERVER)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True) as server:
        def send(message):
            server.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
            server.stdin.flush()
        try:
            send({"id": 1, "method": "initialize", "params": {
                "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "ai-test", "version": "0"}}})
            server.stdout.readline()
            send({"method": "notifications/initialized"})
            send({"id": 2, "method": "tools/call", "params": {"name": tool, "arguments": arguments}})
            for line in server.stdout:
                reply = json.loads(line)
                if reply.get("id") == 2:
                    if "error" in reply:
                        raise RuntimeError(reply["error"])
                    return reply["result"]
        finally:
            server.kill()
    raise RuntimeError("fence-mcp から返事がありません")


def check_drawn(number, fence, figure):
    """(値の誤り, つなぎ方の誤り, 見やすさの減点)。"""
    if number in FENCES:
        return *check_figure(number, fence, figure), figure_flaws(number, fence, figure)
    parts, netlist = parts_of(fence), figure.get("netlist", [])
    spec, wiring = (ACTIVE[number](parts, netlist) if number in ACTIVE else
                    (check_spec(number, fence), check_wiring(number, parts, netlist)))
    return spec, wiring, drawing_flaws(fence, parts)


def score(number, run):
    fence = extract_fence(run["answer"], FENCES.get(number, "circuit"))
    if run["code"] != 0:
        return {"verdict": "動かず", "problems": [run["stderr"][-400:] or "CLI が失敗"], "fence": fence, "points": {"total": None}}
    if fence is None:
        return {"verdict": "不合格", "problems": ["返事にフェンスが無い"], "fence": None,
                "points": points(False, [], [], 0, 0)}
    checked = call_tool("fence_check", {"markdown": fence, "layout": True}).get("structuredContent", {})
    figures = checked.get("figures", [])
    errors = [e for f in figures for e in f.get("errors", [])]
    warnings = [str(w) for f in figures for w in f.get("erc", []) if "[想定どおり" not in str(w)]
    warnings += [f"図の崩れ {FLAWS.get(w['kind'], w['kind'])}: {w['a']} と {w['b']}"
                 for w in checked.get("layout", {}).get("findings", [])]
    readable = bool(checked.get("ok")) and not errors
    spec, wiring, flaws = check_drawn(number, fence, figures[0]) if figures else ([], [], [])
    warnings += flaws
    marks = points(readable, spec, wiring, len(warnings), run["seconds"], run["yen"],
                   level=2 if number in ACTIVE else 1)
    passed = readable and not spec and not wiring
    verdict = "不合格" if not passed else "読めた (条件は人が見る)" if spec is None else "合格"
    return {"verdict": verdict, "problems": errors + (spec or []) + (wiring or []), "warnings": warnings, "fence": fence,
            "versions": checked.get("versions"), "points": marks}


def page(rows):
    cells = []
    for r in rows:
        notes = "".join(f"<li>{html.escape(n)}</li>" for n in r["problems"] + r.get("warnings", []))
        image = f'<img src="data:image/png;base64,{r["png"]}" alt="">' if r["png"] else "<p>図なし</p>"
        cells.append(f'<section><h2>{r["number"]}. {html.escape(r["title"])} — {r["ai"]}</h2>'
                     f'<p><b>{r["verdict"]}</b> {r["points"]["total"]} 点 ({r["seconds"]} 秒)</p>{image}<ul>{notes}</ul>'
                     f'<details><summary>フェンス</summary><pre>{html.escape(r["fence"] or "")}</pre></details></section>')
    return ('<!doctype html><html lang="ja"><meta charset="utf-8"><title>tommie-fence MCP ベンチマーク</title><style>'
            "body{font-family:sans-serif;display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:1em}"
            "section{border:1px solid #bbb;padding:1em}img{max-width:100%}pre{overflow:auto}</style>" + "".join(cells))


def redraw(results=HERE / "results"):
    """たまった結果の図を描き直す。AI は呼ばない。"""
    for path in sorted(results.glob("*/summary.json")):
        rows = []
        for row in json.loads(path.read_text()):
            stem = path.parent / f"{row['number']}-{row['ai']}"
            model = model_of(row["ai"], stem.with_suffix(".log").read_text())
            png = draw(row["fence"], row["ai"], model) if row["fence"] else None
            if png:
                stem.with_suffix(".png").write_bytes(base64.b64decode(png))
            # 点数を付け始める前の記録には points が無い
            rows = [*rows, {"points": {"total": None}, **row, "png": png}]
        (path.parent / "index.html").write_text(page(rows))
        print(path.parent)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--ai", default="claude,copilot", help="|".join(AIS))
    parser.add_argument("--prompts", default="1,2,3")
    parser.add_argument("--redraw", action="store_true", help="AI を呼ばず、たまった結果の図だけ描き直す")
    args = parser.parse_args()
    prompts = load_prompts(PROMPTS.read_text(), FENCES)
    ais, numbers = args.ai.split(","), [int(n) for n in args.prompts.split(",")]
    if set(ais) - set(AIS) or set(numbers) - set(prompts):
        parser.error(f"AI は {', '.join(AIS)}、題は {', '.join(map(str, prompts))} から選びます")
    if not SERVER.exists():
        parser.error(f"手元版の MCP がありません (先に npm run build --workspace=fence-mcp): {SERVER}")
    if args.redraw:
        return redraw()
    out = HERE / "results" / datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    out.mkdir(parents=True)
    rows = []
    for number in numbers:
        for ai in ais:
            title, prompt = prompts[number]
            run = ask(ai, prompt)
            run = {**run, "yen": cost_of(ai, run["log"])}
            row = {"number": number, "title": title, "ai": ai, "seconds": run["seconds"], "yen": run["yen"], **score(number, run)}
            row = {**row, "png": draw(row["fence"], ai, model_of(ai, run["log"])) if row["fence"] else None}
            rows = [*rows, row]
            stem = out / f"{number}-{ai}"
            stem.with_suffix(".log").write_text(run["log"] + "\n--- stderr ---\n" + run["stderr"])
            stem.with_suffix(".md").write_text(run["answer"])
            if row["png"]:
                stem.with_suffix(".png").write_bytes(base64.b64decode(row["png"]))
            print(f"{number} {ai}: {row['verdict']} {row['points']['total']} 点 {row['seconds']} 秒 {row['problems'] or ''}", flush=True)
            # 途中で止めても、終わった分は集計に残す
            (out / "index.html").write_text(page(rows))
            summary = [{k: v for k, v in r.items() if k != "png"} for r in rows]
            (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1))
    print(out / "index.html")
    return int(any(r["verdict"] in ("不合格", "動かず") for r in rows))


if __name__ == "__main__":
    sys.exit(main())
