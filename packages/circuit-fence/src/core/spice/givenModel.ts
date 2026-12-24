import { safeToken } from '../errors.ts';
import type { ModelKind } from './models.ts';

/**
 * 渡された `.model` を読む。**字はそのまま ngspice に届けない** — 種類・鍵・数に読み直し、こちらで組み直した字だけを使う。
 *
 * 断る物の一覧ではなく、**通す物の一覧**で守る。`.model` の 1 行でも、ファイルを読む種類 (`filesource`) や
 * 外のプログラムを起こす種類 (`d_process`) が ngspice にあり、鍵の値に字を許すとファイルの名前も書けてしまう。
 *
 * 知らない鍵を通さないのは、もう 1 つ理由がある。機械の ngspice は無視するだけだが、WebAssembly 版は返事をせずに止まる。
 * 鍵の表は、ngspice 44.2 と 45.2 の両方が受ける物だけ (`fence-sim` の `models.test.ts` が両方で確かめる)。
 */
export type GivenKind = ModelKind | 'VDMOS';
export type GivenModel = {
  readonly name: string;
  readonly kind: GivenKind;
  /** どの種類の記号に使えるか (`VDMOS` は向きで `NMOS` か `PMOS`)。 */
  readonly fits: ModelKind;
  /** 組み直した字。 */
  readonly params: string;
  /** 計算に使わないので落とした鍵。 */
  readonly dropped: readonly string[];
};
export type GivenRead = { readonly ok: true; readonly model: GivenModel } | { readonly ok: false; readonly message: string };

/** 渡せるモデルの数と、1 つの字数。 */
export const GIVEN_LIMITS = { models: 16, chars: 4000 } as const;

const words = (text: string): readonly string[] => text.split(' ');

const MOS = 'level vto vt0 kp gamma phi rd rs rsh cbd cbs is pb cgso cgdo cgbo cj mj cjsw mjsw js tox ld u0 uo fc nsub tpg nss tnom kf af';
const BIPOLAR = words('level is ibc ibe bf nf vaf va ikf ik ise c2 ne br nr var vb ikr isc c4 nc rb irb rbm re rc cje vje pe mje me tf xtf vtf itf ptf'
  + ' cjc vjc pc mjc mc xcjc tr cjs ccs vjs ps mjs ms xtb eg xti kf af fc tnom rco gamma qco vg cn d nkf nk iss ns tre1 tre2 trb1 trb2 trc1 trc2');
const JUNCTION = words('level vto vt0 beta lambda rd rs cgs cgd pb is b fc af kf tnom tcv vtotc bex betatce xti eg n m');

/** 種類ごとに通す鍵。 */
const KEYS: Readonly<Record<Exclude<GivenKind, 'NMOS' | 'PMOS'>, readonly string[]>> = {
  D: words('level is n rs trs trs1 trs2 tt ttt1 ttt2 cjo cj0 vj m tm1 tm2 cta ctp eg xti kf af fc bv ibv nbv nr isr ikf ik ikr jsw ns tcv tlev tlevc tnom tref cjsw cjp php mjsw fcs'),
  NPN: BIPOLAR,
  PNP: BIPOLAR,
  NJF: JUNCTION,
  PJF: JUNCTION,
  VDMOS: words('vto vth0 kp phi lambda theta rd rs rg tnom kf af rq vq mtriode tcvth vtotc mu bex texp0 texp1 trd1 trd2 trg1 trg2 trs1 trs2 trb1 trb2'
    + ' subshift ksubthres bv ibv nbv rds rb n tt eg xti is vj fc cjo m cgdmin cgdmax a cgs'),
};
const LEVELS: Readonly<Record<keyof typeof KEYS, readonly number[]>> = { D: [1, 3], NPN: [1], PNP: [1], NJF: [1], PJF: [1], VDMOS: [1] };
/** MOSFET は `LEVEL` で鍵が変わる。4 から上 (BSIM など) は、鍵が数百あるので受けない。 */
const MOS_KEYS: Readonly<Record<number, readonly string[]>> = {
  1: words(`${MOS} lambda`),
  2: words(`${MOS} lambda ucrit uexp vmax neff delta xj nfs`),
  3: words(`${MOS} vmax delta xj nfs theta eta kappa`),
};

