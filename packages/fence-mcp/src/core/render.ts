import { liftText } from 'fence-kit';
import {
  ANSWER_NOW, NO_FENCE, doneLines, figureReport, figureText, headLines, runDocument, runJob, summaryLine, versionsLine, versionsOf,
  withTidied,
} from './check.ts';
import type { Context, Figure, FigureReport, Versions } from './check.ts';
import { finishCircuit, paintCircuit } from './circuit.ts';
import type { Doc } from './document.ts';
import { InputError } from './input.ts';
import type { Kind } from './kinds.ts';
import { layoutCountLines, layoutTotalOf } from './layout.ts';
import { LIMITS } from './limits.ts';
import { longLinkNote, shareLink } from './share.ts';
import { stampMcp } from './stamp.ts';
import { tidiedNote } from './tidy/tidy.ts';

/**
 * `fence_render` の中身。確かめた上で図にする。**SDK を知らない** — PNG を焼く人は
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
export type Png = {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
  /** 実際に焼いた倍率。上限に収めるために下げたら、頼まれた倍率より小さい。分からなければ省く。 */
  readonly scale?: number;
};

export type Drawers = {
  readonly png: (svg: string, options: PngOptions) => Promise<Png>;
};

export type RenderRequest = {
  /** 何枚目を描くか (1 始まり)。省けば先頭から `LIMITS.images` 枚。 */
  readonly figure?: number;
  readonly format: 'png' | 'svg';
  readonly scale: number;
  /** SVG を単体で見られる形にする (下地を敷いて線の色を決める)。 */
  readonly standalone?: boolean;
  /** 呼び出した AI のアプリの名前。図の右下の刻印に、サーバーの版と並べる。 */
  readonly caller?: string | null;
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
  /** PNG を焼いた倍率。頼まれた倍率より小さければ、上限に収めるために下げた。 */
  readonly scale?: number;
  /**
   * `format: svg` で描いた SVG の文字。文面の後ろに並べる文字と同じ物を、ここにも入れる —
   * 構造化した結果だけを見せる相手 (文面を落とす相手) には、後ろの文字が届かない。
   */
  readonly svg?: string;
  /** playground で同じ図を開くリンク (長すぎるときは無い)。 */
  readonly link?: string;
};

export type RenderReport = {
  /** 選んだ図を全部返せて、読めなかった所も無い。 */
  readonly ok: boolean;
  /**
   * 文書を読むときに分かったこと (`fence_check` と同じ) と、描くときに分かったこと
   * (読めなかった所を除いて描いた図・下げた倍率・描かずに残した図)。
   */
  readonly notes: readonly string[];
  readonly figures: readonly RenderedFigure[];
  /** 文書にある図の枚数 (描いたのは `figures` の分だけ)。 */
  readonly total: number;
  readonly versions: Versions;
  /**
   * 完成した図だけに付ける、そのまま貼れるフェンスの全文。**必ず最後の鍵にする** — 指示が図の長い結果より前にあると、
   * 予告だけ書いて終わる AI がある。直前に見た物を写すだけなら、組み立て直さずに済む。
   */
  readonly answer?: string;
};

export type RenderResult = { readonly content: readonly Content[]; readonly report: RenderReport };

/** 利用者への返事に貼る物。描いた図のフェンスを、描いたときの字のまま並べる。 */
const answerOf = (figures: readonly Figure[]): string => [
  '次の発言を、下のフェンスから書き始めます (前置き無し)。説明はその後に続けます。',
  ...figures.map(({ kind, source }) => [`\`\`\`${FENCE_TAGS[kind] ?? kind}`, source.trimEnd(), '```'].join('\n')),
].join('\n\n');
const FENCE_TAGS: Readonly<Partial<Record<Kind, string>>> = { breadboard: 'bread', perfboard: 'perf' };

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** その 1 枚の SVG (circuit は描き上がった SVG を仕上げる)。描けなければ、言うことだけ返す。 */
function svgOf(figure: Figure): { readonly svg: string | null; readonly said: readonly string[] } {
  const { ran, kind } = figure;
  if (kind !== 'circuit') {
    // 図が 1 つも組めなければ SVG は空 (CLI は「図を組めませんでした」と言う)。
    return ran.svg === '' ? { svg: null, said: ['  図を組めませんでした'] } : { svg: ran.svg, said: [] };
  }
  // 組めなかった理由は、確かめた段でもう言ってある。
  if (ran.circuit === null) return { svg: null, said: [] };
  const own = ran.circuit.compiled.svg;
  return own === null ? { svg: null, said: [] } : { svg: finishCircuit(ran.circuit, own), said: [] };
}


