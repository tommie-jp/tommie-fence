import { makeNonce, panelHtml } from 'fence-kit';
import type { CardSource, FenceEditor, Incoming, Outgoing, Session } from 'fence-kit';
import { createBreadboardEditor } from 'breadboard-fence/editor';
import { createPerfboardEditor } from 'perfboard-fence/editor';
import { createCircuitEditor } from 'circuit-fence/editor';
import { createCopperEditor } from 'copper-fence/editor';
import { createMapSession } from './host.ts';
import { KINDS } from '../kinds.ts';
import type { Kind } from '../kinds.ts';

/**
 * 図を掴んで動かすマップを頁に開く。**iframe を webview の代わりにする** —
 * 拡張では VS Code が webview を用意し、拡張ホストと postMessage で話す。
 * その形をそのまま写すと、殻も中身も 1 行も変えずに動く。
 */

/** 殻を持つ種類だけ (vna・scope・spectrum・graph・logic は持たない。`hasMap`)。 */
const EDITORS: Readonly<Partial<Record<Kind, (cards?: CardSource) => FenceEditor>>> = {
  breadboard: () => createBreadboardEditor(),
  perfboard: () => createPerfboardEditor(),
  circuit: (cards) => createCircuitEditor(undefined, cards === undefined ? {} : { cards }),
  copper: () => createCopperEditor(),
};

export type MapHandle = {
  /** 本文が外で変わったときに、マップを組み直す。 */
  readonly refresh: () => void;
  /**
   * 帯 (読めなかった行とお知らせ) にお知らせを足す。**頁で起きたこと**を
   * 言う先 — 畳んだ姿では、頁の側の断りが出る場所が無い (52 の docs/46)。
   */
  readonly notice: (text: string, bad?: boolean) => void;
  /** 片付ける (聞き耳を外す)。 */
  readonly close: () => void;
};

export type SymbolSource = {
  /** 索引がもう開いているか (まだなら、取っていることを先に言う)。 */
  readonly isReady: () => boolean;
  readonly find: (query: string) => Promise<{ readonly said: string; readonly hits: readonly { readonly ref: string; readonly about: string }[] }>;
  /** 記号の形を手元へ持って来る。だめなら false。 */
  readonly take: (ref: string) => Promise<boolean>;
};

export type MapOptions = {
  readonly frame: HTMLIFrameElement;
  /** 頁が取って来た KiCad の記号の表 (描くたびに訊く)。 */
  readonly cards?: CardSource;
  /** 部品の検索欄から KiCad の記号を探す口。無ければ、欄は今までどおり種類だけを探す。 */
  readonly symbols?: SymbolSource;
  /** いまの文書の全文 (Markdown)。 */
  readonly text: () => string;
  /** 書き換わった全文を頁へ返す。 */
  readonly setText: (next: string) => void;
  /** いま見せているフェンスの本文の 1 行目 (0 始まり)。 */
  readonly fenceLine: () => number;
  /** 殻が掴むフェンスを変えたとき (中の一覧で選び直した)。 */
  readonly onBind: (line: number) => void;
  /**
   * 殻が中の帯へ出す一言。**頁のログにも落とす**ため (52 の docs/45)。
   * 「R1 を a7 へ動かしました」など、何が起きたかの記録になる。
   */
  readonly onStatus: (text: string) => void;
  /**
   * 頁の「いま」を殻に動かさせないか。**いまが殻を持たない種類 (vna・scope・spectrum・graph・logic) のとき真** —
   * 殻は vna を知らないので、組み直すたびに自分の最初のフェンスへ掴み直し、
   * 頁の「いま」を circuit などへ連れていってしまう (レビューで見つかった)。
   * 人が殻の一覧で選んだとき (`fence` の知らせ) だけは通す。
   */
  readonly holdBind?: () => boolean;
};

/**
 * この頁の出所。枠の中 (`srcdoc`) は同じ出所になる。**図の中身はこの出所の頁にだけ渡す** —
 * 枠の中をよその頁へ移されたとき、`'*'` で送ると開いている文書の図がその頁へ渡ってしまう。
 * 出所の決まらない頁 (`file://` で開いたときなど。出所は `null`) では絞れないので、そのときだけ絞らない。
 */
const HERE = window.location.origin === 'null' ? null : window.location.origin;

