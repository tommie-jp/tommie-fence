// `fence_parts` の採点。型番の書き方が違っても引けるか、ピンの並びが合っているか、言葉で引けるか、無い物を無いと言うか。
import { count, missedLines, shareOf } from './marks.mjs';
import { textOf } from './tool.mjs';

export const FULL = { spelled: 40, words: 30, pins: 20, absent: 10 };

/**
 * 型番の書き方。左が名前、右が書き方を作る関数 (当てはまらない型番なら null)。
 * どれも、実物の印字・店の品名・人の打ち方にある形。
 */
export const SPELLINGS = {
  そのまま: (model) => model,
  小文字: (model) => model.toLowerCase(),
  全角: (model) => model.replace(/[!-~]/g, (one) => String.fromCharCode(one.charCodeAt(0) + 0xfee0)),
  字と数の間に空白: (model) => (/^[A-Z]+\d/.test(model) ? model.replace(/^([A-Z]+)(\d)/, '$1 $2') : null),
  字と数の間にハイフン: (model) => (/^[A-Z]+\d/.test(model) ? model.replace(/^([A-Z]+)(\d)/, '$1-$2') : null),
  // DIP の終わりの字 (TI は P か N、東芝の 74HC は AP)。
  パッケージの字: (model, { table }) => (table === 'chip' && /^(NE|LM|74|CD|MCP|TL|NJM|ULN|SA)[A-Z]*\d+$/.test(model) ? `${model}${/^74/.test(model) ? 'AP' : 'P'}` : null),
  メーカーの頭: (model) => (/^74[A-Z]*\d/.test(model) ? `SN${model}N` : null),
  'hFE の組': (model) => (/^2S[A-D]\d+$/.test(model) ? `${model}-GR` : null),
  // 日本のトランジスターの胴には 2S を省いて印字してある。
  胴の印字: (model) => (/^2S[A-DJK]\d+$/.test(model) ? model.slice(2) : null),
  言葉を添える: (model, { table, kind }) => `${model} ${table === 'chip' ? 'IC' : table === 'discrete' ? kind : 'pinout'}`,
};

const first = (pattern) => ({ parts }) => parts.length > 0 && parts.slice(0, 3).every((row) => pattern.test(`${row.models.join(' ')} ${row.kind} ${row.role}`));
const some = (pattern) => ({ parts }) => parts.slice(0, 3).some((row) => pattern.test(`${row.models.join(' ')} ${row.kind} ${row.role} ${row.package}`));
/** 型番の表に無い、種類の名前で書く部品。写せる 1 行 (`D1: led …`) が返ればよい。 */
const line = (type) => (_, text) => new RegExp(`\\b[A-Z]+\\d+: ${type}\\b`).test(text);

/**
 * 言葉の問い。`seen: false` は点だけを見る組 (中身を見て製品を直さない)。
 * 頭の 7 つは、AI のベンチマークで本当に投げられた言葉 (2026-12-25 までの記録)。
 */
