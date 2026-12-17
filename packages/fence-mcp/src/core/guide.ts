import { InputError, kindOf } from './input.ts';
import { FENCE_NAME, KINDS, KIND_READING } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { sectionsOf } from './library.ts';
import type { Library, LibraryDoc, Section } from './library.ts';
import { LIMITS } from './limits.ts';
import { GIT_HASH } from './build.ts';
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

/** 種類を言わずに呼ばれたときの案内。**何から始めるか**を言う。 */
export function overview(library: Library): string {
  const kinds = KINDS.map((kind) => {
    const docs = library[kind].docs.map(({ id }) => id).join(' / ');
    return `- ${kind} — ${KIND_READING[kind]} (フェンスは \`\`\`${FENCE_NAME[kind]})。手引き: ${docs}。例 ${library[kind].examples.length} 本`;
  });
  return [
    'tommie-fence は、Markdown のフェンスに YAML を書くと電子工作の図になる道具です。',
    `サーバー (fence-mcp) の版: ${VERSION} (git ${GIT_HASH})`,
    '',
    '種類 (kind):',
    ...kinds,
    '',
    '進め方:',
    '1. fence_guide に kind を渡して、早見表 (cheatsheet) を読む。細かい所は doc: syntax。長い文書は目次が返るので、section で節を選ぶ',
    '2. fence_examples で近い例を探して、書き方を写す。型番とピンの名前は fence_parts で引く',
    '3. 人に見せる図は、配置を決める前に fence_guide の doc: drawing (描き方の流儀と点検表) を読む',
    '4. フェンスを書いたら fence_check で確かめ、読めなかった所・お知らせ・検査 (ERC) を直す',
    '5. 同じ回路を回路図・ブレッドボード図・基板図に描いたら、fence_compare でネットリストを突き合わせる (回路図が基準)',
    '6. fence_render で図にして、drawing の点検表で確かめる',
  ].join('\n');
}

/** 既定の文書。早見表があればそれ、無ければ文法リファレンス。 */
const defaultDoc = (docs: readonly LibraryDoc[]): LibraryDoc | undefined =>
  docs.find(({ id }) => id === 'cheatsheet') ?? docs.find(({ id }) => id === 'syntax') ?? docs[0];

function docOf(library: Library, kind: Kind, id: string | undefined): LibraryDoc {
  const { docs } = library[kind];
  const found = id === undefined ? defaultDoc(docs) : docs.find((doc) => doc.id === id);
  if (found === undefined) {
    throw new InputError(`${kind} に ${id === undefined ? '手引き' : `${id.slice(0, 40)} という手引き`}はありません (あるのは ${docs.map((doc) => doc.id).join(' / ')})`);
  }
  return found;
}

/** 見出しで節を探す。同じ字の見出しを先に、無ければ字を含む見出しを取る。 */
function findSection(sections: readonly Section[], wanted: string): Section | undefined {
  const key = wanted.trim().toLowerCase();
  return sections.find(({ title }) => title.toLowerCase() === key)
    ?? sections.find(({ title }) => title.toLowerCase().includes(key));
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

export function guide(library: Library, args: GuideArgs): string {
  const kind = kindOf(args.kind);
  if (kind === null) {
    if (args.doc !== undefined || args.section !== undefined) throw new InputError('doc や section を書くときは kind も書きます');
    return overview(library);
  }

  if (args.section !== undefined) {
    // 文書を言われなければ、早見表から先に全部の手引きを探す。
    const docs = args.doc === undefined
      ? [docOf(library, kind, undefined), ...library[kind].docs]
      : [docOf(library, kind, args.doc)];
    for (const doc of docs) {
      const section = findSection(sectionsOf(doc.text), args.section);
      if (section !== undefined) return `[${kind} / ${doc.id}]\n${sectionText(section)}`;
    }
    const doc = docs[0] ?? docOf(library, kind, undefined);
    return [
      `「${args.section.slice(0, 60)}」という見出しは ${kind} の手引きにありません。${doc.id} の目次:`,
      ...tocOf(sectionsOf(doc.text)),
    ].join('\n');
  }

  const doc = docOf(library, kind, args.doc);
  const others = library[kind].docs.filter(({ id }) => id !== doc.id).map(({ id }) => id);
  const drawing = others.includes('drawing') ? '。図の描き方の流儀と点検表は doc: drawing' : '';
  const more = others.length === 0 ? '' : ` ほかの手引き (doc): ${others.join(' / ')}${drawing}`;
  if (doc.text.length <= LIMITS.guideChars) return `[${kind} / ${doc.id}]${more}\n${doc.text}`;
  return [
    `[${kind} / ${doc.id}] ${doc.title} (${doc.text.length} 字)。長いので目次を返します。読みたい見出しを section に書いてください。${more}`,
    ...tocOf(sectionsOf(doc.text)),
  ].join('\n');
}
