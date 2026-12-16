import type { Kind } from './kinds.ts';
import { LIMITS } from './limits.ts';

/**
 * playground で同じ図を開くリンク。**人が続きを手で直せるように**、描いた図に添える。
 *
 * 形は playground の `share.ts` が読む `#<種類>/<base64url>`。あちらは「読み口は足すだけ。
 * 減らさない」と決めてあるので、ここで作ったリンクは切れない。サーバーには何も預けない。
 */
export const PLAYGROUND_URL = 'https://tommie-jp.github.io/tommie-fence/';

/** フェンスの中身を載せたリンク。長すぎて貼れないときは null。 */
export function shareLink(kind: Kind, source: string): string | null {
  const link = `${PLAYGROUND_URL}#${kind}/${Buffer.from(source, 'utf8').toString('base64url')}`;
  return link.length > LIMITS.linkChars ? null : link;
}
