import type { MarkdownIt, RendererRule } from 'markdown-it';
import {
  compileCircuit, finishSvg, renderErrorBanner, renderErrorCard, renderNetlist, shiftErrors,
} from './core/index.ts';
import type { Theme } from './core/index.ts';
import { withoutExpected } from 'fence-kit';
import type { CardReader, CardTable } from 'fence-kit';

const LANGUAGE = 'circuit';

/** 読めたのに描けなかった図 (描き手が知らない物がある。今の文法では起きないはず) の言い分。 */
const UNDRAWABLE = 'この図には、描き手がまだ描けない物があります (不具合です。図を添えて知らせてください)';

/**
 * ```circuit フェンスを図に差し替える markdown-it プラグイン。
 *
 * この差し替えは**完全に同期**でなければならない (VS Code は戻り値の HTML を
 * そのまま使う)。図は TeX を使わずにその場で描く (52 の docs/182 の段 3。1 枚数 ms)。
 *
 * VS Code のプレビューは返した HTML をサニタイズしないので、
 * 文字列の組み立ては core 側のエスケープを通ったものだけを使う。
 */
export const circuitPlugin =
  (cards?: CardReader) =>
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
      const { html, theme } = bodyOf(token.content, offset, cards?.(env));

      // 地の色をエディタに合わせるのは CSS の仕事なので、その目印を付ける
      // (テーマや地の色を書いてある図は、書いたとおりの色のままにする)。
      if (theme.followsEditor) token.attrJoin('class', 'circuit-auto');

      return `<div${self.renderAttrs(token)}>${html}</div>\n`;
    };

    return md;
  };

/** フェンスの中の行番号を Markdown の行番号へ。 */
function bodyOf(
  source: string,
  offset: number,
  cards: CardTable | undefined,
): { readonly html: string; readonly theme: Theme } {
  const { tex, netlist, theme, width, errors, notices, debug, drawn } =
    compileCircuit(source, { ...(cards === undefined ? {} : { cards }), draw: true });
  if (tex === null) return { html: renderErrorCard(shiftErrors(errors, offset)), theme };
  if (drawn === undefined || drawn === null) {
    return { html: renderErrorCard(shiftErrors([...errors, { message: UNDRAWABLE, line: null }], offset)), theme };
  }

  // 色と大きさだけここで当てる (仕上げの順番は core/render/finish.ts が持っている)。注釈の字はもう入っている。
  //
  // 外寸を書かなかった図は**読み手の地の文に合わせる** (注釈の `normal` が
  // 周りの文章と同じ大きさになる)。ここで分かれるのはプレビューだけの都合で、
  // CLI が書き出す SVG は素の大きさ — 貼り先の字の大きさをこちらから
  // 決めるべきではない。
  const drawing = finishSvg(drawn, { notes: [], theme, width, fitToText: true });

  return {
    html:
      drawing +
      renderNetlist(netlist) +
      // `debug: off` の図はお知らせを帯に出さない。読めなかった行は残す
      // (黙らせられるのは「描けてはいる」ものだけ)。
      renderErrorBanner(shiftErrors([...errors, ...(debug ? withoutExpected(notices) : [])], offset)),
    theme,
  };
}
