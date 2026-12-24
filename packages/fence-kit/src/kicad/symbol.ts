import { childOf, childrenOf, numberAt, parseSexpr, wordAt } from './sexpr.ts';
import type { SList } from './sexpr.ts';

/**
 * KiCad の記号 (`.kicad_sym` の `(symbol …)`) を、描ける形のデータにする (52 の docs/197 の段 A1)。
 *
 * - **単位は KiCad のまま mm、y は上向き。** 図の座標へ直すのは描く側
 * - `(extends "親")` は親のピンと図形を借り、属性だけ子の物で上書きする (公式ライブラリの 54% が派生)
 * - ユニット 0 は全ユニットに共通。別の姿 (De Morgan、スタイル 2) は読まない
 */

export type KicadPin = {
  readonly number: string;
  /** 書かれたままの名前 (`~{RST}` `V_{CC}`)。名前の無いピンは空。 */
  readonly name: string;
  /** 名前の字の大きさ (mm。既定は 1.27)。名前が胴に入らない記号は、KiCad がここを縮めている。 */
  readonly nameSize: number;
  /** 電気的な種類 (`input` `output` `power_in` `passive` …)。 */
  readonly electrical: string;
  /** 図形の種類 (`line` `inverted` `clock` …)。 */
  readonly shape: string;
  /** 線を結ぶ端 (mm)。 */
  readonly x: number;
  readonly y: number;
  /** 結ぶ端から胴へ向かう向き (度)。0 = 右へ (ピンは左の辺)、90 = 上へ、180 = 左へ、270 = 下へ。 */
  readonly angle: number;
  readonly length: number;
  readonly hidden: boolean;
  /** 0 は全ユニットに共通。 */
  readonly unit: number;
};

export type KicadFill = 'none' | 'outline' | 'background';
type Point = readonly [number, number];
type Look = {
  readonly unit: number; readonly width: number; readonly fill: KicadFill;
  /** 破線・点線・鎖線 (`dash` `dot` `dash_dot` `dash_dot_dot`)。実線なら無い。 */
  readonly dashed?: true;
};

export type KicadGraphic =
  | (Look & { readonly kind: 'polyline'; readonly points: readonly Point[] })
  | (Look & { readonly kind: 'rectangle'; readonly from: Point; readonly to: Point })
  | (Look & { readonly kind: 'circle'; readonly centre: Point; readonly radius: number })
  | (Look & { readonly kind: 'arc'; readonly start: Point; readonly mid: Point; readonly end: Point })
  | (Look & { readonly kind: 'bezier'; readonly points: readonly Point[] })
  | {
      readonly kind: 'text'; readonly unit: number; readonly text: string; readonly at: Point;
      /** 字の向き (度)。ファイルでは 0.1 度の単位 (`900` = 90 度)。 */
      readonly angle: number;
      readonly size: number;
      /** `at` に字のどこを合わせるか (字の向きで見た左右と上下)。 */
      readonly align: 'left' | 'center' | 'right';
      readonly valign: 'top' | 'center' | 'bottom';
    };

export type KicadSymbol = {
  readonly name: string;
  /** `extends` の親の名前。派生でなければ null。 */
  readonly parent: string | null;
  /** ユニットの数 (1 以上)。 */
  readonly units: number;
  readonly pins: readonly KicadPin[];
  readonly graphics: readonly KicadGraphic[];
  /** 属性 (`Reference` `Value` `Footprint` `Description` …)。子の物が親を上書きする。 */
  readonly properties: Readonly<Record<string, string>>;
  /** ピンの名前を胴の縁からどれだけ内へ置くか (mm)。0 は線の上。 */
  readonly pinNameOffset: number;
  readonly showPinNames: boolean;
  readonly showPinNumbers: boolean;
  /** 別の姿 (De Morgan) を持つか。読まないので、呼ぶ側が言えるように残す。 */
  readonly hasAlternate: boolean;
};

export type KicadResult =
  | { readonly ok: true; readonly value: KicadSymbol }
  | { readonly ok: false; readonly error: string };

/** 記号の名前 → その記号のファイルの中身 (`.kicad_sym` の字)。無ければ null。 */
export type KicadSource = (name: string) => string | null;

/**
 * 1 つの記号の上限。他人のファイル 1 個でプレビューを止めない・落とさないため。公式ライブラリの最大
 * (1,900 ピン台の FPGA・27 ユニット・QR コードの絵) は通る。座標は mm。
 */
export const KICAD_SYMBOL_LIMITS = { pins: 5_000, units: 200, points: 20_000, nameLength: 200, reach: 10_000 } as const;

