import type { CapturedMultipole } from './multipoles.generated.ts';
import type { PathCommand } from './symbols.generated.ts';

/**
 * ピンを番地の刻みに乗せる箱 (ボードと SIP) を、図の刻みに合わせて縦に伸び縮みさせる (52 の docs/185)。
 *
 * circuitikz の `dipchip` と `sip` は、刻みを変えると**縦の座標だけが刻みに比例して**動き、横の座標と
 * 弧の半径 (ボードの穴・角の丸み) は変わらない。教科書の pitch 1.2 (刻み 0.48) の形を TeX から取り出して、
 * 既定の刻み (0.5) の形を縦に 0.96 倍した物と 0.006 pt 以内で合うと確かめてから、刻みごとに控えるのをやめた。
 * pitch は連続した値なので、控える方式では全部の刻みを覆えない。
 */
export function scaleToStep(symbol: CapturedMultipole, ratio: number): CapturedMultipole {
  if (ratio === 1) return symbol;
  const y = (value: number): number => value * ratio;
  // 外枠は線の外側の縁なので、線の真ん中に戻してから伸ばし、太さの半分を足し直す。
  const half = Math.max(...symbol.paths.map((path) => path.width)) * HALF_WIDTH;
  return {
    paths: symbol.paths.map((path) => ({ ...path, d: path.d.map((command) => scaleCommand(command, y)) })),
    anchors: Object.fromEntries(Object.entries(symbol.anchors).map(([name, [ax, ay]]) => [name, [ax, y(ay)] as const])),
    box: { ...symbol.box, top: y(symbol.box.top + half) - half, bottom: y(symbol.box.bottom - half) + half },
    ...(symbol.texts === undefined ? {} : { texts: symbol.texts.map((text) => ({ ...text, y: y(text.y) })) }),
  };
}

/** パスの太さ (`width`) 1 あたりの、外枠の線の太さの半分 (pt)。取り出した形の線は 0.8 pt。 */
const HALF_WIDTH = 0.4;

/** 弧 (`A`) は終点だけを動かし、半径は残す。ほかの命令 (M・L・C・Z) は (x, y) の組の y を伸ばす。 */
function scaleCommand(command: PathCommand, y: (value: number) => number): PathCommand {
  const [name, ...args] = command;
  if (name === 'A') return [name, ...args.slice(0, 6), y(args[6] ?? 0)];
  return [name, ...args.map((value, index) => (index % 2 === 1 ? y(value) : value))];
}
