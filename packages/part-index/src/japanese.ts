/**
 * 日本語の探し言葉を、KiCad の説明の英語に直す表。**手で書いた訳語だけ**で、機械翻訳はしない
 * (同じ言葉はいつも同じ結果。無い言葉は「無い」と言う)。右はどれかが当たればよい言い方。
 */
const TERMS: Readonly<Record<string, readonly string[]>> = {
  // 電源
  レギュレータ: ['regulator'], 三端子: ['positive', 'negative', 'linear regulator'], '3端子': ['positive', 'negative', 'linear regulator'], 低損失: ['low dropout', 'low-dropout', 'LDO'], 低ドロップアウト: ['low dropout', 'low-dropout', 'LDO'],
  昇圧: ['step-up', 'boost'], 降圧: ['step-down', 'buck'], 昇降圧: ['buck-boost', 'buck/boost'], スイッチング: ['switching'], リニア: ['linear'],
  基準電圧: ['voltage reference'], 電圧: ['voltage'], 電流: ['current'], 電源: ['power', 'supply'], 充電: ['charger', 'charge'], 電池: ['battery'], 電力: ['power'],
  可変: ['adjustable', 'variable'], 固定: ['fixed'], 負電圧: ['negative'],
  // アナログ
  オペアンプ: ['operational amplifier', 'op amp', 'opamp', 'op-amp'], コンパレータ: ['comparator'], 計装アンプ: ['instrumentation amplifier'], アンプ: ['amplifier'], 増幅: ['amplifier'],
  オーディオ: ['audio'], 音声: ['audio', 'voice'], タイマ: ['timer'], フィルタ: ['filter'], アナログスイッチ: ['analog switch'], マルチプレクサ: ['multiplexer'],
  低雑音: ['low noise', 'low-noise'], 低消費電力: ['low power', 'low-power'], 高速: ['high speed', 'high-speed', 'fast'], 精密: ['precision'],
  // 変換
  コンバータ: ['converter'], ad変換: ['ADC', 'A/D', 'analog-to-digital', 'analog to digital'], da変換: ['DAC', 'D/A', 'digital-to-analog', 'digital to analog'],
  レベル変換: ['level shifter', 'level translator', 'level-shifter', 'level-translator', 'voltage-level'], 変換: ['converter', 'translator'], 絶縁: ['isolated', 'isolator', 'isolation'],
  // ロジック
  シフトレジスタ: ['shift register'], カウンタ: ['counter'], デコーダ: ['decoder'], エンコーダ: ['encoder'], フリップフロップ: ['flip-flop', 'flipflop', 'flip flop'], ラッチ: ['latch'],
  バッファ: ['buffer'], インバータ: ['inverter'], ゲート: ['gate'], シュミット: ['schmitt'], レジスタ: ['register'], ドライバ: ['driver'], ロジック: ['logic'],
  // 半導体
  トランジスタ: ['transistor'], ダイオード: ['diode'], ツェナー: ['zener'], ショットキー: ['schottky'], フォトカプラ: ['optocoupler', 'photocoupler', 'opto-coupler'], フォトトランジスタ: ['phototransistor'],
  フォトダイオード: ['photodiode'], サイリスタ: ['thyristor', 'SCR'], トライアック: ['triac'], ブリッジ: ['bridge'], 整流: ['rectifier'], 発光ダイオード: ['LED', 'light emitting diode'], ダーリントン: ['darlington'],
  ユニジャンクション: ['unijunction', 'UJT'], 単接合: ['unijunction', 'UJT'], ダイアック: ['diac'], トンネル: ['tunnel'], エサキ: ['esaki'], バリキャップ: ['varicap', 'varactor'], 可変容量: ['varicap', 'varactor'],
  フォトレジスタ: ['photoresistor'], 太陽電池: ['solar cell'], 真空管: ['valve'], 三極管: ['triode'], 五極管: ['pentode'],
  // 受動・機構
  抵抗: ['resistor'], 可変抵抗: ['potentiometer'], 半固定抵抗: ['trim', 'potentiometer'], コンデンサ: ['capacitor'], 電解コンデンサ: ['polarized capacitor', 'electrolytic'], コイル: ['inductor', 'coil'], インダクタ: ['inductor'],
  トランス: ['transformer'], 水晶: ['crystal'], 発振器: ['oscillator'], 発振: ['oscillator'], セラミック発振子: ['resonator'], ヒューズ: ['fuse'], サーミスタ: ['thermistor'], バリスタ: ['varistor'],
  コネクタ: ['connector'], ジャック: ['jack'], スイッチ: ['switch'], 押しボタン: ['push button'], リレー: ['relay'], ブザー: ['buzzer'], スピーカ: ['speaker'], マイク: ['microphone'], アンテナ: ['antenna'], ランプ: ['lamp'], 電球: ['lamp'], ネオン: ['neon'], ネオン管: ['neon'], イヤホン: ['earphone'], クリスタルイヤホン: ['earphone'], モータ: ['motor'], ステッピングモータ: ['stepper', 'stepping'],
  // デジタル
  マイコン: ['microcontroller', 'MCU'], マイクロコントローラ: ['microcontroller', 'MCU'], メモリ: ['memory', 'EEPROM', 'SRAM', 'flash'], フラッシュ: ['flash'], 時計: ['real-time clock', 'real time clock', 'RTC'], リアルタイムクロック: ['real-time clock', 'real time clock', 'RTC'],
  表示器: ['display'], ディスプレイ: ['display'], 液晶: ['LCD'], セグメント: ['segment'], シリアル: ['serial'], 無線: ['wireless', 'RF', 'transceiver'], 送受信: ['transceiver'], 送信: ['transmitter'], 受信: ['receiver'],
  イーサネット: ['ethernet'], ブルートゥース: ['bluetooth'], エキスパンダ: ['expander'], 拡張: ['expander', 'extension'], 監視: ['supervisor', 'monitor'], リセット: ['reset'],
  // センサ
  センサ: ['sensor'], 温度: ['temperature'], 湿度: ['humidity'], 気圧: ['pressure', 'barometric'], 圧力: ['pressure'], 加速度: ['acceleration', 'accelerometer'], ジャイロ: ['gyro'], 磁気: ['magnetic', 'magnetometer'], ホール: ['hall'],
  照度: ['ambient light', 'light sensor'], 光: ['light', 'optical', 'photo'], 距離: ['distance', 'proximity', 'ranging'], 近接: ['proximity'], 熱電対: ['thermocouple'], 赤外線: ['infrared', 'IR '], ガス: ['gas'], 静電容量: ['capacitive'],
};

