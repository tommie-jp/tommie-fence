"""図の PNG の下に、描いた AI とモデルの名前と MCP サーバーの版を 1 行足す。図そのものには触らない。"""
import io

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
SIZE, SMALLEST, MARGIN, COLOR = 26, 14, 10, "#1f3a7a"
BAND = SIZE + 2 * MARGIN  # 足す帯の高さ


def captioned(png, text):
    """PNG (bytes) の下に text の帯を足した PNG。図の幅に収まるまで字を小さくする。"""
    figure = Image.open(io.BytesIO(png)).convert("RGB")
    size = SIZE
    while size > SMALLEST and ImageFont.truetype(FONT, size).getlength(text) > figure.width - 2 * MARGIN:
        size -= 1
    font = ImageFont.truetype(FONT, size)
    width = max(figure.width, int(font.getlength(text)) + 2 * MARGIN)
    sheet = Image.new("RGB", (width, figure.height + BAND), "white")
    sheet.paste(figure, (0, 0))
    ImageDraw.Draw(sheet).text((MARGIN, figure.height), text, fill=COLOR, font=font)
    out = io.BytesIO()
    sheet.save(out, "PNG")
    return out.getvalue()
