import { LineCounter, isMap, isScalar, parseDocument } from 'yaml';
import type { Node, Pair } from 'yaml';
import { fenceError, notice, safeToken } from '../errors.ts';
import { DEFAULT_BOARD, DEFAULT_BOARD_SIZE, MATERIALS, parseMaterial, parseThickness, resolveBoard, resolveGrid, resolveSilk, SILK_WORDS } from '../model/board.ts';
import { isLandColor, isPlateColor, landNames, plateNames } from '../render/finish.ts';
import { boardNames } from '../model/catalog.ts';
import { LIMITS, clampText } from '../limits.ts';
import { parsePartLine } from './parts.ts';
import { USB_CABLE_TYPE, readUsbCable, rememberRecentPerCards, resolveLang } from 'fence-kit';
import type { Lang } from 'fence-kit';
import { parseWireChain } from './wires.ts';
import { EMPTY_STYLE, parseStyle } from './style.ts';
import { parseNoteLine } from './notes.ts';
import { parseDevice } from './devices.ts';
import { isMappedPart, parseMappedPart } from './mappedPart.ts';
import { isReferenceable } from '../limits.ts';
import { isAddressSpelling } from '../model/address.ts';
import { isSeq } from 'yaml';
import { TOP_LEVEL_KEYS } from '../types.ts';
import type {
  BoardMaterial, Board, DeviceSpec, FenceDocument, FenceError, NoteSpec, PartSpec, PointSpec, StyleSpec, UnusedSpec, WireSpec,
  CableSpec, ViewSpec,
} from '../types.ts';

/** yaml のメッセージはライブラリ側の文言なので、載せる長さを切る。 */
const MAX_YAML_MESSAGE = 120;

const BOARD_HINT = `board: は穴数を 列x行 で書くか (例: board: 25x15)、`
  + `基板の名前を書きます (${boardNames().join(' / ')})。`
  + `上限は ${LIMITS.cols}x${LIMITS.rows} です`;

/** `board:` をマップで書いたときに置ける項目。 */
const BOARD_KEYS = ['size', 'grid', 'silk', 'slots', 'color', 'land', 'h', 'material'] as const;

/** `on` / `off` は YAML 1.2 では字。`style:` と同じ受け方を board にも与える。 */
const FLAG_WORDS: Record<string, boolean> = { on: true, off: false };

/**
 * 読んだ結果。**`doc` は必ずある** — YAML が転んでも、`board:` が書かれて
 * いなくても、読めた所は返す (52 の docs/54「エディターを YAML の都合で
 * 止めない」)。読めなかった行は `errors` に行番号つきで並ぶ。
 */
export type ParseResult = { readonly doc: FenceDocument; readonly errors: readonly FenceError[] };

/** 何も読めなかったときに返す中身。基板だけは既定のものを持つ。 */
const emptyDocument = (): FenceDocument => ({
  board: DEFAULT_BOARD, boardName: null, title: null, lang: null, parts: [], wires: [], points: [], unused: [], shorted: [], style: EMPTY_STYLE, notes: [], devices: [], cables: [],
});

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

const scalarText = (node: unknown): string | null => {
  if (!isScalar(node)) return null;
  if (typeof node.value === 'string') return node.value;
  // **数に読まれた綴りは元の字面で返す。** 英字が 0 の番地 (`09` `01`。縁のパッドの列や、
  // 下から数える基板の外の行) は数字だけなので、YAML が 9 や 1 に読んで先頭の 0 が落ちる。
  if (typeof node.value === 'number') return node.source ?? String(node.value);
  return null;
};

/**
 * **書かれたとおりの綴り**を元の字面から切り出す。解決後の値では駄目で、
 * `0x18` は YAML が 16 進の 24 として読むので、そのまま名指すと
 * **行のどこにも無い綴り**を指すことになり、印 (`locate`) も付かなくなる。
 * `1.10` が `1.1` に丸まるのも同じ穴。
 */
const writtenText = (node: unknown, source: string): string | null => {
  const range = (node as { range?: readonly [number, number, number] } | null)?.range;
  if (!range) return null;
  const text = source.slice(range[0], range[1]).trim();
  return text === '' ? null : text;
};

