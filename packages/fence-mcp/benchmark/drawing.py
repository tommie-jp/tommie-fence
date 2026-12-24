"""描き方の手引き (fence_guide の drawing) のうち、フェンスの字から測れる分を見る。"""
import re

DEFAULT_PITCH_CM = 2.0
# 部品 1 つあたりの図の広さ (cm2)。最初の 16 枚を目で見て、間延びして見えた図が分かれる所に置いた
WIDE_CM2, SPARSE_CM2 = 10, 20


def _points(text):
    return [(float(x), float(y)) for x, y in re.findall(r"(?<![\d.,])(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)", text)]


def area_per_part(fence, parts):
    """番地の広がり (注記も含む) を部品の数で割った広さ (cm2)。1 列に並ぶ図は幅を 1 マスと見る。"""
    rows = [re.sub(r"(^|\s)#.*", "", row) for row in fence.splitlines() if not row.startswith("title")]
    points = [p for row in rows for p in _points(row)]
    if not points or not parts:
        return 0
    pitch = re.search(r"^\s*pitch:\s*([\d.]+)", "\n".join(rows), re.M)
    cm = float(pitch[1]) if pitch else DEFAULT_PITCH_CM
    width, height = (max(1, max(axis) - min(axis)) for axis in zip(*points))
    return width * height * cm * cm / len(parts)


def drawing_flaws(fence, parts, named_supply=False):
    """手引きから外れた所の並び。named_supply は、電源に部品の名前が要る題 (2 枚で名前をそろえる題 22)。"""
    area = area_per_part(fence, parts)
    sources = [name for name, kind, rest in parts if kind.startswith(("battery", "vsource")) and "3.3" not in rest]
    return [message for bad, message in (
        (sources and not named_supply, f"電源が記号 (+5V) でなく、線で引き回す部品 ({'・'.join(sources)})"),
        (area >= WIDE_CM2, f"間が空きすぎ (部品 1 つに {area:.0f} cm2)"),
        (area >= SPARSE_CM2, "間が空きすぎて、部品と字が小さい"),
        (re.search(r"^\s*grid:\s*(on|true)\b", fence, re.M), "作業用の升目が残っている"),
    ) if bad]
