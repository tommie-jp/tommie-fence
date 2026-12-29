import { describe, expect, it } from 'vitest';
import { escapeHtml, markupOf } from './markup.ts';
import type { ViewState } from './markup.ts';
import type { FigureView, ViewModel } from './model.ts';
import { pageOf } from './page.ts';

const figure = (over: Partial<FigureView> = {}): FigureView => ({
  index: 1, kind: 'perfboard', label: '', ok: true, rendered: true, image: 'data:image/png;base64,AAAA', raster: 'data:image/png;base64,AAAA', width: null, errors: [], notices: [], erc: [], problems: [], link: null, ...over,
});

const model = (figures: readonly FigureView[], over: Partial<ViewModel> = {}): ViewModel => ({
  figures, total: figures.length, notes: [], failed: false, text: '', missingImages: false, ...over,
});

const state = (over: Partial<ViewState> = {}): ViewState => ({
  lang: 'ja', phase: 'ready', model: model([figure()]), selected: 0, unopened: null, fetching: false, canFullscreen: false, fullscreen: false, hidden: [], copied: null, ...over,
});

describe('画面の中身', () => {
  it('結果を待つ間・取り消されたときは、ひとことだけ出す', () => {
    expect(markupOf(state({ phase: 'waiting', model: null }))).toBe('<p class="quiet">図を描いています…</p>');
    expect(markupOf(state({ phase: 'waiting', model: null, lang: 'en' }))).toBe('<p class="quiet">Drawing the figure…</p>');
    expect(markupOf(state({ phase: 'cancelled' }))).toBe('<p class="quiet">図を描くのは取り消されました</p>');
  });

  it('図 1 枚: 画像・拡大の操作を出し、一覧 (タブ) は出さない', () => {
    const html = markupOf(state());
    expect(html).toContain('<img id="figure" src="data:image/png;base64,AAAA" alt="図 1">');
    expect(html).toContain('<span class="status good">問題なし</span>');
    expect(html).toContain('data-act="zoom-in"');
    expect(html).toContain('data-act="zoom-out"');
    expect(html).toContain('data-act="fit"');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('data-act="open"');
  });

  it('層の釦は、その図にある層の分だけ出す。隠した層は図から消え、釦の印も外れる', () => {
    const svg = '<svg><g data-layer="wire"><path/></g><g data-layer="text"><text>R1</text></g></svg>';
    const layered = model([figure({ image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` })]);
    const shown = markupOf(state({ model: layered }));
    expect(shown.match(/data-act="layer"/g)).toHaveLength(2);
    expect(shown).toContain('data-value="wire" aria-pressed="true">配線</button>');
    expect(markupOf(state({ model: layered, lang: 'en' }))).toContain('aria-pressed="true">Wires</button>');

    const hidden = markupOf(state({ model: layered, hidden: ['wire'] }));
    expect(hidden).toContain('data-value="wire" aria-pressed="false">配線</button>');
    expect(decodeURIComponent(hidden)).toContain('<g data-layer="wire" display="none">');
    expect(decodeURIComponent(hidden)).toContain('<g data-layer="text"><text>');
  });

  it('PNG のままの図と、層の無い図 (計器の画面) には、層の釦を出さない', () => {
    expect(markupOf(state())).not.toContain('data-act="layer"');
    expect(markupOf(state({ model: model([figure({ image: 'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C%2Fsvg%3E' })]) }))).not.toContain('data-act="layer"');
  });

  it('全画面のボタンは、宿主ができるときに出し、全画面の間は戻るボタンになる', () => {
    expect(markupOf(state())).not.toContain('data-act="fullscreen"');
    expect(markupOf(state({ canFullscreen: true }))).toContain('data-act="fullscreen" aria-pressed="false">全画面</button>');
    expect(markupOf(state({ canFullscreen: true, fullscreen: true }))).toContain('data-act="fullscreen" aria-pressed="true">元に戻す</button>');
    // 画像の無い図に切り替えても、戻れる。
    const noImage = model([figure({ rendered: false, ok: false, image: null })]);
    expect(markupOf(state({ model: noImage, fullscreen: true }))).toContain('data-act="fullscreen"');
    expect(markupOf(state({ model: noImage, canFullscreen: true }))).not.toContain('data-act="fullscreen"');
  });

  it('リンクがある図にだけ「プレイグラウンドで開く」を出す', () => {
    const html = markupOf(state({ model: model([figure({ link: 'https://tommie-jp.github.io/tommie-fence/#perfboard/x' })]) }));
    expect(html).toContain('<button type="button" class="open" data-act="open">プレイグラウンドで開く</button>');
    expect(markupOf(state({ lang: 'en', model: model([figure({ link: 'https://tommie-jp.github.io/tommie-fence/#perfboard/x' })]) }))).toContain('Open in the playground');
  });

  it('「図をコピー」は画像のある図に、「URL をコピー」はリンクのある図に出す', () => {
    const link = 'https://tommie-jp.github.io/tommie-fence/#perfboard/x';
    expect(markupOf(state())).toContain('data-act="copy-image">図をコピー</button>');
    expect(markupOf(state())).not.toContain('data-act="copy-link"');
    const noImage = markupOf(state({ model: model([figure({ image: null, raster: null, link })]) }));
    expect(noImage).not.toContain('data-act="copy-image"');
    expect(noImage).toContain('>URL をコピー</button>');
  });

  it('コピーの結果をひとこと出し、URL をコピーできなければアドレスを字で出す', () => {
    const link = 'https://tommie-jp.github.io/tommie-fence/#perfboard/x';
    const said = (what: 'image' | 'link', ok: boolean): string => markupOf(state({ model: model([figure({ link })]), copied: { what, ok } }));
    expect(said('image', true)).toContain('role="status">図をコピーしました</p>');
    expect(said('link', true)).toContain('URL をコピーしました');
    expect(said('link', true)).not.toContain('<textarea');
    expect(said('image', false)).toContain('右クリック');
    expect(said('image', false)).not.toContain('<textarea');
    expect(said('link', false)).toContain(`<textarea class="address" readonly rows="3">${link}</textarea>`);
  });

  it('図が 2 枚以上なら一覧を出し、選んだ図を見せる', () => {
    const two = model([figure(), figure({ index: 2, kind: 'scope', label: '波形', ok: false, errors: ['3 行目: 読めません'] })]);
    const first = markupOf(state({ model: two }));
    expect(first).toContain('aria-selected="true" class="tab on" data-act="pick" data-value="0">図 1</button>');
    expect(first).toContain('aria-selected="false" class="tab bad" data-act="pick" data-value="1">図 2</button>');
    const second = markupOf(state({ model: two, selected: 1 }));
    expect(second).toContain('<h2><span class="kind">scope</span> 波形</h2>');
    expect(second).toContain('<span class="status bad">読めなかった所があります</span>');
    expect(second).toContain('<section class="list bad"><h3>読めなかった所</h3><ul><li>3 行目: 読めません</li></ul></section>');
    // 範囲の外を選んでいたら、最初の図に戻す。
    expect(markupOf(state({ model: two, selected: 9 }))).toContain('<span class="kind">perfboard</span> 図 1');
  });

  it('描けなかった図は理由を出し、画像の場所と拡大の操作は出さない', () => {
    const html = markupOf(state({ model: model([figure({ rendered: false, ok: false, image: null, problems: ['TeX が時間切れ'], erc: ['R1 の片側が浮いています'], notices: ['升目を広げました'] })], { notes: ['この文書の図は 1 枚'] }) }));
    expect(html).toContain('<span class="status bad">図を描けませんでした</span>');
    expect(html).toContain('<h3>描けなかった理由</h3><ul><li>TeX が時間切れ</li></ul>');
    expect(html).toContain('<h3>検査 (ERC)</h3>');
    expect(html).toContain('<h3>お知らせ</h3>');
    expect(html).toContain('<h3>文書について</h3>');
    expect(html).not.toContain('id="stage"');
    expect(html).not.toContain('class="toolbar"');
  });

  it('画像が届いていない図は、そう言う (取りに行っている間は、そう言う)', () => {
    const missing = model([figure({ image: null })], { missingImages: true });
    expect(markupOf(state({ model: missing }))).toContain('<p class="quiet">画像が届いていません</p>');
    expect(markupOf(state({ model: missing, fetching: true }))).toContain('<p class="quiet">画像を取りに行っています…</p>');
    expect(markupOf(state({ model: missing, lang: 'en' }))).toContain('The image did not arrive');
  });

  it('出している枚数より文書の図が多ければ、そう言う', () => {
    expect(markupOf(state({ model: model([figure()], { total: 12 }) }))).toContain('この文書の図は 12 枚です (ここに出ているのは 1 枚)');
    expect(markupOf(state({ lang: 'en', model: model([figure()], { total: 12 }) }))).toContain('This document has 12 figures (1 shown here)');
  });

  it('図が 1 枚も無ければ、道具が言った文面をそのまま見せる', () => {
    expect(markupOf(state({ model: model([], { text: 'フェンスが 1 つもありません' }) }))).toBe('<pre class="said">フェンスが 1 つもありません</pre>');
    expect(markupOf(state({ model: model([], { failed: true, text: 'markdown: <文字>で渡します' }) }))).toBe('<pre class="said bad">markdown: &lt;文字&gt;で渡します</pre>');
  });

  it('開けなかったリンクは、写せるように字で出す', () => {
    const html = markupOf(state({ unopened: 'https://tommie-jp.github.io/tommie-fence/#perfboard/x' }));
    expect(html).toContain('リンクを開けませんでした');
    expect(html).toContain('<textarea class="address" readonly rows="3">https://tommie-jp.github.io/tommie-fence/#perfboard/x</textarea>');
  });

  it('人が書いた字 (題・読めなかった行・種類) は、タグとして効かない', () => {
    const evil = '<img src=x onerror="alert(1)">';
    const html = markupOf(state({
      model: model([figure({ kind: evil, label: evil, errors: [evil], problems: [evil], image: 'data:image/png;base64,AAAA" onload="x' })], { notes: [evil] }),
      unopened: `${evil}</textarea>`,
    }));
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('" onload="x');
    expect(html.match(/<\/textarea>/g)).toHaveLength(1);
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('画面の HTML', () => {
  it('1 つのファイルで完結し、埋めたスクリプトの中の閉じタグで途中で閉じない', () => {
    const page = pageOf('const a = "</script><script>alert(1)</SCRIPT>";');
    expect(page.startsWith('<!doctype html>\n<html lang="ja">')).toBe(true);
    expect(page).toContain('<main id="app"></main>');
    expect(page.match(/<\/script>/gi)).toHaveLength(1);
    expect(page).toContain('const a = "<\\/script><script>alert(1)<\\/SCRIPT>";');
    // 外の物を読むタグを持たない。
    expect(page).not.toMatch(/<link\b|src=|@import|url\(/);
  });

  it('SVG の図は PNG と同じ幅で出す (幅が分からなければ、元の大きさのまま)', () => {
    const svg = 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E';
    expect(markupOf(state({ model: model([figure({ image: svg, width: 640.4 })]) }))).toContain(`<img id="figure" src="${svg}" width="640" alt=`);
    expect(markupOf(state({ model: model([figure({ image: svg })]) }))).toContain(`<img id="figure" src="${svg}" alt=`);
    // PNG は元の大きさがその幅なので、書かない。
    expect(markupOf(state({ model: model([figure({ width: 640 })]) }))).not.toContain('width="640"');
  });
});
