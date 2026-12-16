import { describe, expect, it } from 'vitest';
import { PLAYGROUND_URL } from '../core/share.ts';
import { PLAYGROUND_PREFIX, modelOf } from './model.ts';

const PNG = Buffer.from('png').toString('base64');

const figure = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  index: 1, kind: 'perfboard', label: '', ok: true, rendered: true, errors: [], notices: [], erc: [], problems: [], ...over,
});

describe('道具の結果を画面の形に直す', () => {
  it('playground のアドレスは、サーバーの側と同じ', () => {
    expect(PLAYGROUND_PREFIX).toBe(`${PLAYGROUND_URL}#`);
  });

  it('描けた図に、届いた画像を順に当てる (描けなかった図は飛ばす)', () => {
    const model = modelOf({
      content: [
        { type: 'text', text: '図 3 枚' },
        { type: 'image', data: PNG, mimeType: 'image/png' },
        { type: 'image', data: PNG, mimeType: 'image/webp' },
      ],
      structuredContent: {
        total: 3,
        notes: ['文書は 3 枚'],
        figures: [
          figure(),
          figure({ index: 2, kind: 'circuit', ok: false, rendered: false, problems: ['TeX が落ちた'] }),
          figure({ index: 3, kind: 'scope', label: '波形', link: `${PLAYGROUND_PREFIX}scope/abc`, notices: ['お知らせ'], erc: ['検査'], errors: ['3 行目'] }),
        ],
      },
    });
    expect(model.figures.map(({ image }) => image)).toEqual([`data:image/png;base64,${PNG}`, null, `data:image/webp;base64,${PNG}`]);
    expect(model.figures[1]).toMatchObject({ rendered: false, problems: ['TeX が落ちた'], link: null });
    expect(model.figures[2]).toMatchObject({ label: '波形', link: `${PLAYGROUND_PREFIX}scope/abc`, notices: ['お知らせ'], erc: ['検査'], errors: ['3 行目'] });
    expect(model).toMatchObject({ total: 3, notes: ['文書は 3 枚'], failed: false, text: '図 3 枚', missingImages: false });
  });

  it('SVG の文字は data: の SVG にする', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>a&b "c"</text></svg>';
    const model = modelOf({
      content: [{ type: 'text', text: '図 2 枚' }, { type: 'text', text: svg }, { type: 'text', text: `<?xml version="1.0"?>${svg}` }],
      structuredContent: { figures: [figure(), figure({ index: 2 })] },
    });
    expect(model.figures[0]?.image).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    expect(model.figures[1]?.image).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3C%3Fxml/);
  });

  it('決めた種類でない画像・base64 でない字・playground でないリンクは通さない', () => {
    const model = modelOf({
      content: [
        { type: 'text', text: '' },
        { type: 'image', data: PNG, mimeType: 'image/svg+xml' },
        { type: 'image', data: '"><script>alert(1)</script>', mimeType: 'image/png' },
        { type: 'image', data: 7, mimeType: 'image/png' },
        { type: 'text', text: 'ただの字' },
        { type: 'resource' },
        'x',
      ],
      structuredContent: { figures: [figure({ link: 'https://example.com/#perfboard/x' }), figure({ index: 2, link: 'javascript:alert(1)' })] },
    });
    expect(model.figures.map(({ image, link }) => [image, link])).toEqual([[null, null], [null, null]]);
    expect(model.missingImages).toBe(true);
  });

  it('形が違う結果でも落ちない', () => {
    expect(modelOf({})).toEqual({ figures: [], total: 0, notes: [], failed: false, text: '', missingImages: false });
    const failed = modelOf({ isError: true, content: [{ type: 'text', text: 'markdown: 文字で渡します' }], structuredContent: 'x' });
    expect(failed).toMatchObject({ failed: true, text: 'markdown: 文字で渡します', figures: [] });
    const odd = modelOf({ content: 'x', structuredContent: { total: 'many', notes: [1, 'a'], figures: [7, { rendered: 'yes', errors: 'x' }] } });
    expect(odd.figures).toEqual([{ index: 1, kind: '', label: '', ok: false, rendered: false, image: null, errors: [], notices: [], erc: [], problems: [], link: null }]);
    expect(odd).toMatchObject({ total: 1, notes: ['a'], missingImages: false });
  });
});
