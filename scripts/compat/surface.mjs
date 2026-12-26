// フェンスの外から見える約束: 書ける言葉 (部品の名前・キー・テーマなど)、拡張の設定、MCP の道具の名前と引数。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { boardPartNames, discreteModels, moduleModels, pinoutModels } from '../../packages/fence-kit/src/index.ts';
import { aliasNames, resolveAlias } from '../../packages/breadboard-fence/src/core/parts/aliases.ts';
import { NOTE_ALIGNS as BREAD_ALIGNS, NOTE_COLORS, NOTE_KINDS, NOTE_LEADINGS as BREAD_LEADINGS, NOTE_SIZES } from '../../packages/breadboard-fence/src/core/notes.ts';
import { TOP_LEVEL_KEYS as BREAD_KEYS } from '../../packages/breadboard-fence/src/core/parser/parseFence.ts';
import { STYLE_KEYS as BREAD_STYLE } from '../../packages/breadboard-fence/src/core/parser/style.ts';
import { typesWithVariants, variantsOf } from '../../packages/breadboard-fence/src/core/parts/variants.ts';
import { knownPartTypes } from '../../packages/breadboard-fence/src/core/placement/footprints.ts';
import { wireColorNames } from '../../packages/breadboard-fence/src/core/render/palette.ts';
import { THEME_NAMES as BREAD_THEMES } from '../../packages/breadboard-fence/src/core/render/theme.ts';
import { BOARD_SIZES } from '../../packages/breadboard-fence/src/core/types.ts';
import { NOTE_ALIGNS, NOTE_COLOR_NAMES, NOTE_LEADINGS, NOTE_SIZE_NAMES } from '../../packages/circuit-fence/src/core/notes.ts';
import { ORIENTATIONS } from '../../packages/circuit-fence/src/core/parser/compact.ts';
import { TOP_LEVEL_KEYS } from '../../packages/circuit-fence/src/core/parser/parseFence.ts';
import { STYLE_KEYS } from '../../packages/circuit-fence/src/core/parser/style.ts';
import { PART_ALIASES, partTypeNames } from '../../packages/circuit-fence/src/core/parts.ts';
import { THEME_NAMES } from '../../packages/circuit-fence/src/core/render/theme.ts';
import { THEME_NAMES as PERF_THEMES } from '../../packages/perfboard-fence/src/core/limits.ts';
import { MATERIALS, SILK_WORDS } from '../../packages/perfboard-fence/src/core/model/board.ts';
import { catalogBoards } from '../../packages/perfboard-fence/src/core/model/catalog.ts';
import { EMPTY_STYLE } from '../../packages/perfboard-fence/src/core/parser/style.ts';
import { ORIENTATIONS as PERF_ORIENTATIONS } from '../../packages/perfboard-fence/src/core/parts/orient.ts';
import { knownNames, resolveTypeName, variantTable } from '../../packages/perfboard-fence/src/core/parts/types.ts';
import { landNames, plateNames } from '../../packages/perfboard-fence/src/core/render/finish.ts';
import { TOP_LEVEL_KEYS as PERF_KEYS } from '../../packages/perfboard-fence/src/core/types.ts';
import { library } from '../bench-tools/tool.mjs';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';
import { ROOT } from './fences.mjs';

/** 約束しない言葉 (docs/compatibility.ja.md の「試験中」)。 */
const EXPERIMENTAL_WORDS = ['kicad', 'spice'];
const EXPERIMENTAL_TOOLS = ['fence_simulate'];

const words = (list) => [...new Set(list)].filter((word) => !EXPERIMENTAL_WORDS.includes(word)).sort();
/** 略記は、畳む先も約束の内 (`r=resistor`)。 */
const aliases = (names, resolve) => words(names.map((name) => `${name}=${resolve(name)}`));

const models = () => words([...pinoutModels(), ...discreteModels(), ...moduleModels(), ...boardPartNames()]);

