import { readFileSync } from 'node:fs';
import { until } from './session.mjs';

/** 試す文書。README の「書き方の例」と同じ図。 */
export const NOTE = [
  '# 試験', '', '```circuit', 'title: 図01 LED と抵抗', 'parts:',
  '  B1: battery 1,1 1,3 3', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red', '  G1: ground 1,3',
  'wires:', '  - 1,3 -- 3,3', '```', '',
].join('\n');

/** 題のある図 (絵だけの小さな SVG は拾わない)。 */
const FIGURE = '.markdown-body svg:has(text)';
const MAP = '.cf-parts [data-part="R1"]';

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

/** 保存し、ファイルが `check` を満たすまで待つ。 */
const saved = async ({ page, file }, check, message) => {
  await page.keyboard.press('Control+S');
  await until(() => check(readFileSync(file, 'utf8')), message);
};

/** 拡張機能の画面の「…」→「Install from VSIX...」で入れる。 */
export const installs = async ({ page, input, vsix }) => {
  await page.keyboard.press('Control+Shift+X');
  const more = page.locator('.sidebar [aria-label^="Views and More"]').first();
  const item = page.getByText('Install from VSIX...').first();
  // 起動してすぐは項目がそろっていない。開いたままでは増えないので、出るまで開き直す。
  await until(async () => {
    await more.click();
    if (await item.waitFor({ timeout: 1000 }).then(() => true, () => false)) return true;
    await page.keyboard.press('Escape');
    return false;
  }, 'メニューに「Install from VSIX...」が出る', 30_000);
  await item.click();
  await input.waitFor();
  await input.fill(vsix);
  await until(async () => (await input.inputValue()) === vsix, '入力欄に .vsix の道が入る');
  await page.keyboard.press('Enter');
  const toast = page.locator('.notification-list-item-message', { hasText: 'Completed installing' });
  await toast.first().waitFor({ timeout: 30_000 });
};

export const previews = async ({ page, openText, webview }) => {
  await openText('test.md');
  await page.keyboard.press('Control+Shift+V');
  const frame = await webview(FIGURE, 'プレビューに図が出る');
  const words = await frame.locator(FIGURE).first().evaluate((svg) => svg.textContent);
  for (const word of ['図01 LED と抵抗', 'B1', 'R1', 'D1', '330']) expect(words.includes(word), `図に「${word}」がありません: ${words}`);
};

/** 題の字が豆腐 (フォントに無い字の箱) でないことと、図の字どうしが重ならないこと。 */
export const letters = async ({ webview }) => {
  const frame = await webview(FIGURE, 'プレビューに図が出る');
  const found = await frame.locator(FIGURE).first().evaluate((svg) => {
    const texts = [...svg.querySelectorAll('text')].filter((one) => one.textContent.trim() !== '');
    const boxes = texts.map((one) => ({ word: one.textContent, box: one.getBoundingClientRect() }));
    const overlaps = boxes.flatMap((a, i) => boxes.slice(i + 1)
      .filter((b) => Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1
        && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1)
      .map((b) => `${a.word} と ${b.word}`));
    // 決して字形の無い番地 (U+FFFFF) と同じ絵になる字は豆腐。
    const title = texts.find((one) => one.textContent.includes('抵'));
    const canvas = document.createElement('canvas');
    const draw = canvas.getContext('2d', { willReadFrequently: true });
    const picture = (letter) => {
      draw.clearRect(0, 0, 80, 80);
      draw.font = `40px ${getComputedStyle(title).fontFamily}`;
      draw.fillText(letter, 10, 55);
      return draw.getImageData(0, 0, 80, 80).data.join();
    };
    const missing = picture('\u{FFFFF}');
    return { count: texts.length, overlaps, tofu: [...'図抵抗'].filter((one) => picture(one) === missing) };
  });
  expect(found.count >= 5, `図の字が少なすぎます: ${found.count}`);
  expect(found.tofu.length === 0, `豆腐になる字: ${found.tofu.join('')}`);
  expect(found.overlaps.length === 0, `重なる字: ${found.overlaps.join('、')}`);
};

