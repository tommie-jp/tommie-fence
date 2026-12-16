import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // 例の全部を CLI と突き合わせる試験と、TeX を実際に回す試験がある。
    testTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // 入口は薄い包みで、実質は core と host の試験で覆う。
      // 画面の入口 (`view/main.ts`) は束ねた物を jsdom の窓で動かして試す (`view/main.dom.test.ts`)。束の中なので、ここの数には出ない。
      exclude: ['src/**/*.test.ts', 'src/**/*.d.ts', 'src/stdio.ts', 'src/http.ts', 'src/view/main.ts'],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
