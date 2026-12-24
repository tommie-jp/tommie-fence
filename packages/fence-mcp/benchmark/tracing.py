"""線の追いやすさ。人が「線が追いにくい」と言った図に多く、手引き (fence_guide の drawing) にも反する描き方を、フェンスの字から数える。"""
import re

BACK_CELLS = 2  # 回路図で、この長さ以上を行って戻る線は折り返しと数える (マス)
LONG_WAY, LONG_HOLES = 1.5, 4  # ユニバーサル基板で、最短の 1.5 倍かつ 4 穴以上長い線を遠回りと数える
XY = re.compile(r"\d+(?:\.\d+)?,\d+(?:\.\d+)?")
HOLE = re.compile(r"[a-z]\d+")


def _rows(fence, block):
    body = re.search(rf"^{block}:\s*\n(.*?)(?=^\S|\Z)", fence, re.M | re.S)
    return [re.sub(r"(^|\s)#.*", "", row).strip() for row in body[1].splitlines()] if body else []


def _wires(fence):
    """[(点, つなぎ方, 点, …)]。線の色など、点の後ろの字は除く。"""
    chains = [re.split(r"\s+(--|\|-|-\|)\s+", row.removeprefix("- ").strip("\"'")) for row in _rows(fence, "wires") if row.startswith("-")]
    return [[word.split()[0] if i % 2 == 0 and word.split() else word for i, word in enumerate(chain)] for chain in chains if len(chain) > 2]


def _pin_places(figure):
    return {f"{part['part']}.{name}".upper(): tuple(map(float, pin["at"].split(","))) for part in figure.get("pins", []) for pin in part["pins"]
            for name in (pin["name"], pin.get("number")) if name and pin.get("at")}


def _corners(chain, pins):
    """線の通る番地の並び。読めない点があれば空。"""
    spots = [tuple(map(float, word.split(","))) if XY.fullmatch(word) else pins.get(word.upper()) for word in chain[::2]]
    if None in spots:
        return []
    path = spots[:1]
    for how, spot in zip(chain[1::2], spots[1:]):
        x, y = path[-1]
        path += {"-|": [(spot[0], y)], "|-": [(x, spot[1])]}.get(how, []) + [spot]
    return path


def _turns_back(path):
    """縦か横に行って、同じ向きに戻る線。両方が BACK_CELLS 以上のとき。"""
    for axis in (0, 1):
        steps = [b[axis] - a[axis] for a, b in zip(path, path[1:])]
        if sum(s for s in steps if s > 0) >= BACK_CELLS and -sum(s for s in steps if s < 0) >= BACK_CELLS:
            return True
    return False


def circuit_tracing(fence, parts, figure):
    pins = _pin_places(figure)
    paths = [path for path in (_corners(chain, pins) for chain in _wires(fence)) if path]
    at = {name: [tuple(map(float, spot.split(","))) for spot in XY.findall(rest)] for name, _, rest in parts}
    chips = [float(part["at"].split(",")[0]) for part in figure.get("pins", []) if part.get("at")]
    late = [name for name, kind, rest in parts if kind == "port" and at[name] and chips and at[name][0][0] > max(chips)
            and (name.upper() == "IN" or re.search(r"\bin\b", rest))]
    # 部品の端子に着く線は、部品の向こうの端まで続けて見る。2 つの部品が集まる節は、もともと道が分かれるので見ない
    shared = [end for pair in at.values() if len(pair) == 2 for end in pair]
    ends = {end: pair for pair in at.values() if len(pair) == 2 for end in pair if shared.count(end) == 1}
    grounds = {at[name][0] for name, kind, _ in parts if kind == "ground" and at[name]}

    def beyond(path, end):  # GND の線は、部品の下へ回るのが普通なので続けない
        return [] if grounds & set(path) else [e for e in ends.get(end, []) if e != end]

    back = [path for path in paths if any(map(_turns_back, (path, path + beyond(path, path[-1]), beyond(path, path[0]) + path)))]
    pierced = {here for path in paths for a, b in zip(path, path[1:]) for here, there in ((a, b), (b, a))
               if here in grounds and here[0] == there[0] and there[1] > here[1]}
    return ([f"入力 {'・'.join(late)} が右から入る"] if late else []) + ([f"行って戻る線が {len(back)} 本"] if back else []) + (
        ["線が GND の記号を突き抜ける"] if pierced else [])


