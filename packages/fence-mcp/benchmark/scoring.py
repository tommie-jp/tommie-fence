"""プロンプトの取り出しと採点 (AI も MCP も呼ばない部分)。"""
import math
import re

# 採点するフェンスの綴り → 返事に現れてよい綴り
SPELLINGS = {"bread": "bread|breadboard", "perf": "perf|perfboard"}
AUTO_STEPS = """4. fence_render で図にして、目で確かめる
5. 最後の返事には、完成したフェンスを ```%s のコードブロックで 1 つだけ出力する。SVG は出力しない"""


def load_prompts(markdown, fences=None):
    """番号 → (題, プロンプト)。SVG の全文を出す手順は、枠を使うので差し替える。fences は回路図でない題の、番号 → フェンスの綴り。"""
    found = re.findall(r"^## (\d+)\. (.+?)\n+```text\n(.*?)\n```", markdown, re.M | re.S)
    return {int(n): (title, _for_auto(body, (fences or {}).get(int(n), "circuit"))) for n, title, body in found}


def _for_auto(body, kind):
    head, mark, _ = body.partition("4. fence_render")
    if not mark:
        raise ValueError("手順 4 (fence_render) が見つかりません")
    return head + AUTO_STEPS % kind


def extract_fence(answer, kind="circuit"):
    """返事の最後の、その種類のフェンスを、``` の行ごと返す。無ければ None。"""
    found = re.findall(rf"^```(?:{SPELLINGS.get(kind, kind)})\b.*?^```", answer, re.M | re.S)
    return found[-1] if found else None


ALIASES = {"r": "resistor", "c": "capacitor", "ec": "ecap", "d": "diode", "gnd": "ground", "bat": "battery",
           "v": "vsource", "dc": "vsource", "sw": "switch", "btn": "button"}


def parts_of(fence):
    """(ID, 種類, 残り) の並び。種類の略記は元の名前にそろえる。"""
    body = re.search(r"^parts:\s*\n(.*?)(?=^\S|\Z)", fence, re.M | re.S)
    rows = re.findall(r"^\s+([\w-]+):\s*[\"']?([a-z][\w-]*)\s+([^\n]*)", body[1], re.M) if body else []
    return [(i, ALIASES.get(kind, kind), rest.split(" #")[0].strip(" \"'")) for i, kind, rest in rows]


def ohms(rest):
    """部品の行の残りから抵抗値 (Ω)。読めなければ None。"""
    for word in rest.split():
        m = re.fullmatch(r"(\d+(?:\.\d+)?)([kKM]?)(\d*)(?:Ω|ohm)?", word)
        if m and "," not in word:
            number = float(f"{m[1]}.{m[3]}" if m[3] else m[1])
            return number * {"": 1, "k": 1e3, "K": 1e3, "M": 1e6}[m[2]]
    return None


SUPPLIES = ("vcc", "vdd", "battery", "power", "vsource", "dc")


def has_five_volts(parts):
    """電源の部品に 5V と書いてあるか (番地の 5,1 などは数えない)。"""
    rests = [rest for _, kind, rest in parts if kind.startswith(SUPPLIES)]
    return any(re.fullmatch(r"\+?5(?:\.0+)?V?", word) for rest in rests for word in rest.split())


# 番号 → (LED の数, 抵抗の数, 抵抗の下限, 抵抗の上限, ほかに要る種類)
RULES = {
    1: (1, 1, 270, 330, ()),
    2: (2, 2, 270, 330, ("switch",)),
    3: (0, 1, 1500, 1800, ("capacitor",)),
}


def check_spec(number, fence):
    """お題の条件に合わない所の並び。決まりの無い題は None。"""
    if number not in RULES:
        return None
    leds, count, low, high, needed = RULES[number]
    parts = parts_of(fence)
    kinds = [kind for _, kind, _ in parts]
    resistors = [(i, ohms(rest)) for i, kind, rest in parts if kind == "resistor"]
    checks = [
        (kinds.count("led") == leds, f"LED が {kinds.count('led')} 個 (正しくは {leds} 個)"),
        (len(resistors) == count, f"抵抗が {len(resistors)} 本 (正しくは {count} 本)"),
        (number not in (1, 2) or has_five_volts(parts), "電源に 5V と書いていない"),
        *((v is not None and low <= v <= high, f"{i} の値が {v} Ω ({low}〜{high} Ω のはず)") for i, v in resistors),
        *((any(want in kind for kind in kinds), f"{want} が無い") for want in needed),
    ]
    return [message for passed, message in checks if not passed]


FAST_SEC, SLOW_SEC, TIME_POINTS = 20, 300, 10
CHEAP_YEN, DEAR_YEN, COST_POINTS = 1.5, 150, 10


def falling(value, best, worst, full):
    """best 以下は満点、worst 以上は 0 点。間は同じ倍率で増えるごとに同じだけ引く。"""
    ratio = math.log(max(value, best) / best) / math.log(worst / best)
    return round(full * max(0, 1 - ratio))


def time_points(seconds, level=1):
    """20 秒以内は満点、300 秒以上は 0 点 (level 2 の題は 2 倍の時間)。"""
    return falling(seconds / level, FAST_SEC, SLOW_SEC, TIME_POINTS)


def cost_points(yen, level=1):
    """図 1 枚 1.5 円以下は満点、150 円以上は 0 点 (level 2 の題は 2 倍の額)。額が分からない (None) なら 0 点。"""
    return 0 if yen is None else falling(yen / level, CHEAP_YEN, DEAR_YEN, COST_POINTS)


def points(readable, spec, wiring, flaws, seconds, yen=0, level=1):
    """100 点満点。図になる 10・部品と値 25・つなぎ方 25・見やすさ 20・時間 10・費用 10。決まりの無い題は None。"""
    if not readable:
        return {"図": 0, "部品と値": 0, "つなぎ方": 0, "見やすさ": 0, "時間": 0, "費用": 0, "total": 0}
    if spec is None or wiring is None:
        return {"total": None}
    parts = {"図": 10, "部品と値": max(0, 25 - 10 * len(spec)), "つなぎ方": 0 if wiring else 25,
             "見やすさ": max(0, 20 - 5 * flaws), "時間": time_points(seconds, level), "費用": cost_points(yen, level)}
    return {**parts, "total": sum(parts.values())}
