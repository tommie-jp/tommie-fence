// `fence_guide` の採点。言葉で読みたい節が開くか、見出しの書き方が違っても開くか、全部の節に手が届くか、無い節を無いと言うか。
import { sectionsOf } from '../../packages/fence-mcp/src/core/library.ts';
import { count, missedLines, shareOf } from './marks.mjs';
import { library, textOf } from './tool.mjs';

export const FULL = { asked: 40, spelled: 25, reached: 15, docs: 10, absent: 10 };
/** 1 回の答えの長さ。越えると、会話の枠を手引きだけで使う。 */
const MAX_CHARS = 26_000;

/**
 * 読みたい節。`title` は開いた節の見出しの形、`text` は開いた節に書いてあるべき字 (どの節かを 1 つに決められない言葉)。
 * `seen: true` は、AI のベンチマークで本当に投げられた言葉 (2026-12-25 までの記録)。`false` は点だけを見る組。
 */
export const QUERIES = [
  { kind: 'circuit', doc: 'syntax', ask: 'spice', title: /^計算のための値/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '2 端子部品', title: /^2 端子部品/, seen: true },
  { kind: 'circuit', doc: undefined, ask: '2端子部品', title: /^2 端子部品|^部品|^種類/, seen: true },
  { kind: 'circuit', doc: undefined, ask: '1端子', title: /^1 端子の記号|^種類/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '2 terminal parts', title: /^2 端子部品/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '2 terminal部品', title: /^2 端子部品/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '多端子部品', title: /^多端子部品/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '注釈', title: /^注釈/, seen: true },
  { kind: 'circuit', doc: undefined, ask: '書き方', title: /./, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'switch', text: /`switch`/, seen: true },
  { kind: 'circuit', doc: 'cheatsheet', ask: 'switch', text: /`switch`/, seen: true },
  { kind: 'circuit', doc: 'cheatsheet', ask: 'transformer', text: /`transformer`/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'トランス', text: /`transformer`/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'トランジスタ', text: /`npn`/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'wires', title: /^配線/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'comment', title: /^注釈/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'device', title: /device/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: 'KiCad', title: /KiCad/, seen: true },
  { kind: 'circuit', doc: 'cheatsheet', ask: '部品 (parts)', title: /^部品/, seen: true },
  { kind: 'circuit', doc: 'drawing', ask: '点検', title: /^点検表/, seen: true },
  { kind: 'circuit', doc: 'drawing', ask: '配置', text: /左から右/, seen: true },
  { kind: 'circuit', doc: 'drawing', ask: '値', text: /E24/, seen: true },
  { kind: 'circuit', doc: 'syntax', ask: '番地に名前を付ける', title: /^番地に名前/, seen: true },
  { kind: 'breadboard', doc: 'syntax', ask: 'wires', title: /^配線/, seen: true },
  { kind: 'breadboard', doc: 'syntax', ask: '迂回ヒント', title: /^配線/, seen: true },
  { kind: 'breadboard', doc: 'syntax', ask: 'component pin', text: /ピン/, seen: true },
  { kind: 'breadboard', doc: 'syntax', ask: 'caption', title: /^題|^名札/, seen: true },
  { kind: 'breadboard', doc: 'drawing', ask: 'LED', text: /LED/, seen: true },
  { kind: 'breadboard', doc: 'drawing', ask: '電源', title: /^電源/, seen: true },
  { kind: 'breadboard', doc: 'cheatsheet', ask: 'switch', text: /`switch`|`button`/, seen: true },
  { kind: 'perf', doc: 'syntax', ask: '実体配線', title: /^配線/, seen: true },
  { kind: 'perfboard', doc: 'syntax', ask: 'board:', title: /^基板 \(`board:`\)/, seen: true },
  { kind: 'perf', doc: 'syntax', ask: '定格・想定値 (`i=3mA`', title: /^定格・想定値/, seen: true },
  { kind: 'graph', doc: 'syntax', ask: 'data', title: /^測った値/, seen: true },
  { kind: 'graph', doc: 'syntax', ask: 'lines', title: /^線と式/, seen: true },
  // ここからは点だけを見る組 (製品を直す前に決めた)。
  { kind: 'circuit', doc: undefined, ask: 'annotations', title: /^注釈/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'title', title: /^題/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'rotate', title: /回す|向き/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'simulation', title: /^計算/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'pin names', title: /^ピンの名前/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'potentiometer', text: /`potentiometer`/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'opamp', text: /`opamp`/, seen: false },
  { kind: 'circuit', doc: undefined, ask: '電流の矢', title: /^電流の矢/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'theme', title: /テーマ|見た目/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'grid', title: /グリッド|見た目/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'common mistakes', title: /よく踏む/, seen: false },
  { kind: 'circuit', doc: undefined, ask: 'ERC', title: /ERC|確かめる/, seen: false },
  { kind: 'circuit', doc: 'drawing', ask: 'checklist', title: /^点検表/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'power rail', text: /レール/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'Raspberry Pi Pico', text: /`pico`/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'view', title: /一部だけを描く/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'potentiometer', text: /potentiometer/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'relay', text: /relay/, seen: false },
  { kind: 'breadboard', doc: undefined, ask: 'multiple boards', title: /複数の基板|継ぐ/, seen: false },
  { kind: 'breadboard', doc: 'drawing', ask: 'wire color', title: /^線の色/, seen: false },
  { kind: 'perfboard', doc: undefined, ask: 'solder side', title: /半田面/, seen: false },
  { kind: 'perfboard', doc: undefined, ask: 'board size', title: /^基板/, seen: false },
  { kind: 'perfboard', doc: undefined, ask: 'unused pins', title: /使わないピン|unused/, seen: false },
  { kind: 'perfboard', doc: undefined, ask: 'surface mount', title: /^面実装/, seen: false },
  { kind: 'perfboard', doc: undefined, ask: 'parts list', title: /^部品表/, seen: false },
  { kind: 'copper', doc: undefined, ask: 'microstrip', text: /線路|microstrip/, seen: false },
  { kind: 'vna', doc: undefined, ask: 'smith chart', text: /smith/i, seen: false },
  { kind: 'vna', doc: undefined, ask: 'markers', title: /^マーカー/, seen: false },
  { kind: 'scope', doc: undefined, ask: 'trigger', title: /^トリガ/, seen: false },
  { kind: 'scope', doc: undefined, ask: 'V/div', title: /^V\/div/, seen: false },
  { kind: 'spectrum', doc: undefined, ask: 'RBW', title: /rbw|掃引型/i, seen: false },
  { kind: 'graph', doc: undefined, ask: 'log scale', title: /^軸/, seen: false },
  { kind: 'graph', doc: undefined, ask: 'legend', text: /凡例/, seen: false },
  { kind: 'logic', doc: undefined, ask: 'UART decode', title: /読み下し/, seen: false },
  { kind: 'logic', doc: undefined, ask: 'sample rate', title: /^時間軸/, seen: false },
];

