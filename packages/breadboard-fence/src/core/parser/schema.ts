import { deviceLookOf, deviceProductName, lookupPartSize, partSizes, resolveDeviceModel } from 'fence-kit';
import type { PartSize } from 'fence-kit';
import { safeToken } from '../errors.ts';
import { LIMITS, clampText, isPinName } from '../limits.ts';
import { NO_TURN, TURN_WORD, refusalFor } from '../parts/orient.ts';
import { splitPartType } from '../parts/variants.ts';
import type { Turn } from '../parts/orient.ts';
import { DEVICE_SIDES } from '../types.ts';
import type { DeviceSide } from '../types.ts';

/**
 * 部品を複数行のマップで書くときの形。
 * 1 行記法では表せないもの (ピン名を並べるボード外の機器など) に使う。
 */
export type ExpandedPart = {
  readonly type: string;
  readonly at: DeviceSide | null;
  readonly label: string | null;
  readonly value: string | null;
  readonly pins: readonly string[] | null;
  readonly holes: readonly string[];
  readonly turn: Turn;
  /** 部品の基板の色 (書かれたままの綴り)。 */
  readonly color: string | null;
  /** 機器の型番 (表の代表の綴り)。姿・刷る字・線の既定の色を表から引くのに使う。 */
  readonly model: string | null;
  /** 姿の大きさ (`size:`)。書かなければ null。 */
  readonly size: PartSize | null;
};

/**
 * `notes` は**描けたが使われなかった指定**の理由。読めた部分を捨てずに残したうえで、
 * 黙って落としたものを行番号つきで言うために返す (`style` の messages と同じ立て付け)。
 */
export type Validation =
  | { readonly ok: true; readonly value: ExpandedPart; readonly notes: readonly string[] }
  | { readonly ok: false; readonly message: string };

const KNOWN_KEYS = ['type', 'at', 'label', 'value', 'model', 'pins', 'holes', 'turn', 'color', 'size'] as const;

const invalid = (message: string): Validation => ({ ok: false, message });

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw);

const asText = (raw: unknown): string | null =>
  typeof raw === 'string' ? raw : typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : null;

const asTextList = (raw: unknown): readonly string[] | null => {
  if (!Array.isArray(raw)) return null;
  const texts = raw.map(asText);
  return texts.every((item): item is string => item !== null) ? texts : null;
};

/**
 * 手書きの検証。スキーマライブラリを入れると圧縮後でも数百 KB 増え、
 * 拡張のバンドルにも他アプリへの埋め込みにも重いので、6 項目は自前で見る。
 */
