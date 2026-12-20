/**
 * 描き手が使う寸法と数え方。**かつて TeX の原稿を組む段 (generate.ts) にあった物を、
 * TeX を外したときにここへ移した** (52 の docs/182 の段 3b)。値はどれも circuitikz の図を
 * 測って決めた物で、理由の注はそのとき書いた物を残してある。
 */
import { LIMITS } from '../limits.ts';
import { cornerOf, formatAddress } from '../model/address.ts';
import type { Address, Point } from '../model/address.ts';
import { wireContacts } from '../model/circuit.ts';
import type { Circuit, NoteAnchor } from '../model/circuit.ts';
import { cellOf as addressOf, nameOfEndpoint } from '../types.ts';
import type { Endpoint } from '../types.ts';
import { keptSourceLines } from 'fence-kit';

/** 既定の線の太さ (pt)。 */
export const DEFAULT_WIRE_WIDTH = 0.8;

/**
 * 電流の矢と、矢で描く電圧 (european / jis) の大きさ (記号の長さをこの数で割った長さ。
 * 小さいほど大きい)。6・7・8 を焼き比べ、形が潰れず字とも釣り合う 8 にした。
 */
export const CURRENT_ARROW_SCALE = 8;

/** 電流の字の余白 (pt)。3・5・7 を焼いて比べ、矢の三角に触れずに離れすぎない 5 にした。 */
export const CURRENT_LABEL_SEP = 5;

/** 2 端子の記号の長さ (cm)。記号の大きさはこの長さに対する割合で決まる。 */
export const BIPOLE_LENGTH = 1.2;

/** グラウンドの記号の中の、横棒 3 本の間隔 (pt)。記号の側で決め打ちで、線の太さでは変わらない。 */
const GROUND_BAR_SPACING = 1.991;

/** 横棒の太さ = 線の太さ × これ。棒だけが線と一緒に太るので、線を太くすると隙間が先に無くなる。 */
const GROUND_BAR_THICKNESS = 2;

/** 横棒の間に残したい白 (pt)。 */
const GROUND_BAR_GAP = 1.1;

/**
 * グラウンドの記号を広げる倍率。棒の太さは線に付いてくるので、既定の 0.8pt では
 * 棒が 1 つの塊に見える。棒どうしの白が残る大きさまで記号を広げる (細い線なら 1)。
 */
export const groundScale = (wireWidth: number): number => {
  const wanted = (GROUND_BAR_THICKNESS * wireWidth + GROUND_BAR_GAP) / GROUND_BAR_SPACING;
  return Math.max(1, Math.round(wanted * 100) / 100);
};

/** 図に出てくる交点それぞれに、そこへ集まっている端の数。使われた順に並ぶ。 */
export function cellsOf(circuit: Circuit): Map<string, { readonly address: Address; ends: number }> {
  const seen = new Map<string, { readonly address: Address; ends: number }>();
  const add = (address: Address): void => {
    const name = formatAddress(address);
    const found = seen.get(name);
    if (found) found.ends += 1;
    else seen.set(name, { address, ends: 1 });
  };

  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal') {
      add(part.from);
      add(part.to);
    } else {
      add(part.at);
    }
  }

  // 同じ 2 点を結ぶ配線が 2 本書かれていても、集まっている端は 1 つと数える。
  // 二重に数えると、ただの曲がりに黒丸が出てしまう。
  const counted = new Set<string>();
  for (const wire of circuit.wires) {
    const from = addressOf(wire.from);
    const to = addressOf(wire.to);

    // 並べ替えない。`a3 -| c5` と `c5 -| a3` は曲がる場所が違う別の線なので、
    // 同じ鍵にすると片方が数えられずに黒丸が消える。
    const ends = `${nameOfEndpoint(wire.from)}${wire.operator}${nameOfEndpoint(wire.to)}`;
    if (counted.has(ends)) continue;
    counted.add(ends);

    // ピン (`U1.out`) は格子の上に無いので、交点としては数えない。
    if (from !== null) add(from);
    if (to !== null) add(to);

    // 曲がり角は線が入って出ていくので端 2 つぶん。ここに部品の端が乗ると
    // 合わせて 3 つになり、分岐として黒丸が付く (曲がるだけなら 2 つのまま)。
    const corner = from === null || to === null ? null : cornerOf(from, to, wire.operator);
    if (corner !== null) {
      add(corner);
      add(corner);
    }
  }

  // 端が配線の途中に乗っているところ (T 字)。線が通り抜けているぶんの
  // 端 2 つを足すと、乗っている端と合わせて 3 つになり、分岐として黒丸が付く。
  for (const contact of wireContacts(circuit)) {
    add(contact.cell);
    add(contact.cell);
  }

  return seen;
}

/**
 * 分岐に打つ黒丸。端が 3 つ以上集まったところだけ。
 * 2 つは通過か曲がりなので打たない (打つと線がただ太って見える)。
 */
export const JUNCTION_ENDS = 3;

/**
 * `plain amp` に書き足す ± の大きさ (cm) と、アンカーからのずらし。
 * 実物の回路図 (三角形の高さに対して控えめ、左辺から離して内側に置く) に寄せた値。
 */
export const SIGN_BAR = 0.28;
export const SIGN_DX = 0.44;