/**
 * 単体で見られる SVG。circuit の線は読み手の文字色を拾うので、そのまま `<img>` やファイルで開くと色が決まらない。
 * PNG に焼く前と同じ色を付ける。ほかの図は、もとから単体で見られる。
 * 層の印が付いた図 (回路図と基板の図) は、字を一番手前の層へ移す (会話の中の画面が、層ごとに出し入れする)。
 */
function standaloneOf(figure: Figure, svg: string): string {
  return liftText(figure.ran.circuit === null ? svg : paintCircuit(figure.ran.circuit, svg));
}

type Drawn = {
  readonly figure: RenderedFigure;
  readonly lines: readonly string[];
  readonly content: readonly Content[];
  /** 描くときに分かったこと。構造化した結果の `notes` に載せる (文面では、その図の行に言ってある)。 */
  readonly notes: readonly string[];
};

/** 倍率を言うときの丸め (小数 2 桁)。 */
const rounded = (scale: number): number => Math.round(scale * 100) / 100;

async function drawFigure(figure: Figure, request: RenderRequest, drawers: Drawers): Promise<Drawn> {
  const report = figureReport(figure);
  const lines = [figureText(figure)];
  const shared = shareLink(figure.kind, figure.source);
  const { link } = shared;
  const linked = link === null ? {} : { link };
  const { svg: plain, said } = svgOf(figure);
  const svg = plain === null ? null : stampMcp(plain, figure.kind, request.caller ?? null);
  lines.push(...said);
  const problems = [...said];
  const notes: string[] = [];
  const done = (
    rendered: boolean, content: readonly Content[], extra: { width?: number; height?: number; scale?: number; svg?: string } = {},
  ): Drawn => {
    // 読めなかった所があっても、読めた分は描く。**欠けた図だと必ず言う** (絵だけを見ると、完成した図に見える)。
    if (rendered && !report.ok) {
      const partial = `読めなかった所 (${figure.ran.failed} 件) を除いて描いています。線や部品の欠けた図なので、errors を直してから人に見せます`;
      lines.push(`  ${partial}`);
      notes.push(`図 ${figure.index}: ${partial}`);
    }
    if (link !== null) lines.push(`  playground で開く: ${link}`);
    const long = longLinkNote(shared);
    if (long !== null) {
      lines.push(`  ${long}`);
      notes.push(`図 ${figure.index}: ${long}`);
    }
    return { figure: { ...report, rendered, problems: problems.map((line) => line.trim()), ...extra, ...linked }, lines, content, notes };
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
    const out = standalone ? standaloneOf(figure, svg) : svg;
    const limit = standalone ? LIMITS.standaloneSvgChars : LIMITS.svgChars;
    if (out.length > limit) {
      return failed(`  SVG は ${out.length} 字あり、ここでは返せません (${limit} 字まで)。format を png にするか、CLI の render でファイルに書き出してください`);
    }
    lines.push(`  図 ${figure.index}: SVG (${out.length} 字)`);
    return done(true, [{ type: 'text', text: out }], { svg: out });
  }

  // 大きすぎる SVG は焼かない (焼く側のメモリが、SVG の字数の何百倍にもなる)。
  if (svg.length > LIMITS.pngSvgChars) {
    return failed(`  図が大きすぎて PNG に焼けません (SVG が ${svg.length} 字。${LIMITS.pngSvgChars} 字まで)。基板を小さくするか図を分けるか、CLI の render でファイルに書き出してください`);
  }

  try {
    const painted = figure.ran.circuit === null ? svg : paintCircuit(figure.ran.circuit, svg);
    const png = await drawers.png(painted, { scale: request.scale, maxSide: LIMITS.maxSide, maxTokens: LIMITS.maxTokens });
    // 丸めた値どうしで比べる。丸めた倍率を頼まれた倍率 (1.333) と比べると、下げていないのに「下げた」になる。
    const isLowered = png.scale !== undefined && rounded(png.scale) < rounded(request.scale);
    const baked = png.scale === undefined ? null : isLowered ? rounded(png.scale) : request.scale;
    const lowered = isLowered
      ? `倍率 ${request.scale} では上限 (長い辺 ${LIMITS.maxSide}px・1 枚 ${LIMITS.maxTokens} トークン) を越えるので、${baked} 倍で焼きました`
      : null;
    lines.push(`  図 ${figure.index}: PNG ${png.width}×${png.height}${lowered === null ? '' : ` (${lowered})`}`);
    if (lowered !== null) notes.push(`図 ${figure.index}: ${lowered}`);
    return done(true, [{ type: 'image', data: png.data.toString('base64'), mimeType: 'image/png' }], {
      width: png.width, height: png.height, ...(baked === null ? {} : { scale: baked }),
    });
  } catch (error) {
    return failed(`  PNG に焼けませんでした: ${reason(error)}`);
  }
}