/** 種類と `LEVEL` で決まる、通す鍵。その `LEVEL` を受けなければ undefined。 */
export function givenKeys(kind: GivenKind, level: number): readonly string[] | undefined {
  if (kind === 'NMOS' || kind === 'PMOS') return MOS_KEYS[level];
  return LEVELS[kind].includes(level) ? KEYS[kind] : undefined;
}

/** 計算に効かない鍵 (メーカーの名前と、定格の覚え書き)。落として、そう言う。 */
const RATINGS = words('mfg type');
const DROPPED: Readonly<Record<GivenKind, readonly string[]>> = {
  D: words('iave ipk irms vpk bv_max id_max fv_max pd_max te_max'),
  NPN: words('vceo icrating ic_max ib_max vce_max vbe_max vbc_max pd_max te_max'),
  PNP: words('vceo icrating ic_max ib_max vce_max vbe_max vbc_max pd_max te_max'),
  NMOS: [], PMOS: [],
  // ngspice の JFET に無い、ゲートの漏れと衝突電離の鍵。ふつうの使い方の範囲では効かない。
  NJF: words('isr nr alpha vk'), PJF: words('isr nr alpha vk'),
  VDMOS: words('vds ron qg vgs_max vgd_max vds_max vgsr_max vgdr_max pd_max id_max idr_max te_max'),
};

/** SPICE の接頭辞。**`M` はミリ、`MEG` がメガ** (フェンスの値の `1M` は 1 メガなので、読み方が違う)。 */
const SCALES: readonly (readonly [string, number])[] = [
  ['meg', 1e6], ['mil', 25.4e-6], ['t', 1e12], ['g', 1e9], ['k', 1e3], ['m', 1e-3], ['u', 1e-6], ['µ', 1e-6], ['μ', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15],
];
const NUMBER = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([a-zµμ]*)$/i;
/** 断る文に並べる鍵の数。 */
const SHOWN_KEYS = 8;
/** これより大きい数は、書き間違いか壊れた字。 */
const LARGEST = 1e30;

/** SPICE の数 (`10p` `1MEG` `4.7pF`)。接頭辞の後ろの字は単位として読み捨てる。 */
export function readSpiceNumber(text: string): number | null {
  const found = NUMBER.exec(text);
  if (found === null) return null;
  const rest = (found[2] ?? '').toLowerCase();
  const scale = SCALES.find(([prefix]) => rest.startsWith(prefix))?.[1] ?? 1;
  const value = Number((Number(found[1]) * scale).toPrecision(12));
  return Number.isFinite(value) && Math.abs(value) <= LARGEST ? value : null;
}

const refuse = (message: string): GivenRead => ({ ok: false, message });

/** 注釈を落とし、`+` で続く行をつないで 1 行にする。2 つめの文があれば、その字を返す。 */
function joined(text: string): { readonly line: string; readonly extra: string | null } {
  let line = '';
  for (const raw of text.split(/\r\n|\r|\n/)) {
    // 空白を先に 1 つにまとめる (長い空白の並びで、下の正規表現の手間が 2 乗に増えないように)。
    const body = raw.replace(/\s+/g, ' ').replace(/;.*$/, '').replace(/ \$ .*$/, '').trim();
    if (body === '' || body.startsWith('*')) continue;
    if (body.startsWith('+')) line += body === '+' ? '' : ` ${body.slice(1).trim()}`;
    else if (line === '') line = body;
    else return { line, extra: body };
  }
  return { line, extra: null };
}

const HEAD = /^\.model\s+([^\s()]+)\s+([a-z]+)\s*(?:\(([^()]*)\)|([^()]*))$/i;
const KINDS: readonly GivenKind[] = ['D', 'NPN', 'PNP', 'NMOS', 'PMOS', 'NJF', 'PJF', 'VDMOS'];

