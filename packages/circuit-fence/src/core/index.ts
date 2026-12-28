import { applyExpectations, netProblems, swallowedNotes, withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { attachSourceText, fenceError } from './errors.ts';
import { buildCircuit } from './model/circuit.ts';
import { unjoinedPinTouches } from './model/pinTouch.ts';
import { unjoinedWireTouches } from './model/wireTouch.ts';
import { computeNets } from './model/nets.ts';
import { netPartsOf } from './model/netParts.ts';
import { checkErc } from './model/erc.ts';
import { outputClashes } from './model/outputClash.ts';
import { missingPowerUnits, openHiddenPower } from './model/powerUnits.ts';
import type { Net } from './model/nets.ts';
import { normalizeNewlines } from './newlines.ts';
import { parseFence } from './parser/parseFence.ts';
import { resolveTheme } from './render/theme.ts';
import type { Theme } from './render/theme.ts';
import { drawCircuit } from './draw/drawCircuit.ts';
import { gridNotices } from './draw/layout.ts';
import { checkSpice, toSpice } from './spice/deck.ts';
import { readGivenModels } from './spice/givenModels.ts';
import type { SpiceResult } from './spice/deck.ts';
import { readAnalysis } from './spice/spec.ts';
import type { FenceError } from './types.ts';

export type CompileResult = {
  /**
   * 描き上がった回路図の SVG (自前の描き手。52 の docs/185)。字はもう入っている。
   * 呼ぶ側は `finishSvg` で塗り替えと大きさを仕上げる。部品が 1 つも読めなかったとき、
   * または描けない物が混ざっているとき (`isDrawable`) は null。
   */
  readonly svg: string | null;
  /** グリッドの導通から導いたネットリスト。図にできなかったときは空。 */
  readonly netlist: readonly Net[];
  /** 描き上がった SVG を塗り替えるための配色。 */
  readonly theme: Theme;
  /** 出力の横ドット数。指定が無ければ null (図のままの大きさ)。 */
  readonly width: number | null;
  /** 読めなかったところ。図が描けていても空とは限らない。 */
  readonly errors: readonly FenceError[];
  /**
   * 図は描けたが伝えたいこと (指定が効かなかった・つながりを決められない)。
   * 読めなかったわけではないので、CLI の終了コードには数えない。
   */
  readonly notices: readonly FenceError[];
  /**
   * ERC (**組んでも動かない**の指摘)。`erc: true` で頼んだときだけ中身が入る。
   *
   * **`notices` に混ぜない** (52 の docs/55)。editor の帯は ERC だけを
   * 「検査 N」の釦の向こうへ畳むので、混ざっていると畳む側が文面で見分ける
   * ことになる (どちらも「読めたが思ったとおりに出ない」)。図の下の帯と CLI は
   * `[...notices, ...erc]` で今までどおり並べる。
   */
  readonly erc: readonly FenceError[];
  /**
   * 上の `notices` を読み手に出すか (`style: debug`)。既定は true。
   *
   * **数えるのはここまでで、黙らせるのは出す側**。false でも notices は
   * そのまま返す — 呼ぶ側が独自に拾える形を残しておかないと、
   * 「出さない」が「無かったことにする」に化ける (約束 5)。
   * 読めなかった行 (`errors`) はこの切り替えの対象ではない。
   */
  readonly debug: boolean;
  /** SPICE のネットリスト (`spice: true` で頼んだときだけ。図にできなかったときは null)。 */
  readonly spice: SpiceResult | null;
};

/**
 * フェンスの中身 (YAML) を回路図の SVG とネットリストにする。
 * DOM も Node も使わない同期の純関数なので、VS Code のプレビュー・CLI・
 * サーバー側描画のどこからでも同じように呼べる。
 */
export type CompileOptions = {
  /**
   * ERC (**組んでも動かない**の指摘) も出すか。省略時は出さない。
   *
   * **図を描くたびに出すものではない。** 記号を 1 つ見せる図や書き方の例は
   * 端が開いているのが当たり前で、そこを毎回叱ると帯を読まなくなる。
   * KiCad の ERC と同じく、**確かめたいときに走らせるもの**として
   * `circuit-fence check` から渡す。
   */
  readonly erc?: boolean;
  /** SPICE のネットリストも書き出すか (52 の docs/203)。ERC と同じく、頼まれたときだけ。 */
  readonly spice?: boolean;
  /** 解析の語 (`ac dec 50 10 1M`)。`spice:` の `analysis:` の代わりに使う。 */
  readonly analysis?: string;
  /** 部品のモデル。型番 → 数だけの `.model` の 1 文 (`spice: true` のときだけ使う)。 */
  readonly models?: Readonly<Record<string, string>>;
  /** `models` に `.subckt` も受けるか。**手元で動く宿主だけが頼む** (広げた後の量が大きく、利用条件で外へ送れない物もある)。 */
  readonly subcircuits?: boolean;
  /**
   * 手元の部品カードの表 (52 の docs/158)。**組んでいる間だけ**型番の表の次に引く。
   */
  readonly cards?: CardTable;
};

/** 描き手が描けない物を含む図に返すエラー。今は描けない種類が無いので、出たら不具合。 */
export const UNDRAWABLE = 'この図には、描き手がまだ描けない物があります (不具合です。図を添えて知らせてください)';

export function compileCircuit(fence: string, options: CompileOptions = {}): CompileResult {
  return withCards(options.cards, () => compile(fence, options));
}

function compile(fence: string, options: CompileOptions): CompileResult {
  // 読む前に改行を揃える。ここから先は `\n` だけを見ればよい
  // (行を trim して読むところと、1 字ずつ検めるところで食い違わせない)。
  const source = normalizeNewlines(fence);
  const { doc, errors } = parseFence(source);

  // 読めなかった行の中身は**ここで添える**。行番号を Markdown の行へずらす前で、
  // かつフェンスの中身を持っている場所はここしかない。
  const withSource = (items: readonly FenceError[]): readonly FenceError[] =>
    attachSourceText(items, source);

  const { theme, messages } = resolveTheme(doc.style);
  // テーマ名が読めなかった理由は style: の行に付けたいが、ここには行が無い。
  // parseFence が項目ごとに行を付けているので、ここで出るのは名前の取り違えだけ。
  const themeErrors = messages.map((message) => fenceError(message, null));

  if (doc.parts.length === 0) {
    // 部品は書かれていたが 1 行も読めなかったのなら、その行の理由がもう出ている。
    // 「部品がありません」を足すと、直しに行く先の無いエラーが増えるだけ。
    const nothingWritten = errors.length === 0;
    return {
      svg: null,
      netlist: [],
      theme,
      width: doc.style.width,
      errors: nothingWritten
        ? [fenceError('部品がありません (parts: に「ID: 種類 番地 番地 値」を並べます)', null)]
        : withSource([...errors, ...themeErrors]),
      notices: [],
      erc: [],
      debug: doc.style.debug !== false,
      spice: null,
    };
  }

  const { circuit, errors: modelErrors, notices } = buildCircuit(doc);
  const netlist = computeNets(circuit);
  // 読めなかった所があるうちは突き合わせない — 落ちた線のぶんまで「つながっていません」と言うことになる。
  const netErrors = errors.length + modelErrors.length > 0
    ? []
    : netProblems(source, netlist, netPartsOf(circuit.parts)).map(({ message, line }) => fenceError(message, line));
  // **`check: off` は ERC にも効く。** 書いた人が検査を外したのだから、
  // 別の名前の検査だけ生き残るのは筋が通らない。
  const erc = options.erc === true && doc.style.check !== false && circuit.wires.length > 0
    ? [...checkErc(circuit, netlist), ...outputClashes(circuit), ...missingPowerUnits(circuit, (id) => doc.spice?.parts.get(id)?.numbers.vp !== undefined), ...openHiddenPower(circuit)]
    : [];
  const wanted = options.analysis === undefined ? null : readAnalysis(options.analysis);
  const analysisErrors = wanted === null || wanted.ok ? [] : [fenceError(`analysis: ${wanted.message}`, null)];
  const spec = wanted === null || !wanted.ok
    ? doc.spice
    : { line: null, input: null, output: null, temp: null, parts: new Map(), ...doc.spice, analysis: wanted.value };
  const spiceErrors = spec === null ? [] : checkSpice(circuit, spec);
  const given = readGivenModels(options.spice === true ? options.models ?? {} : {}, options.subcircuits === true);
  const givenErrors = given.problems.map((problem) => fenceError(problem, null));
  const spice = options.spice === true ? toSpice(circuit, spec, given.models, given.subckts) : null;
  const svg = drawCircuit(circuit, { style: doc.style, source: doc.source });
  // 描けない物が 1 つでもある図は描かない (一部だけ描くと記号の形が混ざる)。どの呼ぶ側でも同じ文で言う。
  const drawErrors = svg === null ? [fenceError(UNDRAWABLE, null)] : [];

  // `expect:` で承知したお知らせに理由を付ける (52 の docs/145)。ERC は check でしか走らないので、
  // 走らせていないときは当たらない承知を古びたと言わない。
  const said = applyExpectations(source, {
    errors: withSource([...errors, ...modelErrors, ...netErrors, ...themeErrors, ...drawErrors, ...spiceErrors, ...analysisErrors, ...givenErrors]),
    // 図は組めたが指定が効かなかったところ。行は style の項目に付けられない
    // ので (どの項目かは文面で分かる) 行なしで出す。
    notices: withSource([
      ...gridNotices(circuit, doc.style.grid, doc.style.gridTo).map((message) => fenceError(message, null)),
      ...notices,
      ...swallowedNotes(source).map((one) => fenceError(one.message, one.line)),
      ...(doc.style.check === false ? [] : [...unjoinedPinTouches(circuit, doc.style), ...unjoinedWireTouches(circuit, doc.style)]),
    ]),
    erc: withSource(erc),
  }, { error: fenceError, notice: fenceError }, 0, options.erc === true);

  return {
    svg,
    netlist,
    theme,
    width: doc.style.width,
    errors: said.errors,
    notices: said.notices,
    erc: said.erc,
    debug: doc.style.debug !== false,
    spice: spice === null ? null : { ...spice, refused: withSource(spice.refused), assumed: withSource(spice.assumed) },
  };
}

export { GIVEN_LIMITS, readSpiceNumber } from './spice/givenModel.ts';
export { SUBCKT_LIMITS } from './spice/givenSubckt.ts';
export { replaceValues } from './spice/replaceValues.ts';
export type { SpiceElement, SpiceNode, SpiceResult } from './spice/deck.ts';
export { pointsOf } from './spice/spec.ts';
export type { DcSweep, FrequencySweep, SpiceAnalysis } from './spice/spec.ts';

export { recolorSvg, resizeSvg, scaleSvgToText, DEFAULT_THEME, LIGHT_THEME } from './render/theme.ts';
export { applyNotes } from './render/noteText.ts';
export { finishSvg, markSvg } from './render/finish.ts';
export { STAMP_TEXT, VERSION } from './version.ts';
export type { Theme } from './render/theme.ts';
export { errorLine, messageLine, renderErrorBanner, renderErrorCard } from './render/errorCard.ts';
export { snippetLines } from './render/errorText.ts';
export { attachSourceText, shiftErrors } from './errors.ts';
export { renderNetlist } from './render/netlistHtml.ts';
export { extractCircuitFences, outputStem } from './fences.ts';
export type { FenceBlock } from './fences.ts';
export { readKicadSchematic } from './sch/read.ts';
export type { KicadReadOptions, KicadReadResult } from './sch/read.ts';
export { writeKicadSchematic } from './sch/write.ts';
export type { KicadWriteOptions, KicadWriteResult } from './sch/write.ts';
export type { Net } from './model/nets.ts';
export type { FenceError, NoteOverlay } from './types.ts';
// 旧い番地の綴り (`a1f5`) を `x,y` に書き直す口 (52 の docs/126)。教科書の一括変換・
// 拡張のクイックフィックス・playground の「書き換える」釦が同じ物を使う。
export { legacyParseAddress, oldSpellingHint } from './model/address.ts';
export { migrateAddresses, migrateCircuitFences } from './migrate.ts';
export type { MigrateResult } from './migrate.ts';

// **殻へ渡す口。** 掴んで動かす editor はこの 1 つを受け取って動く
// (52 の docs/19 — 拡張は 1 つ、コアは 3 つのまま)。
export { createCircuitEditor } from './edit/fenceEditor.ts';
export { scenesOfCircuit } from './model/scene.ts';
export { pinCellsOf } from './model/pinCells.ts';
export { looksOfCircuit } from './model/looks.ts';
export { openEndsOf } from './model/openEnds.ts';
export type { OpenEnds } from './model/openEnds.ts';
export type { CircuitLooks } from './model/looks.ts';
export type { PartPinCells, PinCell } from './model/pinCells.ts';
export type { LookSource } from './edit/fenceEditor.ts';
