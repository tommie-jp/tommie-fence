// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { copyImage, copyText, svgAddress } from './clipboard.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function clipboard(value: unknown): void {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

/** 焼く所 (画像の読み込みと canvas) は jsdom に無いので、大きさだけ答える代わりを置く。 */
function fakeCanvas(width: number, height: number): { width: number; height: number } {
  const size = { width: 0, height: 0 };
  vi.stubGlobal('Image', class {
    src = '';
    naturalWidth = width;
    naturalHeight = height;
    decode = (): Promise<void> => Promise.resolve();
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, drawImage() {} } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, done) {
    Object.assign(size, { width: this.width, height: this.height });
    done(new Blob(['x'], { type: 'image/png' }));
  });
  return size;
}

function catchImage(): Promise<Blob>[] {
  const written: Promise<Blob>[] = [];
  vi.stubGlobal('ClipboardItem', class {
    constructor(readonly items: Record<string, Promise<Blob>>) {}
  });
  clipboard({
    write: async ([item]: { items: Record<string, Promise<Blob>> }[]) => {
      const blob = item?.items['image/png'];
      if (blob === undefined) return;
      written.push(blob);
      await blob;
    },
  });
  return written;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clipboard(undefined);
});

describe('copyImage', () => {
  test('PNG は焼き直さずに写す', async () => {
    const written = catchImage();

    expect(await copyImage(PNG)).toBe(true);
    expect((await written[0])?.size).toBe(8);
  });

  test('SVG は 2 倍の PNG に焼いて写す', async () => {
    const size = fakeCanvas(400, 300);
    const written = catchImage();

    expect(await copyImage(svgAddress('<svg/>'))).toBe(true);
    expect((await written[0])?.type).toBe('image/png');
    expect(size).toEqual({ width: 800, height: 600 });
  });

  test('大きな SVG は、canvas の上限に収まるまで倍率を下げる', async () => {
    const size = fakeCanvas(4000, 3000);
    void catchImage();

    expect(await copyImage(svgAddress('<svg/>'))).toBe(true);
    expect(size.width * size.height).toBeLessThanOrEqual(16_000_000);
    expect(size.width / size.height).toBeCloseTo(4 / 3, 2);
  });

  test('クリップボードが無ければ、投げずに false を返す', async () => {
    clipboard(undefined);

    expect(await copyImage(PNG)).toBe(false);
  });
});

describe('copyText', () => {
  test('断られたら、昔からの写し方で写す', async () => {
    clipboard({ writeText: () => Promise.reject(new Error('NotAllowed')) });
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });

    expect(await copyText('https://example.com/')).toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });
});

test('svgAddress は、# や日本語を含む SVG を壊さない', () => {
  const svg = '<svg fill="#fff">抵抗 100%</svg>';

  expect(decodeURIComponent(svgAddress(svg).split(',').slice(1).join(','))).toBe(svg);
});
