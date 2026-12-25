/**
 * 探す言葉の読み方。`fence_parts` `fence_examples` `fence_guide` が同じ物を使う。
 *
 * 手引き・例・部品の表は日本語で書いてあり、AI は英語でも探す (`opamp` `LED switch` `wires`)。書いた字がそのまま
 * 並ぶ所だけを探すと、どちらも空振りになる。**手で書いた言い換えの表だけ**で、似た字を当て推量で拾うことはしない
 * (同じ言葉はいつも同じ結果)。
 */

/** 比べる形。全角と半角、大文字と小文字、長音の有無 (センサー / センサ) を揃える。 */
export const fold = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/(?<=[ァ-ヶ])ー(?![ァ-ヶー])/gu, '');

/** 空白とハイフンを除いた形 (`N チャネル` と `nチャネル`、`LM-358` と `lm358` を同じにする)。 */
export const squeeze = (text: string): string => fold(text).replace(/[\s\-_・]+/gu, '');

/** 1 行が 1 組。同じ組の言葉は、どれで探してもほかに当たる。フェンスに書く種類の名前 (`ecap` `spdt`) も入れておく。 */
const GROUPS: readonly (readonly string[])[] = [
  // 受動部品
  ['resistor', 'resistance', '抵抗', '抵抗器'], ['capacitor', 'cap', 'コンデンサ', 'キャパシタ'], ['ecap', 'electrolytic capacitor', 'electrolytic', '電解コンデンサ', '電解'],
  ['inductor', 'coil', 'コイル', 'インダクタ'], ['potentiometer', 'pot', 'trimmer', 'trimpot', 'variable resistor', '可変抵抗', '半固定抵抗', 'ポテンショメータ', 'ボリューム'],
  ['capacitor-var', 'variable capacitor', 'バリコン', '可変コンデンサ'], ['transformer', 'トランス', '変圧器'], ['transformer-ct', 'center tap', 'centre tap', 'center tapped', 'センタータップ', '中点タップ', '中点'],
  ['crystal', 'quartz', 'xtal', '水晶', '水晶振動子'], ['fuse', 'ヒューズ'], ['ferrite-bead', 'ferrite bead', 'フェライトビーズ'], ['ceramic-filter', 'ceramic filter', 'セラミックフィルタ'],
  ['thermistor', 'サーミスタ'], ['varistor', 'バリスタ'], ['photoresistor', 'ldr', 'cds', 'cdsセル', '光導電セル'],
  // 半導体
  ['diode', 'ダイオード', '整流ダイオード'], ['led', 'light emitting diode', '発光ダイオード'], ['zener', 'zener diode', 'ツェナー', 'ツェナーダイオード'], ['schottky', 'schottky diode', 'ショットキー', 'ショットキーバリアダイオード'],
  ['photodiode', 'フォトダイオード'], ['varicap', 'varactor', 'バリキャップ'], ['phototransistor', 'フォトトランジスタ'], ['photocoupler', 'optocoupler', 'opto coupler', 'フォトカプラ'],
  ['transistor', 'bjt', 'トランジスタ'], ['npn'], ['pnp'], ['mosfet', 'fet'], ['jfet', '接合型fet'], ['n channel', 'nch', 'nチャネル', 'nチャンネル'], ['p channel', 'pch', 'pチャネル', 'pチャンネル'],
  ['nmos', 'n channel mosfet', 'nch mosfet', 'nチャネルmosfet', 'nチャンネルmosfet'], ['pmos', 'p channel mosfet', 'pch mosfet', 'pチャネルmosfet', 'pチャンネルmosfet'],
  ['thyristor', 'scr', 'サイリスタ'], ['triac', 'トライアック'], ['nigbt', 'igbt'],
  ['red', '赤', '赤色'], ['green', '緑', '緑色'], ['blue', '青', '青色'], ['yellow', '黄', '黄色'], ['white', '白', '白色'], ['full color', 'rgb', 'フルカラー'],
  // IC
  ['dual', 'デュアル', '2回路', '×2'], ['quad', '4回路', '×4'], ['low noise', '低雑音', 'ローノイズ'], ['high speed', 'fast', '高速'], ['high frequency', 'rf', '高周波'], ['negative', '負電圧'], ['darlington', 'ダーリントン'],
  ['opamp', 'op amp', 'operational amplifier', 'オペアンプ', '演算増幅器'], ['amplifier', 'amp', 'アンプ', '増幅'], ['comparator', 'コンパレータ'], ['timer', 'タイマ'],
  ['regulator', 'voltage regulator', 'linear regulator', 'レギュレータ', '三端子レギュレータ', '3端子レギュレータ', '三端子'], ['adjustable', '可変'], ['reference', '基準電圧'],
  ['counter', 'カウンタ'], ['shift register', 'シフトレジスタ'], ['flip flop', 'flipflop', 'フリップフロップ'], ['latch', 'ラッチ'], ['decoder', 'デコーダ'], ['multiplexer', 'mux', 'マルチプレクサ', 'データセレクタ'],
  ['adder', '加算器'], ['buffer', 'バッファ'], ['inverter', 'インバータ', 'not ゲート'], ['gate', 'ゲート'], ['logic gate', '論理ゲート'], ['schmitt', 'schmitt trigger', 'シュミット', 'シュミットトリガ'],
  ['analog switch', 'アナログスイッチ'], ['memory', 'ram', 'sram', 'メモリ'], ['adc', 'a/d', 'ad変換', 'a/d変換'], ['dac', 'd/a', 'da変換', 'd/a変換'], ['mixer', 'ミキサ'], ['h bridge', 'hブリッジ', 'motor driver', 'モータドライバ'],
  ['oscillator', 'oscillation', '発振', '発振器'], ['microcontroller', 'mcu', 'マイコン', 'マイコンボード'], ['isolator', 'アイソレータ', '絶縁'], ['level shifter', 'レベル変換'],
  // センサー・機構・コネクター
  ['sensor', 'センサ'], ['temperature', '温度'], ['humidity', '湿度', '温湿度'], ['distance', 'ultrasonic', '距離', '超音波'], ['hall', 'ホール', 'ホールセンサ'], ['motion', 'pir', '人感', '焦電'],
  ['stepper', 'stepping motor', 'ステッピングモータ', 'ステッピング'], ['servo', 'サーボ'], ['motor', 'モータ'], ['relay', 'リレー'], ['buzzer', 'ブザー'], ['speaker', 'スピーカ'], ['speaker-piezo', 'piezo speaker', 'piezo sounder', '圧電スピーカ', '圧電サウンダ'], ['mic', 'microphone', 'マイク'], ['earphone', 'イヤホン'], ['earphone-crystal', 'crystal earphone', 'ceramic earphone', 'piezo earphone', 'クリスタルイヤホン', 'セラミックイヤホン', '圧電イヤホン'],
  ['encoder', 'rotary encoder', 'エンコーダ', 'ロータリーエンコーダ'], ['lamp', 'bulb', 'light bulb', 'ランプ', '豆電球', '電球'], ['antenna', 'アンテナ'], ['display', '表示'], ['seg7', '7 segment', 'seven segment', '7セグ', '7セグメント'],
  ['switch', 'スイッチ'], ['button', 'push button', 'pushbutton', 'tactile switch', 'tact switch', '押しボタン', 'タクトスイッチ', 'ボタン'], ['spdt', '切り替えスイッチ', 'トグルスイッチ', 'toggle switch'], ['slide-switch', 'slide switch', 'スライドスイッチ'], ['dip-switch4', 'dip switch', 'ディップスイッチ', 'dipスイッチ'],
  ['jack', 'ジャック'], ['connector', 'コネクタ'], ['terminal2', 'terminal block', 'screw terminal', 'ターミナルブロック', '端子台'], ['usb-c', 'type c', 'usb type c'], ['sma'],
  // 電源と計器
  ['battery', '電池', 'バッテリ', '乾電池'], ['power supply', 'supply', '電源'], ['vsource', 'voltage source', 'dc source', '電圧源', '直流電源'], ['sine', 'ac source', 'signal source', 'signal generator', 'function generator', '信号源', '交流電源'], ['isource', 'current source', '電流源', '定電流源'], ['solar', 'solar cell', 'solar panel', '太陽電池'],
  ['ground', 'gnd', 'グラウンド', 'アース'], ['port', 'terminal', '端子'], ['ammeter', 'current meter', '電流計'], ['voltmeter', '電圧計'], ['oscilloscope', 'scope', 'オシロ', 'オシロスコープ'], ['probe', 'プローブ'], ['wireless', 'radio module', '無線'], ['charger', 'charging', '充電'],
  // 回路
  ['filter', 'フィルタ'], ['low pass', 'lowpass', 'low pass filter', 'lpf', 'ローパス', 'ローパスフィルタ', '低域通過'], ['high pass', 'highpass', 'high pass filter', 'hpf', 'ハイパス', 'ハイパスフィルタ', '高域通過'], ['band pass', 'bandpass', 'band pass filter', 'bpf', 'バンドパス', 'バンドパスフィルタ', '帯域通過'], ['notch', 'ノッチ'],
  ['voltage divider', 'divider', '分圧', '分圧回路'], ['rectifier', 'rectification', '整流'], ['half wave', '半波'], ['full wave', '全波'], ['bridge', 'ブリッジ'], ['smoothing', '平滑'], ['resonance', 'resonant', 'resonator', '共振'], ['impedance matching', 'matching', '整合'],
  ['inverting amplifier', '反転増幅'], ['non inverting amplifier', 'noninverting amplifier', '非反転増幅'], ['voltage follower', 'follower', 'ボルテージフォロワ', 'フォロワ'], ['common emitter', 'エミッタ接地'], ['common source', 'ソース接地'], ['emitter follower', 'エミッタフォロワ'], ['differential', '差動'], ['multivibrator', 'マルチバイブレータ'], ['astable', '無安定'], ['monostable', 'one shot', '単安定'],
  ['blink', 'blinking', 'blinker', 'flasher', '点滅', 'lチカ'], ['step response', 'ステップ応答'], ['frequency response', '周波数応答', '周波数特性'], ['bode', 'ボード線図'], ['pull up', 'pullup', 'プルアップ'], ['pull down', 'pulldown', 'プルダウン'], ['decoupling', 'bypass', 'バイパス', 'パスコン', 'デカップリング'], ['buck', 'step down', '降圧'], ['boost', 'step up', '昇圧'], ['audio', 'オーディオ', '音声'],
  ['voltage', '電圧'], ['current', '電流'], ['power', '電力', '電源'], ['noise', 'ノイズ', '雑音'], ['distortion', 'harmonic', 'harmonics', 'ひずみ', '高調波'], ['modulation', '変調'], ['pulse', 'パルス'], ['waveform', 'wave', '波形'], ['square wave', '方形波', '矩形波'], ['sine wave', '正弦波'], ['frequency', '周波数'], ['time constant', '時定数'],
  ['monostable', 'one shot', '単安定', 'ワンショット'], ['transient', 'time domain', 'tran', '時間波形', '過渡'], ['ac analysis', 'ac sweep', 'ac dec', '周波数特性'], ['operating point', 'dc analysis', 'bias point', '動作点'], ['gain', '利得'], ['phase', 'phase shift', '位相'], ['delay', '遅れ'], ['lissajous', 'xy', 'リサージュ'], ['hysteresis', 'ヒステリシス'], ['charging', 'charge', '充電'], ['ripple', 'リップル'], ['clipper', 'clipping', 'クリッパ'], ['noise floor', 'ノイズフロア'], ['window', '窓関数', '窓'], ['smith', 'smith chart', 'スミスチャート', 'スミス'], ['transmission line', 'microstrip', 'tline', '線路', '伝送線路', 'マイクロストリップ'], ['coupled line', '結合線路'], ['stub', 'スタブ'], ['shunt', '並列'], ['series', '直列'], ['iv curve', 'i v curve', 'i v', '電圧電流特性', '特性'], ['plot', 'curve', 'グラフ', '曲線'], ['radio', 'ラジオ'], ['detector', '検波'], ['clock', 'クロック'],
  // フェンスの書き方
  ['symbol', 'symbols', '記号'], ['arrow', 'arrows', '矢', '矢印'], ['theme', 'themes', 'テーマ'], ['grid', 'グリッド'], ['diagonal', '斜め'], ['bend', 'bends', '折れた', '折れる'], ['multiple', 'sheets', '複数', '2枚', '複数枚'], ['smd', 'surface mount', '面実装'], ['parts list', 'bom', '部品表', '部品リスト'], ['font', '字の大きさ', '字体'], ['japanese', '日本語'], ['box', 'frame', '枠'],
  ['parts', 'part', 'component', 'components', '部品'], ['wires', 'wire', 'wiring', '配線', '線', 'ジャンパ', '実体配線'], ['detour', 'routing hint', '迂回', '迂回ヒント', 'よけ方'], ['notes', 'note', 'annotation', 'annotations', 'comment', 'text', '注釈'], ['title', 'caption', '題', '題名'], ['style', 'appearance', '見た目'], ['color', 'colour', 'colors', '色'],
  ['board', '基板', 'ボード'], ['pin', 'pins', 'ピン'], ['pin name', 'pin names', 'pinout', 'ピンの名前'], ['label', 'labels', 'ラベル', '名札'], ['value', 'values', '値'], ['unit', 'units', '単位'], ['address', 'coordinate', 'coordinates', 'position', '番地', '座標'], ['net', 'nets', 'ネット'], ['orientation', 'direction', 'rotate', 'rotation', '向き', '回す'], ['polarity', '極性'],
  ['two terminal', '2 terminal', '2端子', '二端子'], ['multi terminal', '多端子'], ['one terminal', '1端子', '一端子'], ['checklist', '点検表', '点検'], ['layout', 'placement', '配置', '置き方'], ['conventions', 'convention', 'style guide', '流儀'], ['device', 'instrument', 'external device', '機器', '計器', 'ボード外の機器'], ['rail', 'rails', 'power rail', 'power rails', '電源レール', 'レール'],
  ['hole', 'holes', '穴'], ['axis', 'axes', '軸'], ['scale', '目盛り', '目盛', '尺度'], ['marker', 'markers', 'マーカ'], ['cursor', 'cursors', 'カーソル'], ['trigger', 'トリガ'], ['channel', 'channels', 'チャンネル'], ['trace', 'traces', 'トレース'], ['sweep', '掃引'], ['decode', 'decoder', '読み解き', 'デコード'], ['bus', 'バス'], ['simulation', 'simulate', 'spice', 'シミュレーション', '計算'], ['analysis', '解析'], ['model', 'モデル'],
  ['error', 'errors', 'エラー'], ['pitfall', 'pitfalls', 'common mistakes', 'gotchas', '落とし穴', 'よく踏むところ'], ['example', 'examples', '例'], ['size', 'dimensions', '大きさ', '寸法'], ['solder', 'soldering', '半田', 'はんだ'], ['back side', 'solder side', '半田面', '裏面'], ['crossing', 'crossover', '交差'], ['jumper', 'ジャンパ線'], ['junction', 'dot', '交点', '接続点'],
];

