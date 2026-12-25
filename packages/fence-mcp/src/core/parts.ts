import { compileCircuit } from 'circuit-fence/src/core';
import type { NoteLang } from 'circuit-fence/src/core/partNotes.ts';
import { boardPartNames, bundledBoardNames, discreteDocTable, lookupBoardPart, moduleDocTable, pinoutDocTable, withCards } from 'fence-kit';
import type { CardDocs, CardTable, DiscreteRow, ModuleRow, PinoutRow } from 'fence-kit';
import { LIMITS } from './limits.ts';
import { kindLines, kindRowsOf } from './partKinds.ts';
import type { KindRow } from './partKinds.ts';
import { searchParts } from './partSearch.ts';
import { holeRowsOf, holesLine, perfHoleRowsOf } from './pins.ts';
import { soughtOf } from './words.ts';

/**
 * `fence_parts` の中身。**型番を書くとピンの名前が付く部品**の表 (fence-kit の同梱の表と、渡された部品カード)
 * を、型番か言葉で引く。SDK を知らない純関数。
 *
 * 返すのは**表に書いてあること**だけ — 型番と別名、姿 (フェンスに書く種類)、ピンの名前の並び、働き、
 * 注、確かめた資料。並びが正しいかはここでは分からない (表の出典を添えるので、データシートと見比べる)。
 */

export type PartTable = 'chip' | 'discrete' | 'module' | 'board';

export type PartRow = {
  readonly table: PartTable;
  /** 書ける型番。先頭が代表の綴り。 */
  readonly models: readonly string[];
  /** フェンスに書く種類 (`dip14` `transistor` `pico`)。モジュールは決まった種類が無いので null。 */
  readonly kind: string | null;
  /** 回路図 (circuit) にそのまま写せる 1 行 (`U1: ic 5,4 NE555`)。決められなければ null。 */
  readonly circuit?: string | null;
  /** ブレッドボード (bread) に写せる 1 行と、そのときのピンの穴。溝をまたぐ IC だけ。 */
  readonly breadboard?: string | null;
  /** ユニバーサル基板 (perf) に写せる 1 行と、そのときのピンの穴。 */
  readonly perfboard?: string | null;
  /** パッケージ・製品の名前 (データシートの呼び方)。無ければ null。 */
  readonly package: string | null;
  readonly pins: readonly string[];
  /** ピンの並びの数え方。 */
  readonly order: string;
  readonly role: string;
  readonly note: string | null;
  readonly source: string | null;
  /** 手元の部品カードから来た行か。 */
  readonly local: boolean;
};

const TABLE_READING: Readonly<Record<PartTable, string>> = {
  chip: 'IC', discrete: 'トランジスタ・レギュレータ', module: 'モジュール・機器', board: 'マイコンボード',
};

/**
 * 表の全部の行を、同じ形に揃える。同梱の表の後に、渡された部品カードの行を足す
 * (同梱と重なる型番は `buildCardTable` が落としてあるので、二重にはならない)。
 * ボードは**描いている間の表**を読むので、`withCards` の中で呼ぶ。
 */
function allRows(cards: CardTable | undefined): PartRow[] {
  const local = (card: 'bundled' | 'local' | undefined): boolean => card === 'local';
  const bundled = new Set(bundledBoardNames());
  return [
    ...[...pinoutDocTable(), ...(cards?.pinouts ?? [])].map((row: PinoutRow & CardDocs): PartRow => ({
      table: 'chip',
      models: row.models,
      kind: row.package ?? `dip${row.names.length}`,
      package: null,
      pins: row.names,
      order: '1 番から',
      role: row.role,
      note: row.note ?? null,
      source: row.source ?? null,
      local: local(row.card),
    })),
    ...[...discreteDocTable(), ...(cards?.discretes ?? [])].map((row: DiscreteRow & CardDocs): PartRow => ({
      table: 'discrete',
      models: row.models,
      kind: row.type,
      package: row.pkg,
      pins: row.names,
      order: '印字面を手前、ピンを下にして左から',
      role: row.role,
      note: row.note ?? null,
      source: row.source ?? null,
      local: local(row.card),
    })),
    ...[...moduleDocTable(), ...(cards?.modules ?? [])].map((row: ModuleRow & CardDocs): PartRow => ({
      table: 'module',
      models: row.models,
      kind: null,
      package: row.product ?? null,
      pins: row.names,
      order: row.view === undefined ? 'ヘッダ・端子の並び' : `ヘッダ・端子の並び。${row.view}`,
      role: row.role,
      note: row.note ?? null,
      source: row.source ?? null,
      local: local(row.card),
    })),
    ...boardPartNames().flatMap((name): PartRow[] => {
      const board = lookupBoardPart(name);
      return board === null ? [] : [{
        table: 'board',
        models: [name],
        kind: name,
        package: board.name,
        pins: board.pins,
        order: '1 番から。DIP と同じ回り方',
        role: `マイコンボード (${board.chip})`,
        note: board.debug === undefined ? null : `ボードの面のパッド: ${board.debug.pads.join(' ')} (穴には挿さらない。線の端としてだけ指す)`,
        source: null,
        local: !bundled.has(name),
      }];
    }),
  ];
}

