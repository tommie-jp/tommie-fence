import { z } from 'zod';
import { checkDocument } from './core/check.ts';
import type { Context } from './core/check.ts';
import type { Doc } from './core/document.ts';
import { examples } from './core/examples.ts';
import { guide } from './core/guide.ts';
import { InputError, docOfArgs, kindOf, langOf } from './core/input.ts';
import { KIND_SPELLINGS } from './core/kinds.ts';
import type { Kind } from './core/kinds.ts';
import type { Library } from './core/library.ts';
import { LIMITS } from './core/limits.ts';
import { renderDocument } from './core/render.ts';
import type { Content, Drawers } from './core/render.ts';

/**
 * 道具の表。**MCP の SDK を知らない** — 入口 (`server.ts`) がこの表を SDK に登録する。
 * 試験はこの表を直に呼ぶ。
 *
 * 道具は 4 つ。どれも**読むだけ**で、何も書き換えない。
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

const text = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }] });

const failure = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

/** 引数の誤りを、例外のまま出さずに「読めなかった」という結果にする。 */
function guarded<Shape extends z.ZodRawShape>(
  shape: Shape,
  body: (args: z.infer<z.ZodObject<Shape>>) => ToolResult | Promise<ToolResult>,
): Tool['run'] {
  const schema = z.object(shape);
  return async (raw) => {
    const parsed = schema.safeParse(raw ?? {});
    if (!parsed.success) return failure(`引数を読めませんでした: ${z.prettifyError(parsed.error)}`);
    try {
      return await body(parsed.data);
    } catch (error) {
      if (error instanceof InputError) return failure(error.message);
      return failure(`道具の中で失敗しました: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
}

const kind = z.enum(KIND_SPELLINGS).optional();

const guideShape = {
  kind: kind.describe('図の種類。省くと、種類の一覧と進め方を返す'),
  doc: z.string().optional().describe('手引きの名前 (cheatsheet / syntax など)。省くと早見表、無い種類は syntax'),
  section: z.string().optional().describe('読みたい節の見出し (目次に出た字。一部でも探す)'),
};

const examplesShape = {
  kind: kind.describe('図の種類。省くと全種類の一覧'),
  name: z.string().optional().describe('例の名前 (一覧に出た字。05 のような番号でも探す)。書くと本文を返す'),
  query: z.string().optional().describe('例の中の語で探す (部品名・キー名など)'),
  file: z.string().optional().describe('例が読む隣のファイルの名前 (.csv .s2p など)。書くと中身を返す'),
};

/** `fence_check` と `fence_render` が共通で受ける引数。 */
const docShape = {
  markdown: z.string().optional().describe(`フェンスを含む Markdown 1 本 (${LIMITS.markdownChars} 字まで)。フェンスを全部確かめる`),
  kind: kind.describe('source を渡すときの図の種類'),
  source: z.string().optional().describe('フェンス 1 枚の中身 (YAML。``` の行は書かない)'),
  name: z.string().optional().describe('結果の見出しに使う名前 (ファイル名など)'),
  files: z.record(z.string(), z.string()).optional()
    .describe(`data: が読む隣のファイル。名前 → 中身 (${LIMITS.files} 個まで)。vna / scope / spectrum / graph で使う`),
  lang: z.enum(['ja', 'en']).optional().describe('図の中の言葉 (既定は ja)'),
};

/** 手元版だけが足す引数。 */
const localShape = {
  ...docShape,
  path: z.string().optional()
    .describe('手元のファイル (.md か .yaml) のパス。隣の data: のファイルと部品カードも読む。markdown / source の代わりに書く'),
};

type DocInput = z.infer<z.ZodObject<typeof localShape>>;

function documentOf(args: DocInput, host: Host): { readonly doc: Doc; readonly context: Context } {
  if (args.path === undefined) return docOfArgs(args);
  if (host.local === undefined) throw new InputError('このサーバーは path を読みません。markdown か source で渡してください');
  if (args.markdown !== undefined || args.source !== undefined || args.files !== undefined) {
    throw new InputError('path を書くときは markdown / source / files を書きません (隣のファイルはそのまま読みます)');
  }
  const { doc, context } = host.local(args.path, kindOf(args.kind));
  const lang = langOf(args.lang);
  return { doc, context: lang === undefined ? context : { ...context, lang } };
}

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
};

const versions = z.record(z.string(), z.string());

const notes = z.array(z.string());

const checkOutput = { ok: z.boolean(), notes, figures: z.array(z.object(figureShape)), versions };

const renderOutput = {
  ok: z.boolean(),
  notes,
  figures: z.array(z.object({
    ...figureShape,
    rendered: z.boolean(),
    problems: z.array(z.string()),
    width: z.number().optional(),
    height: z.number().optional(),
    link: z.string().optional(),
  })),
  total: z.number(),
  versions,
};

const WORKFLOW = '進め方は fence_guide → (fence_examples) → 書く → fence_check → fence_render。';

export function toolsOf(host: Host): readonly Tool[] {
  // 手元の口が無ければ path は引数に現れない (渡されても zod が落とす)。型は広いほうに合わせる。
  const shape = (host.local === undefined ? docShape : localShape) as typeof localShape;
  const renderShape = {
    ...shape,
    figure: z.number().int().min(1).optional().describe(`何枚目を描くか (1 始まり)。省くと先頭から ${LIMITS.images} 枚`),
    format: z.enum(['png', 'svg']).optional().describe('png (既定。画像で返す) か svg (文字で返す)'),
    scale: z.number().min(LIMITS.scale.min).max(LIMITS.scale.max).optional()
      .describe(`PNG の倍率 (既定 ${LIMITS.scale.default})。長い辺は ${LIMITS.maxSide}px まで`),
  };

  return [
    {
      name: 'fence_guide',
      title: 'tommie-fence の書き方',
      description: [
        'tommie-fence (Markdown のフェンスに YAML を書いて、回路図・ブレッドボード図・基板図・測定器の画面を描く道具) の書き方を返す。',
        'フェンスを書く前に必ず読む — 文法は独自で、推測では書けない。',
        'kind を省くと種類の一覧と進め方、kind を書くと早見表、長い手引きは目次を返すので section で節を選ぶ。',
      ].join(''),
      inputSchema: guideShape,
      run: guarded(guideShape, (args) => text(guide(host.library, args))),
    },
    {
      name: 'fence_examples',
      title: 'tommie-fence の例',
      description: [
        'tommie-fence の例 (どれも検査を通ることを確かめてある) を引く。',
        'kind を省くと全種類の一覧、kind で一覧、kind と name で本文、query で例の中の語を探す。',
        '書き方に迷ったら、近い例を写すのが確か。',
      ].join(''),
      inputSchema: examplesShape,
      run: guarded(examplesShape, (args) => text(examples(host.library, args))),
    },
    {
      name: 'fence_check',
      title: 'フェンスを確かめる',
      description: [
        'tommie-fence のフェンスを確かめて、ネットリスト (どの端子がつながったか)・読み取り値・読めなかった所・お知らせ・検査 (ERC) を返す。図は描かない。',
        'Markdown 1 本 (markdown) か、フェンス 1 枚 (kind と source) を渡す。',
        '出る文面は tommie-fence の CLI の check と同じ。行番号は渡した文書の行。',
        'フェンスを書いたら、人に見せる前に必ずこれで確かめる。',
        WORKFLOW,
      ].join(''),
      inputSchema: shape,
      outputSchema: checkOutput,
      run: guarded(shape, (args) => {
        const { doc, context } = documentOf(args, host);
        const { text: said, report } = checkDocument(doc, context);
        return { content: [{ type: 'text', text: said }], structuredContent: report };
      }),
    },
    {
      name: 'fence_render',
      title: 'フェンスを図にする',
      description: [
        'tommie-fence のフェンスを確かめた上で図にして、PNG の画像 (既定) か SVG の文字で返す。確かめた結果 (fence_check と同じ文面) も一緒に返す。',
        `1 回に返す図は ${LIMITS.images} 枚まで。図の多い文書は figure で 1 枚ずつ描く。`,
        '回路図 (circuit) は TeX を回すので 1 枚に数秒かかる。',
        WORKFLOW,
      ].join(''),
      inputSchema: renderShape,
      outputSchema: renderOutput,
      run: guarded(renderShape, async (args) => {
        const { doc, context } = documentOf(args, host);
        const { content, report } = await renderDocument(doc, context, {
          ...(args.figure === undefined ? {} : { figure: args.figure }),
          format: args.format ?? 'png',
          scale: args.scale ?? LIMITS.scale.default,
        }, host.drawers);
        return { content, structuredContent: report };
      }),
    },
  ];
}