/** `name` は渡した人が付けた鍵 (図から指す名前)。字の中の名前は見ない。 */
export function readGivenModel(name: string, text: string): GivenRead {
  if (text.length > GIVEN_LIMITS.chars) return refuse(`モデルが長すぎます (${GIVEN_LIMITS.chars} 字まで)`);
  const { line, extra } = joined(text);
  if (/^\.subckt\b/i.test(line)) return refuse('.subckt は受け取れません。受けるのは、数だけの .model の 1 文です');
  if (/CDNENC/i.test(text)) return refuse('暗号化されたモデルは読めません');
  if (extra !== null) return refuse(`1 つの名前に書けるのは .model の 1 文だけです (余分な行: ${safeToken(extra)}。続きの行は + で始めます)`);
  const head = HEAD.exec(line);
  if (head === null) return refuse('.model 名前 種類 (鍵=数 …) の形で書きます');
  const kind = KINDS.find((one) => one === (head[2] ?? '').toUpperCase());
  if (kind === undefined) return refuse(`種類 ${safeToken(head[2] ?? '')} は受け取れません (受けるのは ${KINDS.join(' / ')})`);

  const numbers = new Map<string, number>();
  const flags: string[] = [];
  const dropped: string[] = [];
  const body = (head[3] ?? head[4] ?? '').replace(/\s*=\s*/g, '=');
  for (const token of body.split(/[\s,]+/).filter((one) => one !== '')) {
    const [spelled = '', value, more] = token.split('=');
    const key = spelled.toLowerCase();
    if (value === undefined && kind === 'VDMOS' && (key === 'nchan' || key === 'pchan')) {
      flags.push(key);
      continue;
    }
    if (!/^[a-z][a-z0-9_]*$/.test(key) || value === undefined || value === '' || more !== undefined) return refuse(`${safeToken(token)} は 鍵=数 の形ではありません`);
    if (RATINGS.includes(key) || DROPPED[kind].includes(key)) {
      if (!dropped.some((one) => one.toLowerCase() === key)) dropped.push(spelled);
      continue;
    }
    const number = readSpiceNumber(value);
    if (number === null) return refuse(`${safeToken(token)} の値が数ではありません (式やファイルの名前は受け取れません)`);
    if (numbers.has(key)) return refuse(`${safeToken(spelled)} が 2 つあります`);
    numbers.set(key, number);
  }
  // `LEVEL=1` はどの種類でも既定なので、書かない (`VDMOS` には LEVEL の鍵が無い)。
  const level = numbers.get('level') ?? 1;
  if (level === 1) numbers.delete('level');
  const known = givenKeys(kind, level);
  if (known === undefined) {
    const levels = kind === 'NMOS' || kind === 'PMOS' ? [1, 2, 3] : LEVELS[kind];
    return refuse(`LEVEL=${level} の ${kind} は受け取れません (受けるのは LEVEL=${levels.join(' / ')})`);
  }
  const strange = [...numbers.keys()].filter((key) => !known.includes(key));
  if (strange.length > 0) return refuse(`${strange.slice(0, SHOWN_KEYS).map((key) => safeToken(key.toUpperCase())).join(' / ')}${strange.length > SHOWN_KEYS ? ' など' : ''} は ngspice の ${kind} に無い鍵です (落とすと答えが変わるので、そのままでは回しません)`);
  if (numbers.size === 0) return refuse('数が 1 つもありません');
  const isP = flags.includes('pchan');
  return {
    ok: true,
    model: {
      name, kind, dropped,
      fits: kind === 'VDMOS' ? (isP ? 'PMOS' : 'NMOS') : kind,
      params: [...(kind === 'VDMOS' ? [isP ? 'PCHAN' : 'NCHAN'] : []), ...[...numbers].map(([key, value]) => `${key.toUpperCase()}=${value}`)].join(' '),
    },
  };
}

/** 渡されたモデルを全部読む。1 つでも読めなければ、その名前と理由を言う。 */
export function readGivenModels(given: Readonly<Record<string, string>>): { readonly models: readonly GivenModel[]; readonly problems: readonly string[] } {
  const entries = Object.entries(given);
  if (entries.length > GIVEN_LIMITS.models) return { models: [], problems: [`models: モデルが多すぎます (${GIVEN_LIMITS.models} 個まで)`] };
  const read = entries.map(([name, text]) => ({ name, result: readGivenModel(name, text) }));
  return {
    models: read.flatMap(({ result }) => (result.ok ? [result.model] : [])),
    problems: read.flatMap(({ name, result }) => (result.ok ? [] : [`models の ${safeToken(name)}: ${result.message}`])),
  };
}
