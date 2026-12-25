// `fence_examples` の採点。探した言葉で写せる例が先頭に出るか、名前の書き方が違っても開けるか、無い物を無いと言うか。
import { count, missedLines, shareOf } from './marks.mjs';
import { library, textOf } from './tool.mjs';

export const FULL = { found: 40, shown: 20, named: 20, whole: 10, absent: 10 };

/** その種類の部品を置いた行。 */
const has = (type) => new RegExp(`^\\s+[^\\s:#]+:\\s+(?:${type})\\s`, 'm');
/** 道具の結果で、先頭のいくつまでを見るか。AI は上から順に開く。 */
const TOP = 3;
/** 探した結果の長さ。越えると、例そのものを開くのと変わらない。 */
const MAX_CHARS = 6_000;

/**
 * 探す言葉。答えは 2 通りの決め方のどちらか。
 * `needs` — 書いてある物が**全部、1 枚の図の中に**ある例なら、どれでも正しい (例を足しても直さなくてよい)。
 * `names` — 回路や画面の名前で探す言葉。人が決めた例の名前。
 * `seen: true` は、AI のベンチマークで本当に投げられた言葉 (2026-12-25 までの記録)。`false` は点だけを見る組。
 */
export const QUERIES = [
  { kind: 'circuit', ask: 'switch', needs: [has('switch|button|spdt|slide-switch')], seen: true },
  { kind: 'circuit', ask: '555', needs: [/555/], seen: true },
  { kind: 'circuit', ask: 'LED', needs: [has('led')], seen: true },
  { kind: 'circuit', ask: 'transistor', needs: [has('npn|pnp|nmos|pmos|njfet')], seen: true },
  { kind: 'circuit', ask: 'npn', needs: [has('npn')], seen: true },
  { kind: 'circuit', ask: 'opamp', needs: [has('opamp')], seen: true },
  { kind: 'circuit', ask: 'capacitor', needs: [has('capacitor|ecap|c')], seen: true },
  { kind: 'circuit', ask: 'LED resistor', needs: [has('led'), has('resistor|r')], seen: true },
  { kind: 'circuit', ask: 'capacitor resistor port', needs: [has('capacitor|c'), has('resistor|r'), has('port')], seen: true },
  { kind: 'circuit', ask: 'capacitor port resistor', needs: [has('capacitor|c'), has('resistor|r'), has('port')], seen: true },
  { kind: 'circuit', ask: 'transistor LED', needs: [has('npn|pnp|nmos|pmos'), has('led')], seen: true },
  { kind: 'circuit', ask: 'RC low pass', names: ['01-rc-lowpass', '26-spice'], seen: true },
  { kind: 'circuit', ask: 'center tap', needs: [has('transformer-ct2?')], seen: true },
  { kind: 'circuit', ask: 'transient', names: ['26-spice'], seen: true },
  { kind: 'circuit', ask: 'spice:', needs: [/^spice:/m], seen: true },
  { kind: 'circuit', ask: 'potentiometer', needs: [has('potentiometer|pot')], seen: true },
  { kind: 'circuit', ask: 'kicad', needs: [has('kicad')], seen: true },
  { kind: 'breadboard', ask: '555', needs: [/555/], seen: true },
  { kind: 'breadboard', ask: 'LED switch', needs: [has('led'), has('switch|button|slide-switch')], seen: true },
  { kind: 'breadboard', ask: 'LED switch resistor', needs: [has('led'), has('switch|button|slide-switch'), has('resistor|r')], seen: true },
  { kind: 'bread', ask: 'LED と抵抗', needs: [has('led'), has('resistor|r')], seen: true },
  { kind: 'bread', ask: 'capacitor/electrolytic', needs: [/electrolytic|ecap/], seen: true },
  { kind: 'perf', ask: 'dip8', needs: [has('dip8')], seen: true },
  { kind: 'perf', ask: 'capacitor/electrolytic', needs: [/electrolytic|ecap/], seen: true },
  { kind: 'copper', ask: 'microstrip', names: ['00-through', '02-lines', '05-coupled'], seen: true },
  { kind: 'graph', ask: 'log10', needs: [/log10/], seen: true },
  { kind: 'vna', ask: 'shunt C', needs: [/shunt/], seen: true },
  // ここからは点だけを見る組 (製品を直す前に決めた)。
  { kind: 'circuit', ask: 'オペアンプ', needs: [has('opamp')], seen: false },
  { kind: 'circuit', ask: 'non-inverting amplifier', names: ['04-non-inverting-amp'], seen: false },
  { kind: 'circuit', ask: 'op-amp gain', needs: [has('opamp')], seen: false },
  { kind: 'circuit', ask: 'common emitter amplifier', names: ['26-spice'], seen: false },
  { kind: 'circuit', ask: 'voltage divider', names: ['26-spice'], seen: false },
  { kind: 'circuit', ask: 'astable multivibrator', names: ['25-kicad'], seen: false },
  { kind: 'circuit', ask: 'logic gate', needs: [has('and|or|nand|nor|xor|not')], seen: false },
  { kind: 'circuit', ask: 'relay', needs: [has('relay')], seen: false },
  { kind: 'circuit', ask: 'MOSFET', needs: [has('nmos(?:-[a-z]+)?|pmos(?:-[a-z]+)?')], seen: false },
  { kind: 'circuit', ask: 'トランス', needs: [has('transformer(?:-ct2?)?')], seen: false },
  { kind: 'circuit', ask: 'annotation', names: ['12-notes'], seen: false },
  { kind: 'circuit', ask: 'rotate symbol', names: ['16-orientation', '25-kicad'], seen: false },
  { kind: 'circuit', ask: 'voltage arrow', names: ['15-arrows'], seen: false },
  { kind: 'circuit', ask: 'ac analysis', names: ['26-spice'], seen: false },
  { kind: 'breadboard', ask: 'push button LED', needs: [has('button'), has('led')], seen: false },
  { kind: 'breadboard', ask: 'Raspberry Pi Pico', needs: [has('pico(?:2|-w|2-w)?')], seen: false },
  { kind: 'breadboard', ask: 'op amp IC', needs: [/LM358|LM324|LM741|TL07|NE5532|MCP6002|NJM/], seen: false },
  { kind: 'breadboard', ask: '2SC1815 speaker', needs: [/2SC1815/, has('speaker')], seen: false },
  { kind: 'breadboard', ask: 'one shot timer', names: ['23-555-one-shot'], seen: false },
  { kind: 'breadboard', ask: 'thermistor', needs: [has('thermistor(?:-ntc|-ptc)?')], seen: false },
  { kind: 'breadboard', ask: 'dual breadboard', names: ['16-sheets', '03-board-variants', '17-soft-fpga-td4'], seen: false },
  { kind: 'perfboard', ask: 'USB connector', names: ['09-usb'], seen: false },
  { kind: 'perfboard', ask: 'solder side', names: ['08-notes'], seen: false },
  { kind: 'perfboard', ask: 'external device', names: ['07-device', '16-gallery-boards'], seen: false },
  { kind: 'perfboard', ask: 'SMD transistor LED', names: ['10-smd'], seen: false },
  { kind: 'scope', ask: 'rectifier', names: ['03-rectifier'], seen: false },
  { kind: 'scope', ask: 'phase shift', names: ['01-phase'], seen: false },
  { kind: 'scope', ask: 'Lissajous', names: ['05-xy'], seen: false },
  { kind: 'spectrum', ask: 'square wave harmonics', names: ['02-ad-harmonics', '04-two-paths'], seen: false },
  { kind: 'spectrum', ask: 'noise floor', names: ['01-rbw-floor'], seen: false },
  { kind: 'graph', ask: 'Bode plot', names: ['01-bode'], seen: false },
  { kind: 'graph', ask: 'diode IV curve', names: ['02-diode'], seen: false },
  { kind: 'graph', ask: 'resonance curve', names: ['00-resonance'], seen: false },
  { kind: 'logic', ask: 'UART', names: ['02-uart'], seen: false },
  { kind: 'logic', ask: 'SPI', names: ['04-spi-byte'], seen: false },
  { kind: 'vna', ask: 'Smith chart', names: ['00-series', '01-traces', '02-parts', '03-lines', '04-notes'], seen: false },
  { kind: undefined, ask: 'low-pass filter', names: ['01-rc-lowpass', '26-spice', '01-bode', '08-trigger-lc'], seen: false },
  { kind: undefined, ask: 'crystal', needs: [has('crystal|xtal')], seen: false },
];

