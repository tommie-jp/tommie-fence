import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kind } from '../core/kinds.ts';
import { sectionsOf, titleOf } from '../core/library.ts';
import type { LibraryDoc } from '../core/library.ts';

/**
 * 図の描き方の流儀と点検表 (手引き `drawing`)。**原本は別のリポジトリ electronics-drawing-skills** で、
 * ここに写しを置かない — 版 (コミット) を決めた開発用の依存として入れ、束ねるときに本文を取り込む。
 * 新しい版にするときは、package.json のコミットを替えて `npm install` を回す。
 */
const SOURCE = 'electronics-drawing-skills';

/** どの図に、どのスキルを当てるか。 */
const SKILL_OF: Readonly<Record<Kind, string>> = {
  circuit: 'readable-schematic',
  breadboard: 'breadboard-wiring',
  perfboard: 'perfboard-wiring',
  copper: 'copper-board',
  vna: 'instrument-screen',
  scope: 'instrument-screen',
  spectrum: 'instrument-screen',
  graph: 'readable-graph',
  logic: 'instrument-screen',
};

const FRONT_MATTER = /^---\n[\s\S]*?\n---\n+/;

/** 原本の中の、circuit フェンスの補足の見出し。 */
const CIRCUIT_NOTES = 'circuit フェンス';

function read(path: string): string {
  if (!existsSync(path)) throw new Error(`描き方の流儀がありません: ${path}。リポジトリの直下で npm ci を回します`);
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

const bodyOf = (path: string): string => read(path).replace(FRONT_MATTER, '');

/**
 * 原本の circuit フェンスの補足を、このリポジトリの目安 (`.claude/skills/readable-schematic`) に差し替える。
 * 番地や記号の大きさはこのリポジトリと一緒に変わるので、目安も同じ版の物を渡す (原本の補足は後から追いつく)。
 */
export function withFenceNotes(original: string, local: string): string {
  const old = sectionsOf(original).find(({ title }) => title.startsWith(CIRCUIT_NOTES));
  const notes = sectionsOf(local).find(({ title }) => title.includes(`${CIRCUIT_NOTES}での目安`));
  if (old === undefined || notes === undefined) {
    throw new Error(`readable-schematic に「${CIRCUIT_NOTES}」の節が見つかりません。差し替え方 (drawing.ts) を直します`);
  }
  // 原本では 1 段深い所に入るので、見出しを 1 段下げる。
  const nested = notes.text.replace(/^#/gm, '##').replace(/^### .*$/m, `### ${CIRCUIT_NOTES}`);
  // 差し替える字の中の `$` (TeX の `$I_C$`) を、置き換えの記号として読ませない。
  return original.replace(old.text, () => nested);
}

const preface = (skill: string, version: string): string => [
  `> この手引きは ${SOURCE} の ${skill} ${version} です。決めているのは図の見せ方で、フェンスの文法ではありません。`,
  '> 書き方が早見表 (cheatsheet) や文法 (syntax) と違うときは、そちらが正です。',
  '> 本文が tommie-fence の `.claude/skills/` や `packages/` の文書を指す所は、fence_guide の cheatsheet と syntax で読みます。',
  '> 図を画像にして見る所は、fence_render を使います。',
].join('\n');

/** npm は依存を直下に巻き上げることも、このパッケージの中に置くこともある (入れた順で変わる)。 */
function sourceHome(root: string): string {
  const nested = join(root, 'packages', 'fence-mcp', 'node_modules', SOURCE);
  return existsSync(nested) ? nested : join(root, 'node_modules', SOURCE);
}

/** `root` はリポジトリの根。 */
export function drawingDocOf(root: string, kind: Kind): LibraryDoc {
  const skill = SKILL_OF[kind];
  const home = join(sourceHome(root), 'plugins', skill);
  const original = bodyOf(join(home, 'skills', skill, 'SKILL.md'));
  const { version } = JSON.parse(read(join(home, '.claude-plugin', 'plugin.json'))) as { version: string };
  const body = kind === 'circuit'
    ? withFenceNotes(original, bodyOf(join(root, '.claude', 'skills', skill, 'SKILL.md')))
    : original;
  const [heading = '', ...rest] = body.split('\n');
  return { id: 'drawing', title: titleOf(body), text: [heading, '', preface(skill, version), ...rest].join('\n'), source: `${skill} ${version}` };
}
