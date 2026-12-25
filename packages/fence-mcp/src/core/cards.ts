import { EMPTY_CARD_TABLE, buildCardTable } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { readCardText } from 'part-card';
import { capped } from './check.ts';
import { InputError } from './input.ts';
import { LIMITS } from './limits.ts';

/**
 * 引数で渡された部品カード (名前 → `*.part.yaml` の中身) を、描くときに渡す表にする。
 *
 * 手元版は `path` の上にある `.tommie-fence/parts/` を自分で読む (`host/local.ts`)。こちらは**ファイルを
 * 開かない入口** (公開版、と手元版の markdown / source) のための口で、読み方は同じ
 * (part-card の `readCardText` → fence-kit の `buildCardTable`)。同梱の表と重なる型番は同梱が勝つ。
 */
export function cardsOf(cards: Readonly<Record<string, string>>): { readonly table: CardTable; readonly notes: readonly string[] } | null {
  const names = Object.keys(cards).sort();
  if (names.length === 0) return null;
  if (names.length > LIMITS.cards) throw new InputError(`cards は ${LIMITS.cards} 枚までです (${names.length} 枚あります)`);

  const notes: string[] = [];
  const placed = names.flatMap((name) => {
    const shown = name.replace(/\s+/g, ' ').slice(0, LIMITS.nameChars);
    // 大きすぎるカードは `readCardText` が読む前に断る。
    const { card, issues } = readCardText(cards[name] ?? '');
    for (const issue of issues) notes.push(`${shown}:${issue.line}: ${issue.severity === 'error' ? '誤り' : 'お知らせ'}: ${issue.message}`);
    return card === null ? [] : [{ card, file: shown }];
  });
  if (placed.length === 0) return { table: EMPTY_CARD_TABLE, notes: capped(notes) };
  const { table, notices } = buildCardTable(placed);
  for (const notice of notices) notes.push(`${notice.file}: お知らせ: ${notice.message}`);
  // 知らせは、どの道具もそのまま結果に載せる。件数と 1 件の字数をここで切る。
  return { table, notes: capped(notes) };
}
