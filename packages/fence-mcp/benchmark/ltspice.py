"""LTspice を 1 回回して、結果の表と記録を読む。"""
import pathlib
import re
import subprocess
import tempfile

import numpy

import amp


def vectors(path):
    """.raw の名前 → 数の並び。交流は複素数、時間波形は横軸だけ倍精度で残りは単精度。"""
    data = path.read_bytes()
    mark = "Binary:\n".encode("utf-16-le")
    at = data.index(mark) + len(mark)
    head = data[:at].decode("utf-16-le")
    names = re.findall(r"^\t\d+\t(\S+)\t", head, re.M)
    count = int(re.search(r"No\. Points:\s*(\d+)", head)[1])
    if "complex" in head:
        rows = numpy.frombuffer(data[at:], dtype=complex).reshape(count, len(names))
        return dict(zip(names, rows.T))
    row = numpy.dtype([("x", "<f8"), ("rest", "<f4", (len(names) - 1,))])
    table = numpy.frombuffer(data[at:], dtype=row, count=count)
    return {names[0]: table["x"], **dict(zip(names[1:], table["rest"].T))}


def run(text):
    """(.raw の中身, 記録の字)。"""
    with tempfile.TemporaryDirectory(prefix="fence-mcp-spice-") as work:
        path = pathlib.Path(work, "task.cir")
        path.write_text(text)
        shown = subprocess.run(["wslpath", "-w", path], capture_output=True, text=True, check=True).stdout.strip() if amp.shutil.which("wslpath") else str(path)
        subprocess.run([amp.simulator(), "-b", shown], capture_output=True, timeout=60)
        log = path.with_suffix(".log").read_bytes()
        return vectors(path.with_suffix(".raw")), log.decode("utf-16" if b"\0" in log[:4] else "utf-8", "replace")
