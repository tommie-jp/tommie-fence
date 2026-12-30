// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { fencesIn } from '../document.ts';

/**
 * 頁の配線のうち、**状態を持たずに DOM へ映すだけ**の 2 つ (ログと図) を、
 * 本物の `index.html` の骨の上で確かめる。`els.ts` が要る id が HTML に
 * 全部あることも、ここで一緒に確かめる (無ければ import で止まる)。
 *
 * 残り (`files` / `map` / `layout` / `markdown` / `examples` / `demo`) は
 * 窓・iframe・ファイルの口が要るので、ブラウザ (Playwright) で確かめる。
 */

const BODY = /<body>([\s\S]*)<\/body>/.exec(readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'))?.[1] ?? '';

beforeAll(() => {
  // `<script>` は jsdom が読まない (app.js は無い)。骨だけを置く。
  document.body.innerHTML = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
});

describe('els', () => {
  test('index.html に、頁が引く id が全部ある', async () => {
    const { els } = await import('./els.ts');

    expect(Object.keys(els).length).toBeGreaterThan(30);
    expect(els.source).toBeInstanceOf(HTMLTextAreaElement);
  });
});

describe('log', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('note は新しいものを上に、最後の 20 行だけ残す', async () => {
    const { note, renderLog } = await import('./log.ts');
    renderLog();
    expect(document.querySelector('#log-rows .none')?.textContent).toBe('まだ何も起きていません');

    for (let i = 1; i <= 25; i += 1) note(`出来事 ${i}`);

    const rows = [...document.querySelectorAll('#log-rows li')].map((li) => li.textContent?.slice(5));
    expect(rows).toHaveLength(20);
    expect(rows[0]).toBe('出来事 25');
    expect(rows[19]).toBe('出来事 6');
  });

  test('say は帯に出して 2 秒で消し、ログにも残す', async () => {
    vi.useFakeTimers();
    const { say } = await import('./log.ts');

    say('保存した');

    const said = document.getElementById('said');
    expect(said?.textContent).toBe('保存した');
    expect(document.querySelector('#log-rows li')?.textContent).toContain('保存した');
    vi.advanceTimersByTime(2_000);
    expect(said?.textContent).toBe('');
  });

  test('holds を立てた一言は消えない', async () => {
    vi.useFakeTimers();
    const { say } = await import('./log.ts');

    say('読めなかった', true);
    vi.advanceTimersByTime(5_000);

    expect(document.getElementById('said')?.textContent).toBe('読めなかった');
  });

  /** しくじりは赤で残り、マップがあればその帯へ、無ければ頁の帯へ。 */
  test('warn はログに赤で残し、出す先が無ければ帯に出す', async () => {
    vi.useFakeTimers();
    const { warn, warnTo } = await import('./log.ts');
    warnTo(null);

    warn('開けなかった');

    expect(document.querySelector('#log-rows li')?.className).toBe('bad');
    expect(document.getElementById('said')?.textContent).toBe('開けなかった');
  });

  test('warn は出す先があればそちらへ (帯には出さない)', async () => {
    const { warn, warnTo } = await import('./log.ts');
    const heard: string[] = [];
    const said = document.getElementById('said');
    if (said) said.textContent = '';
    warnTo((text) => heard.push(text));

    warn('書けなかった');

    expect(heard).toEqual(['書けなかった']);
    expect(said?.textContent).toBe('');
    warnTo(null);
  });
});

