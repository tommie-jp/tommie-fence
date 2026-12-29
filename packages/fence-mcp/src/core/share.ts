import { deflateSync } from 'node:zlib';
import type { Kind } from './kinds.ts';
import { LIMITS } from './limits.ts';

/**
 * playground で同じ図を開くリンク。**人が続きを手で直せるように**、描いた図に添える。
 *
 * 形は playground の `share.ts` が読む 2 つ (`#<種類>/<base64url>` と、zlib で詰めた `#<種類>/z.<base64url>`) の、
 * 短いほう。あちらは「読み口は足すだけ。減らさない」と決めてあるので、ここで作ったリンクは切れない。
 * サーバーには何も預けない。詰めるのは zlib の形 — 検算が付くので、字の化けたリンクを黙って別の図にしない。
 */
export const PLAYGROUND_URL = 'https://tommie-jp.github.io/tommie-fence/';

export type ShareLink = {
  /** 長すぎるとき (`LIMITS.linkChars`) は null。 */
  readonly link: string | null;
  /** リンクの字数 (出さなかったときも、出していればの長さ)。 */
  readonly chars: number;
};

/** フェンスの中身を載せたリンク。 */
export function shareLink(kind: Kind, source: string): ShareLink {
  const plain = Buffer.from(source, 'utf8').toString('base64url');
  const packed = `z.${deflateSync(source, { level: 9 }).toString('base64url')}`;
  const link = `${PLAYGROUND_URL}#${kind}/${packed.length < plain.length ? packed : plain}`;
  return { link: link.length > LIMITS.linkChars ? null : link, chars: link.length };
}

/** リンクが長いときのお知らせ。目安 (`LIMITS.linkNoticeChars`) までなら null。**図の誤りではない**ことも言う。 */
export function longLinkNote({ link, chars }: ShareLink): string | null {
  if (chars <= LIMITS.linkNoticeChars) return null;
  const remedy = '人に渡すときは、フェンスを .md に保存してファイルで渡すか、図を分けます (図の誤りではありません)';
  return link === null
    ? `playground のリンクは付けていません (${chars} 字になり、上限の ${LIMITS.linkChars} 字を越えるため)。${remedy}`
    : `playground のリンクが ${chars} 字あり、目安の ${LIMITS.linkNoticeChars} 字 (2 KB) を越えています。貼る先によっては途中で切れて開けません。${remedy}`;
}