const vocabulary = () => ({
  'circuit-fence': {
    キー: words(TOP_LEVEL_KEYS),
    部品: words(partTypeNames()),
    略記: aliases(Object.keys(PART_ALIASES), (name) => PART_ALIASES[name]),
    向き: words(ORIENTATIONS),
    注釈: words([...NOTE_COLOR_NAMES, ...NOTE_SIZE_NAMES, ...NOTE_ALIGNS, ...NOTE_LEADINGS]),
    style: words(STYLE_KEYS),
    テーマ: words(THEME_NAMES),
    型番: models(),
  },
  'breadboard-fence': {
    キー: words(BREAD_KEYS),
    部品: words(knownPartTypes()),
    略記: aliases(aliasNames(), resolveAlias),
    姿: words([...typesWithVariants(), 'dip8'].flatMap((type) => variantsOf(type).map((look) => `${type}/${look}`))),
    基板: words(BOARD_SIZES),
    配線の色: words(wireColorNames()),
    注釈: words([...NOTE_KINDS, ...NOTE_COLORS, ...NOTE_SIZES, ...BREAD_ALIGNS, ...BREAD_LEADINGS]),
    style: words(BREAD_STYLE),
    テーマ: words(BREAD_THEMES),
    型番: models(),
  },
  'perfboard-fence': {
    キー: words(PERF_KEYS),
    部品: words(knownNames().filter((name) => resolveTypeName(name) === name)),
    略記: aliases(knownNames().filter((name) => resolveTypeName(name) !== name), resolveTypeName),
    姿: words(variantTable().flatMap(([type, looks]) => looks.map((look) => `${type}/${look}`))),
    向き: words(PERF_ORIENTATIONS),
    基板: words(catalogBoards().map(({ key }) => key)),
    基板の色: words([...plateNames(), ...landNames()]),
    基材: words(MATERIALS),
    silk: words(SILK_WORDS),
    style: words(Object.keys(EMPTY_STYLE)),
    テーマ: words(PERF_THEMES),
    型番: models(),
  },
});

/** 拡張の設定。説明の字は約束の外。 */
function settings() {
  const { contributes } = JSON.parse(readFileSync(join(ROOT, 'packages/tommie-fence/package.json'), 'utf8'));
  return Object.fromEntries(Object.entries(contributes.configuration.properties)
    .map(([name, { type, default: initial, enum: values }]) => [name, { type, default: initial, ...(values ? { enum: values } : {}) }]));
}

/** 引数の型だけを残す。説明と上限は約束の外。 */
const typeOf = ({ type, enum: values, items, anyOf }) => ({
  ...(type ? { type } : {}), ...(values ? { enum: values } : {}), ...(items ? { items: typeOf(items) } : {}), ...(anyOf ? { anyOf: anyOf.map(typeOf) } : {}),
});

/** MCP の道具。手元版の口 (`path`) も数えるので、呼ばれない読み手を渡す。 */
function tools() {
  const list = toolsOf({ library, drawers: {}, local: () => { throw new Error('ここでは読まない'); } });
  return Object.fromEntries(list.filter(({ name }) => !EXPERIMENTAL_TOOLS.includes(name)).map(({ name, inputSchema }) => {
    const { properties, required = [] } = z.toJSONSchema(z.object(inputSchema), { io: 'input' });
    return [name, { required: [...required].sort(), args: Object.fromEntries(Object.entries(properties).map(([arg, schema]) => [arg, typeOf(schema)])) }];
  }));
}

export const surfaceNow = () => ({ words: vocabulary(), settings: settings(), tools: tools() });

const missing = (frozen, now) => frozen.filter((item) => !now.includes(item));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 引数の型が狭くなっていないか。enum に足すのはよい。 */
const accepts = (frozen, now) => {
  const { enum: before = [], ...rest } = frozen;
  const { enum: after = [], ...restNow } = now;
  return missing(before, after).length === 0 && (before.length > 0 || after.length === 0) && same(rest, restNow);
};

/** 控えにあって今は無い物・変わった物を、字で返す。足すのは自由なので言わない。 */
export function brokenPromises(frozen, now) {
  const wordProblems = Object.entries(frozen.words).flatMap(([pkg, groups]) => Object.entries(groups)
    .flatMap(([group, list]) => missing(list, now.words[pkg]?.[group] ?? []).map((word) => `${pkg}: ${group} の ${word} が書けなくなった`)));
  const settingProblems = Object.entries(frozen.settings).flatMap(([name, before]) => {
    const after = now.settings[name];
    if (after === undefined) return [`拡張の設定 ${name} が無くなった`];
    return accepts(before, after) ? [] : [`拡張の設定 ${name} の型か既定値か選べる値が変わった`];
  });
  const toolProblems = Object.entries(frozen.tools).flatMap(([name, before]) => {
    const after = now.tools[name];
    if (after === undefined) return [`MCP の道具 ${name} が無くなった`];
    return [
      ...missing(after.required, before.required).map((arg) => `${name}: 引数 ${arg} が必須になった`),
      ...Object.entries(before.args).flatMap(([arg, type]) => {
        if (after.args[arg] === undefined) return [`${name}: 引数 ${arg} が無くなった`];
        return accepts(type, after.args[arg]) ? [] : [`${name}: 引数 ${arg} の型が変わった`];
      }),
    ];
  });
  return [...wordProblems, ...settingProblems, ...toolProblems];
}
