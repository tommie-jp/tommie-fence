import { element } from '../markup.ts';
import { num } from '../svg.ts';
import { lookupBoardPart } from './boards.ts';
import type { ChipPoint } from './chips.ts';

/*
 * ボードに載った LED の点灯 (部品の行の `led=0,2,3`)。**色だけに頼らない** — 色の見え方が違う人にも、
 * 白黒の印刷でも分かるように、点いている LED は後光 (にじみと、外へ開く光の筋) を背負わせる。
 * 動かさない (点滅の時間は logic・scope の画面の仕事)。
 */

/** 点灯の色。Tang Nano 20K の実物の LED はアンバー。 */
export const LIT = { lamp: '#ffb000', rim: '#fff2c2', ray: '#ffd24a' } as const;

/** 光の筋の始まりと終わり (形の端から。ピッチ。`near` はピンの名前の側の終わり — 長いと名前に触れる)、根元と先の開き (形の真ん中から。ピッチ)。 */
const RAY = { from: 0.1, to: 0.36, near: 0.2, root: 0.1, tip: 0.22, width: 0.055 } as const;
/** にじみを形より広げる量 (ピッチ) と濃さ。外ほど薄い。隣の LED の間 (0.28) の半分までなら隣に届かない。 */
const GLOW = [{ grow: 0.13, opacity: 0.3 }, { grow: 0.07, opacity: 0.55 }] as const;

/** 後光が形の端から出る量 (ピッチ)。並びの名前はこの外に置く。 */
export const LIT_REACH = RAY.to + RAY.width;

export type LitCell = {
  readonly centre: ChipPoint;
  readonly width: number;
  readonly height: number;
  /** 並ぶ向きの単位ベクトル。筋は隣の LED を避けて、これと直角に出す。 */
  readonly run: ChipPoint;
  /** ピンの名前の側への単位ベクトル。こちらへ出す筋は短くする。両側とも空いていれば null。 */
  readonly pins: ChipPoint | null;
  readonly pitch: number;
};

/** 点いた LED 1 つの後光。**形より先に描く** (形と番号はこの上に載る)。 */
export function drawHalo(cell: LitCell): string {
  const { centre, width, height, run, pins, pitch } = cell;
  const glow = GLOW.map(({ grow, opacity }) => element('rect', {
    x: num(centre.x - width / 2 - grow * pitch), y: num(centre.y - height / 2 - grow * pitch),
    width: num(width + 2 * grow * pitch), height: num(height + 2 * grow * pitch),
    rx: num(grow * pitch), fill: LIT.ray, 'fill-opacity': opacity,
  })).join('');
  const out = { x: -run.y, y: run.x };
  const half = (Math.abs(out.x) > 0.5 ? width : height) / 2;
  const at = (spread: number, far: number): string =>
    `${num(centre.x + run.x * spread * pitch + out.x * far)} ${num(centre.y + run.y * spread * pitch + out.y * far)}`;
  const rays = [-1, 1].flatMap((side) => {
    const isPinSide = pins !== null && (out.x * pins.x + out.y * pins.y) * side > 0.5;
    const end = isPinSide ? RAY.near : RAY.to;
    const tip = RAY.root + (RAY.tip - RAY.root) * ((end - RAY.from) / (RAY.to - RAY.from));
    return [-1, 0, 1].map((fan) => `M${at(fan * RAY.root, side * (half + RAY.from * pitch))}L${at(fan * tip, side * (half + end * pitch))}`);
  }).join('');
  return glow + element('path', { d: rays, fill: 'none', stroke: LIT.ray, 'stroke-width': num(RAY.width * pitch), 'stroke-linecap': 'round' });
}

export type LitChoice =
  | { readonly ok: true; readonly lit: readonly number[] }
  | { readonly ok: false; readonly message: string; readonly token: string };

/**
 * 部品の行の `led=0,2,3` を読む。書くのは**点いている LED の番号** (図の形の中に刷る番号)。
 * 信号の 0 / 1 の並びは受けない — 負論理のボードで点く・消えるが逆になり、並びの端もどちらが 0 番か決まらない。
 * `shown` は `onboard=` で選んだ名前 (書いていなければ null)。
 */
export function readLitLeds(type: string, written: string, shown: readonly string[] | null): LitChoice {
  const refuse = (message: string, token = written): LitChoice => ({ ok: false, message, token });
  const rows = (lookupBoardPart(type)?.onboard ?? []).filter((part) => part.kind === 'led' && part.first !== undefined);
  if (rows.length === 0) {
    return refuse(`${type} には番号の付いた LED がありません (led= を書けるのは、図の LED に番号を刷るボードです。例: tang-nano-20k)`);
  }
  const visible = rows.filter((row) => shown === null ? row.side === 'front' : shown.includes(row.name));
  if (visible.length === 0) {
    return refuse(`led= で点ける LED が onboard= に入っていません (onboard= に ${rows.map((row) => row.name).join(' ')} を足します)`);
  }
  const known = visible.flatMap((row) => Array.from({ length: row.count }, (_, index) => (row.first ?? 0) + index));
  const help = `点いている LED の番号を , で並べます (書けるのは ${known.join(' ')}。例: led=0,2,3)`;
  const lit: number[] = [];
  for (const item of written.split(',')) {
    const number = /^\d$/.test(item) ? Number(item) : null;
    if (number === null || !known.includes(number)) return refuse(`led= の ${item === '' ? '番号が空です' : `${item} は読めません`}。${help}`, item || written);
    if (lit.includes(number)) return refuse(`led= に ${item} が 2 回書かれています`, item);
    lit.push(number);
  }
  return { ok: true, lit };
}
