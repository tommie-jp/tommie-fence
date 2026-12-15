import { fail, notice, ok, safeToken } from '../errors.ts';
import { formatAddress, isCrossing, parseAddress, tierOf, withTier } from '../model/address.ts';
import { offBoardReason } from '../model/board.ts';
import { HOLE_ROWS } from '../types.ts';
import type {
  BodyShift,
  Address, Board, FenceError, HoleAddress, HoleRow, PartKind, PartSpec, PlacedPart, PlacedPin,
  RailAddress, Result,
} from '../types.ts';
import type { BoardPart, Connector, NamedChip } from 'fence-kit';
import {
  adapterFor, deviceLookOf, drawsOwnLeads, isDirectSmd, lookupDiscrete, lookupNamedChip, lookupPinout, pinoutModels, smdLooksOf, smdSuggestion,
  tappedTransformerPins,
} from 'fence-kit';
import type { Turn } from '../parts/orient.ts';
import { isPolarVariant, typesWithVariants, variantsOf } from '../parts/variants.ts';
import { WIDE_ROW_SPAN, WIDE_VARIANT, isWideDip, wideSizesText } from '../parts/wide.ts';
import { describeUnknownType, lookupFootprint } from './footprints.ts';

export type PlaceResult = { readonly parts: readonly PlacedPart[]; readonly errors: readonly FenceError[] };

/** 部品の骨格。ピンと形が決まる前の、フェンスに書かれたままの部分。 */
type PartBase = Omit<PlacedPart, 'kind' | 'pins' | 'bridges'>;

/** 6mm 角のタクトスイッチが溝をまたいでまたぐ列の数。 */
const SWITCH_SPAN = 2;

/**
 * 部品を穴に落とし込む。1 つ失敗しても残りは描けるように、
 * 失敗した部品だけを捨てて errors に積む。
 */
export function placeParts(specs: readonly PartSpec[], board: Board): PlaceResult {
  const parts: PlacedPart[] = [];
  const errors: FenceError[] = [];
  const claims = new Map<string, Claim>();

  for (const spec of specs) {
    const placed = placePart(spec, board);
    if (!placed.ok) {
      errors.push(placed.error);
      continue;
    }

    const badVariant = variantError(placed.value);
    if (badVariant) {
      errors.push(badVariant);
      continue;
    }

    const covered = coveredHoles(placed.value);
    const conflict = findConflict(placed.value, covered, claims);
    if (conflict) {
      errors.push(conflict);
      continue;
    }

    for (const pin of placed.value.pins) {
      if (pin.address) claims.set(formatAddress(pin.address), { id: placed.value.id, body: false });
    }
    for (const address of covered) claims.set(formatAddress(address), { id: placed.value.id, body: true });
    parts.push(placed.value);
    errors.push(...unnamedDipNotice(spec, placed.value));
  }

  return { parts, errors };
}

/** その穴を押さえている部品。body ならピンではなく本体の下という意味。 */
type Claim = { readonly id: string; readonly body: boolean };

/** ピン名に書く極性の印。 */
const POLARITY_MARKS: ReadonlySet<string> = new Set(['+', '-']);

/**
 * 書かれた姿がその種類に合うか。**極性のない部品に極性が付いていたら**報告する
 * (そのまま組むと部品を壊すため)。
 *
 * 逆に「向きのある姿にピン名が無い」のはエラーにしない。
 * **極性・向きのある 2 端子は、先に書いた穴が + 側 (アノード)** という規則が
 * フェンス全体にかかっているので、書かなくても向きは決まる (circuit-fence と同じ
 * 1 文の規則)。led と diode は最初からこの規則で描いていたので、
 * 電解とタンタルだけがタグ必須という食い違いをここで畳んだ。
 */
function variantError(part: PlacedPart): FenceError | null {
  const { variant } = part;
  if (variant === null) return null;

  const allowed = variantsOf(part.type);
  const wide = wideError(part, variant, allowed);
  if (wide !== null) return wide;
  const direct = directSmdError(part, variant, allowed);
  if (direct !== null) return direct;
  if (allowed.length === 0) {
    return {
      message:
        `部品 ${safeToken(part.id)}: ${safeToken(part.type)} の姿は選べません ` +
        `(姿を選べるのは ${typesWithVariants().join(', ')})`,
      line: part.line,
      token: part.written,
    };
  }
  if (!allowed.includes(variant)) {
    // 別名 (`s-mini`) は綴りとしては受け取らず、表の綴りを返す。
    // この基板は変換基板に載せた姿だけなので、`s-mini` は `sot346-dip` へ案内する。
    const target = smdSuggestion(part.type, variant, allowed);
    const hint = target !== null
      ? `${safeToken(variant)} は ${target} と書きます`
      : `${safeToken(part.type)} に使えるのは ${allowed.join(', ')}`;
    return {
      message: `知らない姿です: ${safeToken(variant)} (${hint})`,
      line: part.line,
      token: part.written,
    };
  }

  // ここから先の variant は表にある名前なので、そのまま文面に出してよい。
  if (isPolarVariant(variant)) return null;
  if (part.pins.some((pin) => POLARITY_MARKS.has(pin.name))) {
    return {
      message: `部品 ${safeToken(part.id)}: ${variant} は無極性なので (+) (-) は書けません`,
      line: part.line,
    };
  }
  return null;
}

