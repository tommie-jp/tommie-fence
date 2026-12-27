import { LineCounter, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { Node, Pair, ParsedNode } from 'yaml';
import { fenceError, notice, safeToken } from '../errors.ts';
import { LIMITS, clampText, isReferenceable } from '../limits.ts';
import { defaultRails, railOrder } from '../model/board.ts';
import {
  BOARD_SIZES, COLUMN_NUMBERS, DEFAULT_BOARD, DEFAULT_PARTS_LIST, LETTER_CASES, MAX_STACK, PARTS_LIST_MODES,
} from '../types.ts';
import type {
  BoardSpec, CableSpec, FenceDocument, FenceError, NoteSpec, PartSpec, PartsListMode, Result, StyleSpec, ViewSpec, WireSpec,
} from '../types.ts';
import { splitPartType } from '../parts/variants.ts';
import { partValueProblem, readPlateColor, rememberRecentPerCards, resolveLang } from 'fence-kit';
import type { Lang } from 'fence-kit';
import { parseCompactPart, parseHoleToken, parseWireSpec } from './compact.ts';
import { parseNoteLine } from './notes.ts';
import {
  conflictingNames, resolveNoteTargets, resolveParts, resolveWires, validatePointAddress, validatePointName,
} from './points.ts';
import type { PointDef } from './points.ts';
import { validateExpandedPart } from './schema.ts';
import { CABLE_TYPE, HDMI_CABLE_TYPE, validateCable } from './cable.ts';
import { EMPTY_STYLE, mergeStyle, validateStyle } from './style.ts';

/** 列挙にある値ならその型で返す。列挙は types.ts の as const 配列なので、二重定義にならない。 */
const pick = <T extends string>(allowed: readonly T[], value: string | null): T | null =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
const MAX_YAML_MESSAGE = 120;

/** フェンスの一番外側に書けるキー。読めなかったときの案内はここから作る。 */
export const TOP_LEVEL_KEYS = ['title', 'points', 'board', 'style', 'parts', 'parts-list', 'view', 'lang', 'wires', 'nets', 'notes', 'expect'] as const;

/**
 * 読んだ結果。**`doc` は必ずある** — YAML が転んでも、読めた所は返す
 * (52 の docs/54「エディターを YAML の都合で止めない」)。読めなかった行は
 * `errors` に行番号つきで並ぶ。何も読めなければ中身の空な `doc` が返る。
 */
export type ParseResult = { readonly doc: FenceDocument; readonly errors: readonly FenceError[] };

const scalarText = (node: unknown): string | null =>
  isScalar(node) && typeof node.value === 'string' ? node.value : null;

const VIEW_HELP = 'view: の後に、囲みたい物を空白で区切って並べます (部品 U1、ボードに載った部品 U1.LED、ピン U1.IO15、穴 c12。例: view: U1.LED U1.WS2812)';

/** `view:` の値。1 行 (`U1.LED c12`) でも並び (`[U1.LED, c12]`) でもよい。読めなければ null。 */
function viewTargets(node: unknown): readonly string[] | null {
  if (isSeq(node)) {
    const items = node.items.map((item) => scalarText(item)?.trim() ?? '');
    return items.every((item) => item !== '' && !/\s/.test(item)) ? items : null;
  }
  const text = scalarText(node);
  return text === null ? null : text.split(/\s+/).filter(Boolean);
}

/**
 * フェンスの中身 (YAML) を検証済みのモデルに変換する。
 * エラーはすべて行番号つきで返し、読めた部分は捨てない。
 */
function readFence(source: string): ParseResult {
  const lineCounter = new LineCounter();
  // 重複キーは YAML のエラーにせず、こちらで部品 ID として報告する。
  const parsed = parseDocument(source, { lineCounter, uniqueKeys: false });

  const lineOf = (node: Node | Pair | null | undefined): number | null => {
    const range = (node as { range?: readonly [number, number, number] } | null)?.range;
    return range ? lineCounter.linePos(range[0]).line : null;
  };

  /**
   * **YAML が転んでも、そこで止めない。** `yaml` は転んだ行より前後の読めた所を
   * `contents` に残すので、読めた部品と配線はそのまま返し、読めなかった行だけ
   * 行番号つきで言う (52 の docs/54)。前は 1 か所でも転ぶと `doc: null` を返し、
   * 置く・動かす・消すが全部断られて**升目が空になっていた** (52 の docs/51 の姿)。
   */
  // yaml のメッセージはライブラリ側の文言。描画時にエスケープされる前提で載せる。
  /**
   * **同じ行は 1 件だけ。** yaml は 1 つの壊れ方を別の角度から 2 度言うことがある
   * (「Nested mappings…」と「Implicit keys…」)。帯は人が読む場所で件数に頭打ちが
   * あるので、2 件目は直す場所のある本物のエラーを押し出すだけになる。
   */
  const seen = new Set<number | null>();
  const errors: FenceError[] = parsed.errors.flatMap((error) => {
    const { line } = lineCounter.linePos(error.pos[0]);
    if (seen.has(line)) return [];
    seen.add(line);
    return [fenceError(
      `YAML の構文エラー: ${(error.message.split('\n')[0] ?? '').slice(0, MAX_YAML_MESSAGE)}`,
      line,
    )];
  });

  const parts: PartSpec[] = [];
  const wires: WireSpec[] = [];
  const notes: NoteSpec[] = [];
  const cables: CableSpec[] = [];
  let board: BoardSpec = DEFAULT_BOARD;
  // レールを自分で書いたか。書いていれば、あとから size を書かれても既定で潰さない。
  let boardRailsWritten = false;
  let style: StyleSpec = EMPTY_STYLE;
  let partsList: PartsListMode = DEFAULT_PARTS_LIST;
  let partsListWritten = false;
  let view: ViewSpec | null = null;
  let title: string | null = null;
  let lang: Lang | null = null;

  const points = new Map<string, PointDef>();

  /**
   * 点の名前は**全部読み終えてから**番地に置き換える。`points:` はフェンスの
   * どこに書いてもよく、部品より下に書かれていることもあるため。
   */
  const document = (): FenceDocument => {
    errors.push(...conflictingNames(points, parts));
    return {
      title,
      board,
      style,
      partsList,
      partsListWritten,
      view,
      lang,
      points: new Map([...points].map(([name, def]) => [name, def.addr])),
      parts: resolveParts(parts, points),
      wires: resolveWires(wires, points),
      notes: resolveNoteTargets(notes, points),
      cables,
    };
  };

  const contents = parsed.contents;
  if (contents === null) return { doc: document(), errors };
  if (!isMap(contents)) {
    // **読める所が 1 つも無くても、空の中身を返す。** ここで止めると、
    // 打ちかけのフェンスに最初の 1 つを置けない (52 の docs/54)。
    errors.push(fenceError(`フェンスの中身は ${TOP_LEVEL_KEYS.join(' / ')} のマップで書きます`, 1));
    return { doc: document(), errors };
  }

  // 点の名前は**部品を読む前に**揃えておく。1 行の記法は「番地に見える語は穴、
  // それ以外は値」で割っており、名前が穴だと分かっていないと値に紛れてしまう。
  // `points:` はフェンスのどこに書いてもよいので、そのための先読み。
  for (const pair of contents.items) {
    if (scalarText(pair.key) !== 'points') continue;
    collectPoints(pair.value as ParsedNode | null, {
      points, errors, lineOf, fallbackLine: lineOf(pair.key),
    });
  }
  const isPoint = (token: string): boolean => points.has(token);

  for (const pair of contents.items) {
    const key = scalarText(pair.key) ?? '';
    const line = lineOf(pair.key);

    if (key === 'title') {
      const written = scalarText(pair.value);
      // 題は 1 行のスカラー。折り返さないので、長い題は切って `…` を残す。
      // 数字だけの題 (`title: 555`) は YAML が数値にするので字として届かない。
      // 注釈の字と同じ案内を添える (片方だけ案内が無いと揃わない)。
      if (written === null) {
        errors.push(fenceError('title は 1 行の文字列で書きます (数字だけのときは "555" のように囲みます)', line));
      } else title = clampText(written.trim(), LIMITS.titleLength);
    } else if (key === 'points') {
      // 先読みで済ませてある。
    } else if (key === 'board') {
      const collected = collectBoard(pair.value as ParsedNode | null, board, boardRailsWritten, errors, lineOf, line);
      board = collected.spec;
      boardRailsWritten = collected.railsWritten;
    } else if (key === 'style') {
      const node = pair.value as ParsedNode | null;
      const validated = validateStyle(node?.toJSON() as unknown, line);
      // 2 回書かれたら重ねる (board と同じ)。置き換えると先の指定が黙って消える。
      style = mergeStyle(style, validated.value);
      // 理由はそれを書いた項目の行に付ける (style: の行だけを指しても直す場所が分からない)。
      const keyLine = styleKeyLines(node, lineOf);
      errors.push(
        ...validated.messages.map((item) => {
          const at = (item.key === null ? null : keyLine.get(item.key)) ?? line;
          return item.notice === true ? notice(item.message, at) : fenceError(item.message, at);
        }),
      );
    } else if (key === 'parts-list') {
      const mode = pick(PARTS_LIST_MODES, scalarText(pair.value));
      // 読めなかったときは直前の値のまま (board と同じ、後勝ちだが不正値では上書きしない)。
      if (mode) { partsList = mode; partsListWritten = true; } else errors.push(fenceError('parts-list は below・symbols・none のどれかです', lineOf(pair.value as Node) ?? line));
    } else if (key === 'view') {
      const targets = viewTargets(pair.value);
      if (view !== null) errors.push(fenceError('view: が 2 回書かれています (囲みたい物は 1 つの view: に並べます)', line));
      else if (targets === null || targets.length === 0) errors.push(fenceError(VIEW_HELP, line));
      else if (targets.length > LIMITS.viewTargets) errors.push(fenceError(`view: に並べられるのは ${LIMITS.viewTargets} 個までです`, line));
      else view = { targets, line };
    } else if (key === 'lang') {
      const resolved = resolveLang(undefined, scalarText(pair.value));
      if (resolved.error !== null) errors.push(fenceError(resolved.error, line));
      else lang = resolved.lang;
    } else if (key === 'parts') {
      collectParts(pair.value as ParsedNode | null, { parts, cables, errors, lineOf, isPoint });
    } else if (key === 'wires') {
      collectWires(pair.value as ParsedNode | null, { wires, errors, lineOf });
    } else if (key === 'notes') {
      collectNotes(pair.value as ParsedNode | null, { notes, errors, lineOf, source });
    } else if (key === 'nets') {
      // 意図したつながり。突き合わせるのはネットリストを組んだ後 (fence-kit の netProblems。52 の docs/223)。
    } else if (key === 'expect') {
      // 想定どおりのお知らせ。読むのは描いた後 (fence-kit の applyExpectations。52 の docs/145)。
    } else {
      errors.push(
        fenceError(`知らないキーです: ${safeToken(key)} (${TOP_LEVEL_KEYS.join(' / ')} が使えます)`, line, key),
      );
    }
  }

  return { doc: document(), errors };
}

type LineOf = (node: Node | Pair | null | undefined) => number | null;

/** `points:` は「名前: 番地」のマップ。番地が正しいかは、使った側で見る。 */
function collectPoints(
  node: ParsedNode | null,
  context: { points: Map<string, PointDef>; errors: FenceError[]; lineOf: LineOf; fallbackLine: number | null },
): void {
  const { points, errors, lineOf, fallbackLine } = context;
  if (!isMap(node)) {
    errors.push(fenceError('points は「名前: 番地」のマップで書きます', lineOf(node) ?? fallbackLine));
    return;
  }

  for (const pair of node.items) {
    const name = scalarText(pair.key);
    const line = lineOf(pair.key) ?? fallbackLine ?? 1;
    if (points.size >= LIMITS.points) {
      errors.push(fenceError(`点は ${LIMITS.points} 個までです。ここから先は読んでいません`, line));
      return;
    }
    if (name === null) {
      errors.push(fenceError('点の名前は文字列で書きます', line));
      continue;
    }

    const bad = validatePointName(name, line);
    if (bad) {
      errors.push(bad);
      continue;
    }
    if (points.has(name)) {
      errors.push(fenceError(`点 ${safeToken(name)} が二重に定義されています`, line));
      continue;
    }

    const addr = scalarText(pair.value);
    if (addr === null) {
      errors.push(fenceError(`点 ${safeToken(name)} の値は穴番地で書きます`, line));
      continue;
    }
    // 読めない番地は**登録しない**。置き換えてしまうと、使った行の報告が
    // 書いていない綴りを名指すことになる。登録しなければ、使った行は
    // 「そんな穴はありません」と自分の言葉で言える。
    const badAddress = validatePointAddress(name, addr, lineOf(pair.value as Node) ?? line);
    if (badAddress) {
      errors.push(badAddress);
      continue;
    }
    points.set(name, { addr, line });
  }
}

/** 書かれたままの字。**引用符も含めて**返す (書き戻しで綴りを変えないため)。 */
const rawText = (node: unknown, source: string): string | null => {
  const range = (node as { range?: readonly [number, number, number] } | null)?.range;
  return range ? source.slice(range[0], range[1]) : null;
};

/**
 * 注釈を読む。**`text` だけが「1 項目のマップ」**で来る。
 * YAML のプレーンスカラーには `: ` を書けないので、
 * `- text a5 "R1: resistor …"` は黙ってマップとして読まれてエラーにもならない。
 * 字を値の側に置けば、引用が要るかどうかを YAML 自身に決めさせられる。
 */
function collectNotes(
  node: ParsedNode | null,
  context: { notes: NoteSpec[]; errors: FenceError[]; lineOf: LineOf; source: string },
): void {
  const { notes, errors, lineOf, source } = context;
  if (!isSeq(node)) {
    errors.push(fenceError('notes は「- circle R1」のように並べたリストで書きます', lineOf(node)));
    return;
  }

  for (const item of node.items) {
    const line = lineOf(item as Node) ?? 1;
    if (notes.length >= LIMITS.notes) {
      errors.push(fenceError(`注釈は ${LIMITS.notes} 個までです。ここから先は描いていません`, line));
      return;
    }

    const scalar = scalarText(item);
    if (scalar !== null) {
      push(parseNoteLine(scalar, null, line));
      continue;
    }

    // `- text a5 blue: ここで分圧する` は 1 項目のマップとして読まれる。
    if (isMap(item) && item.items.length === 1) {
      const pair = item.items[0];
      const head = scalarText(pair?.key);
      const text = scalarText(pair?.value);
      if (head !== null && text !== null) {
        // 本文は書かれたまま控える (引用符も含めて)。
        push(parseNoteLine(head, text, lineOf(pair?.key) ?? line, rawText(pair?.value, source) ?? text));
        continue;
      }
      // 数字だけの字 (`- text a5: 100`) は YAML が数値にするので、字として届かない。
      // 「形で書きます」だけだと、囲めば直ることに気づけない。
      if (head !== null && isScalar(pair?.value)) {
        errors.push(fenceError(
          '注釈の字は文字列で書きます (数字だけのときは "100" のように囲みます)',
          lineOf(pair?.key) ?? line,
        ));
        continue;
      }
    }

    errors.push(fenceError('注釈は「- circle R1」か「- text a5: 字」の形で書きます', line));
  }

  function push(result: Result<NoteSpec>): void {
    if (result.ok) notes.push(result.value);
    else errors.push(result.error);
  }
}

const SIZE_LIST = BOARD_SIZES.join(' / ');

/**
 * 読んだ `board:` と、**レールをどこかで自分で書いたか**。
 * サイズの既定でレールを上書きしてよいのは書いていないときだけなので、
 * `board:` が 2 回書かれても消えないように持ち越す。
 */
type CollectedBoard = { readonly spec: BoardSpec; readonly railsWritten: boolean };

/**
 * `board:` はサイズだけのスカラーでも、サイズと印字のマップでも書ける。
 * 読めなかった項目は直前の値のまま報告する (書けたところは捨てない)。
 * キーが 2 回書かれたときは parts と同じく後勝ちで重ねる。
 *
 * **レールの有無はサイズと直交**で、`rails` を書けばどのサイズにも付けられ、
 * `rails: none` でどのサイズからも外せる。サイズが決めるのは書かなかったときの既定だけ。
 */
function collectBoard(
  node: ParsedNode | null,
  current: BoardSpec,
  wroteRails: boolean,
  errors: FenceError[],
  lineOf: LineOf,
  fallbackLine: number | null,
): CollectedBoard {
  const kept = { spec: current, railsWritten: wroteRails };

  const scalar = scalarText(node);
  if (scalar !== null) {
    const size = pick(BOARD_SIZES, scalar);
    // 自分で書いたレールは、あとからサイズを書き換えても残す。
    if (size) return { ...kept, spec: { ...current, size, rails: wroteRails ? current.rails : defaultRails(size) } };
    errors.push(fenceError(`board は ${SIZE_LIST} です`, lineOf(node) ?? fallbackLine));
    return kept;
  }

  if (!isMap(node)) {
    errors.push(
      fenceError(`board は ${SIZE_LIST} か、size / rails / letters / numbers / stack のマップで書きます`, lineOf(node) ?? fallbackLine),
    );
    return kept;
  }

  let spec = current;
  let sizeWritten = false;
  let railsWritten = wroteRails;

  for (const pair of node.items) {
    const key = scalarText(pair.key) ?? '';
    const keyLine = lineOf(pair.key) ?? fallbackLine;
    const value = scalarText(pair.value);

    if (key === 'size') {
      const size = pick(BOARD_SIZES, value);
      if (size) {
        spec = { ...spec, size };
        sizeWritten = true;
      } else errors.push(fenceError(`board の size は ${SIZE_LIST} です`, keyLine));
    } else if (key === 'rails') {
      const order = value === 'none' ? null : railOrder(value ?? '');
      if (order || value === 'none') {
        spec = { ...spec, rails: order };
        railsWritten = true;
      } else {
        errors.push(
          fenceError(
            'board の rails は "+--+" のように 4 文字か none で書きます (上下それぞれ + と - を 1 つずつ)',
            keyLine,
          ),
        );
      }
    } else if (key === 'letters') {
      const letters = pick(LETTER_CASES, value);
      if (letters) spec = { ...spec, letters };
      else errors.push(fenceError('board の letters は lower か upper です', keyLine));
    } else if (key === 'stack') {
      // 数は YAML の数として来る (`stack: 2`)。引用した字 (`"2"`) も同じに読む。
      const raw = isScalar(pair.value) ? pair.value.value : null;
      const stack = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : Number.NaN;
      if (Number.isInteger(stack) && stack >= 1 && stack <= MAX_STACK) spec = { ...spec, stack };
      else errors.push(fenceError(`board の stack は継ぐ枚数で、1〜${MAX_STACK} の整数です`, keyLine));
    } else if (key === 'numbers') {
      const numbers = pick(COLUMN_NUMBERS, value);
      if (numbers) spec = { ...spec, numbers };
      else errors.push(fenceError('board の numbers は every-5 か all です', keyLine));
    } else {
      errors.push(
        fenceError(`board の知らないキーです: ${safeToken(key)} (size / rails / letters / numbers / stack が使えます)`, keyLine),
      );
    }
  }

  // サイズだけ書き換えたなら、レールもそのサイズの実物に合わせる (mini は無し、それ以外は有り)。
  // rails を書けばそちらが勝つので、同じマップの中でも別の board: でも、書く順は問わない。
  if (sizeWritten && !railsWritten) spec = { ...spec, rails: defaultRails(spec.size) };
  return { spec, railsWritten };
}

/** style のマップの、項目名 → その項目が書かれた行。 */
function styleKeyLines(node: ParsedNode | null, lineOf: LineOf): Map<string, number> {
  const lines = new Map<string, number>();
  if (!isMap(node)) return lines;

  for (const pair of node.items) {
    const key = scalarText(pair.key);
    const line = lineOf(pair.key);
    if (key !== null && line !== null) lines.set(key, line);
  }
  return lines;
}

function collectParts(
  node: ParsedNode | null,
  context: {
    parts: PartSpec[]; cables: CableSpec[]; errors: FenceError[]; lineOf: LineOf; isPoint: (token: string) => boolean;
  },
): void {
  const { parts, cables, errors, lineOf, isPoint } = context;
  if (!isMap(node)) {
    errors.push(fenceError('parts は「ID: 内容」のマップで書きます', lineOf(node)));
    return;
  }

  // parts: が 2 回書かれることがある (uniqueKeys: false) ので、
  // これまでに読めた部品も含めて重複を見る。
  const seen = new Set([...parts, ...cables].map((part) => part.id));
  for (const pair of node.items) {
    const id = scalarText(pair.key);
    const line = lineOf(pair.key) ?? 1;
    if (parts.length >= LIMITS.parts) {
      errors.push(fenceError(`部品は ${LIMITS.parts} 個までです。ここから先は描いていません`, line));
      return;
    }
    if (id === null) {
      errors.push(fenceError('部品の ID は文字列で書きます', line));
      continue;
    }
    if (!isReferenceable(id)) {
      errors.push(
        fenceError(
          `部品 ID ${safeToken(id)} は使えません (英数字と _ - だけの ${LIMITS.idLength} 文字まで)`,
          line,
        ),
      );
      continue;
    }
    if (seen.has(id)) {
      errors.push(fenceError(`部品 ${safeToken(id)} が二重に定義されています`, line));
      continue;
    }
    seen.add(id);

    const compact = scalarText(pair.value);
    if (compact !== null) {
      const result = parseCompactPart(id, compact, line, isPoint);
      if (!result.ok) {
        errors.push(result.error);
        continue;
      }
      parts.push(result.value);
      // 描けた部品は残したまま、使われなかった指定だけを同じ行で言う
      // (マップ形式の expandPart と同じ立て付け)。
      errors.push(...(result.value.notes ?? []).map((item) => notice(`部品 ${safeToken(id)}: ${item}`, line)));
      continue;
    }

    if (isMap(pair.value)) {
      // **USB と HDMI のケーブルは基板にも帯にも置かない部品**なので、部品とは別の列に集める。
      const raw = pair.value.toJSON() as Record<string, unknown>;
      if (raw.type === CABLE_TYPE || raw.type === HDMI_CABLE_TYPE) {
        const cable = validateCable(id, raw, line);
        if (cable.ok) cables.push(cable.value);
        else errors.push(fenceError(`部品 ${safeToken(id)}: ${cable.message}`, line, cable.token));
        continue;
      }
      const expanded = expandPart(id, pair.value.toJSON() as unknown, line);
      if (expanded.ok) {
        parts.push(expanded.value);
        // 描けた部品は残したまま、使われなかった指定だけを同じ行で言う。
        errors.push(...expanded.notes);
      } else errors.push(expanded.error);
      continue;
    }

    errors.push(fenceError(`部品 ${safeToken(id)} の内容は 1 行の文字列かマップで書きます`, line));
  }
}

function expandPart(id: string, raw: unknown, line: number) {
  const validated = validateExpandedPart(raw);
  if (!validated.ok) {
    return { ok: false as const, error: fenceError(`部品 ${safeToken(id)}: ${validated.message}`, line) };
  }

  const { at, label, value, pins, holes, turn, color, model, size } = validated.value;
  const { type, variant, problem } = splitPartType(validated.value.type);
  if (problem) return { ok: false as const, error: fenceError(`部品 ${safeToken(id)}: ${problem}`, line) };
  // 基板の色は 1 行の記法と同じ読み方 (`readPlateColor`)。型番は値かラベルに書かれている。
  if (color !== null) {
    const model = (value ?? label ?? '').split(/\s+/).filter(Boolean);
    const plate = readPlateColor(safeToken(id), type, variant, [...model, color]);
    if (plate.color === null) {
      return { ok: false as const, error: fenceError(`部品 ${safeToken(id)}: color は色の名前か #RRGGBB です (今は ${safeToken(color)})`, line, color) };
    }
    if (plate.refusal !== null) return { ok: false as const, error: fenceError(`部品 ${safeToken(id)}: ${plate.refusal}`, line, color) };
  }
  // **読めない値を既定で埋めない** (1 行の記法と同じ所で断る)。
  const refused = partValueProblem(type, value);
  if (refused !== null) {
    return { ok: false as const, error: fenceError(`部品 ${safeToken(id)}: ${refused}`, line, value ?? undefined) };
  }
  return {
    ok: true as const,
    value: {
      id, type, written: validated.value.type, variant,
      // マップ形式は `@` を書かない (項目で書く形なので)。
      holes: holes.map(parseHoleToken), turn, value, label, at, pins, color, model, size,
      anchored: false, labelTagged: false, block: true, line,
    } satisfies PartSpec,
    // 「描けたが使われなかった指定」はお知らせ。部品そのものは今までどおり描く。
    notes: validated.notes.map((item) => notice(`部品 ${safeToken(id)}: ${item}`, line)),
  };
}

function collectWires(
  node: ParsedNode | null,
  context: { wires: WireSpec[]; errors: FenceError[]; lineOf: LineOf },
): void {
  const { wires, errors, lineOf } = context;
  if (!isSeq(node)) {
    errors.push(fenceError('wires は「- 端点 -- 端点」を並べたリストで書きます', lineOf(node)));
    return;
  }

  for (const item of node.items) {
    const text = scalarText(item);
    const line = lineOf(item as Node) ?? 1;
    if (wires.length >= LIMITS.wires) {
      errors.push(fenceError(`配線は ${LIMITS.wires} 本までです。ここから先は描いていません`, line));
      return;
    }
    if (text === null) {
      errors.push(fenceError('配線は 1 行の文字列で書きます', line));
      continue;
    }
    const result = parseWireSpec(text, line);
    if (!result.ok) {
      errors.push(result.error);
      continue;
    }

    // つないで書いた 1 行は区間ごとに開かれるので、**開いたあとの数で頭を打たせる**。
    // 行の数だけ見ていると、1 行に端点を 2 万個並べたフェンスが上限を素通りして
    // 図が 2 万本になる (実測で描画に 19.6 秒。同期処理なので拡張ホストが止まる)。
    const room = LIMITS.wires - wires.length;
    wires.push(...result.value.slice(0, room));
    if (result.value.length > room) {
      errors.push(fenceError(`配線は ${LIMITS.wires} 本までです。ここから先は描いていません`, line));
      return;
    }
  }
}

/**
 * 読んだ結果は**直前の 2 本文ぶん覚える** (`rememberRecent`。部品カードの表ごとに分けて。52 の docs/158)。マップの試し当ては
 * 1 回のうちに同じ本文を何度も読むので、そのたびに YAML を通すと拡張ホストが
 * 埋まる (52 の docs/27 の実測)。**答えは読み取り専用**で、呼ぶ側に書き換える所は無い。
 */
export const parseFence = rememberRecentPerCards(readFence);