def _strip(hole):
    """ブレッドボードで、中でつながっている 5 穴の組。"""
    return hole[0] < "f", int(hole[1:])


def bread_tracing(fence, figure):
    leads = {}
    for row in _rows(fence, "parts"):
        name, _, rest = row.partition(":")
        holes = re.findall(r"(?<![\w@+-])([a-j]\d+)(?:\((\w+)\))?", rest)
        if len(holes) == 2 and "dip" not in rest:
            leads |= {f"{name}.{label or i}": hole for i, (hole, label) in enumerate(holes, 1)}
    spare = [refs for refs in (net["refs"] for net in figure.get("netlist", []))
             if len(refs) == 2 and all(ref in leads for ref in refs) and _strip(leads[refs[0]]) != _strip(leads[refs[1]])]
    slanted = around = 0
    for chain in _wires(fence):
        for a, b in zip(chain[::2], chain[2::2]):
            a, b = leads.get(a, a), leads.get(b, b)
            if HOLE.fullmatch(a) and HOLE.fullmatch(b):
                slanted += a[0] != b[0] and a[1:] != b[1:] and (a[0] < "f") == (b[0] < "f")
            around += any(re.search(r"\.[+-]$", one) and HOLE.fullmatch(other) for one, other in ((a, b), (b, a)))
    return [message for bad, message in (
        (spare, f"同じ列に挿せば要らないジャンパーが {len(spare)} 本"),
        (slanted, f"斜めのジャンパーが {slanted} 本"),
        (around, "電源の線がレールを通らず、部品の列へ直に入る"),
    ) if bad]


def _shortest(spots):
    """点を全部つなぐ最短の長さ (縦横の距離、最小全域木)。"""
    left, total, near = list(spots[1:]), 0, {s: _apart(spots[0], s) for s in spots[1:]}
    while left:
        spot = min(left, key=near.get)
        total += near[spot]
        left.remove(spot)
        near = {s: min(near[s], _apart(spot, s)) for s in left}
    return total


def _apart(a, b):
    return abs(ord(a[0]) - ord(b[0])) + abs(int(a[1:]) - int(b[1:]))


def perf_tracing(fence):
    points = dict(re.findall(r"^\s+(\w+):\s*([a-z]\d+)\s*$", "\n".join(f"  {row}" for row in _rows(fence, "points")), re.M))
    links = [(a, b) for chain in _wires(fence) for a, b in zip(*[[points.get(w, w) for w in chain[i::2]] for i in (0, 2)])
             if HOLE.fullmatch(a) and HOLE.fullmatch(b)]
    outer = {b if "." in a else a for chain in _wires(fence) for a, b in zip(*[[points.get(w, w) for w in chain[i::2]] for i in (0, 2)]) if ("." in a) != ("." in b)}
    leads = {hole for row in _rows(fence, "parts") for hole in HOLE.findall(row.partition(":")[2])}
    count = {}
    for hole in (h for link in links for h in link):
        count[hole] = count.get(hole, 0) + 1
    long, seen = 0, set()
    for start in count:
        if start in seen:
            continue
        group, queue = {start}, [start]
        while queue:
            here = queue.pop()
            fresh = {b if a == here else a for a, b in links if here in (a, b)} - group
            group |= fresh
            queue += fresh
        seen |= group
        drawn = sum(_apart(a, b) for a, b in links if a in group)
        goals = sorted(h for h in group if count[h] == 1 or h in leads | outer)
        need = _shortest(goals) if len(goals) == 2 else drawn  # 3 か所以上をつなぐ線は、電源の幹線のように遠回りが普通
        long += drawn >= LONG_WAY * need and drawn - need >= LONG_HOLES
    return [f"遠回りしている線が {long} 組"] if long else []
