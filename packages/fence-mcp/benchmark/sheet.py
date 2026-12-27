#!/usr/bin/env python3
"""題ごと・AI ごとの最新の結果を、reports/日時/ に Markdown と 1 枚の画像でまとめる。AI は呼ばない。

日時は、入っている結果のうち一番新しいテストのもの。同じ結果で作り直すと同じフォルダーを書き直す。
回路図でない組は、日時の後ろに組の名前が付く (付く前に作ったフォルダーは、日時だけの名前のまま残す)。
"""
import argparse
import datetime
import json
import re
import shutil

from PIL import Image, ImageDraw, ImageFont

import votes
from caption import FONT
from graph import draw_graphs
from rank import GROUPS, SETS, countable, load, mean
from run import AIS, HERE, PLANS, PRODUCTS, TIMEOUT_SEC, YEN_PER_USD, yen_text

NAMES = {"claude": "Claude Code (Sonnet)", "claude-opus": "Claude Code (Opus)",
         "claude-fable": "Claude Code (Fable)", "claude-haiku": "Claude Code (Haiku)",
         "copilot": "GitHub Copilot CLI", "codex": "Codex CLI (OpenAI)", "gemini": "Gemini CLI", "grok": "Grok CLI"}
# 名前の似た別の製品と取り違えやすい物にだけ付ける、画像用の短い注
ASIDES = {"codex": "※ChatGPT とは別"}
NOTE_TO_READERS = ("点数は、同じ題を何度か流したときは最新の回。「—」はまだ流していない題。1 回ずつの結果なので、"
                   "AI の優劣を決める物ではない。採点の決まりとコメントは、参加している Claude Code が書いた。\n\n"
                   "Codex CLI は OpenAI のコーディング用の AI で、ChatGPT のアカウントで使う。ChatGPT のチャットの画面とは別の物で、"
                   "ChatGPT のチャットはまだ試していない。")
GRAPH_NOTE = ("緑の矢印の向きほど良い。赤い外縁の大きい点は 1 位、中くらいの点は 2 位 (図の点の順。同じ点なら、安い・速いほうが上)。点の中の色と形は有料・無料。"
              "全部の題で図ができた AI だけを載せた。点は図の出来 (80 点満点) だけ。")
COST_NOTE = (f"費用は、図 1 枚に使ったトークンの API 料金 (1 ドル {YEN_PER_USD} 円で換算)。"
             "月額のプランで実際に払う額ではない。無料の AI は 0 円とする。")
ADVICE_NOTE = "全部の題で図ができた AI の、平均点の順。点は図の出来 (80 点満点) だけで、時間と費用は入れていない。1 回ずつの結果なので、数点の差は入れ替わりうる。"
OTHER_NOTE = ("題 11 はブレッドボード、12 はユニバーサル基板、13 は銅張り基板、14 は VNA の画面。"
              "回路図の題 (1〜5) の点とは、見る物が違うので比べられない。")
HARD_NOTE = ("題 6・8 はラジオ、7 は RF アンプ (LTspice で計算)、15・16 は 555 の基板、21 は誤りのある図の直し、"
             "22 は回路図とブレッドボードをそろえる、23 は 46 部品の 6 石スーパー。引く点の重みは題ごとに違う (README の「点数の付け方」)。")
NEW_NOTE = ("題 41 はオシロスコープ、42 はスペクトラムアナライザ、43 はロジックアナライザの画面、44 は戻りのある曲線、45 は曲線群、"
            "46 は KiCad の記号の 555。")
BOARD_NOTE = ("題 11・15 はブレッドボード、12・16 はユニバーサル基板、22 は回路図とブレッドボードをそろえる題。15・16 は 555 の点滅。"
              "回路図だけの題 (1〜5) の点とは、見る物が違うので比べられない。")
PAGES = {name: numbers for name, numbers in GROUPS.items() if name not in ("simulate", "all")}  # ページにできる組
LABELS = {"figures": " (ほかの図)", "hard": " (難しい題)", "new": " (新しい図)", "boards": " (基板図)"}  # 一覧に書く組の名前
REPORTS = HERE / "reports"
WIDTH, HEIGHT, BAND, GAP = 900, 700, 140, 24
TITLE = 90  # 一番上の、MCP サーバーの版の行の高さ
PODIUM, PODIUM_LINE = 4, 48  # 載せる順位の数と、その行の高さ
HEAD_COLUMNS = 2  # 上の欄 (有料と無料の順位) を横に並べる幅
ALONE_COLUMNS = 3  # AI が 1 つだけのとき、題を横に並べる数
NOTE, NOTE_LINE = 250, 46  # 図の下のコメント欄の高さと行の高さ
BIG, SMALL = (ImageFont.truetype(FONT, size) for size in (48, 34))