/**
 * 直付けの面実装 (`resistor/2012` `transistor/sot346`)。**ユニバーサル基板の姿**で、
 * ピンがブレッドボードの穴に届かない。知らない姿として断ると「書けるのに表に無い」と
 * 読めるので、**なぜ挿せないかと、書き直し先**を言う (52 の docs/64)。
 */
function directSmdError(part: PlacedPart, variant: string, allowed: readonly string[]): FenceError | null {
  if (!isDirectSmd(variant) || allowed.includes(variant)) return null;
  const adapter = adapterFor(part.type, variant);
  // **その種類がその姿で直付けできるときだけ** perfboard を勧める。`diode/2012` のように
  // どこでも書けない姿は、知らない姿として断る (書き直した先でまた断られないように)。
  if (adapter === null && !smdLooksOf(part.type, 'perfboard').includes(variant)) return null;
  const instead = adapter === null
    ? 'ユニバーサル基板 (perfboard) なら直付けで書けます'
    : `変換基板に載せて ${safeToken(part.type)}/${adapter} と書きます`;
  return {
    message: `部品 ${safeToken(part.id)}: ${variant} は面実装なので、ブレッドボードには挿せません。${instead}`,
    line: part.line,
    token: part.written,
  };
}

/**
 * 本体が基板に載る部品 (パッケージ) の、**ピンで囲まれた内側の穴**。
 * タクトスイッチの真ん中の列や、マイコンボードの下に隠れる行がこれで、
 * 実物では何も挿せない。抵抗のように胴が基板から浮く部品は対象にしない
 * (またいだ穴はそのまま使えるため)。
 */
const COVERING_KINDS: ReadonlySet<PartKind> = new Set<PartKind>(['switch', 'dip', 'sip', 'board']);

/** 部品が塞いでいる穴ぜんぶ (ピンの穴 + 本体の下)。寄せ (relocate.ts) の台帳がこれを数える。 */
export function occupiedHoles(part: PlacedPart): Address[] {
  return [
    ...part.pins.flatMap((pin) => (pin.address ? [pin.address] : [])),
    ...coveredHoles(part),
  ];
}

/**
 * 部品の絵が載っている穴。ピンの穴と、ピンが張る矩形の中の穴。
 *
 * `occupiedHoles` と分けてあるのは、見ているものが違うから。あちらは
 * 「実物でピンを挿せない穴」なので、胴が基板から浮く 2 ピンの下は数えない。
 * こちらは「図の上で絵に埋まっている穴」で、浮いていようと絵が載っていれば数える。
 * 行に沿ってまっすぐ引く配線が、ここを通ると部品につながって見えてしまう。
 *
 * **縦や斜めに挿した部品も数える。** `resistor a5 c5` の胴は b5 の上に描かれるので、
 * ピンの並びを 1 行に限ると、その胴を配線がまっすぐ突き抜ける。
 */
export function drawnOverHoles(part: PlacedPart): Address[] {
  return [
    ...part.pins.flatMap((pin) => (pin.address ? [pin.address] : [])),
    ...spannedHoles(part),
  ];
}

export function coveredHoles(part: PlacedPart): Address[] {
  return COVERING_KINDS.has(part.kind) ? spannedHoles(part) : [];
}

/** ピンが張る矩形の中の穴 (ピンの穴そのものは除く)。 */
function spannedHoles(part: PlacedPart): Address[] {
  // **胴を半穴ずらした部品は、ピンの間の穴に乗らない** (胴は行と行の間)。そこへ挿す線を通す。
  if (part.shift) return [];
  const pins = part.pins.flatMap((pin) => (pin.address ? [pin.address] : []));
  const rails = pins.filter((address): address is RailAddress => address.kind === 'rail');
  // ピンが全部レールに並ぶ部品。レールは行の格子に乗らないので別に数える。
  if (rails.length >= 2 && rails.length === pins.length) return spannedOnRail(rails);

  const holes = pins.filter((address): address is HoleAddress => address.kind === 'hole');
  if (holes.length === 0) return [];
  // 継ぎ目をまたぐ部品 (`j27 2:a27`) の胴は、穴の無い継ぎ目の上に寝る。塞ぐ穴は数えない。
  const tier = tierOf(holes[0]!);
  if (pins.some((address) => tierOf(address) !== tier)) return [];

  const rows = holes.map((hole) => HOLE_ROWS.indexOf(hole.row));
  const cols = holes.map((hole) => hole.col);
  const own = new Set(holes.map(formatAddress));

  const covered: Address[] = [];
  for (let row = Math.min(...rows); row <= Math.max(...rows); row += 1) {
    const name = HOLE_ROWS[row];
    if (!name) continue;
    for (let col = Math.min(...cols); col <= Math.max(...cols); col += 1) {
      const address: Address = withTier({ kind: 'hole', row: name, col }, tier);
      if (!own.has(formatAddress(address))) covered.push(address);
    }
  }
  return covered;
}

/** 同じレールに並ぶピンの間。ピンが別々のレールに散っていれば、間に穴は無い。 */
function spannedOnRail(rails: readonly RailAddress[]): Address[] {
  const [{ polarity, side, tier }] = rails as [RailAddress];
  if (rails.some((rail) => rail.polarity !== polarity || rail.side !== side || rail.tier !== tier)) return [];

  const cols = rails.map((rail) => rail.col);
  const between: Address[] = [];
  for (let col = Math.min(...cols) + 1; col < Math.max(...cols); col += 1) {
    between.push(withTier({ kind: 'rail', polarity, side, col }, tier ?? 1));
  }
  return between;
}