export function openMap({ frame, cards, symbols, text, setText, fenceLine, onBind, onStatus, holdBind }: MapOptions): MapHandle {
  // **3 つの言語ぜんぶを渡す。** 文書に何が書いてあるかは開くまで分からず、
  // 1 つの `.md` に 2 つの言語が混ざっていることもある (52 の docs/43)。
  const editors = KINDS.flatMap((kind) => EDITORS[kind]?.(cards) ?? []);

  // 中の頁ができるまでは送れないので、溜めておいて `load` で流す。
  let ready = false;
  const waiting: Outgoing[] = [];
  const post = (message: Outgoing): void => {
    // **通り道で覗く。** 中の帯へ出る一言は、頁のログにも残す。
    if (message.kind === 'status' && typeof message.text === 'string') onStatus(message.text);
    if (!ready) {
      waiting.push(message);
      return;
    }
    frame.contentWindow?.postMessage(message, HERE ?? '*');
  };

  /** いま捌いているのが、人が殻の一覧でフェンスを選んだ知らせか。 */
  let picking = false;
  /** 選び直しの知らせのあいだに、殻が掴み直して頁へ伝えたか。 */
  let passed = false;
  const bind = (line: number): void => {
    if (picking || holdBind?.() !== true) {
      passed = true;
      onBind(line);
    }
  };
  const session: Session = createMapSession({ editors, text, setText, fenceLine, onBind: bind, post });

  const onLoad = (): void => {
    ready = true;
    for (const message of waiting.splice(0)) frame.contentWindow?.postMessage(message, HERE ?? '*');
  };

  /** 記号を探す頼みなら、殻に渡さずここで答える。答えたら true。 */
  const answerSymbols = ({ kind, text: asked }: Incoming): boolean => {
    if (symbols === undefined || typeof asked !== 'string' || (kind !== 'findSymbols' && kind !== 'takeSymbol')) return false;
    if (kind === 'takeSymbol') {
      void symbols.take(asked).then((took) => { if (took) post({ kind: 'symbolTaken', ref: asked }); });
      return true;
    }
    if (!symbols.isReady()) post({ kind: 'symbols', query: asked, said: 'KiCad の記号の索引を取っています (約 6 MB)…', hits: [] });
    void symbols.find(asked).then((found) => post({ kind: 'symbols', query: asked, ...found }));
    return true;
  };

  // **中から来たものだけ聞く。** 頁には他にも postMessage の相手が居うる。
  // 窓が同じでも、出所が違えば聞かない — 枠の中をよその頁へ移されても、その頁の言うことで文書を書き換えない。
  const onMessage = (event: MessageEvent<Incoming>): void => {
    if (event.source !== frame.contentWindow || (HERE !== null && event.origin !== HERE)) return;
    if (event.data !== null && typeof event.data === 'object' && answerSymbols(event.data)) return;
    // 選び直しは handle の同期の部分で起きる (掴み直して onBind を呼ぶ)。
    const picked = event.data?.kind === 'fence' && typeof event.data.line === 'number' ? event.data.line : null;
    picking = picked !== null;
    passed = false;
    try {
      void session.handle(event.data);
    } finally {
      picking = false;
    }
    // **殻が掴んだままのフェンスを人が選び直したとき。** 殻は「動いていない」ので
    // 知らせないが、頁の「いま」は vna に留めてあった。選んだことを頁へ伝える。
    if (picked !== null && !passed && holdBind?.() === true) onBind(picked);
  };

  frame.addEventListener('load', onLoad);
  window.addEventListener('message', onMessage);

  frame.srcdoc = panelHtml({
    // 中は about:srcdoc なので、`'self'` はこの頁の出所を指す。
    cspSource: "'self'",
    nonce: makeNonce(),
    scriptUri: 'map.js',
    view: session.view(),
    // VS Code の undo は届かないので、殻に自前の履歴を持たせる (パネルと同じ)。
    undo: 'own',
    findsSymbols: symbols !== undefined,
  });

  return {
    refresh: () => session.refresh(),
    notice: (text, bad = true) => post({ kind: 'notice', text, bad }),
    close: () => {
      frame.removeEventListener('load', onLoad);
      window.removeEventListener('message', onMessage);
      session.dispose();
      frame.srcdoc = '';
    },
  };
}
