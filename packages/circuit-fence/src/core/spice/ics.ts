/**
 * よく使う IC のモデル。**自分で書いた、代表値の簡単なモデルで、メーカーの SPICE モデルの写しではない。**
 *
 * 数はデータシートの標準値 (25 ℃) から採った。出どころは表の行ごとに書く。表に標準値が無く、こちらで決めた数は「仮」と書く。
 * 電源の足を持ち、出力は電源で振り切れる。電源の電流 (自分の消費と、負荷へ流す分) も電源の足から流れる。
 *
 * どれにも無い物: 入力のバイアス電流とオフセット電圧、入力の電圧の範囲、温度、熱による保護、雑音。
 *
 * 式は `min` `max` `abs` `tanh` `sqrt` だけで書く (`?:` は LTspice で読めない)。
 */

/** `.subckt` 1 つ。`pins` は足の名前の並び (呼ぶ側がこの順に節点を並べる)。 */
export type Subcircuit = { readonly name: string; readonly pins: readonly string[]; readonly body: readonly string[] };

const subcircuit = (name: string, pins: readonly string[], body: readonly string[]): Subcircuit => ({ name, pins, body });

/** 0〜1 に切りそろえる式。 */
const unit = (text: string): string => `min(max(${text},0),1)`;

export type AmpModel = {
  /** 電圧の利得 (倍)、利得 1 の周波数 (Hz)、スルーレート (V/s)。 */
  readonly gain: number;
  readonly gbw: number;
  readonly slew: number;
  /** 出力が届かない幅 (V)。電源の + 側と − 側。 */
  readonly high: number;
  readonly low: number;
  /** 出力の電流の上限 (A)。吐き出す側と吸い込む側。 */
  readonly source: number;
  readonly sink: number;
  /** − 側の電源の近く (0.2 V まで) で吸い込める電流。書かなければ、どこでも `sink`。 */
  readonly weakSink?: number;
  /** 1 回路の消費電流 (A)。 */
  readonly quiescent: number;
};

/** 足の名前。`channels` は回路ごと。`idle` は、つないであってもモデルに効かない足 (`NC`)。 */
export type AmpChip = {
  readonly amp: AmpModel;
  readonly plus: string;
  readonly minus: string;
  readonly channels: readonly { readonly inp: string; readonly inn: string; readonly out: string }[];
};

/** TI SLOS068AB (LM358) の 5.7 節。VS − 1.5 V・5 mV は VS = 5 V、30 mA・20 mA は VS = 15 V、30 µA は出力 200 mV のときの標準値。 */
const LM358: AmpModel = { gain: 1e5, gbw: 0.7e6, slew: 0.3e6, high: 1.5, low: 5e-3, source: 30e-3, sink: 20e-3, weakSink: 30e-6, quiescent: 350e-6 };
/** TI SLOS066AE (LM324) の 6.7・6.10 節。消費電流は 4 回路で 0.7 mA。 */
const LM324: AmpModel = { gain: 1e5, gbw: 1.2e6, slew: 0.5e6, high: 1.5, low: 5e-3, source: 30e-3, sink: 20e-3, weakSink: 30e-6, quiescent: 175e-6 };
/** TI SLOS080W (TL07xC) の 5.8・5.9 節。±15 V で ±13.5 V。出力の電流の上限は TL07xC の表に無いので、TL07xH の 26 mA を使う (仮)。 */
const TL07X: AmpModel = { gain: 2e5, gbw: 5.25e6, slew: 20e6, high: 1.5, low: 1.5, source: 26e-3, sink: 26e-3, quiescent: 1.4e-3 };

/**
 * TI SNOSC25D (LM741) の 6.5 節。±15 V で 200 V/mV・±14 V (10 kΩ)・0.5 V/µs・25 mA・1.7 mA。
 * 帯域は LM741A にしか無いので、同じ表の注の式 (0.35 / 立ち上がり 0.3 µs) で出した (仮)。
 */