/** 無い節。違う節を黙って返すと、書けない物を書けると読まれる。 */
export const ABSENT = [
  { kind: 'circuit', ask: 'autorouter' }, { kind: 'circuit', ask: 'gerber export' }, { kind: 'breadboard', ask: 'animation' }, { kind: 'scope', ask: 'Smith chart' },
  { kind: 'logic', ask: 'resistor' }, { kind: 'graph', ask: 'zzzz' },
];

/** 見出しの書き方。 */
const SPELLINGS = {
  そのまま: (title) => title,
  井桁つき: (title, level) => `${'#'.repeat(level)} ${title}`,
  バッククォートなし: (title) => title.replaceAll('`', ''),
  括弧の前まで: (title) => title.replace(/\s*[(（—].*$/u, ''),
  括弧の中だけ: (title) => /[(（]`([a-z]+):?`[)）]/u.exec(title)?.[1] ?? null,
  小文字と全角の空白: (title) => title.toLowerCase().replaceAll(' ', '　'),
  空白なし: (title) => title.replaceAll(' ', ''),
};

/** 答えの先頭の節の見出し。目次や「ありません」なら null。 */
const openedOf = (answer) => {
  const [head = '', first = ''] = answer.split('\n');
  return /^\[[a-z]+ \/ [^\]]+\]/.test(head) ? /^#+\s+(.+?)\s*#*\s*$/.exec(first)?.[1] ?? null : null;
};