function findConflict(
  part: PlacedPart,
  covered: readonly Address[],
  claims: ReadonlyMap<string, Claim>,
): FenceError | null {
  const own = new Set<string>();
  const wanted = [
    ...part.pins.flatMap((pin) => (pin.address ? [{ address: pin.address, body: false }] : [])),
    ...covered.map((address) => ({ address, body: true })),
  ];

  for (const { address, body } of wanted) {
    const name = formatAddress(address);
    const claim = claims.get(name);

    if (claim) {
      // 本体がからむときは、どちらの本体の下なのかを名指しする。
      const message = body || claim.body
        ? `${name} は部品 ${safeToken(body ? part.id : claim.id)} の本体の下です`
        : `${name} は部品 ${safeToken(claim.id)} が使っています`;
      return { message, line: part.line };
    }
    // 同じ部品の 2 本のピンが同じ穴に入る = 部品を短絡させている。
    if (!body && own.has(name)) {
      return { message: `部品 ${safeToken(part.id)} のピンが 2 本とも ${name} に入っています`, line: part.line };
    }
    own.add(name);
  }

  return null;
}

/** 継ぎ目をまたいで置ける部品の形 (2 ピンの部品だけ。52 の docs/159)。 */
const SEAM_CROSSING_KINDS: ReadonlySet<string> = new Set(['two-lead']);
/** 書いた穴がそのままピンの形。枚の頭を付けたまま読める。 */
const DIRECT_KINDS: ReadonlySet<string> = new Set(['two-lead', 'three-lead', 'wound', 'connector', 'device']);

/**
 * 継いだ基板の枚を見て置く。**`@` で置く形 (DIP・ボードなど) は 1 枚めに置いたつもりで並べ、
 * 並んだピンを書いた枚へ移す** — 並べる側は行と列だけで穴を組み立てるので、枚を知らなくてよい。
 * 継ぎ目をまたげるのは 2 ピンの部品だけ。
 */
function placePart(spec: PartSpec, board: Board): Result<PlacedPart> {
  const footprint = lookupFootprint(spec.type);
  const tiers = [...new Set(spec.holes.map((hole) => {
    const address = parseAddress(hole.addr);
    return address === null ? 1 : tierOf(address);
  }))];
  if (footprint && tiers.length > 1 && !SEAM_CROSSING_KINDS.has(footprint.kind)) {
    return fail(
      `部品 ${safeToken(spec.id)}: 継ぎ目をまたいで置けるのは 2 ピンの部品だけです (ピンを同じ枚の穴に書きます)`,
      spec.line,
    );
  }
  const tier = tiers[0] ?? 1;
  if (!footprint || tier === 1 || DIRECT_KINDS.has(footprint.kind)) return placeOnTier(spec, board);
  if (tier > board.stack) {
    const reason = offBoardReason(board, parseAddress(spec.holes[0]?.addr ?? '') ?? { kind: 'hole', row: 'a', col: 1, tier });
    return fail(reason ?? `部品 ${safeToken(spec.id)}: ${tier} 枚めの基板はありません`, spec.line);
  }
  const local = { ...spec, holes: spec.holes.map((hole) => ({ ...hole, addr: hole.addr.replace(/^\d:/, '') })) };
  const placed = placeOnTier(local, board);
  if (!placed.ok) return placed;
  const move = (pin: PlacedPin): PlacedPin => (pin.address ? { ...pin, address: withTier(pin.address, tier) } : pin);
  return ok({
    ...placed.value,
    pins: placed.value.pins.map(move),
    ...(placed.value.pads ? { pads: placed.value.pads.map(move) } : {}),
  });
}