const LM741: AmpModel = { gain: 2e5, gbw: 1.17e6, slew: 0.5e6, high: 1, low: 1, source: 25e-3, sink: 25e-3, quiescent: 1.7e-3 };
/** TI SLOS075K (NE5532) の 5.5・5.6 節。12 MHz・5 V/µs・38 mA、消費電流は 2 回路で 6 mA。出力の振れ幅は表に無いので 2 V とした (仮)。 */
const NE5532: AmpModel = { gain: 1e5, gbw: 12e6, slew: 5e6, high: 2, low: 2, source: 38e-3, sink: 38e-3, quiescent: 3e-3 };
/**
 * 日清紡マイクロデバイス NJM4556A (2025-03-06) の ±15 V の表。100 dB・8 MHz・3 V/µs・±13.5 V (2 kΩ)、消費電流は 2 回路で 9 mA。
 * 電流の上限は表に無いので、150 Ω の負荷で表の ±11 V になる 0.1 A とした (仮)。
 */
const NJM4556A: AmpModel = { gain: 1e5, gbw: 8e6, slew: 3e6, high: 1.5, low: 1.5, source: 0.1, sink: 0.1, quiescent: 4.5e-3 };

/** 型番の分からない `opamp`。出力は電源いっぱいまで振れ、スルーレートと電流の上限は無いのと同じ。 */
export const PLAIN_AMP: AmpModel = { gain: 1e5, gbw: 1e6, slew: 1e9, high: 0, low: 0, source: 1, sink: 1, quiescent: 0 };

const pair = (out: string, inn: string, inp: string): AmpChip['channels'][number] => ({ inp, inn, out });

/** 鍵は部品カードの代表の型番 (`LM358P` `LM2904` も `LM358` に当たる)。 */
export const AMPS: Readonly<Record<string, AmpChip>> = {
  LM358: { amp: LM358, plus: 'V+', minus: 'V-', channels: [pair('OUT1', 'IN1-', 'IN1+'), pair('OUT2', 'IN2-', 'IN2+')] },
  LM324: {
    amp: LM324, plus: 'VCC+', minus: 'VCC-',
    channels: ['1', '2', '3', '4'].map((at) => pair(`${at}OUT`, `${at}IN-`, `${at}IN+`)),
  },
  TL071: { amp: TL07X, plus: 'VCC+', minus: 'VCC-', channels: [pair('OUT', 'IN-', 'IN+')] },
  TL072: { amp: TL07X, plus: 'VCC+', minus: 'VCC-', channels: ['1', '2'].map((at) => pair(`${at}OUT`, `${at}IN-`, `${at}IN+`)) },
  LM741: { amp: LM741, plus: 'V+', minus: 'V-', channels: [pair('OUT', 'IN-', 'IN+')] },
  NE5532: { amp: NE5532, plus: 'VCC+', minus: 'VCC-', channels: ['1', '2'].map((at) => pair(`${at}OUT`, `${at}IN-`, `${at}IN+`)) },
  NJM4556A: { amp: NJM4556A, plus: 'V+', minus: 'V-', channels: ['A', 'B'].map((at) => pair(`${at}OUT`, `${at}IN-`, `${at}IN+`)) },
};

/** オペアンプの出力の抵抗 (仮。帰還を掛けると見えなくなる)。 */
const AMP_OHMS = 10;
/** 入力の段の電流の利得。大きさは自由で、ほかの数はこれに合わせて決まる。 */
const AMP_GM = 1e-3;

/** オペアンプとレギュレーターの出力に付ける容量 (F)。無いと、時間波形の速い縁で刻みが詰まりすぎて止まる (555 は `Ch` で縁がゆるいので要らない)。 */
const PIN_FARADS = '10p';

/** 0 より大きい分。**角を `width` (V) ほど丸める** — 無負荷の出力は、ちょうど流すと止めるの境で落ち着くので、角があると動作点が解けない。 */
const positive = (text: string, width = 1e-3): string => `(0.5*((${text})+sqrt((${text})*(${text})+${Number((width * width).toPrecision(3))})))`;
/** 電圧の差を抵抗で割った電流。`limit` に、角を付けずに近づく。 */
const limited = (volts: string, limit: number): string => `${positive(volts)}/${AMP_OHMS}/(1+${positive(volts)}/${Number((AMP_OHMS * limit).toPrecision(6))})`;

