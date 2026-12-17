import type { RenderOutcome } from 'circuit-fence/queue';
import {
  NO_FENCE, figureReport, figureText, headLines, runDocument, summaryLine, versionsLine, versionsOf,
} from './check.ts';
import type { Context, Figure, FigureReport, Versions } from './check.ts';
import { finishCircuit, paintCircuit, texFailureLines } from './circuit.ts';
import type { Doc } from './document.ts';
import { InputError } from './input.ts';
import { LIMITS } from './limits.ts';
import { shareLink } from './share.ts';

/**
 * `fence_render` の中身。確かめた上で図にする。**SDK を知らない** — TeX を回す人と PNG を焼く人は
 * 宿主が渡す (試験では偽物に差し替える)。
 */

export type PngOptions = {
  /** SVG の 1px を何 px にするか。 */
  readonly scale: number;
  /** 長い辺の上限 (px)。越えるときは倍率を下げる。 */
  readonly maxSide: number;
  /** 1 枚のトークンの上限 (28 px 四方が 1 トークン)。越えるときも倍率を下げる。省けば見ない。 */
  readonly maxTokens?: number;
};
export type Png = { readonly data: Buffer; readonly width: number; readonly height: number };

export type Drawers = {
  /** circuit の TeX を SVG にする (1 枚ずつ)。 */
  readonly tex: (tex: string) => Promise<RenderOutcome>;
  readonly png: (svg: string, options: PngOptions) => Promise<Png>;
  /** SVG が使っている TeX のフォントを埋める (`standalone`)。渡されなければ埋めない。 */
  readonly fonts?: (svg: string) => string;
};

export type RenderRequest = {
  /** 何枚目を描くか (1 始まり)。省けば先頭から `LIMITS.images` 枚。 */
  readonly figure?: number;
  readonly format: 'png' | 'svg';
  readonly scale: number;
  /** SVG を単体で見られる形にする (下地を敷いて線の色を決め、TeX のフォントを埋める)。 */
  readonly standalone?: boolean;
};

/** 道具が返す中身の 1 つ (MCP の content と同じ形だが、SDK の型は借りない)。 */
export type Content =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image'; readonly data: string; readonly mimeType: string };

export type RenderedFigure = FigureReport & {
  /** 図を返せたか。 */
  readonly rendered: boolean;
  /** 返せなかった理由 (TeX のエラー・PNG に焼けなかった・SVG が長すぎる)。返せたときは空。 */
  readonly problems: readonly string[];
  readonly width?: number;
  readonly height?: number;
  /** playground で同じ図を開くリンク (長すぎるときは無い)。 */
  readonly link?: string;
};

export type RenderReport = {
  /** 選んだ図を全部返せて、読めなかった所も無い。 */
  readonly ok: boolean;
  /** 文書を読むときに分かったこと (`fence_check` と同じ)。 */
  readonly notes: readonly string[];
  readonly figures: readonly RenderedFigure[];
  /** 文書にある図の枚数 (描いたのは `figures` の分だけ)。 */
  readonly total: number;
  readonly versions: Versions;
};

export type RenderResult = { readonly content: readonly Content[]; readonly report: RenderReport };

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** その 1 枚の SVG (circuit は TeX を回して仕上げる)。描けなければ、言うことだけ返す。 */
async function svgOf(figure: Figure, drawers: Drawers): Promise<{ readonly svg: string | null; readonly said: readonly string[] }> {
  const { ran, label, kind } = figure;
  if (kind !== 'circuit') {
    // 図が 1 つも組めなければ SVG は空 (CLI は「図を組めませんでした」と言う)。
    return ran.svg === '' ? { svg: null, said: ['  図を組めませんでした'] } : { svg: ran.svg, said: [] };
  }
  // 組めなかった理由は、確かめた段でもう言ってある。
  if (ran.circuit === null) return { svg: null, said: [] };
  const outcome = await drawers.tex(ran.circuit.tex);
  if (!outcome.ok) return { svg: null, said: [`circuit: ${label}: 図を描けませんでした`, ...texFailureLines(ran.circuit, outcome)] };
  return { svg: finishCircuit(ran.circuit, outcome.svg), said: [] };
}

/**
 * 単体で見られる SVG。circuit の線は読み手の文字色を拾い、字は TeX のフォントの番号のままなので、
 * そのまま `<img>` やファイルで開くと色が決まらず字が化ける。PNG に焼く前と同じ色を付け、フォントを埋める。
 * ほかの図は、もとから単体で見られる。
 */
