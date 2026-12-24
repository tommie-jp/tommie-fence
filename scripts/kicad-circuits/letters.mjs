/** 名前の綴りの流儀 (TI の `1A1`、Nexperia の `1A0` など) の読み替え。左が資料か部品カード、右が KiCad。 */
export const letters = (from, to) => {
  const [names, others] = [from.trim().split(/\s+/), to.trim().split(/\s+/)];
  if (names.length !== others.length) throw new Error(`読み替えの数が違います (${names.length} と ${others.length}): ${from}`);
  return Object.fromEntries(names.map((one, index) => [one, others[index]]));
};