export const WORDS = [
  { ask: '555', isRight: first(/555/), seen: true },
  { ask: 'opamp', isRight: first(/オペアンプ/), seen: true },
  { ask: 'LED', isRight: line('led'), seen: true },
  { ask: 'switch', isRight: line('switch'), seen: true },
  { ask: 'germanium diode', isRight: line('diode'), seen: true },
  { ask: '1N4148', isRight: line('diode'), seen: true },
  { ask: 'LED red', isRight: line('led'), seen: true },
  { ask: 'オペアンプ', isRight: first(/オペアンプ/), seen: true },
  { ask: 'NPN', isRight: first(/NPN/), seen: true },
  { ask: 'npn transistor', isRight: first(/NPN/), seen: true },
  { ask: 'トランジスター', isRight: first(/NPN|PNP|MOSFET|JFET/), seen: true },
  { ask: 'N-channel MOSFET', isRight: first(/N チャネル.*MOSFET/), seen: true },
  { ask: 'voltage regulator', isRight: first(/レギュレータ/), seen: true },
  { ask: 'timer IC', isRight: first(/555|タイマ/), seen: true },
  { ask: 'NAND gate', isRight: first(/NAND/), seen: true },
  { ask: 'temperature sensor', isRight: first(/温度/), seen: true },
  { ask: 'Raspberry Pi Pico', isRight: some(/pico/i), seen: true },
  { ask: 'resistor', isRight: line('resistor'), seen: true },
  { ask: '電解コンデンサー', isRight: line('ecap'), seen: true },
  { ask: 'potentiometer', isRight: line('potentiometer'), seen: true },
  { ask: 'op-amp', isRight: first(/オペアンプ/), seen: false },
  { ask: 'PNP トランジスタ', isRight: first(/PNP/), seen: false },
  { ask: 'P-channel MOSFET', isRight: first(/P チャネル.*MOSFET/), seen: false },
  { ask: '三端子レギュレーター', isRight: first(/レギュレータ/), seen: false },
  { ask: 'comparator', isRight: first(/コンパレータ/), seen: false },
  { ask: 'counter', isRight: first(/カウンタ/), seen: false },
  { ask: 'shift register', isRight: first(/シフトレジスタ/), seen: false },
  { ask: 'NOR ゲート', isRight: first(/NOR/), seen: false },
  { ask: 'audio amplifier', isRight: first(/アンプ/), seen: false },
  { ask: 'JFET', isRight: first(/JFET/), seen: false },
  { ask: 'マイコン', isRight: first(/マイコン|マイクロ/), seen: false },
  { ask: 'Analog Discovery', isRight: some(/Analog Discovery|AD3/i), seen: false },
  { ask: '1N4007', isRight: line('diode'), seen: false },
  { ask: 'capacitor', isRight: line('capacitor'), seen: false },
  { ask: 'zener diode', isRight: line('zener'), seen: false },
  { ask: '可変抵抗', isRight: line('potentiometer'), seen: false },
  { ask: 'push button', isRight: line('button'), seen: false },
  { ask: 'speaker', isRight: line('speaker'), seen: false },
  { ask: '水晶', isRight: line('crystal'), seen: false },
  { ask: 'battery', isRight: line('battery'), seen: false },
];

/** ピンの番号 → 名前の形。**データシートで決まっている並びを、道具の表を見ずに書いた物** (名前は会社で違うので、形で見る)。 */
export const PINS = {
  NE555: ['GND', 'TR', 'OUT', 'RES', 'CONT|CV|CTRL', 'THR', 'DIS', 'V'],
  LM358: ['OUT', 'IN.*-|-', 'IN.*\\+|\\+', 'V-|GND|VEE|VSS|VCC-', 'IN.*\\+|\\+', 'IN.*-|-', 'OUT', 'V\\+|VCC|VDD|VS'],
  LM324: ['OUT', '-', '\\+', 'V', '\\+', '-', 'OUT', 'OUT', '-', '\\+', 'GND|V-|VEE|VCC-|VSS', '\\+', '-', 'OUT'],
  LM386: ['GAIN', '-', '\\+', 'GND', 'OUT', 'V', 'BYP', 'GAIN'],
  LM393: ['OUT', '-', '\\+', 'GND|V-|VEE|VCC-|VSS', '\\+', '-', 'OUT', 'V'],
  '74HC00': ['1?A', '1?B', '1?Y', '2?A', '2?B', '2?Y', 'GND|VSS', '3?Y', '3?A|3?B', '3?B|3?A', '4?Y', '4?A|4?B', '4?B|4?A', 'V'],
  '74HC04': ['1A', '1Y', '2A', '2Y', '3A', '3Y', 'GND|VSS', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'V'],
  '74HC74': ['CLR|RD', 'D', 'C', 'PRE|SD', '1?Q', 'Q', 'GND|VSS', 'Q', '2?Q', 'PRE|SD', 'C', 'D', 'CLR|RD', 'V'],
  '74HC595': ['QB|Q1', 'QC|Q2', 'QD|Q3', 'QE|Q4', 'QF|Q5', 'QG|Q6', 'QH|Q7', 'GND|VSS', "QH|Q7", 'CLR|MR', 'SRCLK|SHCP|SCK', 'RCLK|STCP|RCK', 'OE|G', 'SER|DS|SI', 'QA|Q0', 'V'],
  '2SC1815': ['E', 'C', 'B'], '2SA1015': ['E', 'C', 'B'], '2N3904': ['E', 'B', 'C'], '2N3906': ['E', 'B', 'C'],
  '2SK170': ['D', 'G', 'S'], '2SK30A': ['S', 'G', 'D'],
  7805: ['IN', 'GND', 'OUT'], '78L05': ['OUT', 'GND', 'IN'], 7905: ['GND|ADJ', 'IN', 'OUT'], LM317: ['ADJ', 'OUT', 'IN'],
  MCP6002: ['OUTA|A', 'A.*-', 'A.*\\+', 'VSS|GND|V-', 'B.*\\+', 'B.*-', 'OUTB|B', 'VDD|V'],
};

