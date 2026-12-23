import { parse, relative, sep } from 'node:path';

/** `child` が `parent` の中か (同じ場所は含まない)。置き場の外を指すリンクを断るのに使う。 */
export const isInside = (child: string, parent: string): boolean => {
  const path = relative(parent, child);
  return path !== '' && !path.startsWith('..') && !path.startsWith(sep) && parse(path).root === '';
};
