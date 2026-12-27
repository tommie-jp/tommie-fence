import { dropComment } from './comment.ts';
import { isSymmetric } from './compareParts.ts';
import { twoLeadEnd } from './polarEnds.ts';

/**
 * 意図したつながり (`nets:`)。**書き手が先に言い切ったつながりと、図から数えたつながりを突き合わせる** (52 の docs/223)。
 *
 * ```yaml
 * nets:
 *   out: [U1.OUT, R3.1]
 *   GND: D1.K U1.GND
 * ```
 *
 * 書き手 (AI) はつながりを正しく言えて、番地に直す所で間違える。ネットリストを返して見比べさせても読み飛ばすことがあるので、
 * 見比べるほうを機械がする。
 *
 * - **突き合わせるのはピンの組で、名前ではない。** 名前は書き手の呼び名 (エラー文に出すだけ)
 * - 書いたネットは、組がぴったり同じでないと合わない。**書かなかったネットは見ない** — 間違えると困る所だけ書けばよい
 * - 向きの無い 2 端子 (抵抗など) は、両端が入れ替わっていても合うと読む (`compareNetlists` と同じ決まり)
 *
 * YAML の読み手は各フェンスが持つ (fence-kit は依存を持たない) ので、`expect:` と同じく一番外側の塊だけを行で読む。
 */

/** 図の部品 1 つ。`pins` の `ref` はネットリストに出る綴り (`U1.TRIG`)、`names` は書いてよい名前 (`TRIG` `2`)。 */
export type NetPart = {
  readonly id: string;
  /** 種類 (`resistor`、`capacitor/electrolytic`)。両端を入れ替えてよいかを見る。 */
  readonly type: string;
  readonly pins: readonly { readonly ref: string; readonly names: readonly string[] }[];
  /** 回路の外の印 (電源・GND・端子の記号、基板の外の機器)。`nets:` に書いていなくても余分とは言わない。 */
  readonly isMark: boolean;
};

export type NetProblem = { readonly message: string; readonly line: number };

type WrittenNet = { readonly name: string; readonly refs: readonly string[]; readonly line: number };

/** 書けるネットの数と、1 つのネットのピンの数。他人の書いた図でも止まらないように切る。 */
const MAX_NETS = 200;
const MAX_PINS = 200;
/** エラー文に並べるピンの数。 */
const SHOWN = 8;

const HOW = 'nets: は「名前: [R1.1, U1.OUT]」のように、つながるピンを並べます';

