import { CORE_VERSIONS } from './cores.ts';
import { packageOf } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { VERSION } from './version.ts';

/**
 * 図の右下の刻印 (`circuit-fence 0.96.0`) の後ろに、このサーバーの版と、呼び出した AI のアプリの名前を足す。
 *
 * 各フェンスのコアは MCP を知らないので、描き上がった SVG の刻印の字を差し替える。
 * 刻印の無い図 (`style: stamp: off`) には何も足さない。
 */

/** 刻印の字の幅の見積り (字の大きさに対する 1 字の比)。欧文の字の平均より広めに取り、端で切らない。 */
const CHAR_WIDTH = 0.54;

/** 折り返した行の送り (字の大きさに対する比)。各フェンスの刻印の行と同じ。 */
const LINE = 1.4;

const SEPARATOR = ' · ';

const ROOT = /^\s*<svg\b[^>]*>/;
const VIEW_BOX = /\sviewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/;

const rounded = (value: number): number => Math.round(value * 1000) / 1000;

const numberIn = (tag: string, name: string): number => Number(new RegExp(`\\s${name}="([-\\d.]+)"`).exec(tag)?.[1] ?? NaN);

/** 図を下へ `extra` だけ伸ばす。見た目の縮尺は変えず、地を塗った図は伸ばした所まで塗る。 */
function heightened(svg: string, extra: number): string {
  const root = ROOT.exec(svg)?.[0];
  const box = VIEW_BOX.exec(root ?? '');
  if (root === undefined || box === null) return svg;
  const [x, y, width, height] = box.slice(1);
  const tall = rounded(Number(height) + extra);
  const grown = root
    .replace(VIEW_BOX, ` viewBox="${x} ${y} ${width} ${tall}"`)
    .replace(/\sheight="([\d.]+)"/, (_, shown: string) => ` height="${rounded(Number(shown) * (tall / Number(height)))}"`);
  return svg
    .replace(root, grown)
    .replace(`<rect x="${x}" y="${y}" width="${width}" height="${height}"`, `<rect x="${x}" y="${y}" width="${width}" height="${tall}"`);
}

/** 語の並びを、1 行の字数に収まるように分ける (1 語は分けない)。 */
const linesOf = (words: readonly string[], chars: number): readonly string[] =>
  words.reduce<readonly string[]>((lines, word) => {
    const last = lines.at(-1);
    const joined = last === undefined ? word : `${last}${SEPARATOR}${word}`;
    return last !== undefined && joined.length <= chars ? [...lines.slice(0, -1), joined] : [...lines, word];
  }, []);

const replaced = (tag: string, name: string, value: number): string => tag.replace(new RegExp(`\\s${name}="[-\\d.]+"`), ` ${name}="${rounded(value)}"`);

export function stampMcp(svg: string, kind: Kind, caller: string | null): string {
  const own = `${packageOf(kind)} ${CORE_VERSIONS[kind]}`;
  // 刻印は図の最後に描かれる。同じ字を書いた注釈があっても、最後の 1 つだけを見る。
  const end = svg.lastIndexOf(`>${own}</text>`);
  const start = svg.lastIndexOf('<text ', end);
  if (end < 0 || start < 0) return svg;
  const words = [own, `fence-mcp ${VERSION}`, ...(caller === null ? [] : [caller])];
  const tag = svg.slice(start, end);
  const [size, right, base] = [numberIn(tag, 'font-size'), numberIn(tag, 'x'), numberIn(tag, 'y')];
  const frameAt = svg.lastIndexOf('<svg', start);
  const left = Number(VIEW_BOX.exec(svg.slice(frameAt, start))?.[1] ?? NaN);
  const chars = (right - left) / (size * CHAR_WIDTH);
  const put = (written: string): string => `${svg.slice(0, start)}${written}${svg.slice(end + 1 + own.length + '</text>'.length)}`;
  const whole = words.join(SEPARATOR);
  /** `row` 行目に書く。1 語でも収まらない行は、字を縮める。 */
  const line = (said: string, row = 0): string => {
    const placed = row === 0 ? tag : replaced(tag, 'y', base + row * size * LINE);
    return `${said.length > chars ? replaced(placed, 'font-size', (size * chars) / said.length) : placed}>${said}</text>`;
  };
  if (![chars, base].every(Number.isFinite)) return put(`${tag}>${whole}</text>`);
  // 何枚かを並べた図では、刻印は枚の枠 (入れ子の svg) の中にある。枠は伸ばせないので、1 行のまま縮めて収める。
  if (frameAt > svg.indexOf('<svg')) return put(line(whole));
  // 横に広げると図が片側に寄るので、収まらない分は下の行へ折り返す。1 行目 (フェンスの版) は元の場所のまま。
  const [first = own, ...rest] = linesOf(words, chars);
  return heightened(put([`${tag}>${first}</text>`, ...rest.map((said, at) => line(said, at + 1))].join('')), rest.length * size * LINE);
}