function tooBig(pins: readonly KicadPin[], graphics: readonly KicadGraphic[], units: number): string | null {
  const { pins: maxPins, units: maxUnits, points: maxPoints, nameLength, reach } = KICAD_SYMBOL_LIMITS;
  if (pins.length > maxPins) return `ピンが多すぎます (${maxPins} 本まで)`;
  if (units > maxUnits) return `ユニットが多すぎます (${maxUnits} まで)`;
  const spots: number[] = [];
  let points = 0;
  for (const graphic of graphics) {
    points += 'points' in graphic ? graphic.points.length : 1;
    if (points > maxPoints) return `図形が多すぎます (${maxPoints} 点まで)`;
    if (graphic.kind === 'polyline' || graphic.kind === 'bezier') for (const [x, y] of graphic.points) spots.push(x, y);
    else if (graphic.kind === 'rectangle') spots.push(...graphic.from, ...graphic.to);
    else if (graphic.kind === 'circle') spots.push(...graphic.centre, graphic.radius);
    else if (graphic.kind === 'arc') spots.push(...graphic.start, ...graphic.mid, ...graphic.end);
    else {
      if (graphic.text.length > nameLength) return `字が長すぎます (${nameLength} 字まで)`;
      spots.push(...graphic.at, graphic.size);
    }
    if (graphic.kind !== 'text') spots.push(graphic.width);
  }
  for (const pin of pins) {
    if (pin.name.length > nameLength || pin.number.length > nameLength) return `ピンの名前が長すぎます (${nameLength} 字まで)`;
    spots.push(pin.x, pin.y, pin.length, pin.nameSize);
  }
  return spots.some((spot) => Math.abs(spot) > reach) ? `座標が大きすぎます (${reach} mm まで)` : null;
}

