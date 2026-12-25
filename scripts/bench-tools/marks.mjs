// 道具ごとの採点が共に使う、割合と行の作り方。1 件は `{ query, isRight, said, seen, how? }`。
export const shareOf = (some) => (some.length === 0 ? 0 : some.filter(({ isRight }) => isRight).length / some.length);
export const count = (some) => `${some.filter(({ isRight }) => isRight).length} / ${some.length}`;
export const missedLines = (title, some, show) => some.filter(({ isRight }) => !isRight).slice(0, show)
  .map(({ how, query, said }) => `  × ${title}${how === undefined ? '' : ` (${how})`} 「${query}」${said === undefined || said === '' ? '' : `: ${said}`}`);