function placeOnTier(spec: PartSpec, board: Board): Result<PlacedPart> {
  const footprint = lookupFootprint(spec.type);
  if (!footprint) {
    return fail(
      `知らない部品の種類です: ${safeToken(spec.type)} (${describeUnknownType(spec.type)})`,
      spec.line,
      spec.written,
    );
  }

  const base: PartBase = {
    id: spec.id,
    type: spec.type,
    written: spec.written,
    variant: spec.variant,
    value: spec.value,
    label: spec.label,
    at: spec.at,
    color: spec.color ?? null,
    caption: spec.caption ?? null,
    shift: spec.shift ?? null,
    ratings: spec.ratings ?? null,
    uses: spec.uses ?? null,
    onboard: spec.onboard ?? null, leds: spec.leds ?? null,
    line: spec.line,
  };
  // **名札の置き場所は 2 ピン・3 ピン・1 列の部品だけ。** ほかの部品は胴の中か決まった所に字を置くので、
  // 書いても効かない (黙って読み飛ばすと、書いた人に効かなかったことが伝わらない)。
  if (base.caption && footprint.kind !== 'two-lead' && footprint.kind !== 'three-lead' && footprint.kind !== 'sip') {
    return fail(`部品 ${safeToken(spec.id)}: cap= は 2 ピン・3 ピン・1 列 (sipN) の部品だけに書けます`, spec.line, `cap=${base.caption.written}`);
  }
  if (base.shift && footprint.kind !== 'two-lead') {
    return fail(`部品 ${safeToken(spec.id)}: shift= は 2 ピンの部品だけに書けます`, spec.line, `shift=${base.shift}`);
  }
  // 自分でリードを描く胴 (水晶の缶) は、曲げたリードを描けない。ずらすと缶が穴から浮く。
  if (base.shift && drawsOwnLeads(spec.type)) {
    return fail(`部品 ${safeToken(spec.id)}: ${safeToken(spec.type)} は胴がリードを持つので shift= は書けません`, spec.line, `shift=${base.shift}`);
  }

  if (footprint.kind === 'device') {
    if (!spec.pins || spec.pins.length === 0) {
      return fail(`部品 ${safeToken(spec.id)}: ボード外の機器には pins (ピン名の配列) が要ります`, spec.line);
    }
    // **左右の帯に置けるのは箱の機器だけ。** 姿のある機器 (Debug Probe) は実寸の姿を横に
    // 寝かせる絵が無いので、上下に置く (52 の docs/159)。
    const sideways = spec.at === 'left' || spec.at === 'right';
    if (sideways && deviceLookOf(spec.model ?? null) !== null) {
      return fail(`部品 ${safeToken(spec.id)}: 姿のある機器は at: top か bottom に置きます (left / right に置けるのは箱の機器だけ)`, spec.line);
    }
    return ok({
      ...base,
      kind: 'device',
      at: spec.at ?? 'top',
      model: spec.model ?? null,
      size: spec.size ?? null,
      bridges: [],
      pins: spec.pins.map((name) => ({ name, address: null })),
    });
  }

  if (footprint.kind === 'two-lead' || footprint.kind === 'three-lead' || footprint.kind === 'wound') {
    const legs = footprint.kind === 'two-lead' ? 2 : footprint.kind === 'three-lead' ? 3 : footprint.leads;
    return placeLegs(spec, board, base, legs, footprint.kind);
  }

  if (footprint.kind === 'connector') return placeConnector(spec, board, base, footprint.connector);
  if (footprint.kind === 'switch') return placeSwitch(spec, board, base);
  if (footprint.kind === 'sip') return placeSip(spec, board, base, footprint.pins);
  if (footprint.kind === 'board') return placeBoard(spec, board, base, footprint.board);
  if (footprint.kind === 'named') {
    return placeNamed(spec, board, base, lookupNamedChip(spec.type, spec.variant) ?? footprint.chip);
  }
  return placeDip(spec, board, base, footprint.pins);
}

/** ピンの数だけ穴番地を並べて書く部品 (抵抗・トランジスタなど)。 */
function placeLegs(
  spec: PartSpec,
  board: Board,
  base: PartBase,
  legs: number,
  kind: 'two-lead' | 'three-lead' | 'wound',
): Result<PlacedPart> {
  if (spec.holes.length !== legs) {
    return fail(`部品 ${safeToken(spec.id)}: 穴番地を ${legs} つ書きます (今は ${spec.holes.length} つ)`, spec.line);
  }

  // **型番がディスクリートの表にあり、穴にピンの名前を書いていなければ、表の名前で呼ぶ**
  // (52 の docs/119。`Q1: transistor f5 f6 f7 2SC1815` の穴は左から E C B)。
  // 書かれた名前は表より先 (裏向きに挿すなど、書き手が決めた並びを壊さない)。
  // 面実装の変換基板 (`sot23-dip` など) は番号の付き方が違うので引かない。
  const printed = kind === 'three-lead' && !spec.holes.some((hole) => hole.tagged) && !(spec.variant ?? '').startsWith('sot')
    ? lookupDiscrete(spec.type, modelOf(spec))
    : null;
  const pins: PlacedPin[] = [];
  for (const [index, hole] of spec.holes.entries()) {
    const address = resolveHole(hole.addr, board, spec.line);
    if (!address.ok) return address;
    // 中点タップ付きの変圧器は、穴に名前を書かなければ `A1 A2 B1 CT B2` などの名前で呼ぶ。
    const tapped = kind === 'wound' && !hole.tagged ? tappedTransformerPins(spec.type)?.[index] : undefined;
    const name = printed?.names[index] ?? tapped ?? hole.tag;
    // 同じ名前が 2 本あると `D1.A` がどちらを指すか決まらない。
    if (pins.some((pin) => pin.name === name)) {
      return fail(`部品 ${safeToken(spec.id)}: ピン名 ${safeToken(name)} が 2 回出てきます`, spec.line);
    }
    pins.push(printed === null ? { name, address: address.value } : { name, address: address.value, number: String(index + 1) });
  }
  const refused = shiftProblem(base.shift ?? null, pins);
  if (refused !== null) return fail(`部品 ${safeToken(spec.id)}: ${refused}`, spec.line, `shift=${base.shift}`);
  return ok({ ...base, kind, bridges: [], pins });
}

/**
 * 胴を半穴ずらせる向きか。**ピンを結ぶ線に直角の向きだけ** — 寝かせた部品 (同じ行) は上下、
 * 立てた部品 (同じ列) は左右。線に沿ってずらすと胴がピンの穴に乗り、斜めの部品は
 * 直角の向きが穴の格子に乗らない。
 */