def latest(version=None, only=None, numbers=SETS["circuit"]):
    """(題, AI) → 点に数える回のうち最新のもの。version があれば、その fence-mcp で流した回だけを、only があればその AI だけを見る。"""
    rows = [r for r in load() if only is None or r["ai"] in only]
    rows = [r for r in rows if r["number"] in numbers]
    return {(r["number"], r["ai"]): r for r in countable(same_version(rows, version) if version else rows)}


def same_version(rows, version):
    """fence-mcp がその版だった回。動かなかった回など、版の記録が無い回は残す。"""
    return [r for r in rows if r["versions"].get("fence-mcp", version) == version]


def ranking(found):
    """(AI, 平均点) を高い順に。全部の題を流して動いた AI だけ (一部だけの平均は比べられない)。"""
    numbers = {n for n, _ in found}
    whole = [ai for ai in AIS if all((n, ai) in found and found[n, ai]["worked"] for n in numbers)]
    return sorted(((ai, mean([found[n, ai]["total"] for n in numbers])) for ai in whole), key=lambda pair: -pair[1])


def spent(found, ai):
    """図 1 枚を出すのにかかった費用の平均。"""
    costs = [r["yen"] for (_, other), r in found.items() if other == ai]
    return yen_text(None if None in costs else mean(costs))


def advice(found, plan):
    """料金の種類 (有料・無料) ごとの、おすすめの AI の行。順位は平均点だけで決める。"""
    ranked = [(ai, points) for ai, points in ranking(found) if PLANS[ai] == plan]
    # 同じ点は同じ順位
    lines = [f"{1 + sum(other > points for _, other in ranked)} 位: {NAMES[ai]} — 平均 {points:.1f} 点"
             + (f" (図 1 枚 {spent(found, ai)})" if plan == "有料" else "") for ai, points in ranked[:PODIUM]]
    return lines or ["まだ無い"]


def tested_only(found, plan):
    """その料金の種類で 1 つの製品しか試していなければ、そう書く。例: (Claude Code のみテスト)"""
    products = {PRODUCTS[ai] for _, ai in found if PLANS[ai] == plan}
    return f" ({products.pop()} のみテスト)" if len(products) == 1 else ""


def price(row, ai):
    return f"{PLANS[ai]} {yen_text(row['yen'])}" if PLANS[ai] == "有料" else PLANS[ai]


def wrap(text, font, width):
    """幅に収まるように折り返す。行の頭に句読点を置かず、数字や英語の途中で切らない。"""
    lines = [""]
    for word in re.findall(r"[!-~Ωµ]+(?: [!-~Ωµ]+)*[、。)」]?|.[、。)」]?", text):
        if lines[-1] and font.getlength(lines[-1] + word) > width:
            lines = [*lines, word.lstrip()]
        else:
            lines = [*lines[:-1], lines[-1] + word]
    return lines


def comment_of(row, comments):
    """その回の図に書いたコメント。無ければ採点で見つかった所を並べる。"""
    written = comments.get(f"{row['stem'].parent.name}/{row['stem'].name}")
    if written:
        return written
    if row["timed_out"]:
        return f"{TIMEOUT_SEC // 60} 分で終わらず、打ち切った。"
    if not row["worked"]:
        return "CLI から返事が無く、図ができなかった (サーバーの混雑など)。"
    found = [*row["result"]["problems"], *row["result"].get("warnings", [])]
    return ("、".join(found[:3]) or "減点になる所は見つからなかった") + "。"


def failure(row):
    return "時間切れ" if row["timed_out"] else "動かず"


