import type { MarkdownIt, RendererRule } from 'markdown-it';
import {
  attachSourceText, compileCircuit, finishSvg, renderErrorBanner, renderErrorCard, renderNetlist,
  shiftErrors,
} from './core/index.ts';
import type { FenceError, Theme } from './core/index.ts';
import { withCards, withoutExpected } from 'fence-kit';
import type { CardReader, CardTable } from 'fence-kit';
import { gridMap } from './core/edit/map.ts';
import { renderMapHtml } from './core/edit/mapSvg.ts';
import { hashOf } from './host/hash.ts';

const LANGUAGE = 'circuit';

/** 描けた図の置き場。**同期で**引ける形だけをプラグインに渡す。 */
export type FigureSource = {
  readonly lookup: (hash: string) => { readonly svg: string } | { readonly errors: readonly FenceError[] } | undefined;
  readonly enqueue: (hash: string, tex: string, lineMap: ReadonlyMap<number, number>) => void;
};

/** プラグインの選び。 */
export type CircuitPluginOptions = {
  /**
   * 自前で描ける図を TeX を使わずに描くか (52 の docs/185)。既定は描く — 置き場も TeX も通さず、その場で図が出る。
   * 描けない物が 1 つでもある図は今までどおり TeX に積む。`false` でどの図も TeX で描く (見比べるとき)。
   */
  readonly draw?: boolean;
};

const PENDING = '<p class="circuit-pending">図を描いています…</p>';

/** 下書きの大きさ: マップの絵の 1 単位を何 em で出すか (TeX の図の部品の間とおおよそ揃う。実測で決めた)。 */
const DRAFT_EM_PER_UNIT = 0.165;

/**
 * 図が描き上がるまでの**下書き** (52 の docs/163 の段 3)。TeX は 1 枚 0.8 秒掛かるので、待つ間は
 * マップのエディタが使っている自前の絵 (TeX を使わない SVG。数 ms) を薄く出す。部品の位置とつながりは
 * これで確かめられる。**形と大きさは近似** — 記号の細部と字組みは TeX の図が正で、描き上がったら入れ替わる。
 * 下書きを組めなければ、今までどおり字だけを出す。
 */
function draftOf(source: string, cards: CardTable | undefined): string {
  try {
    const svg = withCards(cards, () => renderMapHtml(gridMap(source)));
    const width = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) [\d.]+"/.exec(svg)?.[1];
    if (width === undefined) return PENDING;
    const sized = svg.replace('<svg ', `<svg style="width:${(Number(width) * DRAFT_EM_PER_UNIT).toFixed(2)}em" `);
    return `<div class="circuit-draft">${sized}${PENDING}</div>`;
  } catch {
    return PENDING;
  }
}

/**
 * ```circuit フェンスを図に差し替える markdown-it プラグイン。
 *
 * この差し替えは**完全に同期**でなければならない (VS Code は戻り値の HTML を
 * そのまま使う)。TeX → SVG は 1 秒ほどかかる非同期処理なので、ここでは描かず、
 * 描けていれば置き場から引き、無ければ描く順番に積んで「描いています」を返す。
 * 描き終わるとプレビューが描き直され、2 度目のここで図が出る。
 *
 * VS Code のプレビューは返した HTML をサニタイズしないので、
 * 文字列の組み立ては core 側のエスケープを通ったものだけを使う。
 */
export const circuitPlugin =
  (figures: FigureSource, cards?: CardReader, { draw = true }: CircuitPluginOptions = {}) =>
  (md: MarkdownIt): MarkdownIt => {
    const fallback: RendererRule =
      md.renderer.rules.fence ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options));

    md.renderer.rules.fence = (tokens, index, options, env, self) => {
      const token = tokens[index];
      if (!token || token.info.trim().split(/\s+/)[0] !== LANGUAGE) {
        return fallback(tokens, index, options, env, self);
      }

      // VS Code が付けた data-line / code-line を残したままクラスを足す
      // (消すとエディタとプレビューのスクロール同期が切れる)。
      token.attrJoin('class', LANGUAGE);

      // core が返す行番号はフェンスの中の数え方。書き手が直しに行くのは
      // Markdown の行なので、フェンスが始まる位置ぶんずらして出す。
      const offset = token.map === null ? 0 : token.map[0] + 1;
      // 部品カード (52 の docs/158) は host が文書ごとに渡す。web 版は渡さない。
      const { html, theme } = bodyOf(token.content, figures, offset, cards?.(env), draw);

      // 地の色をエディタに合わせるのは CSS の仕事なので、その目印を付ける
      // (テーマや地の色を書いてある図は、書いたとおりの色のままにする)。
      if (theme.followsEditor) token.attrJoin('class', 'circuit-auto');

      return `<div${self.renderAttrs(token)}>${html}</div>\n`;
    };

    return md;
  };

/** TeX の図を置き場から引く。まだ無ければ描く順番に積む。 */
function lookupOrEnqueue(
  figures: FigureSource, tex: string, lineMap: ReadonlyMap<number, number>,
): ReturnType<FigureSource['lookup']> {
  const hash = hashOf(tex);
  const figure = figures.lookup(hash);
  if (figure === undefined) figures.enqueue(hash, tex, lineMap);
  return figure;
}

/** フェンスの中の行番号を Markdown の行番号へ。 */
function bodyOf(
  source: string,
  figures: FigureSource,
  offset: number,
  cards: CardTable | undefined,
  draw: boolean,
): { readonly html: string; readonly theme: Theme } {
  const { tex, lineMap, netlist, theme, width, notes, errors, notices, debug, drawn } =
    compileCircuit(source, { ...(cards === undefined ? {} : { cards }), draw });
  if (tex === null) return { html: renderErrorCard(shiftErrors(errors, offset)), theme };

  // 自前で描けた図 (52 の docs/185) は TeX を回さない。注釈の字はもう入っているので差し込まない。
  const own = drawn ?? null;
  const figure = own !== null ? { svg: own } : lookupOrEnqueue(figures, tex, lineMap);

  // 図は 1 回描いたものを使い回し、注釈の字と色と大きさだけここで当てる
  // (仕上げの順番は core/render/finish.ts が持っている)。こうするとテーマを
  // 変えても描き直しにいかない。
  //
  // 外寸を書かなかった図は**読み手の地の文に合わせる** (注釈の `normal` が
  // 周りの文章と同じ大きさになる)。ここで分かれるのはプレビューだけの都合で、
  // CLI が書き出す SVG は素の大きさ — 貼り先の字の大きさをこちらから
  // 決めるべきではない。
  const drawing =
    figure === undefined
      ? draftOf(source, cards)
      : 'svg' in figure
        ? finishSvg(figure.svg, { notes: own !== null ? [] : notes, theme, width, fitToText: true })
        : '';
  // 描く道から返る行は core を通っていないので、中身はここで添える
  // (compileCircuit が返したものはもう添わっている)。
  const drawingErrors =
    figure !== undefined && 'errors' in figure ? attachSourceText(figure.errors, source) : [];

  return {
    html:
      drawing +
      renderNetlist(netlist) +
      // `debug: off` の図はお知らせを帯に出さない。読めなかった行は残す
      // (黙らせられるのは「描けてはいる」ものだけ)。
      renderErrorBanner(
        shiftErrors([...errors, ...drawingErrors, ...(debug ? withoutExpected(notices) : [])], offset),
      ),
    theme,
  };
}