function shiftProblem(shift: BodyShift | null, pins: readonly PlacedPin[]): string | null {
  if (shift === null) return null;
  const [first, second] = pins.map((pin) => pin.address);
  if (!first || !second) return null;
  // 穴と穴の間の番地 (`b5c3`) は、ずれの分まで同じときだけ同じ列・同じ行と数える。
  const upright = first.col === second.col && (first.cols ?? 0) === (second.cols ?? 0);
  const lying = sameRow(first, second) && (first.rows ?? 0) === (second.rows ?? 0);
  if (upright) return shift === 'left' || shift === 'right' ? null : `縦に立てた部品の shift= は left か right です (今は ${shift})`;
  if (lying) return shift === 'up' || shift === 'down' ? null : `寝かせた部品の shift= は up か down です (今は ${shift})`;
  return 'shift= は同じ行か同じ列に挿した部品だけに書けます (斜めの部品には書けません)';
}

/** 同じ行か。レールは同じレール (極性と上下) なら同じ行。 */
function sameRow(first: Address, second: Address): boolean {
  if (first.kind === 'hole' && second.kind === 'hole') return first.row === second.row;
  if (first.kind === 'rail' && second.kind === 'rail') return first.polarity === second.polarity && first.side === second.side;
  return false;
}

/**
 * USB コネクタ。**書いた穴がそのままピン**で、名前は書いた順に表から当てる
 * (`VBUS GND D+ D-`)。実物の変換基板はピンの並びが製品ごとに違うので、並びは
 * 決め打たない (変圧器と同じ)。**穴に名前 `(GND)` は書かせない** — 名前は表が
 * 決めるので、書けると同じピンが 2 つの名前を持つ。
 */
function placeConnector(spec: PartSpec, board: Board, base: PartBase, connector: Connector): Result<PlacedPart> {
  const order = connector.pins.join(' ');
  const most = connector.pins.length;
  if (spec.holes.length < connector.minPins || spec.holes.length > most) {
    return fail(
      `部品 ${safeToken(spec.id)}: 穴番地を ${connector.minPins === most ? `${most}` : `${connector.minPins}〜${most}`} つ、${order} の順に書きます`
      + ` (今は ${spec.holes.length} つ${connector.minPins === 2 ? '。電源だけなら 2 つ' : ''})`,
      spec.line,
    );
  }
  const tagged = spec.holes.find((hole) => hole.tagged);
  if (tagged) {
    return fail(
      `部品 ${safeToken(spec.id)}: ピンの名前は表の順で決まるので、穴に (${safeToken(tagged.tag)}) は書けません`
      + ` (${order} の順に穴を書きます)`,
      spec.line,
    );
  }

  const pins: PlacedPin[] = [];
  for (const [index, hole] of spec.holes.entries()) {
    const address = resolveHole(hole.addr, board, spec.line);
    if (!address.ok) return address;
    pins.push({ name: connector.pins[index] ?? String(index + 1), address: address.value });
  }
  return ok({ ...base, kind: 'connector', bridges: [], pins });
}

/**
 * `@ 穴` で置く部品のアンカーの穴。2 列の形 (DIP・ボード) は胴の左端の列、
 * 1 列の形 (SIP) は 1 番ピンの穴。
 */
function anchorHole(spec: PartSpec, board: Board, example: string): Result<HoleAddress> {
  const anchorRef = spec.holes[0];
  if (spec.holes.length !== 1 || !anchorRef) {
    return fail(`部品 ${safeToken(spec.id)}: アンカーの穴を 1 つだけ書きます (例: ${example})`, spec.line);
  }

  const anchor = resolveHole(anchorRef.addr, board, spec.line);
  if (!anchor.ok) return anchor;
  if (anchor.value.kind !== 'hole') {
    return fail(`部品 ${safeToken(spec.id)}: レールではなく穴に置きます (例: ${example})`, spec.line);
  }
  return ok(anchor.value);
}

const rightEdge = (spec: PartSpec, board: Board, lastCol: number): FenceError | null =>
  lastCol > board.columns
    ? { message: `部品 ${safeToken(spec.id)}: ボードの右端 (${board.columns} 列) をはみ出します`, line: spec.line }
    : null;

/**
 * 穴の行の、基板の上での位置 (ピッチ単位)。**溝は 3 ピッチぶん** — e と f の間が
 * 0.3 インチで、DIP がちょうどまたぐ。
 */
const ROW_POSITION: Readonly<Record<HoleRow, number>> = {
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 7, g: 8, h: 9, i: 10, j: 11,
};

/**
 * **`r180` は名前を半周ずらす。** 穴は動かない — 2 列は溝をまたいで
 * e 行と f 行に固定されているので、回しても部品が覆う升は同じ。変わるのは
 * **どの升が 1 番ピンか**で、それは升の並びを一周とみなして半分だけ送るのと同じ
 * (並びを逆にすると裏返しになる。実物の IC は裏返して挿せないので、書き方も無い)。
 */
const spun = (names: readonly string[], turn: Turn): readonly string[] =>
  (turn.rotate === 0 ? names : [...names.slice(names.length / 2), ...names.slice(0, names.length / 2)]);

