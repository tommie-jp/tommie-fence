import { LineCounter, isNode, parseDocument } from 'yaml';
import { readCard } from 'fence-kit';
import type { PartCard } from 'fence-kit';

/**
 * 部品カードの字を読む (52 の docs/158 の 2-1)。YAML を読み、fence-kit の `readCard` で検め、
 * 言うことの道筋 (`['pins', 3]`) を**行番号に直す**。Node の API を使わないので、ブラウザでも呼べる。
 */
export type CardTextIssue = {
  /** 1 始まりの行。 */
  readonly line: number;
  readonly message: string;
  readonly severity: 'error' | 'notice';
};

export type CardTextRead = { readonly card: PartCard | null; readonly issues: readonly CardTextIssue[] };

/** 1 枚の字の上限。部品 1 つのカードがこれを越えることはない (大きな字で詰まらせない)。 */
export const MAX_CARD_BYTES = 64 * 1024;

/** 大きすぎるときの文 (ファイルを読む前に断る側も使う)。 */
export const cardTooLarge = (): string => TOO_LARGE_TEXT;

/** 1 枚のカードについて言う YAML の誤りの数と、1 件の字数。 */
const MAX_YAML_ERRORS = 10;
const MAX_YAML_ERROR_CHARS = 300;

const TOO_LARGE_TEXT = `部品カードが大きすぎます (${MAX_CARD_BYTES / 1024} KB まで)`;

/** 字を読んで部品カードにする。読めなければ card は null で、行番号つきの理由が並ぶ。 */
export function readCardText(text: string): CardTextRead {
  if (text.length > MAX_CARD_BYTES) return { card: null, issues: [{ line: 1, message: TOO_LARGE_TEXT, severity: 'error' }] };
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false, uniqueKeys: true });
  if (doc.errors.length > 0) {
    // 誤りは先頭の数件だけを言い、1 件の文も切る。`]` を 6 万個並べたカードは 6 万件の誤りになり、
    // 読めない字を並べたカードは 1 件の文が 100 KB を越える (どちらも、言う側と受け取る側のメモリを食い潰す)。
    const shown = doc.errors.slice(0, MAX_YAML_ERRORS).map((error) => ({
      line: error.linePos?.[0].line ?? 1,
      message: `YAML として読めません: ${(error.message.split('\n')[0] ?? '').slice(0, MAX_YAML_ERROR_CHARS)}`,
      severity: 'error' as const,
    }));
    const rest = doc.errors.length - shown.length;
    return {
      card: null,
      issues: rest === 0 ? shown : [...shown, { line: 1, message: `YAML の誤りは、ほかに ${rest} 件あります (先頭の ${MAX_YAML_ERRORS} 件だけを言っています)`, severity: 'error' as const }],
    };
  }

  /** 道筋の行。その節が無ければ (書き忘れた欄)、親をさかのぼる。 */
  const lineOf = (path: readonly (string | number)[]): number => {
    for (let depth = path.length; depth > 0; depth -= 1) {
      const node: unknown = doc.getIn(path.slice(0, depth), true);
      if (isNode(node) && node.range !== null && node.range !== undefined) return lineCounter.linePos(node.range[0]).line;
    }
    return 1;
  };

  // 別名 (`&a` `*a`) を重ねて膨らませる字は、toJS が数えて投げる。そのカードだけを誤りにする
  // (投げたままにすると、同じ置き場のほかのカードまで読めなくなる)。
  let value: unknown;
  try {
    value = doc.toJS({ maxAliasCount: 50 });
  } catch (error) {
    return { card: null, issues: [{ line: 1, message: `YAML として読めません: ${error instanceof Error ? error.message : String(error)}`, severity: 'error' }] };
  }
  const { card, issues } = readCard(value);
  return {
    card,
    issues: issues.map((issue) => ({ line: lineOf(issue.path), message: issue.message, severity: issue.severity })),
  };
}
