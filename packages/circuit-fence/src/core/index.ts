import { applyExpectations, withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { attachSourceText, fenceError } from './errors.ts';
import { buildCircuit } from './model/circuit.ts';
import { computeNets } from './model/nets.ts';
import { checkErc } from './model/erc.ts';
import type { Net } from './model/nets.ts';
import { normalizeNewlines } from './newlines.ts';
import { parseFence } from './parser/parseFence.ts';
import { resolveTheme } from './render/theme.ts';
import type { Theme } from './render/theme.ts';
import { drawCircuit } from './draw/drawCircuit.ts';
import { generateTex } from './tex/generate.ts';
import type { FenceError, NoteOverlay, TexTarget } from './types.ts';

export type CompileResult = {
  /** 図にできたときの circuitikz TeX。1 つも描けなかったときは null。 */
  readonly tex: string | null;
  /** TeX の行 → 元の YAML の行。TeX が落ちたときに行番号を引き戻すのに使う。 */
  readonly lineMap: ReadonlyMap<number, number>;
  /** グリッドの導通から導いたネットリスト。図にできなかったときは空。 */
  readonly netlist: readonly Net[];
  /** 描き上がった SVG を塗り替えるための配色。 */
  readonly theme: Theme;
  /** 出力の横ドット数。指定が無ければ null (図のままの大きさ)。 */
  readonly width: number | null;
  /**
   * 描き上がった SVG に差し込む注釈の字。**塗り替えより先に**当てる
   * (色を書かなかった注釈は黒で出て、そのあと recolorSvg が文字色に塗り替える)。
   */
  readonly notes: readonly NoteOverlay[];
  /**
   * TeX を使わずに描いた SVG (`draw: true` で組み、自前で描ける図のときだけ。52 の docs/185)。
   * あれば TeX を回さずにこれを仕上げに通す (字はもう入っているので `notes` は当てない)。
   */
  readonly drawn?: string | null;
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
};

const EMPTY_LINE_MAP: ReadonlyMap<number, number> = new Map();

/**
 * フェンスの中身 (YAML) を circuitikz TeX とネットリストにする。
 * DOM も Node も使わない同期の純関数なので、VS Code のプレビュー・CLI・
 * サーバー側描画のどこからでも同じように呼べる。
 */
export type CompileOptions = {
  /**
   * どの TeX 向けに組むか。省略時はフェンス (プレビューと CLI の SVG)。
   * `latex` にすると、フェンスでは断る日本語の値が通り、単位が siunitx で組まれ、
   * オペアンプが本物の記号になる。
   */
  readonly target?: TexTarget;
  /**
   * ERC (**組んでも動かない**の指摘) も出すか。省略時は出さない。
   *
   * **図を描くたびに出すものではない。** 記号を 1 つ見せる図や書き方の例は
   * 端が開いているのが当たり前で、そこを毎回叱ると帯を読まなくなる。
   * KiCad の ERC と同じく、**確かめたいときに走らせるもの**として
   * `circuit-fence check` から渡す。
   */
  readonly erc?: boolean;
  /**
   * 自前で描ける図は SVG も組むか (結果の `drawn`)。省略時は組まない。
   * **試している間の口** — 自前で描ける種類が揃うまでは、呼ぶ側が明示したときだけ使う (52 の docs/185)。
   */
  readonly draw?: boolean;
  /**
   * 手元の部品カードの表 (52 の docs/158)。**組んでいる間だけ**型番の表の次に引く。
   * 表を引くのは TeX を書き出すまでの同期の部分なので、TeX の描画 (非同期) には要らない。
   */
  readonly cards?: CardTable;
};

export function compileCircuit(fence: string, options: CompileOptions = {}): CompileResult {
  return withCards(options.cards, () => compile(fence, options));
}

function compile(fence: string, options: CompileOptions): CompileResult {
  const target = options.target ?? 'fence';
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
      tex: null,
      lineMap: EMPTY_LINE_MAP,
      netlist: [],
      theme,
      width: doc.style.width,
      notes: [],
      errors: nothingWritten
        ? [fenceError('部品がありません (parts: に「ID: 種類 番地 番地 値」を並べます)', null)]
        : withSource([...errors, ...themeErrors]),
      notices: [],
      erc: [],
      debug: doc.style.debug !== false,
    };
  }

  const { circuit, errors: modelErrors, notices } = buildCircuit(doc);
  const netlist = computeNets(circuit);
  // **`check: off` は ERC にも効く。** 書いた人が検査を外したのだから、
  // 別の名前の検査だけ生き残るのは筋が通らない。
  const erc = options.erc === true && doc.style.check !== false ? checkErc(circuit, netlist) : [];
  const { tex, lineMap, messages: texMessages, notes } = generateTex(circuit, {
    style: doc.style,
    target,
    source: doc.source,
  });

  // `expect:` で承知したお知らせに理由を付ける (52 の docs/145)。ERC は check でしか走らないので、
  // 走らせていないときは当たらない承知を古びたと言わない。
  const said = applyExpectations(source, {
    errors: withSource([...errors, ...modelErrors, ...themeErrors]),
    // 図は組めたが指定が効かなかったところ。行は style の項目に付けられない
    // ので (どの項目かは文面で分かる) 行なしで出す。
    notices: withSource([...texMessages.map((message) => fenceError(message, null)), ...notices]),
    erc: withSource(erc),
  }, { error: fenceError, notice: fenceError }, 0, options.erc === true);

  return {
    tex,
    lineMap,
    netlist,
    theme,
    width: doc.style.width,
    notes,
    ...(options.draw === true && target === 'fence'
      ? { drawn: drawCircuit(circuit, { style: doc.style, source: doc.source }) }
      : {}),
    errors: said.errors,
    notices: said.notices,
    erc: said.erc,
    debug: doc.style.debug !== false,
  };
}

export { recolorSvg, resizeSvg, scaleSvgToText, DEFAULT_THEME, LIGHT_THEME } from './render/theme.ts';
export { applyNotes } from './render/noteText.ts';
export { finishSvg, markSvg } from './render/finish.ts';
export { embedFonts, texFontFamilies } from './render/fonts.ts';
export { STAMP_TEXT, VERSION } from './version.ts';
export type { Theme } from './render/theme.ts';
export { errorLine, messageLine, renderErrorBanner, renderErrorCard } from './render/errorCard.ts';
export { snippetLines } from './render/errorText.ts';
export { attachSourceText, shiftErrors } from './errors.ts';
export { renderNetlist } from './render/netlistHtml.ts';
export { extractCircuitFences, outputStem } from './fences.ts';
export type { FenceBlock } from './fences.ts';
export type { Net } from './model/nets.ts';
export type { FenceError, NoteOverlay, TexTarget } from './types.ts';
export { standaloneTex } from './tex/generate.ts';
// 旧い番地の綴り (`a1f5`) を `x,y` に書き直す口 (52 の docs/126)。教科書の一括変換・
// 拡張のクイックフィックス・playground の「書き換える」釦が同じ物を使う。
export { legacyParseAddress, oldSpellingHint } from './model/address.ts';
export { migrateAddresses, migrateCircuitFences } from './migrate.ts';
export type { MigrateResult } from './migrate.ts';

// **殻へ渡す口。** 掴んで動かす editor はこの 1 つを受け取って動く
// (52 の docs/19 — 拡張は 1 つ、コアは 3 つのまま)。
export { createCircuitEditor } from './edit/fenceEditor.ts';
export { pinProbe, readPinProbe, scenesOfCircuit } from './model/scene.ts';
export type { ProbedPoints } from './model/scene.ts';
export type { LookSource } from './edit/fenceEditor.ts';