/**
 * オペアンプ 1 回路。1 次のポール `p` を電源の内側で止め (止めないと、振り切れた後の戻りが遅れる)、電流に上限のある出力の段で出す。
 * 出力の電流は、吐く分が `vp` から、吸う分が `vn` へ流れる。`weakSink` のある物は、− 側の電源から 0.6 V までは弱くしか吸えない。
 */
export function opAmp(name: string, amp: AmpModel, quiet = ''): Subcircuit {
  const farads = Number((AMP_GM / (2 * Math.PI * amp.gbw)).toPrecision(6));
  const drive = Number((amp.slew * farads).toPrecision(6));
  // 止める強さ: 入力の段の電流が全部流れても 10 mV しか越えない。
  const stop = Number((100 * Math.min(drive, 10 * AMP_GM)).toPrecision(6));
  const sinks = amp.weakSink === undefined
    ? [`Bsnk out vn I=${limited('V(out)-V(p)', amp.sink)}`]
    : [`Bsnk out vn I=${limited('V(out)-max(V(p),V(vn)+0.6)', amp.sink)}`, `Bwk out vn I=${positive('V(out)-V(p)')}/${Number((0.2 / amp.weakSink).toPrecision(3))}`];
  return subcircuit(name, ['inp', 'inn', 'vp', 'vn', 'out'], [
    `Bin 0 p I=${drive}*tanh(${Number((AMP_GM / drive).toPrecision(6))}*V(inp,inn))`,
    'Bmid mid 0 V=(V(vp)+V(vn))/2',
    `Rp p mid ${amp.gain / AMP_GM}${quiet}`,
    `Cp p 0 ${farads}`,
    `Bstop p 0 I=${stop}*(max(V(p)-V(vp)+${amp.high},0)+min(V(p)-V(vn)-${amp.low},0))`,
    `Bsrc vp out I=${limited('V(p)-V(out)', amp.source)}`,
    ...sinks,
    `Cout out vn ${PIN_FARADS}`,
    ...(amp.quiescent === 0 ? [] : [`Biq vp vn I=${amp.quiescent}*${unit('V(vp,vn)')}`]),
  ]);
}

/** 555 の、電源の電圧 `V(vcc,gnd)` で変わる数は式で書く。 */
type TimerModel = {
  /** 電源を 3 つに分ける抵抗。 */
  readonly divider: number;
  /** H の出力が電源から下がる幅 (V)、H と L の出力の抵抗、放電の足の抵抗。 */
  readonly drop: number;
  readonly highOhms: string;
  readonly lowOhms: string;
  readonly discharge: number;
  readonly reset: number;
  /** 分ける抵抗の分を除いた消費電流。 */
  readonly quiescent: string;
};

/**
 * TI SLFS022K (NE555) の電気的特性の標準値から: H は VCC − 1.7 V (100 mA)、L は 0.1 V (10 mA)・0.4 V (50 mA)、
 * 放電は 0.15 V (8 mA)、RESET は 0.7 V、消費電流は L で 3 mA (5 V)・10 mA (15 V)、H で 1 mA 少ない。無負荷の H の下がり 1.3 V は仮。
 */
const NE555: TimerModel = {
  divider: 5e3, drop: 1.3, highOhms: '4', lowOhms: '9', discharge: 18, reset: 0.7,
  quiescent: 'max(0.633e-3*V(vcc,gnd)-0.5e-3-1e-3*V(h),0)',
};
/**
 * TI SLFS043K (TLC555) の 5 V と 15 V の表の標準値から: H は VDD − 0.2 V (5 V・1 mA)・14.2 V (15 V・10 mA)、
 * L は 0.21 V (5 V・8 mA)・1.28 V (15 V・100 mA)、放電は 0.77 V (15 V・100 mA)、RESET は 1.1 V、消費電流は 180 µA (5 V)・235 µA (15 V)。
 * 電源を分ける抵抗の値は表に無い (仮)。
 */