/** 親を辿る段数。公式ライブラリは 1 段だが、他のライブラリの重ねも少しは通す。 */
const MAX_EXTENDS = 4;
/** ファイル名に使える字だけの名前。`..` や区切りを含む名前で、他のファイルを読ませない。 */
const SAFE_NAME = /^[A-Za-z0-9_.+\-#]+$/;

export const isSafeKicadName = (name: string): boolean => SAFE_NAME.test(name) && !name.includes('..');

const isHidden = (list: SList | undefined): boolean =>
  list !== undefined && (list.items.includes('hide') || wordAt(childOf(list, 'hide'), 1) === 'yes');

const pointOf = (list: SList | undefined): Point => [numberAt(list, 1), numberAt(list, 2)];

const DASHES: ReadonlySet<string> = new Set(['dash', 'dot', 'dash_dot', 'dash_dot_dot']);

const lookOf = (node: SList, unit: number): Look => {
  const fill = wordAt(childOf(childOf(node, 'fill'), 'type'), 1);
  const stroke = wordAt(childOf(childOf(node, 'stroke'), 'type'), 1) ?? 'default';
  return {
    unit,
    width: numberAt(childOf(childOf(node, 'stroke'), 'width'), 1),
    fill: fill === 'background' || fill === 'outline' ? fill : 'none',
    ...(DASHES.has(stroke) ? { dashed: true as const } : {}),
  };
};

const fontSizeOf = (node: SList | undefined): number =>
  numberAt(childOf(childOf(childOf(node, 'effects'), 'font'), 'size'), 1, 1.27);

const justifyOf = (node: SList): { readonly align: 'left' | 'center' | 'right'; readonly valign: 'top' | 'center' | 'bottom' } => {
  const words = childOf(childOf(node, 'effects'), 'justify')?.items ?? [];
  return {
    align: words.includes('left') ? 'left' : words.includes('right') ? 'right' : 'center',
    valign: words.includes('top') ? 'top' : words.includes('bottom') ? 'bottom' : 'center',
  };
};

/** 枠の付いた字 (`text_box`) を、四角と字に分ける。字は余白の内側で寄せ、改行は書かれたとおり (幅では折らない)。 */
function textBoxOf(node: SList, unit: number): KicadGraphic[] {
  const [from, size, margins, look] = [pointOf(childOf(node, 'at')), pointOf(childOf(node, 'size')), childOf(node, 'margins'), lookOf(node, unit)];
  const to: Point = [from[0] + size[0], from[1] + size[1]];
  const [left, right, top, bottom] = [Math.min(from[0], to[0]), Math.max(from[0], to[0]), Math.max(from[1], to[1]), Math.min(from[1], to[1])];
  const { align, valign } = justifyOf(node);
  const angle = numberAt(childOf(node, 'at'), 3);
  // 縦の字は下から上へ読むので、字の始まりは下、字の上は左。
  const [toLeft, toRight, toTop, toBottom] = angle % 180 === 0
    ? [align === 'left', align === 'right', valign === 'top', valign === 'bottom']
    : [valign === 'top', valign === 'bottom', align === 'right', align === 'left'];
  const at: Point = [
    toLeft ? left + numberAt(margins, 1) : toRight ? right - numberAt(margins, 3) : (left + right) / 2,
    toTop ? top - numberAt(margins, 2) : toBottom ? bottom + numberAt(margins, 4) : (top + bottom) / 2,
  ];
  const text = wordAt(node, 1) ?? '';
  return [
    { kind: 'rectangle', ...look, from, to },
    ...(text === '' ? [] : [{ kind: 'text' as const, unit, text, at, angle, size: fontSizeOf(node), align, valign }]),
  ];
}

function graphicsOf(sub: SList, unit: number): KicadGraphic[] {
  const points = (node: SList): Point[] => childrenOf(childOf(node, 'pts') ?? node, 'xy').map(pointOf);
  return [
    ...childrenOf(sub, 'rectangle').map((node) => ({
      kind: 'rectangle' as const, ...lookOf(node, unit), from: pointOf(childOf(node, 'start')), to: pointOf(childOf(node, 'end')),
    })),
    ...childrenOf(sub, 'polyline').map((node) => ({ kind: 'polyline' as const, ...lookOf(node, unit), points: points(node) })),
    ...childrenOf(sub, 'circle').map((node) => ({
      kind: 'circle' as const, ...lookOf(node, unit), centre: pointOf(childOf(node, 'center')), radius: numberAt(childOf(node, 'radius'), 1),
    })),
    ...childrenOf(sub, 'arc').map((node) => ({
      kind: 'arc' as const, ...lookOf(node, unit),
      start: pointOf(childOf(node, 'start')), mid: pointOf(childOf(node, 'mid')), end: pointOf(childOf(node, 'end')),
    })),
    ...childrenOf(sub, 'bezier').map((node) => ({ kind: 'bezier' as const, ...lookOf(node, unit), points: points(node) })),
    ...childrenOf(sub, 'text_box').flatMap((node) => textBoxOf(node, unit)),
    ...childrenOf(sub, 'text').map((node) => ({
      kind: 'text' as const, unit, text: wordAt(node, 1) ?? '', at: pointOf(childOf(node, 'at')),
      angle: numberAt(childOf(node, 'at'), 3) / 10, size: fontSizeOf(node), ...justifyOf(node),
    })),
  ];
}

const pinsOf = (sub: SList, unit: number): KicadPin[] =>
  childrenOf(sub, 'pin').map((node) => {
    const at = childOf(node, 'at');
    const name = wordAt(childOf(node, 'name'), 1) ?? '';
    return {
      number: wordAt(childOf(node, 'number'), 1) ?? '',
      name: name === '~' ? '' : name,
      nameSize: fontSizeOf(childOf(node, 'name')),
      electrical: wordAt(node, 1) ?? 'passive',
      shape: wordAt(node, 2) ?? 'line',
      x: numberAt(at, 1), y: numberAt(at, 2),
      angle: ((numberAt(at, 3) % 360) + 360) % 360,
      length: numberAt(childOf(node, 'length'), 1),
      hidden: isHidden(node),
      unit,
    };
  });

type Loaded = { readonly node: SList; readonly body: SList; readonly parents: readonly SList[]; readonly parent: string | null };

/** 記号の節と、図形とピンを持つ節 (派生なら親)。 */
function load(name: string, source: KicadSource, depth: number): Loaded | string {
  if (!isSafeKicadName(name)) return `記号の名前 ${JSON.stringify(name)} は読めません (英数字と _ . + - # だけ)`;
  if (depth > MAX_EXTENDS) return `extends が深すぎます (${MAX_EXTENDS} 段まで)`;
  const text = source(name);
  if (text === null) return `記号 ${name} が見つかりません`;
  const parsed = parseSexpr(text);
  if (!parsed.ok) return `記号 ${name} の S 式が読めません (${parsed.line} 行目: ${parsed.error})`;
  if (parsed.value.items[0] !== 'kicad_symbol_lib') return `記号 ${name} のファイルは kicad_symbol_lib で始まっていません`;
  const node = childrenOf(parsed.value, 'symbol').find((symbol) => wordAt(symbol, 1) === name);
  if (node === undefined) return `ファイルの中に記号 ${name} がありません`;

  const parent = wordAt(childOf(node, 'extends'), 1) ?? null;
  if (parent === null) return { node, body: node, parents: [], parent };
  const base = load(parent, source, depth + 1);
  if (typeof base === 'string') return `${name} の親: ${base}`;
  return { node, body: base.body, parents: [...base.parents, base.node], parent };
}

/** ユニットとスタイル。名前の末尾の `_ユニット_スタイル`。 */
const UNIT_STYLE = /_(\d+)_(\d+)$/;

/**
 * 記号を読む。`source` は名前からファイルの字を引く口で、派生 (`extends`) の親もここから引く。
 * 読めないときは理由を返す (黙って空の記号にしない)。
 */
export function readKicadSymbol(name: string, source: KicadSource): KicadResult {
  const loaded = load(name, source, 0);
  if (typeof loaded === 'string') return { ok: false, error: loaded };

  // 属性と表示の決めは、親から順に重ねて子が勝つ。
  const chain = [...loaded.parents, loaded.node];
  const properties: Record<string, string> = {};
  for (const node of chain) {
    for (const property of childrenOf(node, 'property')) {
      const key = wordAt(property, 1);
      if (key !== undefined) properties[key] = wordAt(property, 2) ?? '';
    }
  }
  const last = (head: string): SList | undefined => chain.map((node) => childOf(node, head)).filter((found) => found !== undefined).at(-1);
  const pinNames = last('pin_names');
  const pinNumbers = last('pin_numbers');

  const subs = childrenOf(loaded.body, 'symbol').flatMap((sub) => {
    const match = UNIT_STYLE.exec(wordAt(sub, 1) ?? '');
    return match === null ? [] : [{ sub, unit: Number(match[1]), style: Number(match[2]) }];
  });
  const used = subs.filter((entry) => entry.style <= 1);
  const pins = used.flatMap((entry) => pinsOf(entry.sub, entry.unit));
  if (pins.length === 0) return { ok: false, error: `記号 ${name} にピンがありません` };
  if (pins.some((pin) => pin.number === '')) return { ok: false, error: `記号 ${name} に番号の無いピンがあります` };

  const units = subs.reduce((most, entry) => Math.max(most, entry.unit), 1);
  const graphics = used.flatMap((entry) => graphicsOf(entry.sub, entry.unit));
  const excess = tooBig(pins, graphics, units);
  if (excess !== null) return { ok: false, error: `記号 ${name} の${excess}` };

  return {
    ok: true,
    value: {
      name,
      parent: loaded.parent,
      units,
      pins,
      graphics,
      properties,
      pinNameOffset: numberAt(childOf(pinNames, 'offset'), 1, 0.508),
      showPinNames: !isHidden(pinNames),
      showPinNumbers: !isHidden(pinNumbers),
      hasAlternate: subs.some((entry) => entry.style > 1),
    },
  };
}

/** そのユニットに出る物 (共通のユニット 0 を含む)。 */
export const inKicadUnit = <T extends { readonly unit: number }>(items: readonly T[], unit: number): readonly T[] =>
  items.filter((item) => item.unit === 0 || item.unit === unit);

/** 名前の字の切れ目。`over` は上線 (`~{RST}`)、`shift` は添字 (`V_{CC}` の下付き・`^{}` の上付き)。 */
export type KicadNamePart = { readonly text: string; readonly over: boolean; readonly shift: 'sub' | 'super' | null };

/** KiCad の字の飾り (`~{…}` `_{…}` `^{…}`) を切れ目に分ける。入れ子は内側の飾りを足す。 */
export function kicadNameParts(raw: string): readonly KicadNamePart[] {
  const parts: KicadNamePart[] = [];
  const walk = (text: string, over: boolean, shift: KicadNamePart['shift']): void => {
    let plain = '';
    const flush = (): void => {
      if (plain !== '') parts.push({ text: plain.replaceAll('{slash}', '/'), over, shift });
      plain = '';
    };
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index] as string;
      if ('~_^'.includes(char) && text[index + 1] === '{') {
        let depth = 1;
        let end = index + 2;
        while (end < text.length && depth > 0) {
          if (text[end] === '{') depth += 1;
          else if (text[end] === '}') depth -= 1;
          end += 1;
        }
        flush();
        walk(text.slice(index + 2, depth === 0 ? end - 1 : end), over || char === '~', char === '_' ? 'sub' : char === '^' ? 'super' : shift);
        index = end - 1;
      } else {
        plain += char;
      }
    }
    flush();
  };
  walk(raw, false, null);
  return parts;
}

/** 飾りを落とした名前 (`~{RST}` → `RST`)。 */
export const kicadPlainName = (raw: string): string => kicadNameParts(raw).map((part) => part.text).join('');