/**
 * 溝をまたいで 2 列に並ぶピンを穴に落とす。**実物を上から見た並び** — 切り欠きを
 * 左にすると 1 番は左下で、下の列を右へ進み、折り返して上の列を左へ戻る
 * (反時計回り)。**アンカーは胴の置き場 (左端の列) を決めるだけ**で、溝の上下の
 * どちらの行に書いても同じ向きに挿さる。
 *
 * 以前は 1 番をアンカーの行に置いていて、上のブロックに書くと 1 番が左上に来た
 * — 実物を裏から見た形 (鏡像) で、どう挿しても作れない (52 の docs/71)。
 */
function dualRowPins(anchor: HoleAddress, oppositeRow: HoleRow, names: readonly string[]): PlacedPin[] {
  const half = names.length / 2;
  const anchorBelow = ROW_POSITION[anchor.row] > ROW_POSITION[oppositeRow];
  const lower = anchorBelow ? anchor.row : oppositeRow;
  const upper = anchorBelow ? oppositeRow : anchor.row;
  return names.map((name, index) => {
    const pin = index + 1;
    const onLowerRow = pin <= half;
    return {
      name,
      address: {
        kind: 'hole',
        row: onLowerRow ? lower : upper,
        col: onLowerRow ? anchor.col + pin - 1 : anchor.col + (names.length - pin),
      } satisfies Address,
    };
  });
}

/**
 * 幅広 DIP (600 mil) の断り。**`wide` を書けない大きさには、書ける大きさを言う**
 * (`dip8` に使えるのは sop, tssop、では直し先が分からない)。
 */
function wideError(part: PlacedPart, variant: string, allowed: readonly string[]): FenceError | null {
  if (variant !== WIDE_VARIANT || allowed.includes(variant) || !/^dip\d+$/.test(part.type)) return null;
  return {
    message: `部品 ${safeToken(part.id)}: ${safeToken(part.type)}/wide は書けません`
      + ` (幅広 DIP (600 mil) は ${wideSizesText()}。それ以外は 0.3 インチ幅の ${safeToken(part.type)} です)`,
    line: part.line,
    token: part.written,
  };
}

function placeDip(spec: PartSpec, board: Board, base: PartBase, pinCount: number): Result<PlacedPart> {
  const wide = isWideDip(spec.variant);
  const anchor = anchorHole(spec, board, wide ? `${spec.type}/wide @ d5` : 'dip8 @ e5');
  if (!anchor.ok) return anchor;

  // 幅広はピンの列が 6 ピッチ離れる (b↔f・c↔g・d↔h・e↔i)。並べ方は 7 セグと同じ勘定。
  const oppositeRow: HoleRow | null = wide
    ? acrossGap(anchor.value.row, WIDE_ROW_SPAN)
    : anchor.value.row === 'e' ? 'f' : anchor.value.row === 'f' ? 'e' : null;
  if (oppositeRow === null) {
    return fail(
      wide
        ? `部品 ${safeToken(spec.id)}: ${spec.type}/wide は溝をまたぐので ${rowsAcross(true)} 行か ${rowsAcross(false)} 行に置きます`
          + ' (ピンの行は 0.6 インチ = 6 ピッチ離れる。d 行と h 行がおすすめ)'
        : `部品 ${safeToken(spec.id)}: dip は溝をまたぐので e 行か f 行に置きます`,
      spec.line,
    );
  }

  const overflow = rightEdge(spec, board, anchor.value.col + pinCount / 2 - 1);
  if (overflow) return { ok: false, error: overflow };

  const names = Array.from({ length: pinCount }, (_, index) => String(index + 1));
  const pins = dualRowPins(anchor.value, oppositeRow, spun(names, spec.turn));
  // **型番がピンの名前の表にあれば名前で呼ぶ** (52 の docs/95)。番号は `number` に残す。
  // 変換基板 (`dip8/sop`) は中身の IC が違うので引かない。
  const pinout = spec.variant === null || wide ? lookupPinout(modelOf(spec), pinCount) : null;
  return ok({
    ...base,
    kind: 'dip',
    bridges: [],
    pins: pinout === null ? pins : pins.map((pin) => ({ ...pin, name: printedName(pinout.names, pin.name), number: pin.name })),
  });
}

/**
 * DIP の型番。1 行の形では穴の後ろの字 (`U1: dip8 @ e5 NE555`) がラベルに入るので、
 * 値が無ければそちらを見る。`l=` で差し替えた字は図のラベルであって型番ではない。
 */
const modelOf = (spec: PartSpec): string | null => spec.value ?? (spec.labelTagged ? null : spec.label);

/**
 * 型番がピンの名前の表に無い DIP のお知らせ (52 の docs/95 の決め 3。回路図と同じ文面)。
 * **エラーにはしない** — 表に無い IC も番号で描ければ試せる。型番を書かない DIP と
 * 変換基板 (`dip8/sop`) は言わない。
 */
function unnamedDipNotice(spec: PartSpec, part: PlacedPart): FenceError[] {
  const model = modelOf(spec);
  if (part.kind !== 'dip' || !(spec.variant === null || isWideDip(spec.variant)) || model === null || lookupNamedChip(spec.type, null) !== null) return [];
  if (part.pins.some((pin) => pin.number !== undefined)) return [];
  const known = pinoutModels(part.pins.length);
  const listed = known.length === 0
    ? `${spec.type} の型番は表にありません`
    : `${spec.type} で表にあるのは ${known.join(' / ')}`;
  return [notice(
    `${safeToken(spec.id)} の型番 ${safeToken(model)} のピンの名前は表に無いので、番号で描きました (${listed})`,
    spec.line,
  )];
}

