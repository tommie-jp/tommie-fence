// SVG を PNG に焼く。使い方: [FONTCONFIG_FILE=…] node bake.mjs もとの.svg 出力.png 横幅 [--hand フォント名] [--move "字 右へ 下へ [字の大きさ];…"] [--least 字の大きさ] [--trim]
// --hand は、字を手書きの字体に替え、1 つずつ少し傾けてずらす。--move は、線に重なって読めない字をずらす。--least は、これより小さい字をこの大きさにする。--trim は、まわりの余白を切る (KiCad の図は用紙ごと出るため)。
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import sharp from 'sharp';

const [from, to, width, ...rest] = process.argv.slice(2);
const option = (name) => { const at = rest.indexOf(name); return at < 0 ? null : rest[at + 1]; };
const [font, move, least] = [option('--hand'), option('--move') ?? '', Number(option('--least') ?? 0)];
let seed = [...basename(from)].reduce((sum, one) => (sum * 31 + one.codePointAt(0)) % 2147483647, 7);
const jitter = (size) => { seed = (seed * 48271) % 2147483647; return ((seed / 2147483647) * 2 - 1) * size; };

const byHand = (svg) => svg.replace(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*?)>/g, (_, x, y, attributes) => {
  const plain = attributes.replace(/font-family="[^"]*"/, `font-family="${font}"`).replace(/font-size="([\d.]+)"/, (_all, size) => `font-size="${(size * (1.15 + jitter(0.05))).toFixed(2)}"`);
  const turned = plain.match(/ transform="([^"]*)"/)?.[1]; // 縦書きのピン名は、もう回してある。傾きを重ねる
  return `<text x="${(Number(x) + jitter(1)).toFixed(2)}" y="${(Number(y) + jitter(1)).toFixed(2)}" transform="${turned ? `${turned} ` : ''}rotate(${jitter(5).toFixed(1)} ${x} ${y})"${plain.replace(/ transform="[^"]*"/, '')}>`;
});
const moved = (svg) => move.split(';').filter(Boolean).map((one) => one.match(/^(.*?) (-?\d+) (-?\d+)(?: (\d+))?$/).slice(1)).reduce((all, [word, right, down, size]) => all.replace(
  new RegExp(`<text x="([\\d.-]+)" y="([\\d.-]+)"([^>]*>${word}<)`, 'g'),
  (_, x, y, tail) => `<text x="${Number(x) + Number(right)}" y="${Number(y) + Number(down)}"${size ? tail.replace(/font-size="[^"]*"/, `font-size="${size}"`) : tail}`,
), svg);
const legible = (svg) => svg.replace(/font-size="([\d.]+)"/g, (_, size) => `font-size="${Math.max(Number(size), least)}"`);
const drawn = legible(moved(readFileSync(from, 'utf8').replace(/<text[^>]*>[^<]*circuit-fence[^<]*<\/text>/, '').replaceAll('currentColor', '#1a1a1a')));
const baked = sharp(Buffer.from(font === null ? drawn : byHand(drawn)), { density: 288, limitInputPixels: 1e9 }).flatten({ background: '#ffffff' });
const cut = rest.includes('--trim') ? sharp(await sharp(await baked.png().toBuffer()).trim({ threshold: 20 }).extend({ top: 60, bottom: 60, left: 60, right: 60, background: '#f5f4ef' }).png().toBuffer()) : baked;
await cut.resize({ width: Number(width) }).png().toFile(to);