/** 言葉で探すときに見る字。種類の読みは、トランジスタとレギュレータを分ける (`transistor` で 7805 を返さない)。 */
const textOf = (row: PartRow): string =>
  [...row.models, row.kind ?? '', row.package ?? '', row.role, row.table !== 'discrete' ? TABLE_READING[row.table] : row.kind === 'regulator' ? 'レギュレータ' : 'トランジスタ'].join('\n');

/** 働きの言葉から決まる、回路図の記号の種類。 */
const SYMBOLS: readonly (readonly [RegExp, string])[] = [
  [/^NPN/, 'npn'], [/^PNP/, 'pnp'], [/^N チャネル.*MOSFET/, 'nmos'], [/^P チャネル.*MOSFET/, 'pmos'], [/^N チャネル JFET/, 'njfet'], [/^P チャネル JFET/, 'pjfet'],
];

const reads = (line: string): boolean => {
  const { errors, notices } = compileCircuit(`parts:\n  ${line}`);
  return errors.length + notices.length === 0;
};

/**
 * 回路図に写せる 1 行。IC は、働きで並ぶ `ic` で書けるならそれ (`dip8` はピンが番号の順なので、線が回り込む)。
 * **お知らせも出ずに読めると確かめた行だけを言う。**
 */
function circuitLine({ table, models, kind, role }: PartRow): string | null {
  const model = models[0] ?? '';
  const types = table === 'chip' ? ['ic', kind] : table === 'discrete' ? [kind === 'regulator' ? kind : SYMBOLS.find(([words]) => words.test(role))?.[1]] : [];
  const lines = types.flatMap((type) => (type === null || type === undefined ? [] : [`${table === 'chip' || type === 'regulator' ? 'U1' : 'Q1'}: ${type} 5,4 ${model}`]));
  return lines.find(reads) ?? null;
}

/** ブレッドボードに写せる 1 行。番号の回り方を数え違えないように、ピンの来る穴も言う。 */
function breadboardLine({ table, models, kind }: PartRow, cards: CardTable | undefined): string | null {
  if (table !== 'chip' || kind === null) return null;
  const line = `U1: ${kind} @ e12 ${models[0] ?? ''}`;
  const [row] = holeRowsOf(`parts:\n  ${line}`, cards);
  return row === undefined ? null : `${line} (${holesLine(row)})`;
}

/** ユニバーサル基板に写せる 1 行 (5x7cm の基板の中ほど)。 */
function perfboardLine({ table, models, kind }: PartRow, cards: CardTable | undefined): string | null {
  if (table !== 'chip' || kind === null) return null;
  const line = `U1: ${kind} j9 ${models[0] ?? ''}`;
  const [row] = perfHoleRowsOf(`board: 9x15cm\nparts:\n  ${line}`, cards);
  return row === undefined ? null : `${line} (${holesLine(row)})`;
}

function rowLines(row: PartRow): string[] {
  const [first = '', ...aliases] = row.models;
  const kind = [row.kind, row.package].filter((part) => part !== null).join(' / ');
  return [
    `${first}${aliases.length === 0 ? '' : ` (別名 ${aliases.join(' ')})`} — ${row.role} [${TABLE_READING[row.table]}${row.local ? '、手元の部品カード' : ''}]`,
    ...(kind === '' ? [] : [`  種類: ${kind}`]),
    ...(typeof row.circuit === 'string' ? [`  回路図 (circuit) には、この 1 行で置く: ${row.circuit}`] : []),
    ...(typeof row.breadboard === 'string' ? [`  ブレッドボード (bread) には、この 1 行で置く: ${row.breadboard}`] : []),
    ...(typeof row.perfboard === 'string' ? [`  ユニバーサル基板 (perf) には、この 1 行で置く: ${row.perfboard}`] : []),
    `  ピン (${row.order}): ${row.pins.join(' ')}`,
    ...(row.note === null ? [] : [`  注: ${row.note}`]),
    ...(row.source === null ? [] : [`  確かめた資料: ${row.source}`]),
  ];
}

export type PartsReport = {
  /** 当たった部品の数。 */
  readonly total: number;
  /** 全部の欄を返した部品。 */
  readonly parts: readonly PartRow[];
  /** 型番の表に載らない、種類の名前で書く部品 (LED・抵抗など) の写せる行。 */
  readonly kinds: readonly KindRow[];
  /** 名前だけ返した部品 (代表の綴り)。 */
  readonly more: readonly string[];
  /**
   * 結果の読み方と、次にすること (当たらなかったときの手がかり・一覧の読み方・名前だけ返した部品)。
   * 道具 (`tools.ts`) は、渡された部品カードの誤りとお知らせをこの前に足す。
   */
  readonly notes: readonly string[];
};

const HOW = '書き方 (どの種類をどう置くか) は fence_guide の早見表にあります。並びは表の資料によるもので、実物はデータシートで確かめます。';