/**
 * 番号 (`'2'`) のピンを表の名前で呼ぶ。**2 本以上に刷られた名前** (TL071 の `NC`) は
 * どのピンか決まらないので番号のまま (回路図と同じ)。
 */
function printedName(names: readonly string[], number: string): string {
  const name = names[Number(number) - 1] ?? number;
  return names.filter((other) => other === name).length === 1 ? name : number;
}

/** 幅広 DIP のピンの行として書ける行 (溝の上か下か)。 */
const rowsAcross = (upper: boolean): string =>
  HOLE_ROWS.filter((row) => (ROW_POSITION[row] < ROW_POSITION.f) === upper && acrossGap(row, WIDE_ROW_SPAN) !== null).join('・');

/** その行から、溝の向こうへ `span` ピッチ先の行。届かなければ null。 */
export function acrossGap(row: HoleRow, span: number): HoleRow | null {
  const upper = ROW_POSITION[row] < ROW_POSITION.f;
  const wanted = ROW_POSITION[row] + (upper ? span : -span);
  const found = HOLE_ROWS.find((one) => ROW_POSITION[one] === wanted && (ROW_POSITION[one] < ROW_POSITION.f) !== upper);
  return found ?? null;
}

/**
 * ピンに名前のある DIP 型 (リレー・フォトカプラ・7 セグ)。**DIP と同じ並べ方**で、
 * 列の間は表の穴数、ピンがあるのは表の位置だけ。アンカーの行から、向かいの列は
 * 溝の向こうの `rowSpan` ピッチ先 (G5V-2 は e↔f、7 セグは b↔f 〜 e↔i)。
 */
function placeNamed(spec: PartSpec, board: Board, base: PartBase, chip: NamedChip): Result<PlacedPart> {
  const anchor = anchorHole(spec, board, `${chip.type} @ e5`);
  if (!anchor.ok) return anchor;

  const oppositeRow = acrossGap(anchor.value.row, chip.rowSpan);
  if (oppositeRow === null) {
    const upper = HOLE_ROWS.filter((row) => ROW_POSITION[row] < ROW_POSITION.f && acrossGap(row, chip.rowSpan) !== null);
    const lower = HOLE_ROWS.filter((row) => ROW_POSITION[row] >= ROW_POSITION.f && acrossGap(row, chip.rowSpan) !== null);
    return fail(
      `部品 ${safeToken(spec.id)}: ${chip.type} は溝をまたぐので ${upper.join('・')} 行か ${lower.join('・')} 行に置きます`,
      spec.line,
    );
  }

  const perRow = chip.positions / 2;
  const overflow = rightEdge(spec, board, anchor.value.col + perRow - 1);
  if (overflow) return { ok: false, error: overflow };

  // **ピンの無い位置は空の名前で持って回し、並べてから落とす** — 回すと位置が
  // 巡るので、先に落とすと向かいの列へ行くピンを数え違える。
  const names = Array.from({ length: chip.positions }, (_, index) =>
    chip.pins.find((pin) => pin.at === index + 1)?.name ?? '');
  return ok({
    ...base,
    kind: 'dip',
    bridges: [],
    // 何も書かれていなければ品名を出す (マイコンボードと同じ)。
    label: base.label ?? (base.value === null ? chip.name : null),
    // 番号 (`K1.4`) でも指せるよう、表の位置を `number` に持たせる。
    pins: dualRowPins(anchor.value, oppositeRow, spun(names, spec.turn))
      .filter((pin) => pin.name !== '')
      .map((pin) => ({ ...pin, number: String(chip.pins.find((one) => one.name === pin.name)?.at ?? '') })),
  });
}

/**
 * 9 ピッチ幅のボードをマップの 1 クリックで置くとき、**向かいの行が無い行 (d〜g) を押した**なら、
 * 同じ側のおすすめの行 (上は b、下は i) へ寄せる。どの行を押しても置ける (Pico と同じ)。
 */
export function boardAnchorRow(rowSpan: number, row: HoleRow): HoleRow {
  if (rowSpan === 7 || acrossGap(row, rowSpan) !== null) return row;
  return ROW_POSITION[row] < ROW_POSITION.f ? 'b' : 'i';
}

/**
 * 溝をまたぐマイコンボード。**列の間は 0.7 インチ (Pico、7 ピッチ) なら上下ブロックの同じ位置の行**
 * (a↔f, b↔g, c↔h, …) にちょうど落ちる。**Tang Nano 9K は 9 ピッチ**で、a↔h・b↔i・c↔j の
 * 3 組だけ (外側の 1 穴を残す b↔i がおすすめ)。
 */