/** 比べる形。長音の有無 (センサー / センサ) と、全角・大文字小文字をそろえる。 */
const fold = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/(?<=[ァ-ヶ])ー(?![ァ-ヶー])/gu, '');

const BY_FOLD = new Map(Object.entries(TERMS).map(([word, english]) => [fold(word), english]));
const LONGEST = Math.max(...[...BY_FOLD.keys()].map((word) => word.length));
const JAPANESE = /[ぁ-ゖァ-ヶ一-鿿]/u;
/** 語のつなぎ。読み飛ばす。 */
const JOINT = /^[のをがはにでとや用型・ー]$/u;

export type Terms = {
  /** 全部に当たる物を探す。中の並びは、どれか 1 つに当たればよい。 */
  readonly groups: readonly (readonly string[])[];
  /** 先頭の語が書いたままの英字 (型番かもしれない) なら、その語。並べるときに名前と比べる。 */
  readonly named: string | null;
  /** 訳語の表に無かった日本語。1 つでもあれば探さずに言う。 */
  readonly unknown: readonly string[];
};

/** 続けて書いた日本語を、訳語の表の長い語から順に切る (`温度センサー` → 温度 + センサ)。 */
function cut(word: string): Omit<Terms, 'named'> {
  const groups: (readonly string[])[] = [];
  const unknown: string[] = [];
  let [at, missed] = [0, ''];
  const flush = (): void => {
    if (missed !== '') unknown.push(missed);
    missed = '';
  };
  while (at < word.length) {
    let size = Math.min(LONGEST, word.length - at);
    while (size > 0 && !BY_FOLD.has(word.slice(at, at + size))) size -= 1;
    if (size > 0) {
      flush();
      groups.push(BY_FOLD.get(word.slice(at, at + size)) ?? []);
      at += size;
      continue;
    }
    // 日本語に続けて書いた型番・英語 (`I2C温度センサ`) は、そのまま 1 語。
    const latin = /^[!-~]+/.exec(word.slice(at))?.[0];
    if (latin !== undefined) {
      flush();
      groups.push([latin]);
      at += latin.length;
      continue;
    }
    const letter = word.charAt(at);
    if (missed !== '' || !JOINT.test(letter)) missed += letter;
    at += 1;
  }
  flush();
  return { groups, unknown };
}

/** 探す言葉を、当てる字の組にする。 */
export function termsOf(query: string): Terms {
  const words = query.normalize('NFKC').split(/[\s、,]+/u).filter((word) => word !== '');
  const parts = words.map((word) => (JAPANESE.test(word) ? cut(fold(word)) : { groups: [[word]], unknown: [] }));
  const [first] = words;
  return {
    named: first === undefined || JAPANESE.test(first) ? null : first,
    groups: parts.flatMap((part) => part.groups),
    unknown: parts.flatMap((part) => part.unknown),
  };
}
