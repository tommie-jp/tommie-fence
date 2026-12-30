/**
 * 図の画像と URL をクリップボードへ書く。fence-mcp の画面と playground が使う。
 * ホストが作った枠の中や古いブラウザーでは、クリップボードを使わせてもらえないことがある。
 * **投げずに、できたかを返す** (できなければ、呼ぶ側が人に別の手を言う)。
 */

const PNG_PREFIX = 'data:image/png;base64,';

/** 縦横の分からない SVG を焼くときの幅 (px)。 */
const FALLBACK_SIDE = 1200;

/** SVG を焼く倍率。元の大きさだと粗い。 */
const SVG_SCALE = 2;

/** canvas の広さの上限 (px)。iOS の Safari は約 1,677 万 px を越えると描けない。 */
const MAX_PIXELS = 16_000_000;

/** SVG の字を、`copyImage` に渡せるアドレスにする。 */
export const svgAddress = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** 画像 1 枚を PNG にする。PNG で届いた物はそのまま使い、ほか (SVG・WebP など) は焼き直す。 */
async function pngOf(source: string): Promise<Blob> {
  if (source.startsWith(PNG_PREFIX)) {
    const bytes = Uint8Array.from(atob(source.slice(PNG_PREFIX.length)), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: 'image/png' });
  }
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  const width = image.naturalWidth || FALLBACK_SIDE;
  const height = image.naturalHeight || FALLBACK_SIDE;
  const wanted = source.startsWith('data:image/svg+xml') ? SVG_SCALE : 1;
  const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (width * height)));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('canvas');
  // 図は白い紙で読むように描いてある。
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob === null ? reject(new Error('toBlob')) : resolve(blob)), 'image/png');
  });
}

export async function copyImage(source: string): Promise<boolean> {
  try {
    // 押した直後に書き始めないと断るブラウザー (Safari) があるので、焼き上がりを待たずに渡す。
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(source) })]);
    return true;
  } catch {
    return false;
  }
}

/** クリップボードの口が無い・断られたときの、昔からの写し方。 */
function copyBySelection(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyBySelection(text);
  }
}
