import { KIND_LABEL, toKind } from './kinds.ts';
import type { Kind } from './kinds.ts';

/**
 * 書いたフェンスを URL に載せる。**アドレス欄をそのまま渡せば同じ図が出る**
 * ようにするためのもの (mermaid.live と同じ流儀)。
 *
 * 形は 2 つ。サーバーに何も預けないので、リンクが切れない。
 *
 * - `#<種類>/<base64url>` … 中身をそのまま載せた形
 * - `#<種類>/z.<base64url>` … zlib で詰めた形。長い図ほど短くなる
 *
 * 組むのは fence-mcp の `share.ts` (短いほうを選ぶ)。**読み口は足すだけ。減らさない** —
 * 配ってあるリンクを切らないため。**種類を頭に平文で置く**のは、
 * リンクを見ただけでどのフェンスか分かるようにするため。
 */

/** 詰めた形の印。`.` は base64url に無い字なので、そのままの形と取り違えない。 */
const PACKED = 'z.';

/**
 * 詰めた中身を戻した大きさの上限。短いリンクが何 GB にも膨らむことがあるので、ここで止める。
 * fence-mcp がリンクにする図は 10 万字までで、UTF-8 では 1 字が 3 バイトまで。
 */
export const SHARE_BYTES = 300_000;

const decoder = new TextDecoder();

/** base64url → バイト列。読めなければ null (外から来た字なので投げない)。 */
function fromBase64Url(data: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = data.replaceAll('-', '+').replaceAll('_', '/');
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

type Unpacked = { readonly text: string } | { readonly why: string };

const UNREADABLE = 'リンクの中身を読めませんでした';

/**
 * 詰めた中身を戻す。**上限を越えたところで読むのをやめる** (全部戻してから測ると、膨らんだ後になる)。
 * 途中で切れたリンクと字の化けたリンクは、zlib の検算が合わずに投げる。
 */
async function unpack(bytes: Uint8Array<ArrayBuffer>): Promise<Unpacked> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const inflating = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { text: text + inflating.decode() };
      size += value.byteLength;
      if (size > SHARE_BYTES) {
        await reader.cancel();
        return { why: 'リンクの中身が大きすぎます' };
      }
      text += inflating.decode(value, { stream: true });
    }
  } catch {
    return { why: UNREADABLE };
  }
}

/** `/` の後ろ (そのままの形か、詰めた形) を、フェンスの中身に戻す。 */
async function sourceOf(payload: string): Promise<Unpacked> {
  const isPacked = payload.startsWith(PACKED);
  const bytes = fromBase64Url(isPacked ? payload.slice(PACKED.length) : payload);
  if (bytes === null) return { why: UNREADABLE };
  return isPacked ? unpack(bytes) : { text: decoder.decode(bytes) };
}

/**
 * 共有リンクを読んだ結果。**3 通りある。**
 *
 * | 返り | 何が起きたか | 呼ぶ側 |
 * | --- | --- | --- |
 * | `null` | そもそも共有リンクではない (空、ただの `#見出し`) | 何も言わない |
 * | `ok: false` | リンクの形はしているが読めない | **画面に出す** |
 * | `ok: true` | 読めた | その図を出す |
 *
 * **読めないものを黙って捨てない** (約束 6)。既定の例に落ちるだけだと、
 * リンクを渡された人には「別の図が出た」としか見えない。
 */
export type Shared =
  | { readonly ok: true; readonly kind: Kind; readonly source: string }
  | { readonly ok: false; readonly why: string };

/** 画面に出す綴りの上限。外から来た字なので、長いものは切る。 */
const SHOWN = 20;

/** 外から来た字を、そのまま画面に出せる短さにする。 */
const shown = (text: string): string =>
  (text.length <= SHOWN ? text : `${text.slice(0, SHOWN)}…`);

/**
 * 共有リンクを読む。`#` が付いていても外して読む。
 *
 * **種類は別名でも受ける** (`kinds.ts` の `toKind`) — リンクは昔の綴りで
 * 書かれていることがあり、綴りを変えた日に配ってあるものを切らないため。
 */
export async function decodeShare(hash: string): Promise<Shared | null> {
  const body = hash.startsWith('#') ? hash.slice(1) : hash;
  const slash = body.indexOf('/');
  // 区切りが無いものは共有リンクではない (ただの `#見出し` かもしれない)。
  if (slash <= 0) return null;

  const spelling = body.slice(0, slash);
  const kind = toKind(spelling);
  if (kind === null) return { ok: false, why: `知らない種類です: ${shown(spelling)}` };

  const read = await sourceOf(body.slice(slash + 1));
  if ('why' in read) return { ok: false, why: read.why };
  if (read.text === '') return { ok: false, why: 'リンクに中身がありません' };
  return { ok: true, kind, source: read.text };
}

/**
 * 貼ったときに見える題。**リンクの長さではなく、貼った先の見た目を直す**
 * ためのもの (52 の docs/38)。
 *
 * フェンスの `title:` をそのまま使う — 図に出ている題と、貼ったリンクの題が
 * 同じでないと、受け取った人が別のものだと思う。**字下げした `title:` は
 * 拾わない** (部品の中に書いた題は、図の題ではない)。
 */
const TITLE = /^title:[ \t]*(.*)$/m;

/** 貼った先で 1 行に収まる長さ。これを超えたら切る。 */
const LABEL_MAX = 60;

/** YAML の引用符を外す。書き方の違いを貼り先へ持ち込まない。 */
const unquoted = (text: string): string =>
  (/^(["']).*\1$/.test(text) ? text.slice(1, -1) : text);

export function shareLabel(kind: Kind, source: string): string {
  const found = TITLE.exec(source);
  const title = unquoted((found?.[1] ?? '').trim()).trim();
  if (title === '') return `tommie-fence の ${KIND_LABEL[kind]} 図`;
  return title.length <= LABEL_MAX ? title : `${title.slice(0, LABEL_MAX)}…`;
}