function placeBoard(spec: PartSpec, board: Board, base: PartBase, part: BoardPart): Result<PlacedPart> {
  const anchor = anchorHole(spec, board, part.rowSpan === 7 ? 'pico @ h5' : `${spec.type} @ b5`);
  if (!anchor.ok) return anchor;

  const overflow = rightEdge(spec, board, anchor.value.col + part.pins.length / 2 - 1);
  if (overflow) return { ok: false, error: overflow };

  const oppositeRow = part.rowSpan === 7
    ? HOLE_ROWS[(HOLE_ROWS.indexOf(anchor.value.row) + HOLE_ROWS.length / 2) % HOLE_ROWS.length]
    : acrossGap(anchor.value.row, part.rowSpan);
  if (!oppositeRow) {
    const rows = HOLE_ROWS.filter((row) => acrossGap(row, part.rowSpan) !== null).join('・');
    return fail(
      `部品 ${safeToken(spec.id)}: ${safeToken(spec.type)} は列の間が ${part.rowSpan} ピッチなので ${rows} 行に置きます (b 行と i 行がおすすめ)`,
      spec.line,
    );
  }

  return ok({
    ...base,
    kind: 'board',
    bridges: [],
    // 何も書かれていなければ製品名を出す。図と部品リストに「何を挿すのか」が残る。
    label: base.label ?? (base.value === null ? part.name : null),
    pins: dualRowPins(anchor.value, oppositeRow, spun(part.pins, spec.turn)),
    // SWD のパッドは穴に挿さらない。位置は描く側が点から決める (`render/boardPart.ts`)。
    ...(part.debug === undefined ? {} : { pads: part.debug.pads.map((name) => ({ name, address: null })) }),
  });
}

/** 1 列に並んだヘッダ。ピン名を書けるので、ヘッダ 1 列のモジュールをこれで賄う。 */
function placeSip(spec: PartSpec, board: Board, base: PartBase, pinCount: number): Result<PlacedPart> {
  const anchor = anchorHole(spec, board, 'sip4 @ a20');
  if (!anchor.ok) return anchor;
  // 変換基板に載せた部品 (`sip4` + `3SK291`) は名札を基板のシルクに刷るので、書いても効かない。
  if (base.caption && lookupPinout(modelOf(spec), pinCount)?.chip !== undefined) {
    return fail(`部品 ${safeToken(spec.id)}: 変換基板に載せた部品は名札を基板に刷るので cap= は書けません`, spec.line, `cap=${base.caption.written}`);
  }

  // `pins:` で書いた名前が先。無ければ**型番がピンの名前の表にあれば印字の名前**
  // (`Q1: sip4 @ b3 3SK291` の `Q1.G1`)、それも無ければ番号。
  const printed = spec.pins === null ? lookupPinout(modelOf(spec), pinCount) : null;
  const names = spec.pins ?? printed?.names ?? Array.from({ length: pinCount }, (_, index) => String(index + 1));
  if (names.length !== pinCount) {
    return fail(
      `部品 ${safeToken(spec.id)}: pins は ${pinCount} 本ぶんの名前を書きます (今は ${names.length} 本)`,
      spec.line,
    );
  }

  const overflow = rightEdge(spec, board, anchor.value.col + pinCount - 1);
  if (overflow) return { ok: false, error: overflow };

  // **1 列に並ぶ形の `r180` は名前を逆順にする。** 升は同じで、端が入れ替わる
  // (2 列の形と違って一周にならないので、半周ではなく逆順)。
  const ordered = spec.turn.rotate === 0 ? names : [...names].reverse();
  return ok({
    ...base,
    kind: 'sip',
    bridges: [],
    pins: ordered.map((name, index) => ({
      name,
      address: { kind: 'hole', row: anchor.value.row, col: anchor.value.col + index } satisfies Address,
    })),
  });
}

/**
 * 溝をまたぐ 4 ピンのタクトスイッチ。**同じ側の 2 本は押していなくてもつながっている**ので、
 * その組を bridges で申告する。ここを黙っていると、図から導いたネットリストが実物と食い違う。
 */
function placeSwitch(spec: PartSpec, board: Board, base: PartBase): Result<PlacedPart> {
  const anchor = anchorHole(spec, board, 'button @ e5');
  if (!anchor.ok) return anchor;
  if (anchor.value.row !== 'e' && anchor.value.row !== 'f') {
    return fail(`部品 ${safeToken(spec.id)}: button は溝をまたぐので e 行か f 行に置きます`, spec.line);
  }

  const overflow = rightEdge(spec, board, anchor.value.col + SWITCH_SPAN);
  if (overflow) return { ok: false, error: overflow };

  const { row, col } = anchor.value;
  const oppositeRow: HoleRow = row === 'e' ? 'f' : 'e';
  const leg = (name: string, legRow: HoleRow, legCol: number): PlacedPin => ({
    name,
    address: { kind: 'hole', row: legRow, col: legCol } satisfies Address,
  });

  return ok({
    ...base,
    kind: 'switch',
    pins: [
      leg('1a', row, col),
      leg('1b', row, col + SWITCH_SPAN),
      leg('2a', oppositeRow, col),
      leg('2b', oppositeRow, col + SWITCH_SPAN),
    ],
    bridges: [['1a', '1b'], ['2a', '2b']],
  });
}

function resolveHole(text: string, board: Board, line: number): Result<Address> {
  const address = parseAddress(text);
  if (!address) return fail(`穴番地として読めません: ${safeToken(text)} (a5 や +t5 のように書きます)`, line, text);
  // **ピンは穴に挿す。** 交点の間 (`b5c3`) を書けるのは注釈だけで、部品と配線は
  // 交点そのものを指す — 間に挿せる穴は実物に無い。
  if (!isCrossing(address)) {
    return fail(`穴の間には挿せません: ${safeToken(text)} (交点の間を書けるのは注釈だけです)`, line, text);
  }
  const reason = offBoardReason(board, address);
  if (reason) return fail(reason, line);
  return ok(address);
}