export function validateExpandedPart(raw: unknown): Validation {
  if (!isRecord(raw)) return invalid('内容はマップ (key: value の並び) で書きます');

  const unknownKey = Object.keys(raw).find((key) => !KNOWN_KEYS.includes(key as (typeof KNOWN_KEYS)[number]));
  if (unknownKey !== undefined) {
    return invalid(`知らない項目です: ${safeToken(unknownKey)} (使えるのは ${KNOWN_KEYS.join(', ')})`);
  }

  const type = typeof raw.type === 'string' ? raw.type : null;
  if (type === null) return invalid('type に部品の種類を書きます');

  if (raw.at !== undefined && !(DEVICE_SIDES as readonly unknown[]).includes(raw.at)) {
    return invalid('at は top / bottom / left / right のどれかです');
  }
  const at = (raw.at ?? null) as DeviceSide | null;

  const label = raw.label === undefined ? null : asText(raw.label);
  if (raw.label !== undefined && label === null) return invalid('label は文字列です');

  const value = raw.value === undefined ? null : asText(raw.value);
  if (raw.value !== undefined && value === null) return invalid('value は文字列です');

  // 部品の基板の色。書ける部品かは種類と型番で決まるので、読む側 (`expandPart`) が確かめる。
  const color = raw.color === undefined ? null : asText(raw.color);
  if (raw.color !== undefined && color === null) return invalid('color は色の名前か #RRGGBB です');

  const pins = raw.pins === undefined ? null : asTextList(raw.pins);
  if (raw.pins !== undefined && pins === null) return invalid('pins はピン名の配列です (pins: [VCC, GND]。+ や - は引用符で囲みます: pins: ["+", "-"])');
  if (pins && pins.length > LIMITS.devicePins) return invalid(`pins は ${LIMITS.devicePins} 本までです`);
  // **2 列の IC の `NC` だけは何本でも書ける** (使わないピン。番号で呼び分けられる)。
  const isSpare = (pin: string): boolean => pin === 'NC' && /^dip\d/.test(type);
  const repeated = pins?.find((pin, index) => pins.indexOf(pin) !== index && !isSpare(pin));
  if (repeated !== undefined) return invalid(`ピン名 ${safeToken(repeated)} が 2 回出てきます`);
  const badPin = pins?.find((pin) => !isPinName(pin));
  if (badPin !== undefined) {
    return invalid(
      `ピン名 ${safeToken(badPin)} は使えません (空白を含まない ${LIMITS.pinNameLength} 文字までの名前)`,
    );
  }

  // **機器の型番 (`model:`)。** 表からピンの名前を引く。`pins:` を書けば使うピンだけを書いた順で出し、
  // 表に無い名前は断る (fence-kit の `resolveDeviceModel`。3 つのフェンスで同じ決まり)。
  const model = raw.model === undefined ? null : asText(raw.model);
  if (raw.model !== undefined && model === null) return invalid('model は型番の字で書きます');
  if (model !== null && type !== 'device') return invalid('model は機器 (device) にだけ書けます。基板に挿す部品の型番は値に書きます');
  const resolved = model === null ? null : resolveDeviceModel(model, pins);
  if (resolved !== null && !resolved.ok) return invalid(resolved.message);
  const devicePins = resolved === null ? pins : resolved.names;
  // **姿の大きさ (`size:`)。** 姿のある機器 (Debug Probe) にだけ書ける。
  const sizeText = raw.size === undefined ? null : asText(raw.size);
  const size = sizeText === null ? null : lookupPartSize(sizeText);
  if (raw.size !== undefined && size === null) return invalid(`size は ${partSizes().join(' / ')} のどれかです`);
  if (size !== null && (resolved === null || deviceLookOf(resolved.model) === null)) {
    return invalid('size は姿のある機器 (model: RPI-DEBUG-PROBE) と USB ケーブルにだけ書けます');
  }
  // `label:` を書かなければ名札は製品の正式名称 (表に無ければ型番)。
  const deviceLabel = label ?? (resolved === null ? null : deviceProductName(resolved.model) ?? resolved.model);

  const holes = raw.holes === undefined ? [] : asTextList(raw.holes);
  if (holes === null) return invalid('holes は穴番地の配列です');

  // 機器かどうかで、書いても図に出ない項目が入れ替わる。受理だけして黙って捨てると
  // 書いた人には何も伝わらないので、**描ける部分は残したまま**落とした理由を返す。
  //   value — 箱に出るのは `label ?? id` (`render/devices.ts` の captionOf)。
  //           部品リストの valueOf も、機器はラベルしか見ない。
  //   at    — 読むのは機器を上下の帯に振り分けるところだけ
  //           (`render/devices.ts` と `index.ts`)。基板に挿す部品の位置は holes で決まる。
  const isDevice = type === 'device';
  const notes: string[] = [];
  if (isDevice && value !== null) {
    notes.push('機器 (device) に value は使いません。箱に出す名前は label に書きます');
  }
  if (!isDevice && at !== null) {
    notes.push('at は機器 (device) にだけ使います。基板に挿す部品の位置は holes で決まります');
  }
  // 図に出るキャプションは値を先に見るので、両方書くとラベルが消える
  // (部品リストの値は図と同じ字である約束なので、ラベルを勝たせるわけにいかない)。
  if (!isDevice && value !== null && label !== null) {
    notes.push(`値とラベルの両方が書かれています。図に出るのは値 (${safeToken(value)}) です`);
  }

  // **向きは 1 行記法と同じ語で書く** (`turn: r180`)。書ける向きの決まりも
  // 同じところ (`parts/orient.ts`) が持つので、形ごとに食い違わない。
  const written = raw.turn === undefined ? null : asText(raw.turn);
  if (raw.turn !== undefined && written === null) return invalid(`turn は ${TURN_WORD} と書きます`);
  // 姿 (`/` の後ろ) を落としてから見る。書ける向きは種類が決めるため。
  const refusal = written === null ? null : refusalFor(written.trim(), splitPartType(type).type);
  if (refusal !== null) return invalid(refusal);
  const turn: Turn = written === null ? NO_TURN : { rotate: 180, mirror: false };

  const keptValue = isDevice ? null : value;

  return {
    ok: true,
    notes,
    value: {
      type,
      at: isDevice ? at : null,
      label: deviceLabel === null ? null : clampText(deviceLabel, LIMITS.labelLength),
      value: keptValue === null ? null : clampText(keptValue, LIMITS.labelLength),
      pins: devicePins,
      holes,
      turn,
      color,
      model: resolved === null ? null : resolved.model,
      size,
    },
  };
}
