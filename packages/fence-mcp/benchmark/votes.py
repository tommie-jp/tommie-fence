"""人の目の評価 (votes.json) の読み書きと、機械の点との突き合わせ。"""
import json
import os
import pathlib

FILE = pathlib.Path(__file__).resolve().parent / "votes.json"
MARKS = ("良い", "惜しい", "だめ")
REASONS = ("線が追いにくい", "字が重なる", "間延び", "字が小さい")
HIGH, LOW = 70, 55  # 80 点満点のうち、機械が「良い」「だめ」と見ている境


def key_of(stem):
    """図の名前。comments.json と同じ `日時/題-AI`。"""
    return f"{stem.parent.name}/{stem.name}"


def read(path=FILE):
    return json.loads(path.read_text()) if path.exists() else {}


def write(votes, path=FILE):
    """書きかけで止まっても壊れないように、別名で書いてから入れ替える。"""
    draft = path.with_suffix(".tmp")
    draft.write_text(json.dumps(dict(sorted(votes.items())), ensure_ascii=False, indent=1) + "\n")
    os.replace(draft, path)


def checked(mark, reasons):
    """画面から来た評価を確かめた形。決まった言葉のほかは ValueError。"""
    if mark not in MARKS or not isinstance(reasons, list) or any(r not in REASONS for r in reasons):
        raise ValueError("評価の言葉が違います")
    return {"mark": mark, "reasons": [r for r in REASONS if r in reasons] if mark != "良い" else []}


def words(vote):
    return vote["mark"] + (f" ({'・'.join(vote['reasons'])})" if vote["reasons"] else "")


def gaps(found, votes):
    """機械の点と人の目が食い違う図の (題, AI, 点, 評価)。採点に足りない決まりを探す手がかり。"""
    rows = [(number, ai, row["total"], votes[key_of(row["stem"])]) for (number, ai), row in sorted(found.items())
            if row["worked"] and row["total"] is not None and key_of(row["stem"]) in votes]
    return [row for row in rows if (row[2] >= HIGH and row[3]["mark"] == "だめ") or (row[2] <= LOW and row[3]["mark"] == "良い")]