/** 無い物。似た例を「当たり」として返すと、関わりのない回路を写させる。 */
export const ABSENT = ['ethernet switch router', 'ブロッキング発振', 'Gilbert cell', 'zzzz', 'バイオリン', 'class D amplifier'];

/** 名前の書き方。左が名前、右が書き方を作る関数。 */
const NAMES = {
  そのまま: ({ name }) => name,
  番号だけ: ({ name }, examples) => (examples.filter((one) => one.name.startsWith(name.slice(0, 3))).length === 1 ? name.split('-')[0] : null),
  番号なし: ({ name }) => name.replace(/^\d+-/, ''),
  '拡張子つき': ({ name }) => `${name}.md`,
  '道のり': ({ name }) => `examples/${name}.md`,
  大文字: ({ name }) => name.toUpperCase(),
  空白: ({ name }) => name.replaceAll('-', ' '),
  題: ({ title }) => title,
  '一覧の行': ({ name, title }) => `${name} — ${title}`,
};

const FENCES = /^```[a-z]+[^\n]*\n([\s\S]*?)^```/gm;
const figuresOf = (text) => [...text.matchAll(FENCES)].map(([, source]) => source);
const meets = (source, needs) => needs.every((pattern) => pattern.test(source));
const kindOf = (kind) => ({ bread: 'breadboard', perf: 'perfboard' })[kind] ?? kind;
const examplesOf = (kind) => Object.entries(library).flatMap(([one, { examples }]) => (kind === undefined || kindOf(kind) === one ? examples.map((example) => ({ ...example, kind: one })) : []));