describe('paint', () => {
  // paint.ts は 9 つのコアを全部読むので、初めの取り込みだけ重い (Windows の CI で 5 秒を超えた)。
  // 取り込みをここで済ませ、試験ごとの時間には数えない。
  beforeAll(async () => {
    await import('./paint.ts');
  }, 60_000);

  const [fence] = fencesIn('```breadboard\ntitle: t\nboard: half\nparts:\n  R1: resistor a5 a10 330\n```\n');

  test('ネットリストは表になる。空なら何も出ない', async () => {
    const { paintNetlist } = await import('./paint.ts');

    paintNetlist([{ name: 'N1', refs: ['R1.1', 'D1.A'] }]);
    expect(document.querySelector('#netlist caption')?.textContent).toBe('ネットリスト (図から導いたもの)');
    expect(document.querySelector('#netlist th')?.textContent).toBe('N1');
    expect(document.querySelector('#netlist td')?.textContent).toBe('R1.1, D1.A');

    paintNetlist([]);
    expect(document.getElementById('netlist')?.children).toHaveLength(0);
  });

  test('窓が閉じているあいだは描かない', async () => {
    const { paintFence } = await import('./paint.ts');
    document.getElementById('figure')?.replaceChildren();

    paintFence(fence ?? null, { open: false, hasDoc: true });

    expect(document.getElementById('figure')?.innerHTML).toBe('');
  });

  test('開いていれば、いまのフェンスの図とネットリストが出る', async () => {
    const { paintFence } = await import('./paint.ts');

    paintFence(fence ?? null, { open: true, hasDoc: true });

    expect(document.querySelector('#figure svg')).not.toBeNull();
    expect(document.getElementById('messages')?.hidden).toBe(true);
    expect(document.getElementById('note')?.hidden).toBe(true);
  });

  test('層の釦を押すと、その層だけが消える。隠したままにした層は、描き直しても隠れている', async () => {
    const { paintFence } = await import('./paint.ts');
    const button = (): HTMLButtonElement | null => document.querySelector('#layers button[data-layer="part"]');
    const isHidden = (): boolean => [...document.querySelectorAll('#figure [data-layer="part"]')].every((one) => one.getAttribute('display') === 'none');
    paintFence(fence ?? null, { open: true, hasDoc: true });
    expect(document.getElementById('layers')?.hidden).toBe(false);
    expect(button()?.textContent).toBe('部品');
    expect(isHidden()).toBe(false);

    button()?.click();
    expect(isHidden()).toBe(true);
    expect(document.querySelector('#figure [data-layer="board"]')?.hasAttribute('display')).toBe(false);

    paintFence(fence ?? null, { open: true, hasDoc: true });
    expect(isHidden()).toBe(true);
    expect(button()?.getAttribute('aria-pressed')).toBe('false');
    button()?.click();
    expect(isHidden()).toBe(false);
  });

  test('フェンスが無ければ図を消して断りを出す', async () => {
    const { paintFence } = await import('./paint.ts');

    paintFence(null, { open: true, hasDoc: true });

    expect(document.getElementById('figure')?.innerHTML).toBe('');
    expect(document.getElementById('note')?.hidden).toBe(false);
    expect(document.getElementById('note')?.textContent).toContain('フェンスがありません');
  });

  /** 何も開いていない頁 (起動の途中) では、断る相手が居ないので黙る。 */
  test('文書を開いていなければ断らない', async () => {
    const { paintFence } = await import('./paint.ts');

    paintFence(null, { open: true, hasDoc: false });

    expect(document.getElementById('note')?.hidden).toBe(true);
  });
});