/**
 * フェンスの中身 (YAML) を読む。エラーはすべて行番号つきで返す。
 *
 * **Phase 1 で読むのは `board:` だけ。** 残りのキーは語彙として認めるが
 * 中身を見ない (見られるようになった Phase で足す)。知らないキーを名指すのは
 * ここから始める — 綴り間違いが黙って無視されるのが一番たちが悪い。
 */
function readFence(source: string): ParseResult {
  if (source.trim() === '') {
    // **空でも基板は返す。** ここで止めると、書き始める前からエディタが動かない。
    return { doc: emptyDocument(), errors: [fenceError('perfboard フェンスが空です (board: から書き始めます)', null)] };
  }

  const lineCounter = new LineCounter();
  // 重複キーは YAML のエラーにせず、こちらで名指して報告する
  // (どのキーが 2 つあるのかを、こちらの言葉で言うため)。
  const parsed = parseDocument(source, { lineCounter, uniqueKeys: false });

  const lineOf = (node: Node | Pair | null | undefined): number | null => {
    const range = (node as { range?: readonly [number, number, number] } | null)?.range;
    return range ? lineCounter.linePos(range[0]).line : null;
  };

  const root = parsed.contents;
  // **中身が始まる行を指す。** 1 行目に決め打つと、先頭が注釈のときに
  // 何も書いていない行を名指すことになる。
  const contentLine = lineOf(root as Node | null);

  /**
   * **YAML が転んでも、そこで止めない。** `yaml` は転んだ行より前後の読めた所を
   * `contents` に残すので、読めた部品と配線はそのまま返し、読めなかった行だけ
   * 行番号つきで言う (52 の docs/54)。
   */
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

  if (!isMap(root)) {
    errors.push(fenceError('フェンスの一番外側は `キーと値` の並びにします (`board: ...` から)', contentLine));
    return { doc: emptyDocument(), errors };
  }
  const parts: PartSpec[] = [];
  const devices: DeviceSpec[] = [];
  const cables: CableSpec[] = [];
  const wires: WireSpec[] = [];
  const points: PointSpec[] = [];
  const unused: UnusedSpec[] = [];
  const shorted: UnusedSpec[] = [];
  let board: Board | null = null;
  let boardName: string | null = null;
  let title: string | null = null;
  let lang: Lang | null = null;
  let view: ViewSpec | null = null;
  let style: StyleSpec = EMPTY_STYLE;
  let styleWritten = false;
  const notes: NoteSpec[] = [];
  let notesWritten = false;
  let boardWritten = false;
  let titleWritten = false;
  let partsWritten = false;
  let partsNode: { readonly node: unknown; readonly keyLine: number | null } | null = null;
  let wiresWritten = false;
  let pointsWritten = false;
  let unusedWritten = false;
  let shortedWritten = false;

  /** `wires:` は 1 行に 1 続きの並び。読めた配線は捨てない。 */
  const readWires = (node: unknown, keyLine: number | null): void => {
    if (!isSeq(node)) {
      errors.push(fenceError('wires: は `- 穴 -- 穴` の並びにします', keyLine));
      return;
    }
    for (const item of node.items) {
      const line = lineOf(item as Node);
      const written = scalarText(item);
      if (written === null) {
        errors.push(fenceError('配線は 1 行に 1 本書きます (例: - b7 -- c5)', line));
        continue;
      }
      const result = parseWireChain(written);
      if (!result.ok) {
        errors.push({ ...result.error, line });
        continue;
      }
      wires.push(...result.value.map((wire) => ({ ...wire, line })));
    }
  };

  /** `notes:` は 1 行 1 つの並び。回路には関わらないので、落ちても図は出る。 */
  const readNotes = (node: unknown, keyLine: number | null): void => {
    if (!isSeq(node)) {
      errors.push(fenceError('notes: は `- mark b3` のような並びにします', keyLine));
      return;
    }
    for (const item of node.items) {
      const line = lineOf(item as Node);
      if (notes.length >= LIMITS.notes) {
        errors.push(fenceError(`注釈が多すぎます (${LIMITS.notes} 個まで)`, line));
        break;
      }
      const written = scalarText(item);
      if (written !== null) {
        const result = parseNoteLine(written, null);
        if (!result.ok) errors.push({ ...result.error, line });
        else notes.push({ ...result.value, line });
        continue;
      }

      // **`- text c3 red: ここから電源` は 1 項目のマップとして読まれる。**
      // YAML のプレーンスカラーにはコロンと空白の並びを書けないので、字は値の側に
      // 置く (引用が要るかどうかを YAML が決める)。3 つのフェンスで同じ形。
      if (isMap(item) && item.items.length === 1) {
        const pair = item.items[0];
        const head = scalarText(pair?.key);
        const text = scalarText(pair?.value);
        const at = lineOf(pair?.key as Node) ?? line;
        if (head !== null && text !== null) {
          // 本文は書かれたまま控える (引用符も含めて)。
        const result = parseNoteLine(head, text, writtenText(pair?.value, source) ?? text);
          if (!result.ok) errors.push({ ...result.error, line: at });
          else notes.push({ ...result.value, line: at });
          continue;
        }
        // 数字だけの字 (`- text c3: 100`) は YAML が数値にするので字として届かない。
        // 「形で書きます」だけだと、囲めば直ることに気づけない。
        if (head !== null) {
          errors.push(fenceError('注釈の字は文字列で書きます (数字だけのときは "100" のように囲みます)', at));
          continue;
        }
      }

      errors.push(fenceError('注釈は「- mark b3」か「- text b3: 字」の形で書きます', line));
    }
  };

  /**
   * `points:` は「名前 → 番地」の並び。**番地の代わりに書ける名前**を作るだけで、
   * 図には出ない (出るのはネットリストの名前として)。
   */
  const readPoints = (node: unknown, keyLine: number | null): void => {
    if (!isMap(node)) {
      errors.push(fenceError('points: は `名前: 番地` の並びにします', keyLine));
      return;
    }
    for (const item of node.items) {
      const line = lineOf((item.value ?? item.key) as Node);
      const name = scalarText(item.key);
      const written = scalarText(item.value);
      if (name === null || written === null) {
        errors.push(fenceError('points: は `名前: 番地` の形で書きます (例: VCC: a1)', line));
        continue;
      }
      if (points.length >= LIMITS.points) {
        errors.push(fenceError(`points: が多すぎます (${LIMITS.points} 個まで)`, line));
        break;
      }
      if (!isReferenceable(name)) {
        errors.push(fenceError(`点の名前に使えません: ${safeToken(name)}`, line, name));
        continue;
      }
      // **番地の綴りを名前にしない。** `b3: c5` と書けてしまうと、`b3` が
      // どちらを指すのか読む人にも処理にも決まらなくなる。
      if (isAddressSpelling(name)) {
        errors.push(fenceError(`番地と同じ綴りは点の名前にできません: ${safeToken(name)}`, line, name));
        continue;
      }
      if (points.some((point) => point.name === name)) {
        errors.push(fenceError(`点の名前が重なっています: ${safeToken(name)}`, line, name));
        continue;
      }
      points.push({ name, written, line });
    }
  };

  /**
   * `unused:` は**意図して使わないピン**の並び (`[J1.D+, J1.D-]`)。ERC の「どこにもつながっていない」から
   * 外すだけで、図には出ない。ピンが部品にあるかは ERC が見る (綴りの誤りを黙って通さない)。
   */
  const readUnused = (node: unknown, keyLine: number | null): void => {
    if (!isSeq(node)) {
      errors.push(fenceError('unused: は `[J1.D+, J1.D-]` か `- J1.D+` の並びにします', keyLine));
      return;
    }
    for (const item of node.items) {
      const line = lineOf(item as Node) ?? keyLine;
      const ref = scalarText(item);
      if (ref === null || !/^[^.\s]+\..+$/.test(ref)) {
        errors.push(fenceError('unused: は `部品の名前.ピンの名前` で書きます (例: J1.D+)', line, ref ?? undefined));
        continue;
      }
      if (unused.length >= LIMITS.unused) {
        errors.push(fenceError(`unused: が多すぎます (${LIMITS.unused} 個まで)`, line));
        break;
      }
      if (unused.some((entry) => entry.ref === ref)) continue;
      unused.push({ ref, line });
    }
  };

  /**
   * `shorted:` は**意図して短絡した部品**の並び (`[J2]`)。ピンが全部同じネットに来る部品 (中心導体と
   * シェルを線でつないだ SMA の Short など) を、ERC の短絡のお知らせから外す。図には出ない。
   */
  const readShorted = (node: unknown, keyLine: number | null): void => {
    if (!isSeq(node)) {
      errors.push(fenceError('shorted: は `[J2]` か `- J2` の並びにします', keyLine));
      return;
    }
    for (const item of node.items) {
      const line = lineOf(item as Node) ?? keyLine;
      const id = scalarText(item);
      if (id === null || !isReferenceable(id)) {
        errors.push(fenceError('shorted: は部品の名前で書きます (例: J2)', line, id ?? undefined));
        continue;
      }
      if (shorted.length >= LIMITS.shorted) {
        errors.push(fenceError(`shorted: が多すぎます (${LIMITS.shorted} 個まで)`, line));
        break;
      }
      if (shorted.some((entry) => entry.ref === id)) continue;
      shorted.push({ ref: id, line });
    }
  };

  /**
   * `parts:` は「名前 → 部品 1 行」の並び。**読めた部品は捨てない** ので、
   * 落ちた行だけを報告して残りは通す。
   */
  const readParts = (node: unknown, keyLine: number | null): void => {
    if (!isMap(node)) {
      errors.push(fenceError('parts: は `名前: 部品 穴 穴 値` の並びにします', keyLine));
      return;
    }
    // **同じ名前は 1 つだけ。** YAML の重複キーは読み飛ばさせている
    // (`uniqueKeys: false`) ので、ここで見ないと部品と機器が同じ名前で並び、
    // ネットリストに同じピンの名前が 2 つ載る — 突き合わせの相手が壊れる。
    const ids = new Set<string>();
    for (const item of node.items) {
      const id = scalarText(item.key);
      const line = lineOf((item.value ?? item.key) as Node);
      if (id === null) {
        errors.push(fenceError('部品の名前は文字で書きます', lineOf(item.key as Node)));
        continue;
      }
      if (ids.has(id)) {
        errors.push(fenceError(`部品の名前が重なっています: ${safeToken(id)}`, line, id));
        continue;
      }
      ids.add(id);
      // **入れ子は、ピンの名前の並びを持つ物** — 基板の外の機器と、`pins:` を書く `dipN` `sipN`。
      if (isMap(item.value)) {
        const entries = (item.value as { toJSON?: () => unknown }).toJSON?.() as Record<string, unknown> | undefined;
        // **USB ケーブルは基板にも帯にも置かない部品**なので、機器とは別の列に集める (52 の docs/157)。
        if (entries?.type === USB_CABLE_TYPE) {
          const cable = readUsbCable(entries, safeToken);
          if (cable.ok) {
            const label = cable.label === null ? null : clampText(cable.label, LIMITS.labelLength);
            cables.push({ id, partId: cable.partId, far: cable.far, label, size: cable.size, line });
          } else errors.push(fenceError(`${safeToken(id)}: ${cable.message}`, line, cable.token));
          continue;
        }
        if (isMappedPart(entries)) {
          // 行は**名前の行** (編集がブロックの頭として使う)。
          const at = lineOf(item.key as Node);
          const mapped = parseMappedPart(id, entries, board ?? DEFAULT_BOARD);
          if (mapped.ok) parts.push({ ...mapped.value, line: at });
          else errors.push({ ...mapped.error, line: at });
          continue;
        }
        const device = parseDevice(id, entries ?? {});
        if (!device.ok) {
          errors.push({ ...device.error, line });
          continue;
        }
        devices.push({ ...device.value, line });
        continue;
      }

      const written = scalarText(item.value);
      if (written === null) {
        errors.push(fenceError(`${safeToken(id)} の中身が書かれていません (例: resistor b3 b7 10k)`, line));
        continue;
      }
      const result = parsePartLine(id, written, board ?? DEFAULT_BOARD);
      if (!result.ok) {
        errors.push({ ...result.error, line });
        continue;
      }
      parts.push({ ...result.value, line });
    }
  };

  for (const pair of root.items) {
    const key = scalarText(pair.key);
    if (key === null) {
      errors.push(fenceError('キーは文字で書きます', lineOf(pair.key as Node)));
      continue;
    }
    if (!(TOP_LEVEL_KEYS as readonly string[]).includes(key)) {
      const known = TOP_LEVEL_KEYS.join(' / ');
      errors.push(fenceError(`知らないキーです: ${safeToken(key)} (書けるのは ${known})`, lineOf(pair.key as Node), key));
      continue;
    }
    if (key === 'parts') {
      const keyLine = lineOf(pair.key as Node);
      if (partsWritten) {
        // board: が 2 つあると言うのに parts: は黙って混ぜる、では
        // 「置き換えたはず」と思った人に両方描かれた図が出る。
        errors.push(fenceError('parts: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      partsWritten = true;
      // **基板を読んでから読む** (番地らしさを基板の大きさで見るため)。`parts:` が
      // `board:` より先に書かれていても同じに読む。報告は行番号で並べ直される。
      partsNode = { node: pair.value, keyLine };
      continue;
    }
    if (key === 'title') {
      const at = lineOf((pair.value ?? pair.key) as Node);
      if (titleWritten) {
        errors.push(fenceError('title: が 2 つあります (題は 1 つです)', at, key));
        continue;
      }
      titleWritten = true;
      const written = scalarText(pair.value);
      if (written === null) {
        errors.push(fenceError('title: には図の題を 1 行で書きます', at));
        continue;
      }
      // **空の題は無題**。`""` をそのまま通すと、題の帯だけ空けて何も書かれない
      // 空白が基板の上に残る。
      title = written.trim() === '' ? null : written;
      continue;
    }
    if (key === 'view') {
      const at = lineOf((pair.value ?? pair.key) as Node);
      const targets = viewTargets(pair.value);
      if (view !== null) errors.push(fenceError('view: が 2 回書かれています (囲みたい物は 1 つの view: に並べます)', at, key));
      else if (targets === null || targets.length === 0) errors.push(fenceError(VIEW_HELP, at));
      else if (targets.length > LIMITS.viewTargets) errors.push(fenceError(`view: に並べられるのは ${LIMITS.viewTargets} 個までです`, at));
      else view = { targets, line: at };
      continue;
    }
    if (key === 'lang') {
      const resolved = resolveLang(undefined, scalarText(pair.value));
      if (resolved.error !== null) errors.push(fenceError(resolved.error, lineOf((pair.value ?? pair.key) as Node)));
      else lang = resolved.lang;
      continue;
    }
    if (key === 'style') {
      const at = lineOf((pair.value ?? pair.key) as Node);
      if (styleWritten) {
        errors.push(fenceError('style: が 2 つあります (1 つにまとめます)', at, key));
        continue;
      }
      styleWritten = true;
      // 項目ごとの行を控えておく。報告は書かれた行に返す。
      const styleLines = new Map<string, number | null>();
      if (isMap(pair.value)) {
        for (const item of pair.value.items) {
          const name = scalarText(item.key);
          if (name !== null) styleLines.set(name, lineOf((item.value ?? item.key) as Node));
        }
      }
      // YAML の節点を素の値に落としてから読む (style は入れ子を持たない)。
      const read = parseStyle(
        (pair.value as { toJSON?: () => unknown } | null)?.toJSON?.() ?? null,
        at,
        styleLines,
      );
      style = read.style;
      errors.push(...read.errors);
      continue;
    }
    if (key === 'wires') {
      const keyLine = lineOf(pair.key as Node);
      if (wiresWritten) {
        errors.push(fenceError('wires: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      wiresWritten = true;
      readWires(pair.value, keyLine);
      continue;
    }
    if (key === 'notes') {
      const keyLine = lineOf(pair.key as Node);
      if (notesWritten) {
        errors.push(fenceError('notes: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      notesWritten = true;
      readNotes(pair.value, keyLine);
      continue;
    }
    if (key === 'shorted') {
      const keyLine = lineOf(pair.key as Node);
      if (shortedWritten) {
        errors.push(fenceError('shorted: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      shortedWritten = true;
      readShorted(pair.value, keyLine);
      continue;
    }
    if (key === 'unused') {
      const keyLine = lineOf(pair.key as Node);
      if (unusedWritten) {
        errors.push(fenceError('unused: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      unusedWritten = true;
      readUnused(pair.value, keyLine);
      continue;
    }
    if (key === 'points') {
      const keyLine = lineOf(pair.key as Node);
      if (pointsWritten) {
        errors.push(fenceError('points: が 2 つあります (1 つにまとめます)', keyLine, key));
        continue;
      }
      pointsWritten = true;
      readPoints(pair.value, keyLine);
      continue;
    }
    if (key !== 'board') continue;

    const at = lineOf((pair.value ?? pair.key) as Node);
    if (boardWritten) {
      // 後勝ちで黙って上書きすると、**書いたはずの基板と違う基板の図が出る**。
      errors.push(fenceError('board: が 2 つあります (基板は 1 枚です)', at, key));
      continue;
    }
    boardWritten = true;

    // **基板はスカラーでもマップでも書ける。** 大きさだけならスカラー、
    // 銅箔のように基板そのものの性質を足すときはマップ (`size:` に同じ綴りを書く)。
    let sizeNode: unknown = pair.value;
    let slots = false;
    let color: string | null = null;
    let land: string | null = null;
    let slotColor: string | null = null;
    let h: number | undefined;
    let material: BoardMaterial | undefined;
    let grid: { readonly text: string; readonly at: number | null } | null = null;
    let silkWord: { readonly text: string; readonly at: number | null } | null = null;
    if (isMap(pair.value)) {
      let sizeSeen = false;
      let bad = false;
      for (const item of (pair.value as { items: Pair[] }).items) {
        const name = scalarText(item.key);
        const itemAt = lineOf((item.value ?? item.key) as Node);
        if (name === null || !(BOARD_KEYS as readonly string[]).includes(name)) {
          errors.push(fenceError(
            `知らない board の項目です: ${safeToken(name ?? '')} (${BOARD_KEYS.join(' / ')})`,
            itemAt,
            name ?? undefined,
          ));
          bad = true;
          continue;
        }
        if (name === 'size') {
          sizeNode = item.value;
          sizeSeen = true;
          continue;
        }
        const written = scalarText(item.value);
        // h と material: 断面を描くときの基材。**上から見た図は変わらない**ので、
        // 書かなかったときの既定 (1.6mm・FR-4) はまだ言わない (断面図を描くときに言う)。
        if (name === 'h') {
          const read = parseThickness(written ?? '');
          if (!read.ok) {
            errors.push(fenceError(read.reason, itemAt, name));
            bad = true;
            continue;
          }
          h = read.h;
          continue;
        }
        if (name === 'material') {
          const read = parseMaterial(written ?? '');
          if (read === null) {
            errors.push(fenceError(
              `board の material は ${MATERIALS.join(' / ')} で書きます: ${safeToken(written ?? '')}`,
              itemAt,
              name,
            ));
            bad = true;
            continue;
          }
          material = read;
          continue;
        }
        if (name === 'grid') {
          // 格子は大きさが決まってから当てる (名前の標準基板でなければ断るため)。
          if (written === null) {
            errors.push(fenceError('grid: は穴数を 列x行 で書きます (例: grid: 43x58)', itemAt, name));
            bad = true;
          } else {
            grid = { text: written, at: itemAt };
          }
          continue;
        }
        if (name === 'silk') {
          // シルクは名前の基板が決まってから当てる (`board` はその基板の刷りどおりの意味)。
          if (written === null || resolveSilk(written, null) === null) {
            errors.push(fenceError(
              `board の silk は ${SILK_WORDS.join(' / ')} で書きます: ${safeToken(written ?? '')}`,
              itemAt,
              name,
            ));
            bad = true;
          } else {
            silkWord = { text: written, at: itemAt };
          }
          continue;
        }
        if (name === 'color' || name === 'land') {
          // 基板の色とランドの色。**表を分けてある** — 基板に `gold`、ランドに `green` と
          // 書けてしまうと、綴りは通るのに実物にない基板が出る。
          const ok = name === 'color' ? isPlateColor(written ?? '') : isLandColor(written ?? '');
          if (!ok) {
            const names = name === 'color' ? plateNames() : landNames();
            errors.push(fenceError(
              `board の ${name} は ${names.join(' / ')} か #RRGGBB で書きます: ${safeToken(written ?? '')}`,
              itemAt,
              name,
            ));
            bad = true;
            continue;
          }
          if (name === 'color') color = written;
          else land = written;
          continue;
        }

        // slots: 短いほうの両端に並ぶスロット用の銅箔。**既定は描かない。**
        // **色を書けば描く** — 銅箔を出すかどうかと、その色は 1 つの指定で足りる。
        const spelled = typeof written === 'string' ? written.trim().toLowerCase() : '';
        const flag = Object.hasOwn(FLAG_WORDS, spelled) ? FLAG_WORDS[spelled] : undefined;
        if (flag === undefined) {
          if (written !== null && isLandColor(written)) {
            slots = true;
            slotColor = written;
            continue;
          }
          errors.push(fenceError(
            `board の slots は on / off か、銅箔の色 (${landNames().join(' / ')} か #RRGGBB) で書きます`,
            itemAt,
            name,
          ));
          bad = true;
          continue;
        }
        slots = flag;
      }
      if (!sizeSeen) {
        // 大きさを当てて描くと、**書いていない基板の図が黙って出る**。
        errors.push(fenceError(`board: をマップで書くときは size: に大きさを書きます。${BOARD_HINT}`, at));
        continue;
      }
      // **読めなかったのが飾り (色・スロット・知らない項目) だけなら、大きさは活かす。**
      // ここで基板ごと捨てると、書いてある 10x8 ではなく既定の基板の図が黙って出る
      // (色の指摘だけが付いた、別の大きさの図になる)。読めた所は返す。
      void bad;
    }

    const value = scalarText(sizeNode);
    if (value === null) {
      errors.push(fenceError(BOARD_HINT, at));
      continue;
    }
    // 名指すのは書かれた字面。読むのは解決後の値。
    const written = writtenText(sizeNode as Node, source) ?? value;
    const found = resolveBoard(value);
    if (!found.ok) {
      errors.push(fenceError(`${safeToken(written)}: ${found.reason}`, at, written));
      continue;
    }
    // **格子が読めなくても大きさは活かす** (飾りと同じ: 書いた基板と違う基板を出さない)。
    let holes = found.board;
    if (grid !== null) {
      const gridFound = resolveGrid(found.named, grid.text);
      if (!gridFound.ok) {
        errors.push(fenceError(gridFound.reason, grid.at, safeToken(grid.text)));
      } else {
        holes = { ...holes, cols: gridFound.size.cols, rows: gridFound.size.rows };
        if (gridFound.notice !== null) errors.push(notice(gridFound.notice, grid.at, safeToken(grid.text)));
      }
    }
    boardName = found.named?.key ?? null;
    const silk = silkWord === null ? found.board.silk : (resolveSilk(silkWord.text, found.named) ?? found.board.silk);
    board = {
      ...holes, slots, silk, color, land, slotColor,
      h: h ?? found.board.h, material: material ?? found.board.material,
    };
    // 単位の書き忘れは**図が出てしまう**取り違えなので、エラーではなくお知らせ。
    if (found.notice !== null) errors.push(notice(found.notice, at, written));
  }

  if (partsNode !== null) readParts(partsNode.node, partsNode.keyLine);

  // **基板が決まらなくても既定の基板で返す** (52 の docs/54)。穴の数が決まらないと
  // 番地も配置も読めないが、止めると書き始められない。
  if (board === null) {
    // **何の基板で描いたかは必ず言う。** 前は図が出なかったので誤った図は出なかった。
    // 読めた所を返す形にした以上、黙って別の大きさの基板を描くと読み手が図を信じる。
    // 書いてあって読めなかったときに理由を繰り返さないのは、すぐ上で言っているため。
    errors.push(boardWritten
      ? notice(`board: を読めないので、既定の基板 (${DEFAULT_BOARD_SIZE}) で描いています`, contentLine)
      : fenceError(`board: が要ります。${BOARD_HINT}`, contentLine));
  }

  return {
    doc: { board: board ?? DEFAULT_BOARD, boardName, title, lang, view, style, parts, devices, cables, wires, points, unused, shorted, notes },
    errors,
  };
}

/**
 * 読んだ結果は**直前の 2 本文ぶん覚える** (`rememberRecent`。部品カードの表ごとに分けて。52 の docs/158)。マップの試し当ては
 * 1 回のうちに同じ本文を何度も読むので、そのたびに YAML を通すと拡張ホストが
 * 埋まる (52 の docs/27 の実測)。**答えは読み取り専用**で、呼ぶ側に書き換える所は無い。
 */
export const parseFence = rememberRecentPerCards(readFence);