function standaloneOf(figure: Figure, svg: string, drawers: Drawers): string {
  if (figure.ran.circuit === null) return svg;
  const painted = paintCircuit(figure.ran.circuit, svg);
  return drawers.fonts === undefined ? painted : drawers.fonts(painted);
}

type Drawn = { readonly figure: RenderedFigure; readonly lines: readonly string[]; readonly content: readonly Content[] };

async function drawFigure(figure: Figure, request: RenderRequest, drawers: Drawers): Promise<Drawn> {
  const report = figureReport(figure);
  const lines = [figureText(figure)];
  const link = shareLink(figure.kind, figure.source);
  const linked = link === null ? {} : { link };
  const { svg, said } = await svgOf(figure, drawers);
  lines.push(...said);
  const problems = [...said];
  const done = (rendered: boolean, content: readonly Content[], size: { width?: number; height?: number } = {}): Drawn => {
    if (link !== null) lines.push(`  playground で開く: ${link}`);
    return { figure: { ...report, rendered, problems: problems.map((line) => line.trim()), ...size, ...linked }, lines, content };
  };
  /** 図を返せなかった理由は、文面と構造化した結果の両方に載せる。 */
  const failed = (problem: string): Drawn => {
    lines.push(problem);
    problems.push(problem);
    return done(false, []);
  };

  if (svg === null) return done(false, []);

  if (request.format === 'svg') {
    const standalone = request.standalone === true;
    const out = standalone ? standaloneOf(figure, svg, drawers) : svg;
    const limit = standalone ? LIMITS.standaloneSvgChars : LIMITS.svgChars;
    if (out.length > limit) {
      return failed(`  SVG は ${out.length} 字あり、ここでは返せません (${limit} 字まで)。format を png にするか、CLI の render でファイルに書き出してください`);
    }
    lines.push(`  図 ${figure.index}: SVG (${out.length} 字)`);
    return done(true, [{ type: 'text', text: out }]);
  }

  try {
    const painted = figure.ran.circuit === null ? svg : paintCircuit(figure.ran.circuit, svg);
    const png = await drawers.png(painted, { scale: request.scale, maxSide: LIMITS.maxSide, maxTokens: LIMITS.maxTokens });
    lines.push(`  図 ${figure.index}: PNG ${png.width}×${png.height}`);
    return done(true, [{ type: 'image', data: png.data.toString('base64'), mimeType: 'image/png' }], { width: png.width, height: png.height });
  } catch (error) {
    return failed(`  PNG に焼けませんでした: ${reason(error)}`);
  }
}

/** 描く図を選ぶ。 */
function pick(figures: readonly Figure[], figure: number | undefined): readonly Figure[] {
  if (figure === undefined) return figures.slice(0, LIMITS.images);
  const found = figures.find(({ index }) => index === figure);
  if (found === undefined) throw new InputError(`figure は 1〜${figures.length} です (この文書の図は ${figures.length} 枚)`);
  return [found];
}

export async function renderDocument(doc: Doc, context: Context, request: RenderRequest, drawers: Drawers): Promise<RenderResult> {
  const { figures, dropped } = runDocument(doc, context);
  const versions = versionsOf(figures.map(({ kind }) => kind));
  const head = headLines(context, dropped);

  if (figures.length === 0) {
    return {
      content: [{ type: 'text', text: [...head, NO_FENCE, versionsLine(versions)].join('\n') }],
      report: { ok: false, notes: head, figures: [], total: 0, versions },
    };
  }

  const picked = pick(figures, request.figure);
  // TeX は 1 枚ずつしか回せないので、順に描く (並べて待っても速くならない)。
  const drawn: Drawn[] = [];
  for (const figure of picked) drawn.push(await drawFigure(figure, request, drawers));

  const rest = figures.length - picked.length;
  const tail = [
    '',
    summaryLine(picked),
    ...(rest > 0 ? [`この文書の図は ${figures.length} 枚です。ほかの図は figure に番号 (1〜${figures.length}) を書いて描きます。`] : []),
    versionsLine(versions),
  ];
  return {
    content: [
      { type: 'text', text: [...head, ...drawn.flatMap(({ lines }) => lines), ...tail].join('\n') },
      ...drawn.flatMap(({ content }) => content),
    ],
    report: {
      ok: drawn.every(({ figure }) => figure.ok && figure.rendered),
      notes: head,
      figures: drawn.map(({ figure }) => figure),
      total: figures.length,
      versions,
    },
  };
}