/**
 * 画像を返したときに添える 1 行。**画像を利用者に見せないクライアントがある** (道具の返した画像を会話に出さず、
 * AI も画像があったことを言わない)。AI はリンクを受け取っていても見せないことがあるので、そのときの手を言う。
 * リンクが無い (図が長すぎる) ときは、SVG で呼び直す手だけを言う。
 *
 * **文面にだけ載せる。** 構造化した結果の `notes` は、その図について分かったことの置き場で、会話の中の画面にも出る
 * (画面が出ている相手には、図が見えている)。
 */
export const unseenImageNote = (linked: boolean): string =>
  `画像が利用者に見えないクライアントもあるので、見えていないときは${linked ? ' playground のリンクを返事に載せるか、' : ' '}format: svg で呼び直します。`;

/** 描く図を選ぶ。 */
function pick(figures: readonly Figure[], figure: number | undefined): readonly Figure[] {
  if (figure === undefined) return figures.slice(0, LIMITS.images);
  const found = figures.find(({ index }) => index === figure);
  if (found === undefined) throw new InputError(`figure は 1〜${figures.length} です (この文書の図は ${figures.length} 枚)`);
  return [found];
}

/** 線をピンの名前だけで書いた図は、仮の穴ではなく、同じつなぎ方で穴を決めた図を描く。 */
function placedOf(figure: Figure, context: Context): Figure {
  if (figure.placed === undefined) return figure;
  const { index, kind, line, label } = figure;
  const placed = runJob({ index, kind, line, label, source: figure.placed }, context);
  return { ...placed, doubts: figure.doubts, tips: figure.doubts.length > 0 ? [] : placed.tips };
}

export async function renderDocument(doc: Doc, given: Context, request: RenderRequest, drawers: Drawers): Promise<RenderResult> {
  const context = request.format === 'svg' && request.standalone === true ? { ...given, layers: true } : given;
  const { figures: ran, dropped } = runDocument(doc, context);
  const figures = withTidied(ran, context.cards).map((figure) => placedOf(figure, context));
  const versions = versionsOf(figures.map(({ kind }) => kind));
  const head = headLines(context, dropped);

  if (figures.length === 0) {
    return {
      content: [{ type: 'text', text: [...head, NO_FENCE, versionsLine(versions)].join('\n') }],
      report: { ok: false, notes: [...head, NO_FENCE], figures: [], total: 0, versions },
    };
  }

  const picked = pick(figures, request.figure);
  // TeX は 1 枚ずつしか回せないので、順に描く (並べて待っても速くならない)。
  const drawn: Drawn[] = [];
  for (const figure of picked) drawn.push(await drawFigure(figure, request, drawers));

  // 描かずに残した図があれば言う。`figure` で 1 枚を選んだときも同じ (ほかの図があることを言う)。
  const more = figures.length > picked.length
    ? [`この文書の図は ${figures.length} 枚です。ほかの図は figure に番号 (1〜${figures.length}) を書いて描きます。`]
    : [];
  // 画像を 1 枚でも返したら、見えない相手のための手を言う (SVG の回と、1 枚も描けなかった回には言わない)。
  const pictured = drawn.filter(({ content }) => content.some(({ type }) => type === 'image'));
  const unseen = pictured.length === 0 ? [] : [unseenImageNote(pictured.some(({ figure }) => figure.link !== undefined))];
  const count = layoutCountLines(picked, context.cards);
  const verdict = doneLines(picked, layoutTotalOf(picked, context.cards), `この図で完成です (描き直しは要りません)。${ANSWER_NOW}`);
  const plans = picked.flatMap(({ tidied }) => (tidied === undefined ? [] : [tidiedNote(tidied)]));
  const isDone = verdict.some((line) => line.includes(ANSWER_NOW)) && drawn.every(({ figure }) => figure.ok && figure.rendered);
  const tail = ['', summaryLine(picked), ...count, ...verdict, ...plans, ...more, ...unseen, versionsLine(versions)];
  return {
    content: [
      { type: 'text', text: [...head, ...drawn.flatMap(({ lines }) => lines), ...tail].join('\n') },
      ...drawn.flatMap(({ content }) => content),
    ],
    report: {
      ok: drawn.every(({ figure }) => figure.ok && figure.rendered),
      notes: [...verdict, ...plans, ...head, ...drawn.flatMap(({ notes }) => notes), ...count, ...more],
      figures: drawn.map(({ figure }) => figure),
      total: figures.length,
      versions,
      ...(isDone ? { answer: answerOf(picked) } : {}),
    },
  };
}
