import type { EngineId } from 'fence-sim';
import { kicadRefsIn } from 'part-index';
import { z } from 'zod';
import { cardsOf } from './core/cards.ts';
import { checkDocument } from './core/check.ts';
import type { Context } from './core/check.ts';
import { compareDocument } from './core/compare.ts';
import type { Doc } from './core/document.ts';
import { examples } from './core/examples.ts';
import { guide } from './core/guide.ts';
import { InputError, checkDocSize, docOfArgs, kindOf, langOf } from './core/input.ts';
import { KIND_SPELLINGS } from './core/kinds.ts';
import type { Kind } from './core/kinds.ts';
import type { Library } from './core/library.ts';
import { KICAD_UNSEARCHED, kicadLines, undrawnNote } from './core/kicad.ts';
import type { KicadLibrary } from './core/kicad.ts';
import { LIMITS, TOO_LARGE_RESULT } from './core/limits.ts';
import { parts } from './core/parts.ts';
import { renderDocument } from './core/render.ts';
import type { Content, Drawers } from './core/render.ts';
import { GIVEN_LIMITS, SIM_LIMITS, SUBCKT_LIMITS, simulateDocument } from './core/simulate.ts';
import type { Simulator } from './core/simulate.ts';
import { wordsOf } from './words/index.ts';
import type { ServerLang, Words } from './words/index.ts';

/**
 * 道具の表。**MCP の SDK を知らない** — 入口 (`server.ts`) がこの表を SDK に登録する。
 * 試験はこの表を直に呼ぶ。
 *
 * 道具は 7 つ (回路図を回す `fence_simulate` は、ホストが計算の口を渡したときだけ)。どれも**読むだけ**で、何も書き換えない。
 */

/** 宿主 (入口) が用意して渡すもの。 */
export type Host = {
  readonly library: Library;
  readonly drawers: Drawers;
  /**
   * 手元のファイルを読む口。**手元版 (stdio) だけが渡す。** 渡さなければ、道具の引数に `path` は現れない
   * (公開版がサーバーの上のファイルを読まないことを、型と引数の両方で決める)。
   */
  readonly local?: (path: string, kind: Kind | null) => { readonly doc: Doc; readonly context: Context };
  /** 回路図を ngspice で回す口。渡さなければ `fence_simulate` は並ばない。 */
  readonly simulator?: Simulator;
  /** `fence_simulate` の `models` に `.subckt` も受けるか。**手元版 (stdio) だけが頼む** (計算の量と、モデルの利用条件のため)。 */
  readonly subcircuits?: boolean;
  /** KiCad の公式ライブラリを引く口。手元版は利用者の索引を、公開版は置き場を名指ししたライブラリ (`FENCE_MCP_KICAD`) を渡す。 */
  readonly kicad?: KicadLibrary;
  /**
   * 会話の中に図を出す画面 (1 つの HTML)。渡さなければ画面は出さない (道具は同じに使える)。
   * 束ねたときに作って隣に置き、入口が読んで渡す。
   */
  readonly view?: string;
  /**
   * 思わぬ失敗を受け取る口。渡すと、**相手には例外の文面を返さない** (サーバーの中のパスなどが混ざりうる)。
   * 公開版だけが渡す。手元版は文面をそのまま見せる (直す人が自分なので)。
   */
  readonly onFailure?: (error: unknown) => void;
};

export type ToolResult = {
  readonly content: readonly Content[];
  readonly structuredContent?: Readonly<Record<string, unknown>>;
  readonly isError?: boolean;
};

export type Tool = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: z.ZodRawShape;
  readonly outputSchema?: z.ZodRawShape;
  readonly run: (args: unknown) => Promise<ToolResult>;
};

/** どの ngspice で回すか。分からなければ言わないだけにする (版のために手引きを失敗にしない)。 */
export const engineIn = async (simulator: Host['simulator']): Promise<EngineId | null> => (await simulator?.engine?.().catch(() => null)) ?? null;

