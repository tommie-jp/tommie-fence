/**
 * 図の画像と URL をクリップボードへ書く。画面は宿主が作った枠の中で動くので、クリップボードを使わせてもらえないことがある。
 * **投げずに、できたかを返す** (できなければ、呼ぶ側が人に別の手を言う)。
 */

const PNG_PREFIX = 'data:image/png;base64,';

/** 縦横の分からない SVG を焼くときの幅 (px)。 */
const FALLBACK_SIDE = 1200;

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
  // SVG は元の大きさだと粗いので、2 倍で焼く。
  const scale = source.startsWith('data:image/svg+xml') ? 2 : 1;
  canvas.width = (image.naturalWidth || FALLBACK_SIDE) * scale;
  canvas.height = (image.naturalHeight || FALLBACK_SIDE) * scale;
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
