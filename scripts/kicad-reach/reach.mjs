// KiCad の記号 1 つを**名前だけで**道具に頼み、答えを調べる (kicad-reach の中身)。
//
// **道具には記号の字を渡さない。** 渡すのは `U1: kicad 5,5 ライブラリ/記号` の 1 行だけで、記号を引くのは宿主 (公開版なら置き場、
// 手元版なら索引) の仕事。書庫の字は、答え合わせ (最初のユニットのピンの番号) にだけ使う。
import { inKicadUnit, readKicadSymbol } from '../../packages/fence-kit/src/index.ts';
import { compare } from '../kicad-sweep/report.mjs';

/** 検査の名前と、1 件が何を言うか。`refused` は kicad-sweep の known.json の `refused` と同じ名前にしてある (同じ表と比べる)。 */
export const REACH = {
  refused: '名前だけで頼んで、断られた',
  wrong: '断らずに、書庫の記号と違うピンを描いた',
  misled: '描けない記号なのに、「手元に写すと描けます」と勧めた',
  unguided: '公式ライブラリに無い名前を断ったのに、次の手を言わない',
  failed: '道具が倒れた・答えを読めない',
};

/** 端末に並べる断りの文の長さ。 */
const WIDTH = 120;

/** できない事を勧める文の目印 (circuit-fence の `kicadPart.ts`)。 */
const VENDOR = '写すと描けます';
/** 無い名前を断るときに言うはずの、次の手の目印 (fence-mcp の `host/kicad.ts`)。 */
const LOOK_AGAIN = 'fence_parts';

/** 索引の作り方を言う文の目印 (part-index の `NO_INDEX`)。 */
const INDEX_HOW = 'part-card kicad-fetch';

/**
 * 記号を引く宿主。
 *
 * - `checks`: 合否を付ける検査。`refused` は表 (known.json) と同じ数だけ、ほかは 0 件であること
 * - `shown`: 数を並べる検査
 * - `guide`: 断るときに言うはずの文の目印 (言わなければ `unguided`)
 * - `sample`: 名指しも `--sample` も無いときに選ぶ数 (0 は全数)。`jobs` は並べて回す数の上限
 */
export const HOSTS = {
  public: { title: '公開版の置き場と口', checks: REACH, shown: REACH, guide: null, sample: 0, jobs: 8 },
  // 圧縮ファイルの索引は、記号を取り出すたびに全体をメモリに開く (1 個に 0.5 秒・1 GB ほど)。全数は 3 時間ほどになる見込み (回していない)。
  local: { title: '索引のある手元版の口', checks: REACH, shown: REACH, guide: null, sample: 200, jobs: 1 },
  // 索引が無ければ、内蔵に無い記号は断るのが正しい。断り方だけを見る。
  bare: {
    title: '索引の無い手元版の口',
    checks: { unguided: '断ったのに、索引の作り方を言わない', wrong: REACH.wrong, failed: REACH.failed },
    shown: { refused: REACH.refused, unguided: '断ったのに、索引の作り方を言わない', wrong: REACH.wrong, failed: REACH.failed },
    guide: INDEX_HOW, sample: 0, jobs: 8,
  },
};

export const sourceOf = (id, ref) => `parts:\n  ${id}: kicad 5,5 ${ref}\n`;

/** エラーの 1 行め (下に続く、書かれた行と印は落とす)。 */
const firstLine = (text) => text.split('\n')[0].replace(/^circuit: \d+ 行目: /, '');

/** `fence_check` の答えを、描けた (ピンの番号つき)・ユニットを選べと言われた・断られた、に分ける。 */
export function answerOf(out) {
  const [figure] = out?.figures ?? [];
  if (figure === undefined || !Array.isArray(figure.errors) || !Array.isArray(figure.pins)) return { kind: 'failed', said: '答えに図がありません' };
  if (figure.ok && figure.errors.length === 0) {
    // 番号がそのまま呼び名のピンは、道具が番号を空にして名前に書く。
    return { kind: 'drawn', numbers: figure.pins.flatMap(({ pins }) => pins.map(({ name, number }) => String(number ?? name))) };
  }
  const said = firstLine(figure.errors[0] ?? '理由がありません');
  return { kind: /ユニットに分かれた記号/.test(said) ? 'units' : 'refused', said };
}

/** 書庫の記号の、最初のユニットのピンの番号 (隠したピンも。道具は隠したピンも番地を言う)。読み手が断る記号は null。 */
export function numbersOf(name, symbols) {
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) return null;
  return inKicadUnit(read.value.pins, 1).map((pin) => pin.number);
}

const sorted = (list) => [...new Set(list)].sort();
const same = (a, b) => a.length === b.length && a.every((one, at) => one === b[at]);