describe('labels', () => {
  const doc = { name: '01-led.md', title: 'LED', from: 'packages/x/examples/01-led.md', url: null, fromLink: false, crlf: false };

  test('直したままなら名札に印が付く', async () => {
    const { showDocName } = await import('./labels.ts');

    showDocName(doc, false);
    expect(document.getElementById('doc-name')?.textContent).toBe('01-led.md');

    showDocName(doc, true);
    expect(document.querySelector('#doc-name .dirty')?.textContent).toBe(' — 直したまま');
  });

  test('何も開いていなければ名札は空', async () => {
    const { showDocName } = await import('./labels.ts');

    showDocName({ ...doc, name: '' }, true);

    expect(document.getElementById('doc-name')?.textContent).toBe('');
  });

  test('例なら出どころのリンク、手元のファイルなら無し', async () => {
    const { showFrom } = await import('./labels.ts');

    showFrom(doc);
    expect(document.querySelector('#from a')?.getAttribute('href')).toBe('https://github.com/tommie-jp/tommie-fence/blob/main/packages/x/examples/01-led.md');

    showFrom({ ...doc, from: null });
    expect(document.getElementById('from')?.textContent).toBe('');
  });

  test('言語の釦で、読み直さずに見出しと URL が替わる', async () => {
    vi.resetModules();
    const { applyLanguage, listenLanguage } = await import('./labels.ts');
    applyLanguage();
    listenLanguage(() => doc);

    for (const [id, other, lang] of [['to-en', 'to-ja', 'en'], ['to-ja', 'to-en', 'ja']] as const) {
      document.getElementById(id)?.click();
      expect(document.documentElement.lang).toBe(lang);
      expect(location.search).toBe(`?lang=${lang}`);
      expect(document.getElementById(`lead-${lang}`)?.hidden).toBe(false);
      expect(document.getElementById(id)?.getAttribute('aria-pressed')).toBe('true');
      expect(document.getElementById(other)?.getAttribute('aria-pressed')).toBe('false');
    }
    history.replaceState(null, '', location.pathname);
    vi.resetModules();
  });

  test('版を出す所は、見出しの中にある', () => {
    expect(document.querySelector('.head #ver')).not.toBeNull();
  });

  test.each([
    ['ja', '開発中'],
    ['en-US', 'In development'],
  ])('開発中の札は、%s の人には 1 つの言語だけで出す', async (language, text) => {
    vi.resetModules();
    const spy = vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
    const { applyLanguage } = await import('./labels.ts');

    applyLanguage();

    const shown = [...document.querySelectorAll<HTMLElement>('.head .dev')].filter((el) => !el.hidden);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.textContent).toContain(text);
    spy.mockRestore();
    vi.resetModules();
  });

  /** リンクで来た人には題を出し、案内の一文は畳む。 */
  test('リンクの図なら、一文の代わりに題を出す', async () => {
    const { syncLead } = await import('./labels.ts');

    syncLead({ ...doc, fromLink: true, title: '図X' });
    expect(document.getElementById('lead-link')?.hidden).toBe(false);
    expect(document.getElementById('lead-title')?.textContent).toBe('図X');
    expect(document.getElementById('lead-ja')?.hidden).toBe(true);
    expect(document.getElementById('lead-en')?.hidden).toBe(true);

    syncLead(doc);
    expect(document.getElementById('lead-link')?.hidden).toBe(true);
    // 2 つの言語のうち片方だけが出る。
    const shown = ['lead-ja', 'lead-en'].filter((id) => document.getElementById(id)?.hidden === false);
    expect(shown).toHaveLength(1);
  });
});

describe('sign', () => {
  test('開発中の札を押すと看板が開き、閉じると aria-expanded が下りる', async () => {
    const { listenSign } = await import('./sign.ts');
    const box = document.getElementById('sign-box') as HTMLDialogElement;
    box.showModal = () => { box.setAttribute('open', ''); };
    listenSign();

    for (const id of ['dev-ja', 'dev-en']) {
      const badge = document.getElementById(id);
      badge?.click();
      expect(box.hasAttribute('open')).toBe(true);
      expect(badge?.getAttribute('aria-expanded')).toBe('true');
      box.removeAttribute('open');
      box.dispatchEvent(new Event('close'));
      expect(badge?.getAttribute('aria-expanded')).toBe('false');
    }
  });
});