/** 探す言葉が無いときに返す、表の中身の一覧 (代表の綴りだけ)。 */
function overview(rows: readonly PartRow[]): { readonly text: string; readonly report: PartsReport } {
  const tables = (Object.keys(TABLE_READING) as PartTable[]).map((table) => {
    const names = rows.filter((row) => row.table === table).map((row) => row.models[0] ?? '');
    return `${TABLE_READING[table]} (${names.length}): ${names.join(' ')}`;
  });
  return {
    text: [
      `型番を書くとピンの名前が付く部品は ${rows.length} 個あります。query に型番か言葉 (NE555、オペアンプ、NPN など) を書くと、ピンの並びを返します。`,
      '',
      ...tables,
      '',
      HOW,
    ].join('\n'),
    report: {
      total: rows.length,
      parts: [],
      kinds: [],
      more: rows.map((row) => row.models[0] ?? ''),
      notes: ['query を省いたので、表の一覧 (代表の型番) を more に返しています。query に型番か言葉を書くと、ピンの並びを parts に返します。'],
    },
  };
}

/** 当たらなかったとき。種類の名前で書く部品なら、その写せる行を返す。 */
function without(shown: string, kinds: readonly KindRow[], isListed: boolean): { readonly text: string; readonly report: PartsReport } {
  const notes = kinds.length === 0
    ? [
      `「${shown}」に当たる部品は表にありません。`,
      '表に無い型番を書いた部品は、ピンを番号で呼びます (U1.2)。名前を付けるなら部品カード (*.part.yaml) を足します。query を省くと表の一覧を返します。',
    ]
    : isListed
      ? [`「${shown}」に当たる型番は表にありません。種類の名前だけで書く行を返します。query に種類の名前だけ (${kinds.map(({ type }) => type).join('、')}) を書くと、表にある型番を返します。`]
      : [`「${shown}」は型番の表には載らない部品で、種類の名前で書きます。次の行をそのまま写せます。`];
  return {
    text: kinds.length === 0 ? notes.join('\n') : [...notes, '', ...kindLines(kinds), HOW].join('\n'),
    report: { total: 0, parts: [], kinds, more: [], notes },
  };
}

/** 引いた型番と、書かれた型番が違うときに言うこと。 */
const nearNote = ({ asked, model }: { readonly asked: string; readonly model: string }): string =>
  `「${asked}」という綴りは表に無いので、近い ${model} として引きました。74 シリーズは族 (LS・HCT など) が違っても DIP の並びは同じですが、末尾の字で胴とピンの並びが変わる品もあるので (LM317 と LM317L など)、データシートで確かめます。`;

export function parts(args: { readonly query?: string | undefined }, cards?: CardTable, lang: NoteLang = 'ja'): { readonly text: string; readonly report: PartsReport } {
  return withCards(cards, () => {
    const rows = allRows(cards);
    const shown = (args.query ?? '').replace(/\s+/g, ' ').trim();
    if (shown === '') return overview(rows);

    const { rows: found, near, dropped, exact } = searchParts(rows, shown, textOf);
    // 型番がそのまま当たったら、種類の行は要らない (その部品の写せる行がある)。
    const kinds = exact || near !== null ? [] : kindRowsOf(soughtOf(shown), lang);
    if (found.length === 0) return without(shown, kinds, rows.some((row) => kinds.some(({ type }) => type === row.kind)));
    const full = found.slice(0, LIMITS.parts).map((row) => ({ ...row, circuit: circuitLine(row), breadboard: breadboardLine(row, cards), perfboard: perfboardLine(row, cards) }));
    const rest = found.slice(LIMITS.parts).map((row) => row.models[0] ?? '');
    const more = rest.slice(0, LIMITS.partNames);
    const nears = [
      ...(near === null ? [] : [nearNote(near)]),
      ...(dropped.length === 0 ? [] : [`「${dropped.join('」「')}」は表に無い言葉なので、外して探しました。`]),
      // 途中まで合う型番 (2SC181 → 2SC1815) を、書かれた型番の答えと取り違えさせない。
      ...(exact || near !== null || !/^\S*\d{3}\S*$/.test(shown) ? [] : [`「${shown}」という型番そのものは表に無く、その字を含む部品を返しています。`]),
    ];
    return {
      text: [
        `「${shown}」に当たる部品は ${found.length} 個です。`,
        ...nears,
        '',
        ...kindLines(kinds),
        ...full.flatMap((row) => [...rowLines(row), '']),
        ...(rest.length === 0 ? [] : [
          `ほかに ${rest.length} 個: ${more.join(' ')}${rest.length > more.length ? ' …' : ''} (型番で引くと全部の欄を返します)`,
          '',
        ]),
        HOW,
      ].join('\n'),
      report: {
        total: found.length,
        parts: full,
        kinds,
        more,
        notes: [...nears, ...(rest.length === 0 ? [] : [
          `全部の欄を返したのは先頭の ${full.length} 個です。ほかの ${rest.length} 個は名前だけを more に返しています`
          + `${rest.length > more.length ? ` (more も先頭の ${more.length} 個まで)` : ''}。型番で引くと全部の欄を返します。`,
        ])],
      },
    };
  });
}