function notebook() {
  const findings = [];
  return { findings, add: (check, detail) => findings.push({ check, count: 1, detail, at: null }) };
}

/** 名前だけで頼んだ答え。ユニットを選べと言われたら、1 つ目で頼み直す。 */
async function askFor(ref, check) {
  const ask = async (id) => {
    try {
      const { structuredContent: out } = await check({ kind: 'circuit', source: sourceOf(id, ref) });
      return { ...answerOf(out), notes: out?.notes ?? [] };
    } catch (error) {
      return { kind: 'failed', said: `例外: ${error instanceof Error ? error.message : String(error)}`, notes: [] };
    }
  };
  const answer = await ask('U1');
  return answer.kind === 'units' ? { answer: await ask('U1A'), asked: 2 } : { answer, asked: 1 };
}

/** 今の書庫に無い名前 (古い名前など) を頼む。断って、次の手 (探し直す) を言えばよい。 */
export async function reachAbsent(ref, check) {
  const { findings, add } = notebook();
  const { answer, asked } = await askFor(ref, check);
  if (answer.kind === 'failed') add('failed', answer.said);
  else if (answer.kind === 'drawn') add('wrong', '公式ライブラリに無い名前が図になった');
  else if (!answer.notes.some((text) => text.includes(LOOK_AGAIN))) add('unguided', answer.said);
  return { ref, asked, drawn: answer.kind === 'drawn' ? 1 : 0, findings };
}

/**
 * 記号 1 つを名前だけで頼む。`check` は `fence_check` を呼ぶ口、`symbols` は答え合わせに使う同じライブラリの字。
 * ユニットに分かれた記号は、道具がそう言ったら 1 つ目 (`U1A`) で頼み直す (AI と同じ手順)。
 */
export async function reach(ref, symbols, check, { guide = null } = {}) {
  const [, name] = ref.split('/');
  const { findings, add } = notebook();
  const { answer, asked } = await askFor(ref, check);
  if (answer.kind === 'failed') add('failed', answer.said);
  else if (answer.kind !== 'drawn') {
    add('refused', answer.said);
    if (guide === null && answer.said.includes(VENDOR) && numbersOf(name, symbols) === null) add('misled', answer.said);
    if (guide !== null && ![answer.said, ...answer.notes].some((text) => text.includes(guide))) add('unguided', answer.said);
  } else {
    const wanted = numbersOf(name, symbols);
    if (wanted === null) add('wrong', '書庫の記号は読み手が断るのに、図になった');
    else if (!same(sorted(wanted), sorted(answer.numbers))) add('wrong', `ピンの番号が違う (書庫 ${sorted(wanted).join(' ')} / 図 ${sorted(answer.numbers).join(' ')})`);
  }
  return { ref, asked, drawn: answer.kind === 'drawn' ? 1 : 0, findings };
}

/**
 * 合否。`known` は kicad-sweep の known.json (使うのは `refused` だけ)。
 *
 * - 断った記号が表より多い: 宿主が引けない記号がある (**これを見つけるための試験**)
 * - 断った記号が表より少ない: 読み手が断るはずの記号が図になった (kicad:sweep の表と合わない)
 * - `refused` のほかは 1 件でも不合格
 */
export function verdictOf(results, known, { host, isPartial = false, shown = 30 }) {
  const table = 'refused' in host.checks ? { refused: known.refused ?? {} } : {};
  const { worse, stale } = compare(results, table, { isPartial, checks: host.checks });
  if (worse.length + stale.length === 0) {
    const what = 'refused' in host.checks ? '断ったのは、kicad:sweep がわざと断る記号 (known.json の refused) だけです' : '断った記号は、どれも索引の作り方を言いました';
    return { ok: true, lines: [`**合格**: ${what}${isPartial ? ' (回した記号の中で)' : ''}`] };
  }
  const rest = (list) => (list.length > shown ? [`  ほか ${list.length - shown} 件`] : []);
  return {
    ok: false,
    lines: [
      ...worse.slice(0, shown).map(({ ref, check, detail }) => `  ${check} ${ref}: ${detail.length > WIDTH ? `${detail.slice(0, WIDTH)}…` : detail}`),
      ...rest(worse),
      ...stale.slice(0, shown).map(({ ref }) => `  断るはずの記号が図になった: ${ref}`),
      ...rest(stale),
      `\n**不合格**: ${host.title}で、不合格 ${worse.length} 件・表 (known.json の refused) にあるのに図になった記号 ${stale.length} 個。`
      + '記号を引く所 (宿主) か読み手を直します。表は npm run kicad:sweep の物で、ここでは書き直しません',
    ],
  };
}