def outside(found):
    """全部の題を流したが時間切れがあり、順位とグラフに入れない AI の説明。"""
    numbers = {n for n, _ in found}
    lines = []
    for ai in AIS:
        mine = {n: found[n, ai] for n in sorted(numbers) if (n, ai) in found}
        late = [str(n) for n, r in mine.items() if r["timed_out"]]
        if late and set(mine) == numbers:
            lines.append(f"{NAMES[ai]} は題 {'・'.join(late)} が時間切れ ({TIMEOUT_SEC // 60} 分) で 0 点。"
                         f"平均 {mean([r['total'] for r in mine.values()]):.1f} 点")
    return lines


def tested_at(row):
    """結果のフォルダー名 (20261224-045109) から、テストした日時。"""
    return datetime.datetime.strptime(row["stem"].parent.name, "%Y%m%d-%H%M%S").strftime("%Y-%m-%d %H:%M")


def stamp_of(found):
    """一番新しいテストの日時。例: 2026-12-24_0544。回路図でない組には、同時に流した組と混ざらないように組の名前を付ける。"""
    newest = max(tested_at(row) for row in found.values())
    numbers = {n for n, _ in found}
    name = next((name for name, among in PAGES.items() if numbers <= set(among)), "circuit")
    return newest.replace(" ", "_").replace(":", "") + ("" if name == "circuit" else f"-{name}")


def index():
    """これまでの結果の一覧。新しい順。"""
    names = sorted((p.name for p in REPORTS.glob("20*") if p.is_dir()), reverse=True)
    rows = [f"- {n[:10]} {n[11:13]}:{n[13:15]}{LABELS.get(n[16:], '')} — [結果]({n}/sheet-{n}.md)・[画像]({n}/sheet-{n}.png)" for n in names]
    return "# tommie-fence MCP ベンチマークの結果の一覧\n\n`sheet.py` が作る。新しい順。\n\n" + "\n".join(rows) + "\n\nMCP の版どうしの比較は [README](../README.ja.md) にある。\n"


def tested_days(found):
    days = sorted({tested_at(row)[:10] for row in found.values()})
    return days[0] if len(days) == 1 else f"{days[0]}〜{days[-1]}"


def versions_of(found):
    """テストしたときの版。複数あれば全部。"""
    texts = {"・".join(f"{k} {v}" for k, v in row["versions"].items()) for row in found.values() if row["versions"]}
    return " / ".join(sorted(texts)) or "不明"


def seen(row, given):
    """点の横に書く、人の目の評価。まだなら空。"""
    vote = given.get(votes.key_of(row["stem"]))
    return f"・人の目: {votes.words(vote)}" if vote else ""


def gap_lines(found, given):
    """機械の点と人の目が食い違う図の節。評価がまだ無ければ何も書かない。"""
    if not any(votes.key_of(row["stem"]) in given for row in found.values()):
        return []
    lines = [f"- 題 {n} {NAMES[ai]}: 機械は {total} 点、人の目は「{votes.words(vote)}」" for n, ai, total, vote in votes.gaps(found, given)]
    return ["## 点と人の目が食い違う図", "\n".join(lines) or "食い違う図は無い。"]


def server_of(found):
    """画像に書く、テストした MCP サーバーの版。複数あれば全部。"""
    versions = {row["versions"]["fence-mcp"] for row in found.values() if row["versions"].get("fence-mcp")}
    return f"tommie-fence MCP サーバー (fence-mcp) の版: {' / '.join(sorted(versions)) or '不明'}"


def details(row, ai, given):
    """枠の 2 行目。料金・モデル・MCP サーバーの版・テストした日。人の目の評価があれば最後に添える。動かなかった回には版の記録が無い。"""
    server = row["versions"].get("fence-mcp")
    return "  ".join(filter(None, (price(row, ai), row["model"] or "モデル不明", server and f"MCP {server}",
                                   tested_at(row)[:10], ASIDES.get(ai)))) + seen(row, given)


def fitted(font, text, width):
    """幅に収まる大きさにした字。大きくはしない。"""
    return font.font_variant(size=min(font.size, int(font.size * width / font.getlength(text))))