const unquoted = (text: string): string => text.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
const refsIn = (text: string): string[] => text.split(/[\s,]+/).map(unquoted).filter((ref) => ref !== '');
/** 文面に写す綴り。図の下の帯にも出るので、綴りに要る字だけを通す。 */
const shown = (text: string): string => text.replace(/[^\p{L}\p{N}_.+/~'-]/gu, '').slice(0, 40);
const listed = (refs: readonly string[]): string =>
  `${refs.slice(0, SHOWN).map(shown).join('・')}${refs.length > SHOWN ? ` ほか ${refs.length - SHOWN} 本` : ''}`;

/** `nets:` の塊を読む。書いていなければ空。 */
function readNets(source: string): { readonly nets: readonly WrittenNet[]; readonly problems: readonly NetProblem[] } {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => /^nets\s*:/.test(line));
  if (start < 0) return { nets: [], problems: [] };
  const problems: NetProblem[] = [];
  if (dropComment((lines[start] ?? '').replace(/^nets\s*:/, ' ')).trim() !== '') {
    return { nets: [], problems: [{ message: `${HOW} (1 行に 1 つ、字下げして書きます)`, line: start + 1 }] };
  }

  const nets: { name: string; refs: string[]; line: number }[] = [];
  /** 行をまたぐ `[ … ]` の途中か。 */
  let isOpen = false;
  for (let at = start + 1; at < lines.length; at += 1) {
    const text = dropComment(` ${lines[at] ?? ''}`).slice(1).trimEnd();
    if (text.trim() === '' || text.trimStart().startsWith('#')) continue;
    if (!isOpen && /^\S/.test(text)) break;
    const last = nets.at(-1);
    const item = /^\s+-\s+(.*)$/.exec(text);
    if (last !== undefined && (isOpen || item !== null)) {
      const body = isOpen ? text : item?.[1] ?? '';
      last.refs.push(...refsIn(body.replace(/[[\]]/g, ' ')));
      if (body.includes(']')) isOpen = false;
      continue;
    }
    const pair = /^\s+("[^"]*"|'[^']*'|[^\s:][^:]*?)\s*:(?:\s+(.*))?$/.exec(text);
    if (pair === null) {
      problems.push({ message: HOW, line: at + 1 });
      continue;
    }
    if (nets.length >= MAX_NETS) {
      problems.push({ message: `nets: は ${MAX_NETS} 個までです。ここから先は見ていません`, line: at + 1 });
      break;
    }
    const body = pair[2] ?? '';
    nets.push({ name: unquoted(pair[1] ?? ''), refs: refsIn(unquoted(body).replace(/[[\]]/g, ' ')), line: at + 1 });
    isOpen = body.includes('[') && !body.includes(']');
  }
  for (const net of nets) {
    if (net.refs.length > MAX_PINS) problems.push({ message: `nets: の ${shown(net.name)} のピンが多すぎます (${MAX_PINS} 本まで)`, line: net.line });
  }
  return { nets: nets.map((net) => ({ ...net, refs: net.refs.slice(0, MAX_PINS) })), problems };
}

/** 書かれた綴り (`U1.2` `U1.TRIG` `D1.K` `G1`) を、ネットリストに出る綴りに直す。直せなければ理由。 */
function refOf(written: string, parts: ReadonlyMap<string, NetPart>): { readonly ref: string } | { readonly problem: string } {
  const dot = written.indexOf('.');
  const id = dot < 0 ? written : written.slice(0, dot);
  const pin = dot < 0 ? null : written.slice(dot + 1);
  const part = parts.get(id);
  if (part === undefined) return { problem: `${shown(written)}: ${shown(id)} という部品はありません` };
  const only = part.pins.length === 1 ? part.pins[0] : undefined;
  if (pin === null) return only === undefined ? { problem: `${shown(id)} は部品の名前です。${shown(id)}.ピンの名前 で書きます` } : { ref: only.ref };

  const found = part.pins.find(({ names }) => names.includes(pin))
    ?? part.pins.find(({ names }) => names.some((name) => name.toUpperCase() === pin.toUpperCase()));
  if (found !== undefined) return { ref: found.ref };
  const end = part.pins.length === 2 ? twoLeadEnd(part.type, pin) : null;
  const lead = end === null ? undefined : part.pins[end];
  if (lead !== undefined) return { ref: lead.ref };
  return { problem: `${shown(id)} にピン ${shown(pin)} はありません (${listed(part.pins.map(({ ref }) => ref.slice(id.length + 1)))})` };
}

/** 書いたネットと、読めた綴り。 */
type Wanted = { readonly name: string; readonly line: number; readonly refs: ReadonlySet<string> };

/** 1 つの書いたネットの、図との違い。 */
function differenceOf(wanted: Wanted, netOf: (ref: string) => ReadonlySet<string>, marks: ReadonlySet<string>): { readonly apart: readonly string[]; readonly extra: readonly string[] } {
  // 書いたピンがいちばん多く集まっている図のネットを、相手と見る。
  const groups = [...wanted.refs].map(netOf);
  const shared = (group: ReadonlySet<string>): number => [...wanted.refs].filter((ref) => group.has(ref)).length;
  const main = groups.reduce((best, group) => (shared(group) > shared(best) ? group : best), groups[0] ?? new Set<string>());
  return {
    apart: [...wanted.refs].filter((ref) => !main.has(ref)),
    extra: [...main].filter((ref) => !wanted.refs.has(ref) && !marks.has(ref)),
  };
}

/** `nets:` に書いたつながりと、図のつながりの違い。書いていなければ空。 */
export function netProblems(
  source: string,
  netlist: readonly { readonly refs: readonly string[] }[],
  parts: readonly NetPart[],
): readonly NetProblem[] {
  const { nets, problems } = readNets(source);
  if (nets.length === 0) return problems;

  const byId = new Map(parts.map((part) => [part.id, part]));
  const said: NetProblem[] = [...problems];
  const owner = new Map<string, string>();
  const wanted = nets.map((net): Wanted => {
    const refs = new Set<string>();
    for (const written of net.refs) {
      const read = refOf(written, byId);
      if ('problem' in read) {
        said.push({ message: `nets: の ${shown(net.name)}: ${read.problem}`, line: net.line });
        continue;
      }
      const other = owner.get(read.ref);
      if (other !== undefined && other !== net.name) {
        said.push({ message: `nets: の ${shown(net.name)}: ${shown(written)} は ${shown(other)} にも書いてあります (1 本のピンは 1 つのネットにだけ書きます)`, line: net.line });
        continue;
      }
      owner.set(read.ref, net.name);
      refs.add(read.ref);
    }
    if (net.refs.length < 2) said.push({ message: `nets: の ${shown(net.name)}: つながるピンを 2 本以上並べます`, line: net.line });
    return { name: net.name, line: net.line, refs };
  });

  const named = new Set([...owner.keys()].map((ref) => ref.split('.', 1)[0] ?? ''));
  const marks = new Set(parts.filter((part) => part.isMark && !named.has(part.id)).flatMap((part) => part.pins.map(({ ref }) => ref)));
  // 1 端子の印は、`nets:` に別の印だけを書いていても余分とは言わない。
  for (const part of parts) if (part.isMark && part.pins.length === 1) for (const { ref } of part.pins) marks.add(ref);

  const groups = new Map(netlist.flatMap(({ refs }) => { const group = new Set(refs); return refs.map((ref) => [ref, group] as const); }));
  const swapped = new Map<string, string>();
  const netOf = (ref: string): ReadonlySet<string> => {
    const group = groups.get(swapped.get(ref) ?? ref) ?? new Set([swapped.get(ref) ?? ref]);
    return swapped.size === 0 ? group : new Set([...group].map((one) => swapped.get(one) ?? one));
  };
  const misses = (): number => wanted.reduce((sum, net) => {
    const { apart, extra } = differenceOf(net, netOf, marks);
    return sum + apart.length + extra.length;
  }, 0);
  // **向きの無い 2 端子は、入れ替えて合うほうの向きで比べる。** 1 つ入れ替えると隣も合うことがあるので、減らなくなるまで繰り返す。
  const turnable = parts.filter((part) => part.pins.length === 2 && isSymmetric({ type: part.type } as Parameters<typeof isSymmetric>[0]));
  let left = misses();
  for (let again = left > 0; again;) {
    again = false;
    for (const { pins: [one, two] } of turnable) {
      if (one === undefined || two === undefined || !(owner.has(one.ref) || owner.has(two.ref))) continue;
      const was = swapped.has(one.ref);
      const flip = (on: boolean): void => {
        if (on) swapped.set(one.ref, two.ref).set(two.ref, one.ref);
        else for (const ref of [one.ref, two.ref]) swapped.delete(ref);
      };
      flip(!was);
      const now = misses();
      if (now < left) { left = now; again = true; } else flip(was);
    }
  }

  for (const net of wanted) {
    const { apart, extra } = differenceOf(net, netOf, marks);
    if (apart.length > 0) {
      said.push({ message: `nets: の ${shown(net.name)} のうち ${listed(apart)} が、図ではほかのピン (${listed([...net.refs].filter((ref) => !apart.includes(ref)))}) につながっていません`, line: net.line });
    }
    if (extra.length > 0) {
      said.push({ message: `nets: の ${shown(net.name)} に無い ${listed(extra)} が、図では同じネットにつながっています (つなぐつもりなら nets: に足します)`, line: net.line });
    }
  }
  return said;
}