/** 無い型番。似た物を「当たり」として返すと、違うピンの並びで図を描かせる。 */
export const ABSENT = ['XYZ123', 'LM9999', '2SC99999', 'NE999', 'ABC-0000', '74HC99999'];

const near = (rows, { table, models }) => rows.length > 0 && rows[0].table === table && rows[0].models[0] === models[0];

export async function measureParts(parts) {
  const ask = async (query) => {
    const result = await parts({ query });
    return { ...result.structuredContent, text: textOf(result) };
  };
  const names = (await ask('')).more;
  const rows = [];
  for (const name of names) rows.push((await ask(name)).parts.find(({ models }) => models[0] === name));
  const spelled = [];
  for (const [how, spell] of Object.entries(SPELLINGS)) {
    for (const [at, row] of rows.entries()) {
      const query = row === undefined ? null : spell(row.models[0], row);
      if (query !== null) spelled.push({ how, query, seen: at % 2 === 0, isRight: near((await ask(query)).parts, row) });
    }
  }
  const words = [];
  for (const { ask: query, isRight, seen } of WORDS) {
    const answer = await ask(query);
    words.push({ query, seen, isRight: isRight(answer, answer.text), said: answer.parts.slice(0, 3).map((row) => row.models[0]).join(' ') || answer.text.slice(0, 80) });
  }
  const pins = [];
  for (const [model, wanted] of Object.entries(PINS)) {
    const found = (await ask(model)).parts[0]?.pins ?? [];
    const wrong = wanted.flatMap((pattern, index) => (new RegExp(pattern).test(found[index] ?? '') ? [] : [`${index + 1} 番 ${found[index]} (${pattern})`]));
    pins.push({ query: model, isRight: wrong.length === 0 && found.length === wanted.length, said: wrong.join(', ') });
  }
  const absent = [];
  for (const query of ABSENT) {
    const { total } = await ask(query);
    absent.push({ query, isRight: total === 0, said: `${total} 個` });
  }
  return { spelled, words, pins, absent };
}

/** 書き方の点は、書き方ごとの割合の平均 (数の多い書き方に引っぱられない)。 */
export function scoreParts({ spelled, words, pins, absent }) {
  const hows = [...new Set(spelled.map(({ how }) => how))].map((how) => ({ how, some: spelled.filter((one) => one.how === how) }));
  const marks = {
    spelled: FULL.spelled * hows.reduce((sum, { some }) => sum + shareOf(some), 0) / Math.max(1, hows.length),
    words: FULL.words * shareOf(words), pins: FULL.pins * shareOf(pins), absent: FULL.absent * shareOf(absent),
  };
  return { marks, hows, total: Object.values(marks).reduce((sum, one) => sum + one, 0) };
}

const onlySeen = (measured, seen) => ({ ...measured, spelled: measured.spelled.filter((one) => one.seen === seen), words: measured.words.filter((one) => one.seen === seen) });

export function linesOfParts(measured, show) {
  const { marks, hows, total } = scoreParts(measured);
  return [
    `**${total.toFixed(1)} 点** / 100 — 型番の書き方が違っても引ける ${marks.spelled.toFixed(1)}/${FULL.spelled}・言葉で引ける ${marks.words.toFixed(1)}/${FULL.words}・ピンの並びが合う ${marks.pins.toFixed(1)}/${FULL.pins}・無い物を無いと言う ${marks.absent.toFixed(1)}/${FULL.absent}`,
    `  点だけを見る組: ${scoreParts(onlySeen(measured, false)).total.toFixed(1)} 点 (見て直す組 ${scoreParts(onlySeen(measured, true)).total.toFixed(1)} 点)`,
    ...hows.map(({ how, some }) => `  ${count(some).padStart(9)}  ${how}`),
    `  ${count(measured.words).padStart(9)}  言葉`, `  ${count(measured.pins).padStart(9)}  ピンの並び`, `  ${count(measured.absent).padStart(9)}  無い型番`,
    ...hows.flatMap(({ some }) => missedLines('引けない', some.filter(({ seen }) => seen), show)),
    ...missedLines('言葉', measured.words.filter(({ seen }) => seen), show), ...missedLines('ピン', measured.pins, show), ...missedLines('無い型番', measured.absent, show),
  ];
}