def summary(found, given):
    """AI × 題の点数の表。人が評価した図は、点の横に添える。"""
    numbers = sorted({n for n, _ in found})
    rows = ["| AI | 料金 | モデル | " + " | ".join(f"題 {n}" for n in numbers) + " |", "| --- |" + " --- |" * (len(numbers) + 2)]
    for ai in (a for a in AIS if any(a == other for _, other in found)):
        mine = {n: found[n, ai] for n in numbers if (n, ai) in found}
        models = "・".join(sorted({r["model"] for r in mine.values() if r["model"]})) or "不明"
        cells = [f"{mine[n]['total']}" + (f" ({given[votes.key_of(mine[n]['stem'])]['mark']})" if votes.key_of(mine[n]["stem"]) in given else "")
                 if n in mine else "—" for n in numbers]
        rows.append(f"| {NAMES[ai]} | {PLANS[ai]} | {models} | " + " | ".join(cells) + " |")
    return "\n".join(rows)


def markdown(found, comments, graphs, given):
    """画像と同じ中身の Markdown。図は画像で置き、フェンスの本文は畳んでおく。"""
    first = min(n for n, _ in found)
    blocks = ["# tommie-fence MCP ベンチマークの結果", f"テストした日: {tested_days(found)} (各題 1 回ずつ)", f"版: {versions_of(found)}", "\n".join((
        f"- [問題と点数の付け方](../../README.ja.md)",
        "- テストのスクリプト: [run.py](../../run.py) (実行)・[rank.py](../../rank.py) (集計)・[sheet.py](../../sheet.py) (このページと画像を作る)",
        f"- [全部を並べた画像](sheet-{stamp_of(found)}.png)",
        "- [これまでの結果の一覧](../README.md)",
        "- このページは `sheet.py` が作る。手で直さない")),
        "## おすすめの AI",
        *(block for plan in ("有料", "無料") for block in (f"### {plan}の AI{tested_only(found, plan)}", "\n".join(f"- {line}" for line in advice(found, plan)))),
        ADVICE_NOTE, *(f"{line}。順位とグラフの点には入れていない。" for line in outside(found)), COST_NOTE,
        "## グラフ", GRAPH_NOTE, *(f"![{title}]({name})" for name, title in graphs),
        "## 点数", NOTE_TO_READERS, *([BOARD_NOTE] if {n for n, _ in found} == set(PAGES["boards"]) else [OTHER_NOTE] if first in SETS["figures"] else [HARD_NOTE] if first in SETS["hard"] else [NEW_NOTE] if first in SETS["new"] else []), summary(found, given), *gap_lines(found, given)]
    for number in sorted({n for n, _ in found}):
        blocks.append(f"## 題 {number}")
        for ai in (a for a in AIS if (number, a) in found):
            row = found[number, ai]
            mark = f"{row['total']} 点・{row['seconds']} 秒" if row["worked"] else f"0 点 ({failure(row)})"
            blocks += [f"### 題 {number}: {NAMES[ai]} — {mark}{seen(row, given)}", f"{price(row, ai)}・`{row['model'] or 'モデル不明'}`・{tested_at(row)}",
                       comment_of(row, comments)]
            if row["stem"].with_suffix(".png").exists():
                blocks.append(f"![題 {number} の {NAMES[ai]} の図]({row['stem'].name}.png)")
            if row["worked"] and row["result"]["fence"]:
                blocks += ["<details><summary>フェンスの本文</summary>", row["result"]["fence"], "</details>"]
    return "\n\n".join(blocks) + "\n"


def columns_of(ais, numbers):
    """横に並べる枠の数。ふつうは AI ごとに 1 列。1 つだけなら、右が空かないように題を横に並べる。"""
    return max(HEAD_COLUMNS, min(ALONE_COLUMNS, numbers) if ais == 1 else ais)


def spot_of(ai, number, ais, numbers):
    """枠の (列, 段)。ai と number は、並びの中の何番目か。"""
    if ais > 1:
        return ai, number
    row, column = divmod(number, columns_of(ais, numbers))
    return column, row


def draw_head(draw, found, width, note):
    """一番上の、版・おすすめの AI・注。どれも幅に収める。"""
    title = f"{server_of(found)}  テストした日: {tested_days(found)}"
    draw.text((GAP, 10), title, fill="#c00000", font=fitted(BIG, title, width - 2 * GAP))
    half = width // 2
    for left, plan in ((GAP, "有料"), (GAP + half, "無料")):
        heading = f"おすすめの AI ({plan}){tested_only(found, plan)}"
        draw.text((left, TITLE + 10), heading, fill="#1f3a7a", font=fitted(BIG, heading, half - 2 * GAP))
        for i, line in enumerate(advice(found, plan)):
            draw.text((left, TITLE + 76 + i * PODIUM_LINE), line, fill="#222222", font=fitted(SMALL, line, half - 2 * GAP))
    for i, line in enumerate(note):
        draw.text((GAP, TITLE + 86 + PODIUM * PODIUM_LINE + i * NOTE_LINE), line, fill="#444444", font=SMALL)


