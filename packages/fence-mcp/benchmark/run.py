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
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time

from PIL import Image

from active import ACTIVE, check_kicad_blinker
from amp import check_amp
from devices import TOOL_ARGUMENTS
from drawing import drawing_flaws
from figures import CHECKS, FENCES, check_figure, figure_flaws
from hard import big_nets, check_big, check_board_blinker, check_fixed, check_pair
from radio import check_crystal_set, check_speaker_radio, with_notes
from caption import captioned
from screens import SCREENS, check_screen, screen_flaws
from scoring import check_spec, extract_fence, load_prompts, parts_of, points
from simulation import ANALYSES, REPORTS, given_fence, grade, marks, tool_gap
from tracing import bread_tracing, circuit_tracing, perf_tracing
from wiring import check_wiring

HERE = pathlib.Path(__file__).resolve().parent
SERVER = pathlib.Path(os.environ.get("FENCE_MCP_SERVER", HERE.parent / "dist/server.cjs"))
PROMPTS = HERE / "README.ja.md"
NAME = "tommie-fence"
SIM = os.environ.get("FENCE_MCP_SIM")  # off なら、AI に fence_simulate を渡さない
MCP = {"mcpServers": {NAME: {"command": "node", "args": [str(SERVER)], **({"env": {"FENCE_MCP_SIM": SIM}} if SIM else {})}}}
TIMEOUT_SEC = 600
LONG_SEC = {8: 1200, 23: 1800}  # 部品の多い題は、打ち切るまでを長くする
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


# 公開版のアクセスキー (48 桁の 16 進)。記録に残さない
KEY = re.compile(r"(?<![0-9a-f])[0-9a-f]{48}(?![0-9a-f])")


def masked(text):
    """記録・返事・集計に入る字から、公開版のアクセスキーを伏せる。

    AI の CLI が、利用者の登録済みのコネクタ (キー付きの URL) を使うと、断られたときのエラー文に URL が全文で出る。
    記録は人に見せたり貼ったりするので、書く前にここを通す。
    """
    return KEY.sub("<キー>", text)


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


def signature(ai, model, versions):
    """図の下に入れる名前と MCP サーバーの版。例: Codex CLI / gpt-6-luna / fence-mcp 0.16.1"""
    server = (versions or {}).get("fence-mcp")
    return " / ".join(filter(None, (PRODUCTS[ai], model, server and f"fence-mcp {server}")))


def yen_text(yen):
    return "額は不明" if yen is None else f"{yen:.1f} 円"


def draw(fence, ai, model, versions):
    """下に AI とモデルの名前と MCP サーバーの版を入れた図の PNG (base64)。描けなければ None。"""
    pngs = [base64.b64decode(c["data"]) for one in split_fences(fence)
            for c in call_tool("fence_render", {"markdown": one})["content"] if c["type"] == "image"]
    return base64.b64encode(captioned(stacked(pngs), signature(ai, model, versions))).decode() if pngs else None


def split_fences(text):
    return re.findall(r"^```\w+.*?^```", text, re.M | re.S)


def stacked(pngs):
    """2 枚以上の図を縦に並べる。1 枚ならそのまま。"""
    if len(pngs) == 1:
        return pngs[0]
    images = [Image.open(io.BytesIO(png)).convert("RGB") for png in pngs]
    sheet = Image.new("RGB", (max(i.width for i in images), sum(i.height for i in images)), "white")
    for at, image in enumerate(images):
        sheet.paste(image, (0, sum(i.height for i in images[:at])))
    out = io.BytesIO()
    sheet.save(out, "PNG")
    return out.getvalue()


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
    # ChatGPT につないだコネクタ (apps) も切る。公開版の MCP をつないだ人の手元では、測りたい版でなくそちらを使うことがある
    "codex": (lambda p: ["codex", "exec", "--json", "--disable", "apps", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
                         "-s", "read-only", "-m", CODEX_MODEL, "-c", f'mcp_servers.{NAME}.command="node"',
                         "-c", f"mcp_servers.{NAME}.args={json.dumps([str(SERVER)])}",
                         *(["-c", f'mcp_servers.{NAME}.env.FENCE_MCP_SIM="{SIM}"'] if SIM else []), p], codex_answer, {}),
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


