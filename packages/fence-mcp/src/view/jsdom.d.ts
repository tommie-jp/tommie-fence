/**
 * jsdom の、試験が使う分だけの型 (`@types/jsdom` を足すと依存が 3 つ増えるので、足さない)。
 * jsdom そのものは node-tikzjax が連れてくる物と同じ版を使う。
 */
declare module 'jsdom' {
  export class JSDOM {
    constructor(html: string, options?: {
      readonly runScripts?: 'dangerously' | 'outside-only';
      readonly pretendToBeVisual?: boolean;
      readonly beforeParse?: (window: Window & typeof globalThis) => void;
    });
    readonly window: Window & typeof globalThis;
  }
}
