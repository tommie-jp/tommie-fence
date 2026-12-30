import type { EngineId } from 'fence-sim';
import { InputError, kindOf } from './input.ts';
import { FENCE_NAME, KINDS, KIND_READING } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { sectionsOf } from './library.ts';
import type { Library, LibraryDoc, Section } from './library.ts';
import { LIMITS } from './limits.ts';
import { findDoc, findSection, mentionsOf } from './sectionSearch.ts';
import type { FoundSection } from './sectionSearch.ts';
import { buildLabel } from './build.ts';
import { VERSION } from './version.ts';

/**
 * `fence_guide` の中身。書き方の手引きを**節ごとに**返す。
 *
 * 文法リファレンスは 1 本 10 万字を越える。丸ごと返すと会話の枠を使い切るので、
 * 長い文書はまず目次を返し、見出しを指定されたらその節だけを返す。
 */
export type GuideArgs = {
  readonly kind?: string | undefined;
  readonly doc?: string | undefined;
  readonly section?: string | undefined;
};

/** 目次に出す見出しの深さ。 */
const TOC_DEPTH = 3;

const tocLine = ({ level, title, text }: Section): string => `${'  '.repeat(level - 1)}- ${title} (${text.length} 字)`;

const tocOf = (sections: readonly Section[]): string[] => sections.filter(({ level }) => level <= TOC_DEPTH).map(tocLine);

const ENGINE_READING: Readonly<Record<EngineId['name'], string>> = { process: '機械に入れた ngspice', wasm: '束に入れた WebAssembly 版' };

/** 回路図を回せるサーバーの、計算の口。版を答えられなければ `engine` が null。 */
export type Simulates = { readonly engine: EngineId | null };

/** 種類を言わずに呼ばれたときの案内。**何から始めるか**を言う。回せないサーバー (`simulates` が null) では、計算の道具を勧めない。 */
export function overview(library: Library, simulates: Simulates | null = null): string {
  const engine = simulates?.engine ?? null;
  const kinds = KINDS.map((kind) => {
    const docs = library[kind].docs.map(({ id }) => id).join(' / ');
    return `- ${kind} — ${KIND_READING[kind]} (フェンスは \`\`\`${FENCE_NAME[kind]})。手引き: ${docs}。例 ${library[kind].examples.length} 本`;
  });
  return [
    'tommie-fence は、Markdown のフェンスに YAML を書くと電子工作の図になる道具です。',
    `サーバー (fence-mcp) の版: ${VERSION} (${buildLabel()})`,
    ...(engine === null ? [] : [`計算 (fence_simulate) に使う ngspice の版: ${engine.version} (${ENGINE_READING[engine.name]})`]),
    '',
    '種類 (kind):',
    ...kinds,
    '',
    '進め方:',
    '1. fence_guide に kind を渡して、はじめの 1 枚 (circuit と breadboard と perfboard は quickstart。ふつうの図はこれだけで書ける) か早見表 (cheatsheet) を読む。細かい所は doc: syntax。長い文書は目次が返るので、section で節を選ぶ',
    '2. fence_examples で近い例を探して、書き方を写す。型番とピンの名前は fence_parts で引く (回路図に写せる 1 行も返る)',
    '3. 込み入った図は、配置を決める前に fence_guide に kind と doc: drawing を渡して、描き方の流儀と点検表を読む',
    '4. フェンスを書いたら fence_check で確かめ、読めなかった所・お知らせ・検査 (ERC) を直す',
    '5. 同じ回路を回路図・ブレッドボード図・基板図に描いたら、fence_compare でネットリストを突き合わせる (回路図が基準)',
    '6. fence_render で図にして、drawing の点検表で確かめる',
    ...(simulates === null ? [] : ['7. 回路図の利得・動作点・波形が要るときは fence_simulate で回す (何を回すかは circuit の早見表の「spice:」の節)']),
  ].join('\n');
}

/** 既定の文書。はじめの 1 枚・早見表・文法リファレンスの順に、あるもの。 */
const defaultDoc = (docs: readonly LibraryDoc[]): LibraryDoc | undefined =>
  docs.find(({ id }) => id === 'quickstart') ?? docs.find(({ id }) => id === 'cheatsheet') ?? docs.find(({ id }) => id === 'syntax') ?? docs[0];

function docOf(library: Library, kind: Kind, id: string | undefined): LibraryDoc {
  const { docs } = library[kind];
  const found = id === undefined ? defaultDoc(docs) : findDoc(docs, id);
  if (found === undefined) {
    throw new InputError(`${kind} に ${id === undefined ? '手引き' : `${id.slice(0, 40)} という手引き`}はありません (あるのは ${docs.map((doc) => doc.id).join(' / ')})`);
  }
  return found;
}

/** 種類を言わずに doc や section を書かれたときに言うこと。**どの種類に、その手引きがあるか**を添える。 */
function needsKind(library: Library, doc: string | undefined): string {
  const said = 'doc や section を書くときは kind も書きます';
  if (doc === undefined) return `${said} (kind を省いて呼ぶと、種類の一覧を返します)`;
  const shown = doc.slice(0, 40);
  const kinds = KINDS.filter((kind) => library[kind].docs.some(({ id }) => id === doc));
  return kinds.length === 0
    ? `${said}。${shown} という手引きは、どの種類にもありません (kind を省いて呼ぶと、種類ごとの手引きの一覧を返します)`
    : `${said} (kind: ${kinds[0]}, doc: ${shown} のように)。${shown} があるのは ${kinds.join(' / ')}`;
}

