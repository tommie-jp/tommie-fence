import { fileURLToPath } from 'node:url';
import { AppBridge } from '@modelcontextprotocol/ext-apps/app-bridge';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VIEW_URI } from '../core/view.ts';
import { collectLibrary } from '../host/library.ts';
import { buildView } from '../host/viewBuild.ts';
import { createServer } from '../server.ts';

/**
 * **束ねた画面そのもの**を jsdom の窓で動かし、公式の宿主側の実装 (`AppBridge`) と本物のサーバーにつないで、
 * 人がすること (図を選ぶ・拡大する・playground で開く) を通す。図の見た目は見ない (jsdom は絵を描かない) —
 * 見るのは、届いた結果が画面に出ることと、画面から宿主へ出ていく頼みごと。
 *
 * 実物の Claude の中での見え方は、ここでは確かめられない。
 */
type Result = Parameters<AppBridge['sendToolResult']>[0];

const PNG = Buffer.from('png');
const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');
const TWO = [PERF, '', '```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '  R9: nothing z99', '```'].join('\n');

const client = new Client({ name: 'fence-mcp-host', version: '0' });
let dom: JSDOM;
let bridge: AppBridge;
let calls = 0;

const $ = (selector: string): Element | null => dom.window.document.querySelector(selector);
const text = (): string => dom.window.document.getElementById('app')?.textContent ?? '';
const src = (): string => $('#figure')?.getAttribute('src') ?? '';
const SVG_SRC = /^data:image\/svg\+xml;charset=utf-8,%3Csvg/;
const press = (selector: string): void => {
  const button = $(selector);
  if (!(button instanceof dom.window.HTMLElement)) throw new Error(`押す物がありません: ${selector}`);
  button.click();
};
const render = async (markdown: string): Promise<{ readonly args: Record<string, unknown>; readonly result: Result }> => {
  const args = { markdown };
  return { args, result: await client.callTool({ name: 'fence_render', arguments: args }) as Result };
};

beforeAll(async () => {
  const view = await buildView({ minify: true });
  const server = createServer({
    library: collectLibrary(fileURLToPath(new URL('../../../..', import.meta.url))),
    drawers: {
      png: () => {
        calls += 1;
        return Promise.resolve({ data: PNG, width: 1, height: 1 });
      },
    },
    view,
  });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);

  bridge = new AppBridge(client, { name: 'host', version: '0' }, { openLinks: {}, serverTools: {} }, {
    hostContext: { theme: 'dark', locale: 'ja-JP', availableDisplayModes: ['inline', 'fullscreen'], displayMode: 'inline', styles: { variables: { '--color-text-primary': '#eeeeee' } } as never },
  });
  const wire: Transport = {
    start: () => Promise.resolve(),
    close: () => Promise.resolve(),
    send: (message) => {
      // 宿主 (親の窓) からの知らせとして届ける。
      dom.window.dispatchEvent(new dom.window.MessageEvent('message', { data: message, source: dom.window }));
      return Promise.resolve();
    },
  };
  await bridge.connect(wire);
  const initialized = new Promise<void>((resolve) => {
    bridge.oninitialized = () => resolve();
  });

  // サーバーが配る HTML を、そのまま窓に入れる (宿主がすることと同じ)。
  const { contents } = await client.readResource({ uri: VIEW_URI });
  const [page] = contents;
  if (page === undefined || !('text' in page)) throw new Error('画面が読めません');
  dom = new JSDOM(page.text, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // jsdom の窓は、親が自分自身。親への知らせを宿主に渡す。
      window.postMessage = (message: unknown): void => {
        queueMicrotask(() => wire.onmessage?.(message as JSONRPCMessage));
      };
      window.ResizeObserver = class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      };
    },
  });
  await initialized;
});

afterAll(async () => {
  await bridge.close();
  await client.close();
  dom.window.close();
});

describe('束ねた画面を、公式の宿主側の実装と本物のサーバーにつないで動かす', () => {
  it('握手のあと、宿主の言葉と色に合わせて待つ', async () => {
    await vi.waitFor(() => expect(text()).toBe('図を描いています…'));
    const html = dom.window.document.documentElement;
    expect(html.dataset['theme']).toBe('dark');
    expect(html.style.getPropertyValue('--color-text-primary')).toBe('#eeeeee');
    expect(bridge.getAppVersion()?.name).toBe('tommie-fence-figure');
  });

  it('結果が届くと図が出て、拡大・全体表示ができる', async () => {
    const { args, result } = await render(PERF);
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result);
    await vi.waitFor(() => expect($('#figure')).not.toBeNull());
    expect($('.status')?.textContent).toBe('問題なし');
    expect($('[role="tablist"]')).toBeNull();
    press('[data-act="zoom-in"]');
    expect($('#stage')?.classList.contains('zoomed')).toBe(true);
    press('[data-act="zoom-out"]');
    expect($('#stage')?.classList.contains('zoomed')).toBe(false);
    press('[data-act="zoom-in"]');
    press('[data-act="fit"]');
    expect($('#stage')?.classList.contains('zoomed')).toBe(false);
  });

  it('枠に収めた幅が変わったあとの拡大は、今の幅から数える (窓の高さだけを変えると、幅の知らせは来ない)', () => {
    let fitted = 900;
    const { prototype } = dom.window.HTMLImageElement;
    Object.defineProperty(prototype, 'clientWidth', { configurable: true, get: () => fitted });
    const width = (): string => ($('#figure') as HTMLElement | null)?.style.width ?? '';
    try {
      press('[data-act="fit"]');
      press('[data-act="zoom-in"]');
      expect(width()).toBe('1350px');
      press('[data-act="fit"]');
      fitted = 600;
      press('[data-act="zoom-in"]');
      expect(width()).toBe('900px');
    } finally {
      Reflect.deleteProperty(prototype, 'clientWidth');
      press('[data-act="fit"]');
    }
  });

  it('「全画面」を押すと宿主に全画面を頼み、もう 1 度押すと会話の中へ戻る。宿主が閉じたときも追う', async () => {
    const asked: string[] = [];
    bridge.onrequestdisplaymode = ({ mode }) => {
      asked.push(mode);
      return Promise.resolve({ mode });
    };
    const root = dom.window.document.documentElement;
    const label = (): string => $('[data-act="fullscreen"]')?.textContent ?? '';
    expect(label()).toBe('全画面');
    press('[data-act="zoom-in"]');
    press('[data-act="fullscreen"]');
    await vi.waitFor(() => expect(label()).toBe('元に戻す'));
    expect(root.dataset['display']).toBe('fullscreen');
    // 枠の大きさが変わるので、倍率は戻す。
    expect($('#stage')?.classList.contains('zoomed')).toBe(false);
    press('[data-act="fullscreen"]');
    await vi.waitFor(() => expect(label()).toBe('全画面'));
    expect(root.dataset['display']).toBe('inline');
    expect(asked).toEqual(['fullscreen', 'inline']);

    press('[data-act="fullscreen"]');
    await vi.waitFor(() => expect(label()).toBe('元に戻す'));
    await bridge.sendHostContextChange({ displayMode: 'inline' });
    await vi.waitFor(() => expect(label()).toBe('全画面'));
  });

  it('図の上の 2 本指のピンチで拡大し、つまむと元の大きさに戻る。1 本指には手を出さない', () => {
    const image = $('#figure');
    if (image === null) throw new Error('図がありません');
    Object.defineProperty(image, 'clientWidth', { value: 300, configurable: true });
    const width = (): string => (image as HTMLElement).style.width;
    /** 横に並べた指。`true` が返れば、画面が受け取った (ブラウザーのスクロールや頁の拡大に渡さない)。 */
    const touch = (type: string, ...xs: readonly number[]): boolean => {
      const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: xs.map((clientX) => ({ clientX, clientY: 50 })) });
      image.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(touch('touchstart', 100)).toBe(false);
    expect(touch('touchmove', 140)).toBe(false);
    expect(width()).toBe('');

    expect(touch('touchstart', 100, 200)).toBe(true);
    expect(touch('touchmove', 50, 250)).toBe(true);
    expect(width()).toBe('600px');
    // 倍率は始めの間合いとの比。上限 (6 倍) で止まる。
    touch('touchmove', 0, 1000);
    expect(width()).toBe('1800px');
    touch('touchend', 100);
    expect(touch('touchmove', 140)).toBe(false);
    expect(width()).toBe('1800px');

    touch('touchstart', 0, 600);
    touch('touchmove', 0, 60);
    expect($('#stage')?.classList.contains('zoomed')).toBe(false);
    expect(width()).toBe('');
    touch('touchend');
  });

  it('スマホを横にすると枠を画面の高さに合わせ、回しても倍率を保つ。縦に戻せば元の枠', () => {
    const { window } = dom;
    const cap = (): string => window.document.documentElement.style.getPropertyValue('--cap');
    const image = $('#figure');
    if (image === null) throw new Error('図がありません');
    const width = (): string => (image as HTMLElement).style.width;
    const turn = (innerWidth: number, fit: number): void => {
      Object.defineProperty(window, 'innerWidth', { value: innerWidth, configurable: true });
      Object.defineProperty(image, 'clientWidth', { value: fit, configurable: true });
      window.dispatchEvent(new window.Event('resize'));
    };
    Object.defineProperty(window.screen, 'width', { value: 390, configurable: true });
    Object.defineProperty(window.screen, 'height', { value: 844, configurable: true });
    turn(360, 300);
    expect(cap()).toBe('');
    press('[data-act="zoom-in"]');
    expect(width()).toBe('450px');
    turn(720, 420);
    expect(cap()).toBe('254px');
    expect(width()).toBe('630px');
    turn(360, 300);
    expect(cap()).toBe('');
    expect(width()).toBe('450px');
    press('[data-act="fit"]');
  });

  it('ホイールで拡大・縮小し、マウスで引くと図が動く。等倍で下へ回したら会話のスクロールに任せる', () => {
    const { window } = dom;
    const image = $('#figure');
    const stage = $('#stage');
    if (image === null || stage === null) throw new Error('図がありません');
    const zoomed = (): boolean => stage.classList.contains('zoomed');
    const wheel = (deltaY: number): boolean => {
      const event = new window.WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
      image.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const mouse = (type: string, x: number, y: number, buttons: number): void => {
      image.dispatchEvent(new window.MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons, bubbles: true, cancelable: true }));
    };
    Object.defineProperty(stage, 'clientWidth', { value: 300, configurable: true });
    Object.defineProperty(stage, 'clientHeight', { value: 200, configurable: true });

    expect(wheel(100)).toBe(false);
    expect(zoomed()).toBe(false);
    expect(wheel(-100)).toBe(true);
    expect(zoomed()).toBe(true);

    stage.scrollLeft = 80;
    stage.scrollTop = 60;
    mouse('pointerdown', 100, 100, 1);
    mouse('pointermove', 70, 90, 1);
    expect([stage.scrollLeft, stage.scrollTop]).toEqual([110, 70]);
    mouse('pointerup', 70, 90, 0);
    mouse('pointermove', 0, 0, 0);
    expect([stage.scrollLeft, stage.scrollTop]).toEqual([110, 70]);

    expect(wheel(100)).toBe(true);
    expect(zoomed()).toBe(false);
  });

  it('図は PNG で出たあと、画面が SVG を取りに行って差し替える (PNG と同じ幅のまま)', async () => {
    const asked: Record<string, unknown>[] = [];
    bridge.oncalltool = async (params) => {
      asked.push(params.arguments ?? {});
      return await client.callTool(params) as Result;
    };
    const { args, result } = await render(PERF);
    const before = calls;
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result);
    await vi.waitFor(() => expect(src()).toMatch(SVG_SRC));
    expect(asked).toEqual([{ ...args, figure: 1, format: 'svg', standalone: true }]);
    expect($('#figure')?.getAttribute('width')).toBe('1');
    // SVG は焼かない。同じ図を 2 度は取りに行かない。
    press('[data-act="zoom-in"]');
    press('[data-act="fit"]');
    expect(calls).toBe(before);
    expect(asked).toHaveLength(1);
  });

  it('層の釦を押すと、画面を組み直さずに、その層だけが消えて戻る', async () => {
    await vi.waitFor(() => expect($('[data-act="layer"][data-value="part"]')).not.toBeNull());
    const image = $('#figure');
    const shown = src();
    expect(shown).toContain(encodeURIComponent('<g data-layer="part">'));
    press('[data-act="layer"][data-value="part"]');
    expect(src()).toContain(encodeURIComponent('<g data-layer="part" display="none">'));
    expect($('[data-act="layer"][data-value="part"]')?.getAttribute('aria-pressed')).toBe('false');
    expect($('#figure')).toBe(image);
    press('[data-act="layer"][data-value="part"]');
    expect(src()).toBe(shown);
  });

  it('SVG を取れなければ、PNG のまま出しておく', async () => {
    bridge.oncalltool = () => Promise.reject(new Error('取り次げません'));
    const { args, result } = await render(PERF);
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result);
    await vi.waitFor(() => expect($('#figure')).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(src()).toBe(`data:image/png;base64,${PNG.toString('base64')}`);
    bridge.oncalltool = async (params) => await client.callTool(params) as Result;
  });

  it('「プレイグラウンドで開く」は、宿主にリンクを開いてもらう。断られたらアドレスを字で出す', async () => {
    const opened = vi.fn((_asked: { url: string }) => Promise.resolve({}));
    bridge.onopenlink = opened;
    press('[data-act="open"]');
    await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    const url = opened.mock.calls[0]?.[0].url ?? '';
    expect(url).toMatch(/^https:\/\/tommie-jp\.github\.io\/tommie-fence\/#perfboard\//);
    expect($('textarea.address')).toBeNull();

    bridge.onopenlink = () => Promise.resolve({ isError: true });
    press('[data-act="open"]');
    await vi.waitFor(() => expect($('textarea.address')?.textContent).toBe(url));
    expect(text()).toContain('リンクを開けませんでした');
  });

  it('「図をコピー」は届いた PNG を、「URL をコピー」は playground の URL をクリップボードへ書く', async () => {
    const { window } = dom;
    const images: Record<string, Promise<Blob>>[] = [];
    const texts: string[] = [];
    Object.assign(window, {
      ClipboardItem: class {
        constructor(readonly items: Record<string, Promise<Blob>>) {}
      },
    });
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        write: ([item]: { items: Record<string, Promise<Blob>> }[]) => {
          if (item !== undefined) images.push(item.items);
          return Promise.resolve();
        },
        writeText: (value: string) => {
          texts.push(value);
          return Promise.resolve();
        },
      },
    });
    // 画面が SVG に差し替わっていても、写すのは PNG。
    expect(src()).toMatch(/^data:image\//);
    press('[data-act="copy-image"]');
    await vi.waitFor(() => expect($('[role="status"]')?.textContent).toBe('図をコピーしました'));
    const blob = await images[0]?.['image/png'];
    expect(blob?.type).toBe('image/png');
    expect(blob?.size).toBe(PNG.length);

    press('[data-act="copy-link"]');
    await vi.waitFor(() => expect($('[role="status"]')?.textContent).toContain('URL をコピーしました'));
    expect(texts[0]).toMatch(/^https:\/\/tommie-jp\.github\.io\/tommie-fence\/#perfboard\//);
  });

  it('クリップボードを使わせてもらえなければ、図は写し方を言い、URL は字で出す', async () => {
    Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true, value: undefined });
    press('[data-act="copy-image"]');
    await vi.waitFor(() => expect($('[role="status"]')?.textContent).toContain('右クリック'));
    press('[data-act="copy-link"]');
    await vi.waitFor(() => expect($('textarea.address')?.textContent).toMatch(/#perfboard\//));
  });

  it('図が 2 枚なら一覧が出て、選んだ図に切り替わる', async () => {
    const { args, result } = await render(TWO);
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result);
    await vi.waitFor(() => expect(dom.window.document.querySelectorAll('[role="tab"]')).toHaveLength(2));
    expect($('.status')?.textContent).toBe('問題なし');
    expect($('textarea.address')).toBeNull();
    press('[data-act="pick"][data-value="1"]');
    expect($('[role="tab"][aria-selected="true"]')?.textContent).toBe('図 2');
    expect($('.status')?.textContent).toBe('読めなかった所があります');
    expect($('.list.bad li')?.textContent).toContain('R9');
    // 選んだ図も SVG にする。
    await vi.waitFor(() => expect(src()).toMatch(SVG_SRC));
  });

  it('宿主が結果から画像を落としても、同じ引数で描き直してもらって図を出す', async () => {
    const { args, result } = await render(PERF);
    const before = calls;
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult({ ...result, content: result.content.slice(0, 1) });
    await vi.waitFor(() => expect(src()).toMatch(SVG_SRC));
    // PNG を 1 度取り直し (幅を知るため)、そのあと SVG にする。
    expect(calls).toBe(before + 1);
    expect($('#figure')?.getAttribute('width')).toBe('1');
  });

  it('図が 1 枚も無い文書は、道具が言った文面をそのまま出す', async () => {
    const { args, result } = await render('フェンスの無い文書');
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result);
    const said = result.content[0];
    await vi.waitFor(() => expect($('pre.said')?.textContent).toBe(said?.type === 'text' ? said.text : ''));
    expect($('#figure')).toBeNull();
  });

  it('宿主の言葉が変われば画面の言葉も変わり、取り消しの知らせでそう出す', async () => {
    await bridge.sendHostContextChange({ locale: 'en-US', theme: 'light' });
    await bridge.sendToolCancelled({});
    await vi.waitFor(() => expect(text()).toBe('Drawing was cancelled'));
    expect(dom.window.document.documentElement.dataset['theme']).toBe('light');
  });

  it('画面は外の物を 1 つも読まず、小さい', async () => {
    const { contents } = await client.readResource({ uri: VIEW_URI });
    const page = contents[0] !== undefined && 'text' in contents[0] ? contents[0].text : '';
    const [shell = '', script = ''] = page.split('<script>');
    expect(shell).not.toMatch(/<link\b|\bsrc=|@import|url\(/);
    expect(script).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|\bimport\(|sendBeacon/);
    // 外のアドレスは、playground へのリンクを確かめるための 1 つだけ。
    expect([...new Set(page.match(/https?:\/\/[^"'\s`)]+/g))]).toEqual(['https://tommie-jp.github.io/tommie-fence/#']);
    expect(Buffer.byteLength(page)).toBeLessThan(40_000);
  });
});