PICTURE = "zu.png"


def can_see(ai):
    """画像を添える形を決めてある AI か。"""
    return ai in ("copilot", "codex") or ai.startswith("claude")


def with_picture(ai, command):
    """画像を 1 枚添えて頼む形にする。添え方は CLI ごとに違う。"""
    if ai == "copilot":
        return [*command, "--attachment", PICTURE]
    if ai == "codex":
        return [*command[:2], "-i", PICTURE, *command[2:]]
    if ai.startswith("claude"):
        at = command.index("--tools")
        shown = [*command[:at], "--tools", "Read", "--allowedTools", f"mcp__{NAME}", f"Read(./{PICTURE})", *command[at + 4:]]
        return [*shown[:2], f"{shown[2]}\n\n画像: {PICTURE} (Read で開く)", *shown[3:]]
    raise ValueError(f"{ai} に画像を添える形は、まだ決めていません")


def ask(ai, prompt, limit=TIMEOUT_SEC, image=None):
    """`image` は、添えて見せる PNG。"""
    command, answer_of, files = AIS[ai]
    words = command(prompt) if image is None else with_picture(ai, command(prompt))
    started = time.monotonic()
    # 空のフォルダーで動かし、このリポジトリの CLAUDE.md や skill を読ませない
    with tempfile.TemporaryDirectory(prefix="fence-mcp-ai-") as work:
        for name, text in files.items():
            path = pathlib.Path(work, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        if image is not None:
            pathlib.Path(work, PICTURE).write_bytes(image)
        try:
            done = subprocess.run(words, cwd=work, env=environment(ai, work), stdin=subprocess.DEVNULL, capture_output=True,
                                  text=True, timeout=limit)
            out, err, code = done.stdout, done.stderr, done.returncode
        except subprocess.TimeoutExpired as e:
            out, err, code = (e.stdout or b"").decode(errors="replace"), f"{limit} 秒で打ち切り", -1
        except FileNotFoundError:
            out, err, code = "", f"{ai} の CLI がありません", -1
    return {"answer": masked(answer_of(out)), "log": masked(out), "stderr": masked(err), "code": code,
            "seconds": round(time.monotonic() - started)}


def call_tool(tool, arguments):
    """手元版の fence-mcp の道具を 1 回呼ぶ。"""
    with subprocess.Popen(["node", str(SERVER)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True, env={**os.environ, "FENCE_MCP_SIM": "auto"}) as server:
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


# 番号 → (部品, ネットリスト) から (値の誤り, つなぎ方の誤り) を返す決まり
CIRCUITS = {**ACTIVE, 6: check_crystal_set, 7: check_amp, 8: check_speaker_radio, 21: check_fixed,
            46: check_kicad_blinker, 23: lambda parts, netlist: check_big(parts, netlist, big_nets(PROMPTS.read_text()))}


def board_tracing(number, fence, figure):
    kind = FENCES[number]
    return bread_tracing(fence, figure) if kind == "bread" else perf_tracing(fence) if kind == "perf" else []


def read_figure(fence):
    """フェンスの 1 枚目の図を道具で読んだ結果。"""
    return call_tool("fence_check", {"markdown": fence})["structuredContent"]["figures"][0]


def check_drawn(number, fence, figures):
    """(値の誤り, つなぎ方の誤り, 見やすさの減点)。"""
    if number in SCREENS:
        return *check_screen(number, fence, figures[0], read_figure), screen_flaws(fence, figures[0])
    if number == 22:
        fences = split_fences(fence)
        compared = call_tool("fence_compare", {"markdown": fence, "figures": [1, 2], "base": 1}).get("structuredContent", {})
        return *check_pair(fences, figures, compared), [
            *drawing_flaws(fences[0], parts_of(fences[0]), named_supply=True), *circuit_tracing(fences[0], parts_of(fences[0]), figures[0]),
            *figure_flaws(number, fences[-1], figures[-1]), *bread_tracing(fences[-1], figures[-1])]
    if number in (15, 16):
        return *check_board_blinker(fence, figures[0], number), figure_flaws(number, fence, figures[0]) + board_tracing(number, fence, figures[0])
    if number in CHECKS:
        return *check_figure(number, fence, figures[0]), figure_flaws(number, fence, figures[0]) + board_tracing(number, fence, figures[0])
    parts, netlist = parts_of(fence), figures[0].get("netlist", [])
    if number in (6, 8):
        parts = with_notes(parts, fence)
    spec, wiring = (CIRCUITS[number](parts, netlist) if number in CIRCUITS else
                    (check_spec(number, fence), check_wiring(number, parts, netlist)))
    return spec, wiring, drawing_flaws(fence, parts) + circuit_tracing(fence, parts, figures[0])


def score_simulated(number, run, fence):
    """題 31・33・35・36・38・47〜50。回路図を回し直して点を付ける。"""
    circuit, graph = (extract_fence(run["answer"], kind) for kind in ("circuit", "graph"))
    given = "```circuit\n" + given_fence(PROMPTS.read_text(), number) + "\n```"
    if circuit is None:
        return {"verdict": "不合格", "problems": ["返事に回路図のフェンスが無い"], "fence": fence, "points": marks(False, [], 0, [], 0, False)}
    checked, original, drawn = (call_tool("fence_check", {"markdown": one, "layout": one == circuit}).get("structuredContent", {}) if one else {}
                                for one in (circuit, given, graph))
    figure, versions = checked["figures"][0], checked.get("versions")
    if not checked.get("ok"):
        return {"verdict": "不合格", "problems": figure.get("errors", []), "fence": fence, "versions": versions, "points": marks(False, [], 0, [], 0, False)}
    parts = parts_of(circuit)
    flaws = [f"図の崩れ {FLAWS.get(w['kind'], w['kind'])}: {w['a']} と {w['b']}" for w in checked.get("layout", {}).get("findings", [])]
    flaws += drawing_flaws(circuit, parts) + circuit_tracing(circuit, parts, figure)
    readable, spec, (power, short), wrong, found = grade(number, run["answer"], circuit, given,
                                                         (original["figures"][0].get("netlist", []), figure.get("netlist", [])))
    problems = [*spec, *short, *wrong]
    notes = flaws + ([] if drawn.get("ok") else ["結果のグラフが無いか、読めない"])
    if not readable:
        return {"verdict": "不合格", "problems": problems, "warnings": notes, "fence": fence, "versions": versions, "points": marks(False, [], 0, [], 0, False)}
    simulated = call_tool("fence_simulate", {"markdown": circuit, "analysis": ANALYSES[number], **TOOL_ARGUMENTS.get(number, {})}).get("structuredContent", {})
    gap = tool_gap(number, found, simulated)
    if gap:
        return {"verdict": "道具の疑い", "problems": [gap], "warnings": notes, "fence": fence, "versions": versions, "points": {"total": None}}
    return {"verdict": "不合格" if problems else "合格", "problems": problems, "warnings": notes, "fence": fence, "versions": versions,
            "found": found, "points": marks(True, spec, power, wrong, len(flaws), bool(drawn.get("ok")))}


def why_stopped(run):
    """CLI が動かなかった理由。Codex は枠切れを標準出力の JSON に書き、標準エラーには関係の無い警告だけを出す。"""
    said = [r["message"] for r in json_lines(run.get("log", "")) if r.get("type") == "error" and isinstance(r.get("message"), str)]
    return said[-1] if said else run["stderr"][-400:] or "CLI が失敗"


def score(number, run):
    fence = extract_fence(run["answer"], FENCES.get(number, "circuit"))
    if run["code"] != 0:
        return {"verdict": "動かず", "problems": [why_stopped(run)], "fence": fence, "points": {"total": None}}
    if fence is None:
        return {"verdict": "不合格", "problems": ["返事にフェンスが無い"], "fence": None,
                "points": points(False, [], [], 0)}
    if number in REPORTS:
        return score_simulated(number, run, fence)
    checked = call_tool("fence_check", {"markdown": fence, "layout": True}).get("structuredContent", {})
    figures = checked.get("figures", [])
    errors = [e for f in figures for e in f.get("errors", [])]
    warnings = [str(w) for f in figures for w in f.get("erc", []) if "[想定どおり" not in str(w)]
    warnings += [f"図の崩れ {FLAWS.get(w['kind'], w['kind'])}: {w['a']} と {w['b']}"
                 for w in checked.get("layout", {}).get("findings", [])]
    # 動かない所のある図では、道具は崩れを件数でしか言わない。減点は同じだけする
    if not checked.get("layout", {}).get("findings"):
        warnings += ["図の崩れ (場所は、動かない所を直してから)"] * checked.get("layout", {}).get("total", 0)
    readable = bool(checked.get("ok")) and not errors
    spec, wiring, flaws = check_drawn(number, fence, figures) if figures else ([], [], [])
    warnings += flaws
    marks = points(readable, spec, wiring, len(warnings), number)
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
                     f'<p><b>{r["verdict"]}</b> {r["points"]["total"]} / 80 点 ({r["seconds"]} 秒・{yen_text(r["yen"])})</p>{image}<ul>{notes}</ul>'
                     f'<details><summary>フェンス</summary><pre>{html.escape(r["fence"] or "")}</pre></details></section>')
    return ('<!doctype html><html lang="ja"><meta charset="utf-8"><title>tommie-fence MCP ベンチマーク</title><style>'
            "body{font-family:sans-serif;display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:1em}"
            "section{border:1px solid #bbb;padding:1em}img{max-width:100%}pre{overflow:auto}</style>" + "".join(cells))


def with_server(row, server):
    """返事にフェンスが無い回にも、使った MCP の版を残す。残さないと、0 点の回が版ごとの集計から抜ける。"""
    if row.get("versions") or row["verdict"] == "動かず":
        return row
    package = json.loads((server.parent.parent / "package.json").read_text())
    return {**row, "versions": {"fence-mcp": package["version"]}}


def new_folder(results):
    """始めた時刻の名前の、新しいフォルダー。同じ秒に 2 つ始まっても、名前を取り合わない。"""
    while True:
        out = results / datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        try:
            out.mkdir(parents=True)
            return out
        except FileExistsError:
            time.sleep(1)


def redraw(results=HERE / "results"):
    """たまった結果の図を描き直す。AI は呼ばない。"""
    for path in sorted(results.glob("*/summary.json")):
        rows = []
        for row in json.loads(path.read_text()):
            stem = path.parent / f"{row['number']}-{row['ai']}"
            model = model_of(row["ai"], stem.with_suffix(".log").read_text())
            png = draw(row["fence"], row["ai"], model, row.get("versions")) if row["fence"] else None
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
    out = new_folder(HERE / "results" / "nosim" if SIM == "off" else HERE / "results")
    rows = []
    for number in numbers:
        for ai in ais:
            title, prompt = prompts[number]
            run = ask(ai, prompt, LONG_SEC.get(number, TIMEOUT_SEC))
            run = {**run, "yen": cost_of(ai, run["log"])}
            row = {"number": number, "title": title, "ai": ai, "seconds": run["seconds"], "yen": run["yen"], **score(number, run)}
            row = with_server(row, SERVER)
            row = {**row, "png": draw(row["fence"], ai, model_of(ai, run["log"]), row.get("versions")) if row["fence"] else None}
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