def draw_frame(sheet, draw, x, y, title, row, about, comment):
    """図 1 枚の枠。題と点・図・コメント。"""
    stem = row["stem"]
    draw.rectangle((x, y, x + WIDTH, y + BAND - 10), fill="#ffecec")
    draw.text((x + GAP, y + 6), title, fill="#c00000", font=fitted(BIG, title, WIDTH - 2 * GAP))
    draw.text((x + GAP, y + 74), about, fill="#444444", font=fitted(SMALL, about, WIDTH - 2 * GAP))
    if stem.with_suffix(".png").exists():
        image = Image.open(stem.with_suffix(".png")).convert("RGB")
        image.thumbnail((WIDTH - 2 * GAP, HEIGHT - GAP))
        sheet.paste(image, (x + GAP, y + BAND))
    draw.rectangle((x, y + BAND + HEIGHT, x + WIDTH, y + BAND + HEIGHT + NOTE), fill="#f4f7ff")
    for i, line in enumerate(wrap(comment, SMALL, WIDTH - 2 * GAP)):
        draw.text((x + GAP, y + BAND + HEIGHT + 14 + i * NOTE_LINE), line, fill="#1f3a7a", font=SMALL)
    draw.rectangle((x, y, x + WIDTH, y + HEIGHT + BAND + NOTE), outline="#999999", width=2)


def draw_sheet(found, comments, given):
    """全部の図を並べた 1 枚の画像。"""
    numbers = sorted({n for n, _ in found})
    ais = [ai for ai in AIS if any(a == ai for _, a in found)]
    spots = {(n, ai): spot_of(ais.index(ai), numbers.index(n), len(ais), len(numbers)) for n, ai in found}
    width = WIDTH * columns_of(len(ais), len(numbers))
    note = wrap(ADVICE_NOTE + COST_NOTE, SMALL, width - 3 * GAP)
    head = TITLE + 86 + PODIUM * PODIUM_LINE + len(note) * NOTE_LINE + GAP
    frame = HEIGHT + BAND + NOTE
    sheet = Image.new("RGB", (width, head + frame * (1 + max(down for _, down in spots.values()))), "white")
    draw = ImageDraw.Draw(sheet)
    draw_head(draw, found, width, note)
    for (number, ai), row in found.items():
        across, down = spots[number, ai]
        mark = f"{row['total']}点  {row['seconds']}秒" if row["worked"] else f"0点 ({failure(row)})"
        draw_frame(sheet, draw, across * WIDTH, head + down * frame, f"題{number}  {NAMES[ai]}  {mark}", row,
                   details(row, ai, given), comment_of(row, comments))
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", metavar="版", help="この版の fence-mcp で流した回だけで作る (例: 0.13.0)")
    parser.add_argument("--ai", help="この AI だけを載せる (カンマ区切り。例: claude,copilot,codex)")
    parser.add_argument("--set", choices=PAGES, default="circuit", help="題の組。回路図 (既定)・ほかの図・難しい題・基板図 (ほかの 2 つの組から)・新しい図")
    args = parser.parse_args()
    comments, given = json.loads((HERE / "comments.json").read_text()), votes.read()
    found = latest(args.version, args.ai and args.ai.split(","), PAGES[args.set])
    folder = REPORTS / stamp_of(found)
    folder.mkdir(parents=True, exist_ok=True)
    out = folder / f"sheet-{folder.name}.png"
    draw_sheet(found, comments, given).save(out)
    for row in found.values():
        figure = row["stem"].with_suffix(".png")
        if figure.exists():
            shutil.copyfile(figure, folder / figure.name)
    out.with_suffix(".md").write_text(
        markdown(found, comments, draw_graphs(folder, found, [ai for ai, _ in ranking(found)], NAMES, PLANS, server_of(found), outside(found)), given))
    (REPORTS / "README.md").write_text(index())
    print(out, out.with_suffix(".md"), sep="\n")


if __name__ == "__main__":
    main()