/** 正しい例の名前。無ければ、問いのほうが間違っている。 */
function rightNames({ kind, ask, needs, names }) {
  const right = names ?? examplesOf(kind).filter(({ text }) => figuresOf(text).some((source) => meets(source, needs))).map(({ name }) => name);
  if (right.length === 0) throw new Error(`「${ask}」に当たる例がありません (問いを直します)`);
  return right;
}

/** 探した結果の行 (`- circuit / 00-led — …`) を、例ごとの塊に分ける。 */
function rowsOf(text) {
  const heads = [...text.matchAll(/^- ([a-z]+) \/ (\S+)/gm)];
  return heads.map((head, at) => ({ kind: head[1], name: head[2], text: text.slice(head.index, heads[at + 1]?.index ?? text.length) }));
}

export async function measureExamples(examples) {
  const ask = async (args) => textOf(await examples(args));
  const found = [];
  const shown = [];
  for (const query of QUERIES) {
    const right = rightNames(query);
    const answer = await ask({ ...(query.kind === undefined ? {} : { kind: query.kind }), query: query.ask });
    const rows = rowsOf(answer);
    const at = rows.slice(0, TOP).findIndex(({ name }) => right.includes(name));
    const row = { query: `${query.kind ?? ''} ${query.ask}`, seen: query.seen };
    found.push({ ...row, isRight: at >= 0, said: `${rows.slice(0, TOP).map(({ name }) => name).join(' ') || '無し'} (正しいのは ${right.slice(0, 4).join(' ')})` });
    // 写したい行が結果に見えていれば、例を順に開かなくてよい。
    if (query.needs !== undefined) shown.push({ ...row, isRight: at >= 0 && answer.length <= MAX_CHARS && meets(rows[at].text.replace(/^ {4}\| /gm, ''), query.needs), said: `${answer.length} 字 ${rows[Math.max(0, at)]?.text.slice(0, 160).replaceAll('\n', ' ⏎ ') ?? ''}` });
  }
  const all = examplesOf(undefined);
  const named = [];
  for (const [how, spell] of Object.entries(NAMES)) {
    for (const [at, example] of all.entries()) {
      const name = spell(example, all.filter(({ kind }) => kind === example.kind));
      if (name === null) continue;
      const answer = await ask({ kind: example.kind, name });
      named.push({ how, query: `${example.kind} ${name}`, seen: at % 2 === 0, isRight: answer.startsWith(`[${example.kind} / ${example.name}]`), said: answer.slice(0, 60).replaceAll('\n', ' ') });
    }
  }
  const whole = [];
  for (const { kind, name, text } of all) {
    const answer = await ask({ kind, name });
    const files = Object.entries(library[kind].files).filter(([file]) => text.includes(file));
    const reads = await Promise.all(files.map(async ([file, body]) => answer.includes(file) && (await ask({ kind, file })) === body));
    whole.push({ query: `${kind} ${name}`, seen: true, isRight: answer.includes(text) && reads.every(Boolean), said: '本文か隣のファイルが欠ける' });
  }
  const absent = [];
  for (const query of ABSENT) {
    const rows = rowsOf(await ask({ query }));
    absent.push({ query, seen: true, isRight: rows.length === 0, said: rows.slice(0, TOP).map(({ name }) => name).join(' ') });
  }
  return { found, shown, named, whole, absent };
}

const TITLES = { found: '探した例が先頭の 3 つに出る', shown: '写したい行が結果に見える', named: '名前の書き方が違っても開ける', whole: '本文と隣のファイルが全部返る', absent: '無い物を無いと言う' };

export function scoreExamples(measured) {
  const marks = Object.fromEntries(Object.entries(FULL).map(([key, full]) => [key, full * shareOf(measured[key])]));
  return { marks, total: Object.values(marks).reduce((sum, one) => sum + one, 0) };
}

const onlySeen = (measured, seen) => ({ ...measured, ...Object.fromEntries(['found', 'shown', 'named'].map((key) => [key, measured[key].filter((one) => one.seen === seen)])) });

export function linesOfExamples(measured, show) {
  const { marks, total } = scoreExamples(measured);
  return [
    `**${total.toFixed(1)} 点** / 100 — ${Object.entries(TITLES).map(([key, title]) => `${title} ${marks[key].toFixed(1)}/${FULL[key]}`).join('・')}`,
    `  点だけを見る組: ${scoreExamples(onlySeen(measured, false)).total.toFixed(1)} 点 (見て直す組 ${scoreExamples(onlySeen(measured, true)).total.toFixed(1)} 点)`,
    ...Object.entries(TITLES).map(([key, title]) => `  ${count(measured[key]).padStart(9)}  ${title}`),
    ...Object.entries(TITLES).flatMap(([key, title]) => missedLines(title, measured[key].filter(({ seen }) => seen), show)),
  ];
}