/** 広い言葉 → それに入る物。**片方向** (`transistor` は `npn` に当たるが、`npn` で探して `pnp` の例は出さない)。 */
const NARROWER: Readonly<Record<string, readonly string[]>> = {
  transistor: ['npn', 'pnp', 'nmos', 'pmos', 'njfet', 'pjfet', 'nmos-e', 'pmos-e'],
  mosfet: ['nmos', 'pmos', 'nmos-e', 'pmos-e', 'nmos-d', 'pmos-d', 'nmos-dg'],
  jfet: ['njfet', 'pjfet'],
  'logic gate': ['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'not'],
  gate: ['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'not'],
  switch: ['button', 'spdt', 'slide-switch', 'switch-nc', 'button-nc', 'dip-switch4', 'dip-switch8'],
  capacitor: ['ecap', 'capacitor-var'],
  diode: ['zener', 'schottky', '1N4148', '1N4007'],
  opamp: ['LM358', 'LM324', 'LM741', 'TL071', 'TL072', 'NE5532', 'MCP6002', 'NJM4556A'],
  'power supply': ['battery', 'vsource', 'dc'],
  vsource: ['battery', 'dc'],
  transformer: ['transformer-ct', 'transformer-ct2'],
  sensor: ['photoresistor', 'thermistor', 'LM35', 'phototransistor'],
  microcontroller: ['pico', 'pico-w', 'pico2', 'pico2-w'],
  usb: ['usb-a', 'usb-c'],
};

const phrase = (text: string): string => fold(text).replace(/[\s\-_]+/gu, ' ').trim();
const DICTIONARY: ReadonlyMap<string, readonly string[]> = GROUPS.flatMap((group) => group.map((word) => [word, group] as const))
  .reduce((map, [word, group]) => map.set(phrase(word), [...new Set([...(map.get(phrase(word)) ?? []), ...group])]), new Map<string, readonly string[]>());
const LONGEST = Math.max(...[...DICTIONARY.keys()].map((word) => word.length));
const JAPANESE = /[ぁ-ゖァ-ヶー一-鿿]/u;
const LATIN = /^[!-~]+/;
/** 語のつなぎ。読み飛ばす。 */
const JOINT = /^(?:[のをがはにでとやへも]|する|した|した?い|使う|つきの?|付きの?|回路|について)$/u;
/** 何語まで続けて 1 つの言い回しと見るか (`n channel mosfet`)。 */
const PHRASE_WORDS = 3;

/** 探す言葉の 1 つ。中のどれかに当たればよい。先頭は書いたままの字。 */
export type Sought = readonly string[];

/** 続けて書いた日本語 (`赤色LEDの点滅`) を、表にある長い言葉から順に切る。表に無い所は、書いたままの字で 1 語。 */
function cut(token: string): Sought[] {
  const found: Sought[] = [];
  let [rest, missed] = [token, ''];
  const flush = (): void => {
    if (missed !== '' && !JOINT.test(missed)) found.push([missed]);
    missed = '';
  };
  while (rest !== '') {
    const latin = LATIN.exec(rest)?.[0];
    let size = Math.min(LONGEST, rest.length);
    while (size > 0 && !DICTIONARY.has(rest.slice(0, size))) size -= 1;
    // 英字の途中では切らない (`ledger` を `led` と読まない)。
    const word = latin !== undefined && size < latin.length ? '' : rest.slice(0, size);
    if (word === '' && latin === undefined) {
      const [one = ''] = rest;
      if (JOINT.test(one)) flush(); else missed += one;
      rest = rest.slice(one.length);
      continue;
    }
    flush();
    found.push(word === '' ? [latin ?? ''] : [word, ...(DICTIONARY.get(word) ?? [])]);
    rest = rest.slice(word === '' ? (latin ?? '').length : word.length);
  }
  flush();
  return found;
}

/** 書いた言葉を、全部に当たるべき語の並びにする。言い換えの表にある言い回しは、長い物を先に取る。 */
export function soughtOf(query: string): Sought[] {
  const tokens = fold(query).split(/[\s、,，。()（）「」]+/u).filter((token) => token !== '' && !JOINT.test(token));
  const found: Sought[] = [];
  for (let at = 0; at < tokens.length;) {
    const size = [...Array(PHRASE_WORDS).keys()].map((back) => PHRASE_WORDS - back)
      .find((count) => at + count <= tokens.length && DICTIONARY.has(phrase(tokens.slice(at, at + count).join(' ')))) ?? 0;
    const token = tokens[at] ?? '';
    if (size > 0) {
      const said = tokens.slice(at, at + size).join(' ');
      found.push([said, ...(DICTIONARY.get(phrase(said)) ?? [])]);
    } else {
      const parts = JAPANESE.test(token) ? cut(token) : [];
      // 続けて書いた字のままでも当たるようにする (切り方を間違えても、書いた字がそこにあれば拾う)。
      found.push(...(parts.length > 0 ? parts : [[token]]));
    }
    at += Math.max(1, size);
  }
  return found;
}

/** 広い言葉に、それに入る物を足す。 */
export const narrowed = (sought: Sought): Sought => [...sought, ...sought.flatMap((word) => (Object.hasOwn(NARROWER, word) ? NARROWER[word] ?? [] : []))];

/** 探される側の字。1 度だけ揃えておく。 */
export type Haystack = { readonly raw: string; readonly plain: string; readonly squeezed: string };
export const haystackOf = (text: string): Haystack => ({ raw: fold(text), plain: ` ${phrase(text)} `, squeezed: text.split('\n').map(squeeze).join('\n') });

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 英字だけの言葉は、語の境目で比べる (`controlled` を `led` に当てない)。続きの `s` は許す。 */
const boundary = new Map<string, RegExp>();
/** 控えておく数の上限。言い換えの表の言葉は全部収まり、呼ぶ側の言葉で際限なく増えない。 */
const BOUNDARY_MAX = 4000;
const wordly = (word: string): RegExp => {
  const known = boundary.get(word);
  if (known !== undefined) return known;
  const made = new RegExp(`(?<![a-z])${escape(word)}s?(?![a-z])`);
  if (boundary.size < BOUNDARY_MAX) boundary.set(word, made);
  return made;
};

export function hits(hay: Haystack, word: string): boolean {
  const said = phrase(word);
  if (said === '') return false;
  return /^[a-z ]+$/.test(said) ? wordly(said).test(hay.plain) : hay.squeezed.includes(squeeze(word));
}

/** `hits` のうち、ハイフンでつながった別の種類の名前 (`capacitor` を探したときの `capacitor-var`) を除いた物。 */
export const hitsWhole = (hay: Haystack, word: string): boolean =>
  hits(hay, word) && (!/^[a-z]+$/.test(word) || new RegExp(`(?<![a-z-])${word}s?(?![a-z-])`).test(hay.raw));

export const hitsAny = (hay: Haystack, sought: Sought): boolean => sought.some((word) => hits(hay, word));
export const hitsAll = (hay: Haystack, all: readonly Sought[]): boolean => all.every((sought) => hitsAny(hay, sought));