const TLC555: TimerModel = {
  divider: 100e3, drop: 0, highOhms: '(1e3/max(V(vcc,gnd),1)+10)', lowOhms: '(100/max(V(vcc,gnd),1)+6)', discharge: 7.7, reset: 1.1,
  quiescent: `(152e-6*${unit('V(vcc,gnd)')}+2.2e-6*max(V(vcc,gnd),0))`,
};
/** 電源の足の名前と一緒に。 */
export const TIMERS: Readonly<Record<string, { readonly timer: TimerModel; readonly power: string }>> = {
  NE555: { timer: NE555, power: 'VCC' },
  TLC555: { timer: TLC555, power: 'VDD' },
};

/** 555 の足。`CONT` と `DISCH` は、つないでいなくてもよい。 */
export const TIMER_PINS = ['GND', 'TRIG', 'OUT', 'RESET', 'CONT', 'THRES', 'DISCH'] as const;

/**
 * 555。**覚える所は、滞り (ヒステリシス) のある `SW` 1 つ** (`w` が +10 を越えると H、−10 を下回ると L、間なら前のまま)。
 *
 * - 容量と式だけで組むと、刻みが粗いときに H と L の間で釣り合ったまま止まる。`SW` は状態が 2 つしか無く、
 *   ngspice が切り替わりの手前で刻みを詰める。そのため `w` は TRIG と THRES の間を**なめらかに**動く式にする
 * - **直流 (動作点・`dc`) では覚えない** (`st` = 1 の間)。TRIG が低ければ H、そうでなければ L とする。無安定の回路には直流の答えが無いので、
 *   TRIG のしきい値のすぐ下でつり合い、時間を回し始めた所 (`st` = 0) から H で発振が始まる
 * - RESET が最優先、次が TRIG、最後が THRES
 */
export function timer555(name: string, { divider, drop, highOhms, lowOhms, discharge, reset, quiescent }: TimerModel, quiet = ''): Subcircuit {
  const over = (node: string): string => `max(V(${node}),0)`;
  const under = (node: string): string => `max(-V(${node}),0)`;
  return subcircuit(name, ['gnd', 'trig', 'out', 'reset', 'cont', 'thres', 'disch', 'vcc'], [
    `R1 vcc cont ${divider}${quiet}`, `R2 cont tap ${divider}${quiet}`, `R3 tap gnd ${divider}${quiet}`,
    'Vst st 0 PWL(0 1 1n 0)',
    // しきい値を越えた分: a は TRIG が下へ、b は THRES が上へ。n は RESET が効いていないか。
    'Ba a 0 V=V(tap)-V(trig)',
    'Bb b 0 V=V(thres)-V(cont)',
    `Bn n 0 V=${unit(`(V(reset,gnd)-${reset})*1e3+0.5`)}`,
    `Bw w 0 V=V(n)*(10*(${under('b')}-${under('a')}+${over('a')})/(${under('b')}+abs(V(a))+1e-9)`
      + `+${over('a')}-${over('b')}*(1-${unit('V(a)*1e3')}))-(1-V(n))*11`,
    'Vone one 0 1',
    'Sq one q w 0 LATCH OFF',
    `Rq q 0 10k${quiet}`,
    `Bh hh 0 V=V(st)*V(n)*${unit('V(a)*50')}+(1-V(st))*V(q)`,
    // 出力の動く速さ (データシートの立ち上がりは 100 ns)。
    `Rh hh h 1k${quiet}`, 'Ch h 0 50p',
    // H と L が同時に開かないように、真ん中では両方閉じる。
    `Bup vcc out I=${unit('2*V(h)-1')}*max(V(vcc)-${drop}-V(out),0)/${highOhms}`,
    `Bdown out gnd I=${unit('1-2*V(h)')}*V(out,gnd)/${lowOhms}`,
    // 3 乗は、直流の式を解きやすくするため (開きかけの所をゆるくする)。
    `Bdis disch gnd I=${unit('1-V(h)')}*${unit('1-V(h)')}*${unit('1-V(h)')}*V(disch,gnd)/${discharge}`,
    `Rout out gnd 1e6${quiet}`, `Rdis disch gnd 1e9${quiet}`,
    `Biq vcc gnd I=${quiescent}`,
    '.model LATCH SW(VT=0 VH=10 RON=1 ROFF=1e9)',
  ]);
}