const mapButton = (page) => page.locator('.editor-actions .codicon-circuit-board').first();

/** `Ctrl+Shift+V` で替わったプレビューのタブ (テキストは開いていない) から図のエディタを開く。 */
export const opensFromPreview = async ({ page, text, webview }) => {
  expect(!(await text.isVisible()), 'テキストのエディタが見えています (プレビューだけの状態で押す試験)');
  await mapButton(page).click();
  await webview(MAP, '図のエディタが開く');
};

export const snippet = async (window) => {
  const { page, openText, command, webview } = window;
  await openText('test.md');
  await window.text.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('bread');
  await page.keyboard.press('Control+Space');
  const list = page.locator('.suggest-widget.visible .monaco-list-row');
  await until(async () => (await list.first().innerText()).includes('breadboard fence'), '候補に breadboard のひな形が出る');
  await page.keyboard.press('Enter');
  await until(async () => (await window.text.innerText()).includes('```bread'), 'ひな形が入る');
  await page.keyboard.press('Escape');
  await saved(window, (now) => now.includes('```bread\n') && now.includes('board: half'), 'ひな形が保存される');
  await command('Markdown: Open Preview to the Side');
  await webview('.markdown-body [data-breadboard-fence] svg, .markdown-body svg[data-breadboard-fence]', 'ブレッドボードの図が出る');
};

export const reportsTypo = async (window) => {
  const { page, webview } = window;
  await window.text.click();
  const row = readFileSync(window.file, 'utf8').split('\n').findIndex((one) => one.includes('D1: led 3,1')) + 1;
  await page.keyboard.press('Control+G');
  await window.input.waitFor();
  await window.input.fill(`:${row}:10`);
  await page.keyboard.press('Enter');
  await window.input.waitFor({ state: 'hidden' });
  await page.keyboard.type('d');
  await saved(window, (now) => now.includes('D1: ledd 3,1'), 'led を ledd に変える');

  const frame = await webview('.markdown-body', 'プレビューが見える');
  await until(async () => new RegExp(`${row} 行目.*ledd`).test(await frame.locator('body').innerText()), `図の下に ${row} 行目のエラーが出る`);
  await page.keyboard.press('Control+Shift+M');
  const problems = page.locator('.markers-panel .monaco-list-row');
  await until(async () => (await problems.allInnerTexts()).some((one) => one.includes('ledd') && one.includes(`Ln ${row}`)), `「問題」に ${row} 行目が載る`);
};

/** テキストのタブの釦から開き、抵抗を 1 マス下へ引く。 */
export const dragsPart = async (window) => {
  const { page, openText, webview } = window;
  await openText('test.md');
  await mapButton(page).click();
  const frame = await webview(MAP, '図のエディタが開く');
  const middle = async (part) => {
    const box = await frame.locator(`[data-part="${part}"] .cf-glyph-line`).first().boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  // B1 (1,1〜1,3) の真ん中は、R1 の 1 マス下。開いた直後は図の置き場が動くので、落ち着くのを待つ。
  let from = await middle('R1');
  await until(async () => {
    const now = await middle('R1');
    const still = now.x === from.x && now.y === from.y;
    from = now;
    return still;
  }, '図の置き場が落ち着く');
  const to = { x: from.x, y: (await middle('B1')).y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  // 画面の字は、窓が狭いと折り返して途切れる。書き換わったことだけを画面で待ち、番地は保存したファイルで見る。
  await page.locator('.tab.dirty', { hasText: 'test.md' }).first().waitFor();
  await window.text.click();
  await saved(window, (now) => now.includes('R1: resistor 1,2 3,2 330'), '番地が 1,2 3,2 に変わって保存される');
};