const text = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }] });

const failure = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

/** 結果の字の合計 (文面 + 構造化した結果)。画像は数えない (枚数と大きさを別に切っている)。 */
function textSizeOf(result: ToolResult): number {
  const said = result.content.reduce((sum, part) => sum + (part.type === 'text' ? part.text.length : 0), 0);
  return said + (result.structuredContent === undefined ? 0 : JSON.stringify(result.structuredContent).length);
}

export { TOO_LARGE_RESULT };

/**
 * **出口の最後の守り。** 欄ごとの上限 (件数・1 件の字数・1 枚ぶんの字数) を置き忘れた欄があっても、大きすぎる結果は送らない。
 * 小さな要求から数十 MB の結果を組ませると、受け口が運ぶだけでメモリを食い潰す。
 */
const bounded = (result: ToolResult): ToolResult => (textSizeOf(result) > LIMITS.outputChars ? failure(TOO_LARGE_RESULT) : result);

/** 引数の誤りを、例外のまま出さずに「読めなかった」という結果にする。 */
function guarded<Shape extends z.ZodRawShape>(
  shape: Shape,
  body: (args: z.infer<z.ZodObject<Shape>>) => ToolResult | Promise<ToolResult>,
  onFailure: Host['onFailure'],
): Tool['run'] {
  const schema = z.object(shape);
  return async (raw) => {
    const parsed = schema.safeParse(raw ?? {});
    if (!parsed.success) return failure(`引数を読めませんでした: ${z.prettifyError(parsed.error)}`);
    try {
      return bounded(await body(parsed.data));
    } catch (error) {
      if (error instanceof InputError) return failure(error.message);
      if (onFailure !== undefined) {
        onFailure(error);
        return failure('道具の中で失敗しました');
      }
      return failure(`道具の中で失敗しました: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
}

const kind = z.enum(KIND_SPELLINGS).optional();

const guideShapeOf = (words: Words) => ({
  kind: kind.describe(words.guide.kind),
  doc: z.string().optional().describe(words.guide.doc),
  section: z.string().max(LIMITS.phraseChars).optional().describe(words.guide.section),
});

const examplesShapeOf = (words: Words) => ({
  kind: kind.describe(words.examples.kind),
  name: z.string().optional().describe(words.examples.name),
  query: z.string().max(LIMITS.phraseChars).optional().describe(words.examples.query),
  file: z.string().optional().describe(words.examples.file),
});

/** `fence_check` と `fence_render` が共通で受ける引数。 */
const docShapeOf = (words: Words) => ({
  markdown: z.string().optional().describe(words.doc.markdown),
  kind: kind.describe(words.doc.kind),
  source: z.string().optional().describe(words.doc.source),
  name: z.string().optional().describe(words.doc.name),
  files: z.record(z.string(), z.string()).optional().describe(words.doc.files),
  cards: z.record(z.string(), z.string()).optional().describe(words.doc.cards),
  lang: z.enum(['ja', 'en']).optional().describe(words.doc.lang),
});

/** 手元版だけが足す引数。 */
const localShapeOf = (words: Words) => ({
  ...docShapeOf(words),
  path: z.string().optional().describe(words.doc.path),
});

type LocalShape = ReturnType<typeof localShapeOf>;

type DocInput = z.infer<z.ZodObject<LocalShape>>;

/**
 * 図の中の言葉は、引数の `lang` が先。無ければサーバーの言葉 (英語のサーバーは英語の図)。
 * 日本語のサーバーは何も足さない (コアの既定に任せる)。
 */
function documentOf(raw: DocInput, host: Host, serverLang: ServerLang): { readonly doc: Doc; readonly context: Context } {
  const read = readDocument(raw, host, serverLang);
  const { doc, context } = read;
  const { cards, notes } = fillKicad(doc.whole ? doc.source : doc.markdown, context.cards, host);
  if (cards === context.cards && notes.length === 0) return read;
  return { doc, context: { ...context, ...(cards === undefined ? {} : { cards }), notes: [...(context.notes ?? []), ...notes] } };
}

/** 内蔵に無い KiCad の記号を足す。ライブラリを持たないサーバーは、足せない記号があることだけを言う。 */
function fillKicad(text: string, cards: Context['cards'], host: Host): ReturnType<KicadLibrary['fill']> {
  if (host.kicad !== undefined) return host.kicad.fill(text, cards);
  const refs = kicadRefsIn(text).filter((ref) => !Object.hasOwn(cards?.kicad ?? {}, ref));
  return { cards, notes: refs.length === 0 ? [] : [undrawnNote(refs, KICAD_UNSEARCHED.server)] };
}

function readDocument(raw: DocInput, host: Host, serverLang: ServerLang): { readonly doc: Doc; readonly context: Context } {
  const args = raw.lang === undefined && serverLang === 'en' ? { ...raw, lang: 'en' as const } : raw;
  if (args.path === undefined) return docOfArgs(args);
  if (host.local === undefined) throw new InputError('このサーバーは path を読みません。markdown か source で渡してください');
  if (args.markdown !== undefined || args.source !== undefined || args.files !== undefined || args.cards !== undefined) {
    throw new InputError('path を書くときは markdown / source / files / cards を書きません (隣のファイルと部品カードはそのまま読みます)');
  }
  const { doc, context } = host.local(args.path, kindOf(args.kind));
  // 字で渡した文書と同じ上限を掛ける (ファイルの大きさの上限だけでは、字数と 1 行の長さの上限を越えた文書が通る)。
  checkDocSize(doc);
  const lang = langOf(args.lang);
  return { doc, context: lang === undefined ? context : { ...context, lang } };
}

/**
 * 字か null。zod の `.nullable()` は JSON Schema の `type: ["string", "null"]` (型の配列) に畳まれる。正しい書き方だが、
 * 型を 1 つしか受けない作りの相手 (Gemini の関数の定義など) は、道具ごと断るか制約を落とす。字の枝に説明を付けると
 * 畳まれずに `anyOf` の 2 本で出る (MCP Inspector の `--strict` がすすめる形)。`server.test.ts` が見張る。
 */
const textOrNull = (description: string) => z.union([z.string().describe(description), z.null()]);

const figureShape = {
  index: z.number(),
  kind: z.string(),
  line: z.number(),
  label: z.string(),
  ok: z.boolean(),
  netlist: z.array(z.object({ name: z.string(), refs: z.array(z.string()) })),
  readings: z.array(z.string()),
  errors: z.array(z.string()),
  notices: z.array(z.string()),
  erc: z.array(z.string()),
  lone: z.array(z.string()),
  labels: z.array(z.string()),
  pins: z.array(z.object({
    part: z.string(),
    at: z.string(),
    pins: z.array(z.object({
      name: z.string(),
      number: textOrNull('Pin number, when the name is not the number'),
      side: z.string(),
      at: z.string(),
      exact: z.boolean(),
    })),
  })),
  doubts: z.array(z.string()),
  tips: z.array(z.string()),
  tidied: z.object({ source: z.string(), before: z.number(), after: z.number(), basis: z.string() }).optional(),
};

const versions = z.record(z.string(), z.string());

const notes = z.array(z.string());

const layoutOutput = z.object({
  checked: z.number(),
  findings: z.array(z.object({
    file: z.string(),
    line: z.number(),
    fence: z.string(),
    title: textOrNull('Title of the figure'),
    sheet: textOrNull('Sheet, for a board drawn on several sheets'),
    kind: z.string(),
    a: z.string(),
    b: z.string(),
    amount: z.number(),
    unit: z.string(),
    grade: z.string(),
    nets: z.string().optional(),
    said: z.string(),
  })),
  total: z.number(),
  unseen: z.number(),
  skipped: z.number(),
  notes,
});

const checkOutput = { ok: z.boolean(), notes, figures: z.array(z.object(figureShape)), layout: layoutOutput.optional(), converted: z.string().optional().describe('The circuit fence made from a KiCad schematic given as path'), versions };

const partPins = z.object({ part: z.string(), pins: z.array(z.string()) });

const groups = z.array(z.array(z.string()));

const compareOutput = {
  ok: z.boolean(),
  pairs: z.array(z.object({
    base: z.number(),
    here: z.number(),
    baseLabel: z.string(),
    hereLabel: z.string(),
    ok: z.boolean(),
    complete: z.boolean(),
    matched: z.number(),
    mismatches: z.array(z.object({ base: groups, here: groups })),
    flipped: z.array(z.string()),
    onlyBase: z.array(partPins),
    onlyHere: z.array(partPins),
    unnamed: z.array(z.object({ part: z.string(), base: z.array(z.string()), here: z.array(z.string()) })),
    loose: z.object({ base: z.array(z.string()), here: z.array(z.string()) }),
    alone: z.array(z.string()),
    idle: z.array(z.string()),
    spare: z.array(z.string()),
    values: z.array(z.object({ part: z.string(), base: z.string(), here: z.string() })),
    missing: z.array(z.string()),
    renamed: z.array(z.object({ base: z.string(), here: z.string() })),
    unused: z.array(z.string()),
  })),
  notes,
  versions,
};

const partsOutput = {
  total: z.number(),
  parts: z.array(z.object({
    table: z.string(),
    models: z.array(z.string()),
    kind: textOrNull('Kind of part, or the shape it is placed as (dip8 and so on)'),
    circuit: textOrNull('Line that places the part on a schematic').optional(),
    breadboard: textOrNull('Line that places the IC on a breadboard, with the hole of each pin').optional(),
    perfboard: textOrNull('Line that places the IC on a perfboard, with the hole of each pin').optional(),
    package: textOrNull('Package or product name'),
    pins: z.array(z.string()),
    order: z.string(),
    role: z.string(),
    note: textOrNull('Note on the part'),
    source: textOrNull('Document the pins were checked against'),
    local: z.boolean(),
  })),
  kinds: z.array(z.object({
    type: z.string(), name: z.string(), note: textOrNull('Which of the similar kinds to choose'), circuit: z.string(), breadboard: textOrNull('Line for a breadboard'), perfboard: textOrNull('Line for a perfboard'),
  })).describe('Parts written by their kind, not by a model number (LED, resistor and so on), with lines to copy'),
  more: z.array(z.string()),
  kicad: z.object({
    total: z.number(),
    hits: z.array(z.object({
      ref: z.string(), description: z.string(), footprint: z.string(), datasheet: z.string(),
      pins: z.number(), units: z.number(), bundled: z.boolean(), prefix: z.string(),
    })),
  }).optional().describe('Symbols of the official KiCad library that match (servers that hold the library only)'),
  notes,
};

const partsShapeOf = (words: Words) => ({
  query: z.string().max(LIMITS.queryChars).optional().describe(words.parts.query),
  cards: docShapeOf(words).cards,
});

const renderOutput = {
  ok: z.boolean(),
  notes,
  figures: z.array(z.object({
    ...figureShape,
    rendered: z.boolean(),
    problems: z.array(z.string()),
    width: z.number().optional(),
    height: z.number().optional(),
    scale: z.number().optional(),
    svg: z.string().optional(),
    link: z.string().optional(),
  })),
  total: z.number(),
  versions,
  answer: z.string().optional(),
};

const measuredRow = z.object({ key: z.string(), label: z.string(), value: z.number().optional(), unit: z.string(), text: z.string() });

const simulateOutput = {
  ok: z.boolean(),
  index: z.number(),
  label: z.string(),
  problems: z.array(z.string()),
  notes,
  engine: z.object({ name: z.string(), version: z.string() }).optional(),
  analysis: z.string().optional(),
  operating: z.array(measuredRow),
  measured: z.array(measuredRow),
  rows: z.array(z.object({ values: z.record(z.string(), z.string()), measured: z.array(measuredRow) })),
  best: z.number().optional().describe('Row with the highest gain peak (1-based), for an ac sweep'),
  netlist: z.string().optional(),
  graph: z.string().optional().describe('graph fence of the result'),
  source: z.string().optional().describe('The circuit fence with the values replaced'),
  versions,
};

/** 部品の値の字数。`spice:` の語 (`ac dec 50 10 1M`) の字数。 */
const VALUE_CHARS = 40;
const ANALYSIS_CHARS = 120;

const simulateShapeOf = (words: Words, subcircuits: boolean) => ({
  figure: z.number().int().min(1).optional().describe(words.simulate.figure),
  analysis: z.string().max(ANALYSIS_CHARS).optional().describe(words.simulate.analysis),
  values: z.record(z.string(), z.string().max(VALUE_CHARS)).optional().describe(words.simulate.values),
  sweep: z.record(z.string(), z.array(z.string().max(VALUE_CHARS)).max(SIM_LIMITS.combos)).optional().describe(words.simulate.sweep),
  models: z.record(z.string(), z.string().max(subcircuits ? SUBCKT_LIMITS.chars : GIVEN_LIMITS.chars)).optional().describe(words.simulate.models(subcircuits)),
});

export function toolsOf(host: Host, lang: ServerLang = 'ja'): readonly Tool[] {
  const words = wordsOf(lang);
  const guard = <Shape extends z.ZodRawShape>(shape: Shape, body: Parameters<typeof guarded<Shape>>[1]): Tool['run'] => guarded(shape, body, host.onFailure);
  const guideShape = guideShapeOf(words);
  const examplesShape = examplesShapeOf(words);
  const partsShape = partsShapeOf(words);
  // 手元の口が無ければ path は引数に現れない (渡されても zod が落とす)。型は広いほうに合わせる。
  const shape = (host.local === undefined ? docShapeOf(words) : localShapeOf(words)) as LocalShape;
  const renderShape = {
    ...shape,
    figure: z.number().int().min(1).optional().describe(words.render.figure),
    format: z.enum(['png', 'svg']).optional().describe(words.render.format),
    scale: z.number().min(LIMITS.scale.min).max(LIMITS.scale.max).optional().describe(words.render.scale),
    standalone: z.boolean().optional().describe(words.render.standalone),
  };

  const checkShape = {
    ...shape,
    layout: z.boolean().optional().describe(words.check.layout),
  };
  // 突き合わせは Markdown 1 本の中の図どうし。フェンス 1 枚 (kind と source) は比べる相手が無いので受けない。
  const { kind: _kind, source: _source, files: _files, lang: _lang, ...compareDoc } = shape;
  const compareShape = {
    ...compareDoc,
    figures: z.array(z.number().int().min(1)).max(LIMITS.figures).optional().describe(words.compare.figures),
    base: z.number().int().min(1).optional().describe(words.compare.base),
    same: z.array(z.string().max(LIMITS.sameChars)).max(LIMITS.same).optional().describe(words.compare.same),
  };

  // 回せるのは回路図だけなので、種類は聞かない。引数の部品カードはピンの名前だけで SPICE のモデルを持たないので、受けても使い道が無い
  // (KiCad の記号は、図を描くときと同じくホストが探して渡す)。
  const { kind: _simKind, files: _simFiles, cards: _simCards, lang: _simLang, ...simulateDoc } = shape;
  const simulateShape = { ...simulateDoc, ...simulateShapeOf(words, host.subcircuits === true) };
  const { simulator, subcircuits = false } = host;

  return [
    {
      name: 'fence_guide',
      title: words.guide.title,
      description: words.guide.description,
      inputSchema: guideShape,
      run: guard(guideShape, async (args) => text(guide(host.library, args, args.kind !== undefined || simulator === undefined ? null : { engine: await engineIn(simulator) }))),
    },
    {
      name: 'fence_examples',
      title: words.examples.title,
      description: words.examples.description,
      inputSchema: examplesShape,
      run: guard(examplesShape, (args) => text(examples(host.library, args))),
    },
    {
      name: 'fence_check',
      title: words.check.title,
      description: words.check.description,
      inputSchema: checkShape,
      outputSchema: checkOutput,
      run: guard(checkShape, (args) => {
        const { doc, context } = documentOf(args, host, lang);
        const { text: said, report } = checkDocument(doc, context, { layout: args.layout });
        return { content: [{ type: 'text', text: said }], structuredContent: report };
      }),
    },
    {
      name: 'fence_compare',
      title: words.compare.title,
      description: words.compare.description,
      inputSchema: compareShape,
      outputSchema: compareOutput,
      run: guard(compareShape, (args) => {
        // 突き合わせは `files` を受けないので、「files に渡します」とは言わない。
        const { doc, context } = documentOf(args, host, lang);
        const quiet = { ...context, lateNotes: () => [] };
        const { text: said, report } = compareDocument(doc, quiet, { figures: args.figures, base: args.base, same: args.same });
        return { content: [{ type: 'text', text: said }], structuredContent: report };
      }),
    },
    {
      name: 'fence_parts',
      title: words.parts.title,
      description: words.parts.description,
      inputSchema: partsShape,
      outputSchema: partsOutput,
      run: guard(partsShape, (args) => {
        const cards = args.cards === undefined ? null : cardsOf(args.cards);
        const { text: said, report } = parts({ query: args.query }, cards?.table, lang);
        // 部品カードの誤りとお知らせは、文面と構造化した結果の両方に載せる。
        const found = args.query === undefined || args.query.trim() === '' ? null : host.kicad === undefined ? KICAD_UNSEARCHED.server : host.kicad.search(args.query);
        // 探せない理由 (索引が無い・訳語の無い日本語など) は、部品の表にも種類の名前にも当たらなかったときだけ言う。
        const noted = [...(cards?.notes ?? []), ...(typeof found === 'string' && report.total === 0 && report.kinds.length === 0 ? [found.startsWith('KiCad') ? found : `KiCad の記号: ${found}`] : [])];
        const kicad = found === null || typeof found === 'string' || found.total === 0 ? null : found;
        return {
          content: [{ type: 'text', text: [...noted, ...(kicad === null || report.total > 0 ? [] : kicadLines(kicad)), said, ...(kicad === null || report.total === 0 ? [] : kicadLines(kicad, true))].join('\n') }],
          structuredContent: { ...report, ...(kicad === null ? {} : { kicad }), notes: [...noted, ...report.notes] },
        };
      }),
    },
    {
      name: 'fence_render',
      title: words.render.title,
      description: words.render.description,
      inputSchema: renderShape,
      outputSchema: renderOutput,
      run: guard(renderShape, async (args) => {
        const { doc, context } = documentOf(args, host, lang);
        const { content, report } = await renderDocument(doc, context, {
          ...(args.figure === undefined ? {} : { figure: args.figure }),
          format: args.format ?? 'png',
          scale: args.scale ?? LIMITS.scale.default,
          standalone: args.standalone ?? false,
        }, host.drawers);
        return { content, structuredContent: report };
      }),
    },
    ...(simulator === undefined ? [] : [{
      name: 'fence_simulate',
      title: words.simulate.title,
      description: words.simulate.description,
      inputSchema: simulateShape,
      outputSchema: simulateOutput,
      run: guard(simulateShape, async (args) => {
        const { doc, context } = documentOf(args.source === undefined ? args : { ...args, kind: 'circuit' }, host, lang);
        const { text: said, report } = await simulateDocument(doc, args, simulator, { ...context, subcircuits });
        return { content: [{ type: 'text', text: said }], structuredContent: report };
      }),
    }]),
  ];
}
