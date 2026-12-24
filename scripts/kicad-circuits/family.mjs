// 部品の表を短く書く道具。

/** 冊の名前と型番の並び → 参照ごとの行。`part` が関数なら、型番を渡して作る。 */
export const family = (library, names, part) => Object.fromEntries(names.trim().split(/\s+/).map((name) => [`${library}/${name}`, typeof part === 'function' ? part(name) : part]));
/** 型番の頭と、電圧の並び → 型番の並び。 */
export const each = (head, tails, end = '') => tails.split(' ').map((tail) => `${head}${tail}${end}`).join(' ');