/**
 * ± を置く高さ。ピンのアンカーから、**もう一方のピンのほうへ**この割合だけ寄せる。
 * 外へ寄せると三角形の縁とピンの線に挟まれて、どちらのピンの印か読めなくなる。
 */
export const SIGN_SHIFT = 0.22;

/** グリッドの点の濃さ。図の主役は回路で、点は位置の目安でしかない。 */
export const GRID_DOT_OPACITY = 0.35;

/** LED・フォトダイオードの光の矢が、記号の中心線から `a^` の側へ張り出す長さ (cm)。 */
export const LIGHT_ARROW_REACH = 0.6;

/** 光の矢の先から値の字までの間 (cm)。縦に置いた LED で字が矢に食い込んで見えたので空けた。 */
export const LIGHT_VALUE_GAP = 0.2;

/** その向き (単位ベクトル) を指すアンカー。8 方位に丸める。 */
export function anchorFacing(x: number, y: number): string {
  const EDGE = Math.sin(Math.PI / 8);
  const vertical = y > EDGE ? 'north' : y < -EDGE ? 'south' : '';
  const horizontal = x > EDGE ? 'east' : x < -EDGE ? 'west' : '';
  return [vertical, horizontal].filter((part) => part !== '').join(' ') || 'center';
}

/**
 * 端子の向きの矢を置く位置 (端子から線に沿って測る、cm)。白丸と名前の字を避けて少し離す。
 * 双方向は 2 つの矢を少しずらして並べる。
 */
export const PORT_ARROW_AT = 0.45;
export const PORT_INOUT_AT = [0.2, 0.9] as const;

export const touches = (end: Endpoint, at: { readonly row: number; readonly col: number }): boolean =>
  end.kind === 'cell' && end.address.row === at.row && end.address.col === at.col;

/** 字の大きさ (pt)。名前は図の字の大きさの呼び名 (normal・script・tiny)。 */
export const TEXT_SIZES = { normal: 10, script: 7, tiny: 5 } as const;

/**
 * 注釈の丸の半径 (cm)。**部品の長さではなく記号の大きさ**に合わせた決め打ち。
 * 長い部品を端から端まで囲うと、印というより枠になって図が読みにくくなる。
 */
export const NOTE_RADIUS = 0.9;

/**
 * 枠 (`box`) が角の番地の外側に取る余白 (cm)。記号そのものだけでなく、その上下に出る
 * ID と値のラベルまで抜ける値にしてある (実機で図を見て決めた)。
 */
export const BOX_PAD = 0.7;

/** 枠の角の丸み (pt)。回路の線と見分けが付く程度に落とす。 */
export const BOX_CORNER = 3;

/**
 * フェンスの中身を、Markdown に書いたとおりの姿にする。囲みの ``` も足す —
 * 図だけを見た人が、そのまま書き写せる形にするため。**行番号は添えない**。
 */
export const listingOf = (source: string): string[] => [
  '```circuit',
  ...keptSourceLines(source, LIMITS.sourceLines),
  '```',
];

export const arrowGap = (anchor: NoteAnchor): number => (anchor.kind === 'part' ? NOTE_RADIUS : 0);

/**
 * 両端を手前で止めた線分。**削りすぎて裏返らない**よう、削る量の合計は
 * 線の長さの半分までに抑える (短い矢印は削る量のほうが長さより大きくなる)。
 */
export function trimSegment(from: Point, to: Point, fromGap: number, toGap: number): readonly [Point, Point] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const total = fromGap + toGap;
  if (length === 0 || total === 0) return [from, to];

  const scale = Math.min(1, length / 2 / total);
  const unitX = dx / length;
  const unitY = dy / length;
  return [
    { x: from.x + unitX * fromGap * scale, y: from.y + unitY * fromGap * scale },
    { x: to.x - unitX * toGap * scale, y: to.y - unitY * toGap * scale },
  ];
}

/**
 * 升目の点を打つ範囲 (最後の行と列)。使っている番地を覆い、grid-to が書いてあればそこまで広げる
 * (部品を動かす先が見えるように)。点は交点の上にだけ打つので、間に置いた部品まで覆えるよう切り上げる。
 */
export function gridExtent(
  used: readonly Address[],
  corner: Address | null,
): { readonly lastRow: number; readonly lastCol: number; readonly cells: number } {
  const lastRow = Math.ceil(Math.max(0, ...used.map((cell) => cell.row), corner?.row ?? 0));
  const lastCol = Math.ceil(Math.max(0, ...used.map((cell) => cell.col), corner?.col ?? 0));
  return { lastRow, lastCol, cells: (lastRow + 1) * (lastCol + 1) };
}

/**
 * 升目について伝えること。広すぎる升目は描かない (黙って間引くと点の間隔が番地と合わなくなって嘘になる。
 * 升目だけ諦めて回路はそのまま描く)。書いても効かない grid-to も黙って捨てない。
 */
export function gridNotices(circuit: Circuit, grid: boolean | null, corner: Address | null): string[] {
  if (grid !== true) return corner === null ? [] : ['grid-to は grid: on のときに効きます'];
  const used = [...cellsOf(circuit).values()].map((cell) => cell.address);
  const { cells } = gridExtent(used, corner);
  return cells > LIMITS.gridCells
    ? [`グリッドが広すぎます (${cells} 点。${LIMITS.gridCells} 点まで)。grid-to を狭めてください`]
    : [];
}