export async function measureGuide(guide) {
  const ask = async (args) => {
    try {
      const result = await guide(Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined)));
      return textOf(result);
    } catch (error) {
      return `(エラー) ${error.message}`;
    }
  };
  const asked = [];
  for (const { kind, doc, ask: section, title, text, seen } of QUERIES) {
    const answer = await ask({ kind, doc, section });
    const opened = openedOf(answer);
    // どの節かを決められない言葉は、節を開かずに、出てくる行を見せてもよい。
    const isRight = answer.length <= MAX_CHARS && (title === undefined ? text.test(answer.split('\n').slice(1).join('\n')) : opened !== null && title.test(opened));
    asked.push({ query: `${kind}${doc === undefined ? '' : `/${doc}`} ${section}`, seen, isRight, said: opened === null ? answer.slice(0, 90).replaceAll('\n', ' ') : `${opened} (${answer.length} 字)` });
  }
  const spelled = [];
  const reached = [];
  let at = 0;
  for (const [kind, { docs }] of Object.entries(library)) {
    for (const doc of docs) {
      const sections = sectionsOf(doc.text);
      for (const { title, level, text } of sections) {
        at += 1;
        // 同じ見出しが 2 つある文書では、先の 1 つが返ればよい。
        const isFirst = sections.find((one) => one.title === title)?.text === text;
        const answer = await ask({ kind, doc: doc.id, section: title });
        if (isFirst) reached.push({ query: `${kind}/${doc.id} ${title}`, seen: true, isRight: answer.length <= MAX_CHARS && openedOf(answer) === title, said: `${answer.length} 字` });
        for (const [how, spell] of Object.entries(SPELLINGS)) {
          const section = spell(title, level);
          if (section === null || section === '' || !isFirst) continue;
          // 短くした綴りがほかの見出しにも当てはまるなら、どちらでもよい。
          const opened = openedOf(await ask({ kind, doc: doc.id, section }));
          const isRight = opened !== null && (opened === title || SPELLINGS[how](opened, 0)?.replace(/^\s+/, '') === spell(title, 0)?.replace(/^\s+/, ''));
          spelled.push({ how, query: `${kind}/${doc.id} ${section}`, seen: at % 2 === 0, isRight, said: opened ?? '開かない' });
        }
      }
    }
  }
  const docs = [];
  for (const [kind, { docs: some }] of Object.entries(library)) {
    for (const { id } of some) {
      const plain = (await ask({ kind, doc: id })).split('\n')[0];
      for (const spelling of [`${id}.md`, id.toUpperCase(), `docs/${id}`, ...(id === 'syntax' ? ['01-syntax.md', 'reference', 'grammar'] : id === 'cheatsheet' ? ['cheat sheet', '早見表'] : id === 'drawing' ? ['描き方', 'conventions'] : id === 'quickstart' ? ['quick start', 'はじめの 1 枚'] : [])]) {
        docs.push({ query: `${kind} ${spelling}`, seen: true, isRight: (await ask({ kind, doc: spelling })).split('\n')[0] === plain, said: (await ask({ kind, doc: spelling })).slice(0, 60).replaceAll('\n', ' ') });
      }
    }
  }
  const absent = [];
  for (const { kind, ask: section } of ABSENT) {
    const answer = await ask({ kind, section });
    absent.push({ query: `${kind} ${section}`, seen: true, isRight: openedOf(answer) === null && answer.includes('という見出しは'), said: openedOf(answer) ?? answer.slice(0, 60) });
  }
  return { asked, spelled, reached, docs, absent };
}

const TITLES = { asked: '言葉で読みたい節が開く', spelled: '見出しの書き方が違っても開く', reached: 'どの節も、目次の見出しで開く', docs: '文書の名前の書き方が違っても開く', absent: '無い節を無いと言う' };

export function scoreGuide(measured) {
  const marks = Object.fromEntries(Object.entries(FULL).map(([key, full]) => [key, full * shareOf(measured[key])]));
  return { marks, total: Object.values(marks).reduce((sum, one) => sum + one, 0) };
}

const onlySeen = (measured, seen) => ({ ...measured, asked: measured.asked.filter((one) => one.seen === seen), spelled: measured.spelled.filter((one) => one.seen === seen) });

export function linesOfGuide(measured, show) {
  const { marks, total } = scoreGuide(measured);
  return [
    `**${total.toFixed(1)} 点** / 100 — ${Object.entries(TITLES).map(([key, title]) => `${title} ${marks[key].toFixed(1)}/${FULL[key]}`).join('・')}`,
    `  点だけを見る組: ${scoreGuide(onlySeen(measured, false)).total.toFixed(1)} 点 (見て直す組 ${scoreGuide(onlySeen(measured, true)).total.toFixed(1)} 点)`,
    ...Object.entries(TITLES).map(([key, title]) => `  ${count(measured[key]).padStart(9)}  ${title}`),
    ...Object.entries(TITLES).flatMap(([key, title]) => missedLines(title, measured[key].filter(({ seen }) => seen), show)),
  ];
}
