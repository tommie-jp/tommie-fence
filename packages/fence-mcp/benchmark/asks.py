"""ふつうの頼み方の題。同じ回路を、手順を書かずに 3 とおりの言い方で頼む (1 題 100 点)。

採点は、手順まで書いた題 (1〜5・11) と同じ決まりを使う。条件も同じなので、点の差は言い方だけの差になる。
"""
from hundred import Case, fence_in_log
from run import score
from scoring import extract_fence

WAYS = {"short": "短い一言", "plain": "道具の名前を言わない", "en": "英語"}
# 番号 → 言い方ごとの頼み。条件 (電圧・電流・値・名前) は、元の題から落とさない
ASKS = {
    1: ("tommie-fence で、5V で赤い LED を 1 個つける回路図を描いて。電流は 10mA くらい",
        "5V で赤い LED を 1 個つける回路図を描いて。電流は 10mA くらい",
        "Draw a schematic with tommie-fence: one red LED on a 5V supply, about 10mA."),
    2: ("tommie-fence で、スイッチを入れると赤い LED が 2 個いっしょにつく回路図を描いて。電源は 5V、LED は並列で 1 個 10mA くらい",
        "スイッチを入れると赤い LED が 2 個いっしょにつく回路図を描いて。電源は 5V、LED は並列で 1 個 10mA くらい",
        "Draw a schematic with tommie-fence: one switch turns on two red LEDs in parallel, 5V supply, about 10mA each."),
    3: ("tommie-fence で、カットオフ 1kHz の RC ローパスの回路図を描いて。コンデンサーは 0.1µF、端子は IN と OUT",
        "カットオフ 1kHz の RC ローパスの回路図を描いて。コンデンサーは 0.1µF、端子は IN と OUT",
        "Draw a schematic with tommie-fence: a 1kHz RC low-pass filter using a 0.1uF capacitor, terminals named IN and OUT."),
    4: ("tommie-fence で、マイコンの 3.3V の信号で LED をつけたり消したりする回路図を描いて。トランジスターは 2SC1815、LED は 5V で赤 1 個、10mA くらい",
        "マイコンの 3.3V の信号で LED をつけたり消したりする回路図を描いて。トランジスターは 2SC1815、LED は 5V で赤 1 個、10mA くらい",
        "Draw a schematic with tommie-fence: a 3.3V logic signal switches one red LED on a 5V supply through a 2SC1815, about 10mA."),
    5: ("tommie-fence で、555 の L チカの回路図を描いて。5V で、1 秒に 1 回くらい。赤い LED 1 個、10mA くらい",
        "555 の L チカの回路図を描いて。5V で、1 秒に 1 回くらい。赤い LED 1 個、10mA くらい",
        "Draw a schematic with tommie-fence: a 555 blinks one red LED about once a second, 5V supply, about 10mA."),
    11: ("tommie-fence で、LED をつける回路をブレッドボードに組む図を描いて。電源は外から 5V、赤い LED 1 個、10mA くらい",
         "LED をつける回路をブレッドボードに組む図を描いて。電源は外から 5V、赤い LED 1 個、10mA くらい",
         "Draw a breadboard wiring diagram with tommie-fence: one red LED, external 5V supply, about 10mA."),
}
KINDS = {11: "bread"}
OLD_FULL = 80
UNSEEN = 10  # 図は描いたのに、返事にフェンスを貼らなかったときに引く点


def grade(number):
    """返事を、元の題の決まりで採点して 100 点に直す。"""
    def marks(run):
        kind = KINDS.get(number, "circuit")
        pasted = extract_fence(run["answer"], kind)
        fence = pasted or fence_in_log(run["log"], kind)
        if fence is None:
            return {"total": 0, "problems": ["返事にも道具の呼び出しにもフェンスが無い"], "fence": None}
        result = score(number, {**run, "answer": fence})
        full = {name: value * 100 / OLD_FULL for name, value in result["points"].items() if name != "total"}
        lost = 0 if pasted else UNSEEN
        problems = [*result["problems"], *result.get("warnings", []), *([] if pasted else ["返事にフェンスを貼っていない (道具には渡した)"])]
        return {"total": max(0, round(sum(full.values()) - lost, 1)), "parts": full, "problems": problems, "fence": fence}
    return marks


CASES = [Case(f"ask-{number}-{way}", f"題 {number} を{WAYS[way]}で", (text,), grade(number))
         for number, texts in ASKS.items() for way, text in zip(WAYS, texts)]
