import { createKicadFiller } from 'part-index/node';
import type { KicadFiller } from 'part-index/node';
import type { CardTable } from 'fence-kit';

/**
 * 内蔵にも手元の写しにも無い KiCad の記号を、利用者の索引の元のライブラリから足す (52 の docs/197 の段 C4。手元版の MCP・CLI と同じ)。
 * **vscode を知らない形**にしてある (試験で使うため)。つなぐのは `vscodeCards.ts`。
 *
 * プレビューはフェンスを 1 つ描くたびに表を訊き、打つたびに描き直す。文書の版と元の表が同じあいだは、前の答えを返す
 * (本文を読み直さない)。取り出した記号そのものは、足す口 (`createKicadFiller`) が覚えている。
 */
export type DocFilled = ReturnType<KicadFiller>;

export type DocFill = {
  /** その文書を描くときの表。`key` は文書ごとの名前 (URI)、`version` は文書の版、`text` は今の本文を返す口。 */
  readonly of: (key: string, version: number, base: CardTable | undefined, text: () => string) => DocFilled;
  readonly forget: (key: string) => void;
  readonly clear: () => void;
};

export function createDocFill(fill: KicadFiller = createKicadFiller()): DocFill {
  const known = new Map<string, { readonly version: number; readonly base: CardTable | undefined; readonly filled: DocFilled }>();
  return {
    of: (key, version, base, text) => {
      const before = known.get(key);
      if (before !== undefined && before.version === version && before.base === base) return before.filled;
      const filled = fill(text(), base);
      known.set(key, { version, base, filled });
      return filled;
    },
    forget: (key) => {
      known.delete(key);
    },
    clear: () => {
      known.clear();
    },
  };
}

type Note = { readonly line: number; readonly message: string };

/** 本文で最初にその参照が出る行 (1 始まり)。 */
const lineOf = (text: string, ref: string): number => Math.max(text.split('\n').findIndex((line) => line.includes(ref)), 0) + 1;

/** 読んだ記号ごとの、Problems に出す行と文。 */
export function drawnNotes(text: string, drawn: readonly string[]): readonly Note[] {
  return drawn.map((ref) => ({
    line: lineOf(text, ref),
    message: `${ref} は、この機械の KiCad のライブラリから読みました。文書に残すなら、命令「KiCad の記号を探して挿入」で .tommie-fence/kicad/ に写します`
      + ' (写さないと、KiCad の索引の無い所では描けません)',
  }));
}

/** ライブラリから引けない名前ごとの、Problems に出す行と文。古い名前 (`Device/CP`) で書かれた回路図は多い。 */
export function absentNotes(text: string, absent: DocFilled['absent']): readonly Note[] {
  return absent.map(({ ref, error }) => ({
    line: lineOf(text, ref),
    message: `${ref} は、この機械の KiCad のライブラリから引けません (${error})。命令「KiCad の記号を探して挿入」で探し直します (KiCad の版が上がって、名前が変わった記号かもしれません)`,
  }));
}