/** 節を返す。長すぎる節は、前置きと下の見出しの目次にする。 */
function sectionText(section: Section): string {
  if (section.text.length <= LIMITS.guideChars) return section.text;
  const inner = sectionsOf(section.text).slice(1);
  const first = inner[0];
  if (first === undefined) {
    return `${section.text.slice(0, LIMITS.guideChars)}\n\n(長いので ${LIMITS.guideChars} 字で切りました。この節は ${section.text.length} 字あります)`;
  }
  const intro = section.text.slice(0, section.text.indexOf(first.text.split('\n', 1)[0] ?? '')).trimEnd();
  return [
    intro.slice(0, LIMITS.guideChars),
    '',
    `(この節は ${section.text.length} 字あるので、下の見出しを section に書いて読みます)`,
    ...inner.map((child) => tocLine({ ...child, level: child.level - section.level + 1 })),
  ].join('\n');
}

/** 言葉で節を開く。見出しに無ければ、本文に出てくる行と、その節の名前を返す。 */
function guideSection(library: Library, kind: Kind, wantedDoc: string | undefined, wanted: string): string {
  const { docs } = library[kind];
  const section = ({ doc, section: found }: FoundSection): string => `[${kind} / ${doc.id}]\n${sectionText(found)}`;
  const none = `「${wanted.slice(0, 60)}」という見出しは ${kind} の手引きにありません。`;
  const mentioned = (some: readonly LibraryDoc[]): string | null => {
    const mentions = mentionsOf(some, wanted);
    return mentions.length === 0 ? null : [
      `${none}本文で出てくる所 (続きは、節の名前を section に書いて読みます):`,
      ...mentions.flatMap(({ doc, section: { title }, lines }) => ['', `[${kind} / ${doc.id}] ${title}`, ...lines]),
    ].join('\n');
  };
  // 文書を言われなければ、早見表から先に全部の手引きを探す。言われた文書に無ければ、ほかの手引きも見る。
  const asked = wantedDoc === undefined ? docs.filter(({ id }) => id === 'cheatsheet') : [docOf(library, kind, wantedDoc)];
  const others = docs.filter((doc) => !asked.includes(doc));
  const all = [...asked, ...others];
  const found = findSection(wantedDoc === undefined ? all : asked, wanted) ?? findSection(others, wanted, true);
  if (found !== null) return section(found);
  const here = mentioned(asked);
  if (here !== null) return here;
  const loose = findSection(others, wanted);
  if (loose !== null) return section(loose);
  const there = mentioned(others);
  if (there !== null) return there;
  const doc = all[0] ?? docOf(library, kind, undefined);
  return [`${none}${doc.id} の目次:`, ...tocOf(sectionsOf(doc.text))].join('\n');
}

/** はじめの 1 枚を丸ごと返し、ここに無い物の引き方だけを添える。**目次は返さない** — 返すと、節を順に全部開く AI がいる。 */
const quickstart = (kind: Kind, doc: LibraryDoc, docs: readonly LibraryDoc[]): string => {
  const names = docs.filter(({ id }) => id !== doc.id).map(({ id }) => id).join(' / ');
  return `[${kind} / ${doc.id}]\n${doc.text.trimEnd()}\n\n(ここに無い書き方が要るときだけ、doc に ${names} を書いて引きます。描き方の流儀の要点は上の「置き方」に入れてあります。込み入った図のときだけ、図の描き方の流儀と点検表は doc: drawing)`;
};

export function guide(library: Library, args: GuideArgs, simulates: Simulates | null = null): string {
  const kind = kindOf(args.kind);
  if (kind === null) {
    if (args.doc !== undefined || args.section !== undefined) throw new InputError(needsKind(library, args.doc));
    return overview(library, simulates);
  }

  if (args.section !== undefined) return guideSection(library, kind, args.doc, args.section);

  const doc = docOf(library, kind, args.doc);
  const first = library[kind].docs.find(({ id }) => id === 'quickstart');
  // 流儀だけを読んで書き始め、穴の導通もレールの使い方も知らないまま組む AI がいる。先に「はじめの 1 枚」を見せ、
  // 流儀は節ごとに引かせる (両方を丸ごと返すと 1 万 5 千字を越える)。
  if ((kind === 'breadboard' || kind === 'perfboard') && doc.id === 'drawing' && first !== undefined) {
    return [
      quickstart(kind, first, library[kind].docs),
      '',
      `[${kind} / ${doc.id}] ${doc.title}。図を書くには上の 1 枚で足ります。流儀の細かい所が要るときだけ、doc: drawing と一緒に見出しを section に書いて引きます:`,
      ...tocOf(sectionsOf(doc.text)),
    ].join('\n');
  }
  if (args.doc === undefined && doc.id === 'quickstart') return quickstart(kind, doc, library[kind].docs);
  const others = library[kind].docs.filter(({ id }) => id !== doc.id).map(({ id }) => id);
  const drawing = others.includes('drawing') ? '。図の描き方の流儀と点検表は doc: drawing' : '';
  const more = others.length === 0 ? '' : ` ほかの手引き (doc): ${others.join(' / ')}${drawing}`;
  if (doc.text.length <= LIMITS.guideChars) return `[${kind} / ${doc.id}]${more}\n${doc.text}`;
  return [
    `[${kind} / ${doc.id}] ${doc.title} (${doc.text.trim().length} 字)。長いので目次を返します。読みたい見出しを section に書いてください。${more}`,
    ...tocOf(sectionsOf(doc.text)),
  ].join('\n');
}