describe('dialog', () => {
  test('開くと釦の aria-expanded が立ち、閉じると下りる', async () => {
    const { listenDialog, openDialog } = await import('./dialog.ts');
    const box = document.createElement('dialog');
    const button = document.createElement('button');
    document.body.append(box, button);
    // jsdom の窓は showModal を持たないことがある。そのときは開いた印だけ真似る。
    box.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
    listenDialog(box, button);

    openDialog(box, button);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    box.dispatchEvent(new Event('close'));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('paint: data: を添えていないとき', () => {
  test('名前を並べて、データを添える釦を案内する', async () => {
    const { paintFence } = await import('./paint.ts');
    const [fence] = fencesIn('```graph\nx: f Hz log 1k..10k\ny: v V\nlines:\n  a V:\n    - 1k 1\n    - 10k 2\ndata: none.csv\n```\n');

    paintFence(fence ?? null, { open: true, hasDoc: true });

    const text = document.getElementById('messages')?.textContent ?? '';
    expect(text).toContain('添えていないデータ: none.csv');
    expect(text).toContain('データを添える');
  });
});

describe('silk', () => {
  const perf = '# t\n\n```perf\nboard: 5x7cm\nparts:\n  R1: resistor c3 c7 10k\n```\n';

  test('perf のフェンスを見ているときだけ選び手が出て、選ぶと silk: が書かれる', async () => {
    const { onChange, ws } = await import('./workspace.ts');
    const { buildSilk, listenSilk, syncSilk } = await import('./silk.ts');
    const { els } = await import('./els.ts');
    onChange(() => syncSilk());
    buildSilk();
    listenSilk();

    ws.open({ name: 't.md', title: 't', from: null, url: null, fromLink: false, crlf: false }, perf);
    syncSilk();
    expect(els.silkPick.hidden).toBe(false);
    expect(els.silk.value).toBe('board');

    els.silk.value = 'alpha-rows';
    els.silk.dispatchEvent(new Event('change'));

    expect(ws.text()).toContain('board:\n  size: 5x7cm\n  silk: alpha-rows\nparts:');
    expect(els.silk.value).toBe('alpha-rows');
  });

  test('perf 以外のフェンスでは隠れる', async () => {
    const { ws } = await import('./workspace.ts');
    const { syncSilk } = await import('./silk.ts');
    const { els } = await import('./els.ts');

    ws.open({ name: 't.md', title: 't', from: null, url: null, fromLink: false, crlf: false }, '```scope\ntime: 1ms/div\n```\n');
    syncSilk();

    expect(els.silkPick.hidden).toBe(true);
  });
});

describe('copyFigure', () => {
  const doc = { name: 't.md', title: 't', from: null, url: null, fromLink: false, crlf: false };
  const FENCE = '```breadboard\nboard: half\nparts:\n  R1: resistor a5 a10 330\n```\n';

  beforeAll(async () => {
    const { listenCopyFigure } = await import('./copyFigure.ts');
    listenCopyFigure();
  });

  test('フェンスがあるときだけ、帯と窓に釦が出る', async () => {
    const { ws } = await import('./workspace.ts');
    const { syncCopyFigure } = await import('./copyFigure.ts');
    const { els } = await import('./els.ts');

    ws.open(doc, FENCE);
    syncCopyFigure();
    expect([els.copyFigure.hidden, els.copyFigureMd.hidden]).toEqual([false, false]);

    ws.open(doc, '# 字だけ\n');
    syncCopyFigure();
    expect([els.copyFigure.hidden, els.copyFigureMd.hidden]).toEqual([true, true]);
  });

  test('クリップボードを使えなければ、釦の字とログで言う', async () => {
    const { ws } = await import('./workspace.ts');
    const { els } = await import('./els.ts');
    ws.open(doc, FENCE);

    els.copyFigureMd.click();

    await vi.waitFor(() => expect(els.copyFigureMd.textContent).toBe('コピーできません'));
    expect(document.querySelector('#log-rows li')?.textContent).toContain('図をコピーできませんでした');
  });

  test('隠している層は、コピーする図からも除く', async () => {
    const { ws } = await import('./workspace.ts');
    const { outputOf, paintFence } = await import('./paint.ts');
    const { visibleFigure } = await import('./layers.ts');
    ws.open(doc, FENCE);
    const fence = ws.current();
    if (fence === null) throw new Error('フェンスがありません');
    paintFence(fence, { open: true, hasDoc: true });
    const press = (): void => document.querySelector<HTMLButtonElement>('#layers button[data-layer="part"]')?.click();

    press();
    expect(visibleFigure(outputOf(fence).svg)).toContain('<g data-layer="part" display="none">');

    press();
    expect(visibleFigure(outputOf(fence).svg)).not.toContain('display="none"');
  });
});
