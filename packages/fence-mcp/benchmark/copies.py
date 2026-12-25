"""画像の回路図を写す題。図だけを見せて、circuit フェンスに書き起こさせる (1 題 100 点)。

見かけは 4 とおり。道具が焼いた図 (copy-*)・KiCad の描いた図 (kicad-*)・紙面を傾けて撮った写真 (photo-*)・手描き (hand-*)。
写真と手描きは、本物ではなく合成 (pictures/worn.py)。後ろの 3 つは同じ 4 回路なので、見かけの違いだけをくらべられる。
ic.kicad-* などは、IC の入った部品 20 個あまりの 3 回路。IC はどの記号で写しても同じ点にする (chips.py)。
"""
import collections
import io
import pathlib
import re

from chips import leveled
from hundred import Case, new_flaws, readable, tidy
from same import Drawing, same_nets, same_parts
from scoring import extract_fence

HERE = pathlib.Path(__file__).parent
FIGURES = dict(re.findall(r"^## (\w+)\n+(```.*?^```)", (HERE / "cases" / "copies.md").read_text(), re.M | re.S))
PLAIN = ("divider", "driver", "amplifier")
LOOKS = {"kicad": ("KiCad の図", "png"), "photo": ("紙面の写真 (合成)", "jpg"), "hand": ("手描き (合成)", "jpg")}
WORN = ("blinker", "regulator", "relay", "output")
CHIPS = ("siren", "sound", "amp")
FULL = {"読める": 10, "つながり": 45, "部品と値": 35, "見やすさ": 10}
PROMPT = "添えた画像の回路図を、tommie-fence の circuit フェンスに書き起こして。部品の名前・値・つなぎ方は画像のとおりに。フェンスを全文で返して"


def marks_of(want, got, flaws):
    nets = same_nets(want, got)
    parts, wrong = same_parts(want, got)
    points = {"読める": FULL["読める"], "つながり": FULL["つながり"] * nets, "部品と値": FULL["部品と値"] * parts, "見やすさ": tidy(flaws, FULL["見やすさ"])}
    return {"total": round(sum(points.values()), 1), "parts": points,
            "problems": [*([] if nets == 1 else [f"つながりが {nets:.0%} しか合わない"]), *wrong, *flaws]}


def beyond_picture(flaws, old):
    """画像に無かった崩れ。線の交差と十字の結び目は、画像にある数までは写しただけなので、線の区切り方が違っても引かない。"""
    def shape(flaw):
        return next((word for word in ("線の十字", "junction4") if word in flaw), None)
    left = collections.Counter(filter(None, map(shape, old)))
    fresh = []
    for flaw in flaws:
        if left[shape(flaw)] > 0:
            left[shape(flaw)] -= 1
        else:
            fresh.append(flaw)
    return new_flaws(fresh, [flaw for flaw in old if shape(flaw) is None])


def grade(name):
    def marks(run):
        fence = extract_fence(run["answer"])
        if fence is None:
            return {"total": 0, "problems": ["返事にフェンスが無い"], "fence": None}
        ok, netlist, flaws, errors = readable(fence)
        if not ok:
            return {"total": 0, "problems": errors, "fence": fence}
        _, answer, old_flaws, _ = readable(FIGURES[name])
        return {**marks_of(leveled(Drawing(FIGURES[name], answer)), leveled(Drawing(fence, netlist)), beyond_picture(flaws, old_flaws)), "fence": fence}
    return marks


def picture(path):
    """見せる画像の PNG。AI の CLI に渡す名前は .png なので、写真の JPEG も PNG に直す。"""
    if path.suffix == ".png":
        return path.read_bytes()
    from PIL import Image
    out = io.BytesIO()
    Image.open(path).save(out, "PNG")
    return out.getvalue()


CASES = [Case(f"copy-{name}", f"{name} の画像を写す", (PROMPT,), grade(name), image=FIGURES[name]) for name in PLAIN]
CASES += [Case(f"{'ic.' if name in CHIPS else ''}{look}-{name}", f"{name} を写す: {title}", (PROMPT,), grade(name), image=HERE / "pictures" / f"{name}-{look}.{suffix}")
          for look, (title, suffix) in LOOKS.items() for name in WORN + CHIPS]