export type RegulatorModel = {
  /** 出力 (固定) か、OUT と ADJ の間 (可変) の電圧。 */
  readonly volts: number;
  readonly adjustable: boolean;
  /** 出力の抵抗、入力の変化が出力に出る割合、要る入出力の差 (V)、電流の上限 (A)、消費電流 (可変では ADJ から出る電流)。 */
  readonly ohms: number;
  readonly line: number;
  readonly dropout: number;
  readonly limit: number;
  readonly quiescent: number;
};

/**
 * - 78xx: TI SLVS056P。負荷の変化 15 mV (5 mA〜1.5 A)、入出力の差 2 V (1 A)、消費 4.2 mA、山の電流 2.2 A、リプル除去 78 dB (5 V)・71 dB (12 V)・70 dB (15 V)
 * - 78Lxx: TI SLVS010X。1〜100 mA で 15 mV (5 V)、差 1.7 V、消費 3.8 mA、リプル除去 49 dB (5 V)・45 dB (9 V)・42 dB (12 V)。
 *   電流の上限は表に無いので 200 mA とした (仮)
 */
function fixed(volts: number, small: boolean): RegulatorModel {
  return small
    ? { volts, adjustable: false, ohms: 0.15, line: Number((volts * 6.8e-4).toPrecision(3)), dropout: 1.7, limit: 0.2, quiescent: 3.8e-3 }
    : { volts, adjustable: false, ohms: 0.01, line: Number((volts * 2.4e-5).toPrecision(3)), dropout: 2, limit: 2.2, quiescent: 4.2e-3 };
}
/** TI SLVS044Z。1.25 V、ADJ 50 µA、入力の変化 0.01 %/V、負荷の変化 0.1 % (10 mA〜1.5 A)、上限 2.2 A。入出力の差 2 V は、下限の推奨 3 V とグラフから (仮)。 */
const LM317: RegulatorModel = { volts: 1.25, adjustable: true, ohms: 1e-3, line: 1.25e-4, dropout: 2, limit: 2.2, quiescent: 50e-6 };

/** データシートに標準値の表がある並びだけ (`78M05` `7905` は引かない)。 */
const FIXED = /^(?:[A-Z]{1,3})?78(L?)(05|06|08|09|10|12|15|18|24)[A-Z]*$/;

/** 型番から三端子レギュレーターのモデルを引く。`name` は `.subckt` の名前にも使う。 */
export function regulatorOf(model: string): { readonly name: string; readonly regulator: RegulatorModel } | null {
  const upper = model.toUpperCase();
  const [, small, volts] = FIXED.exec(upper) ?? [];
  if (volts !== undefined) return { name: `78${small ?? ''}${volts}`, regulator: fixed(Number(volts), small === 'L') };
  return /^LM317(T|MP)?$/.test(upper) ? { name: 'LM317', regulator: LM317 } : null;
}

/**
 * 三端子レギュレーター。OUT の電圧と目標の差に比例した電流を IN から流す (吸い込みはしない)。目標は、入力から `dropout` を引いた所で頭打ち。
 * 速さは無い (いつでも即座に追う)。
 */
export function regulator(name: string, { volts, adjustable, ohms, line, dropout, limit, quiescent }: RegulatorModel, quiet = ''): Subcircuit {
  // 目標の基準にする入出力の差 (データシートの試験の条件の 5 V)。
  const target = `min(${volts}+${line}*(V(in,ref)-${adjustable ? 'V(out,ref)' : volts}-5),V(in,ref)-${dropout})`;
  return subcircuit(name, ['in', 'ref', 'out'], [
    // 丸める幅は、無負荷で 0.5 mA ほど流れる幅。
    `Bdiff d 0 V=${target}-V(out,ref)`,
    `Bpass in out I=min(${positive('V(d)', ohms * 1e-3)}/${ohms},${limit})`,
    `Biq in ref I=${quiescent}*${unit('V(in,ref)')}`,
    `Rout out ref ${adjustable ? '1e6' : '1e5'}${quiet}`,
    `Cout out ref ${PIN_FARADS}`,
  ]);
}
