// kicad:circuits が試す部品のうち、**同じ回路で試せる系列** (レギュレーター・トランジスタ・ロジック)。
//
// 1 つの資料が扱う型番を 1 行にまとめる。ピンの役割の決まりは `parts.mjs` と同じで、KiCad の記号からは書かない。
// 資料が型番を挙げていない物 (並びが同じはずの別のメーカーの品など) は、表に入れない。
import { letters } from './letters.mjs';

/** 冊の名前と型番の並び → 参照ごとの行。`part` が関数なら、型番を渡して作る。 */
const family = (library, names, part) => Object.fromEntries(names.trim().split(/\s+/).map((name) => [`${library}/${name}`, typeof part === 'function' ? part(name) : part]));
/** 型番の頭と、電圧の並び → 型番の並び。 */
const each = (head, tails, end = '') => tails.split(' ').map((tail) => `${head}${tail}${end}`).join(' ');

// ---- レギュレーター ----
const linear = (names, part) => family('Regulator_Linear', names, part);
const POWER = { IN: 'VI', OUT: 'VO' };
const POWER_LONG = { IN: 'VIN', OUT: 'VOUT' };
/** 計算のモデルがある 78xx と 78Lxx の電圧。ほかの電圧 (8.5 V・3.3 V) は断るのが正しい。 */
const MODELED = ['05', '06', '08', '09', '10', '12', '15', '18', '24'];

/** 78xx の 1 個。型番の `78` `78L` の後ろが電圧。 */
const positive = (more) => (name) => {
  const [, small, digits] = /78(L?)(\d\d)/.exec(name);
  return { kind: 'regulator', volts: Number(digits), isSmall: small === 'L', ...(MODELED.includes(digits) ? { native: 'regulator', model: `78${small}${digits}` } : {}), ...more };
};
const L78L = 'ST DS0424 図 2';
const L79L = 'ST DS2511 図 2';
const MC78L = 'onsemi MC78L00A/D 1 頁の図';
const SO8_POSITIVE = '1:OUT 2:GND 3:GND 4:NC 5:NC 6:GND 7:GND 8:IN';
const TO92_POSITIVE = '1:OUT 2:GND 3:IN';
const LDO5 = '1:IN 2:GND 3:EN 4:NC 5:OUT';
const LDO5_BYPASS = '1:IN 2:GND 3:EN 4:BYP 5:OUT';
const LDO6 = '1:OUT 2:NC 3:GND 4:EN 5:NC 6:IN 7:GND';
const LDO6_PLAIN = '1:IN 2:GND 3:OUT 4:NC 5:NC 6:EN';
const LOW_FIRST = '1:GND 2:OUT 3:IN';
const ADJ_FIRST = '1:ADJ 2:OUT 3:IN';
const ldo = (pins, source, kicad) => ({ kind: 'ldo', pins, source, ...(kicad === undefined ? {} : { kicad }) });
const adjustable = (source, more = {}) => ({ kind: 'adjustable', pins: ADJ_FIRST, source, kicad: POWER, ...more });
const MCP = '120 180 250 280 300 330 500';
const MCP3 = '120 150 180 250 280 300 330 400 500';
const NCP = '1.5 1.8 2.0 2.5 2.85 3.3 5.0 12';
const TI_SMALL = '10 12 15 18 25 28 30 33';

export const REGULATORS = {
  ...linear('L7806 L7808 L7809 L7812 L7815 L7818 L7824 L7885', positive({ pins: '1:IN 2:GND 3:OUT', source: 'ST DS0422 図 2 (TO-220)' })),
  ...linear('LM7812_TO220 LM7815_TO220', positive({ pins: '1:IN 2:GND 3:OUT', source: 'TI LM340/LM7805 (TO-220)', kicad: POWER })),
  ...linear('uA7805 uA7808 uA7810 uA7812 uA7815 uA7824', positive({ pins: '1:IN 2:GND 3:OUT', source: 'TI SLVS056 ピンの表' })),
  ...linear(each('L78L', '05 06 08 09 10 12 15 18 24 33', '_SO8'), positive({ pins: SO8_POSITIVE, source: L78L })),
  ...linear(each('L78L', '05 06 08 09 10 12 15 18 24 33', '_SOT89'), positive({ pins: TO92_POSITIVE, source: L78L })),
  ...linear(each('L78L', '05 06 08 09 10 12 15 18 24 33', '_TO92'), positive({ pins: TO92_POSITIVE, source: L78L, kicad: POWER })),
  ...linear(each('MC78L', '05 06 08 12 15 18 24', '_SO8'), positive({ pins: SO8_POSITIVE, source: MC78L })),
  ...linear(each('MC78L', '05 08 12', '_SOT89'), positive({ pins: TO92_POSITIVE, source: MC78L })),
  ...linear(each('MC78L', '05 06 08 12 15 18 24', '_TO92'), positive({ pins: TO92_POSITIVE, source: MC78L, kicad: POWER })),
  ...linear('LM78L05_SO8 LM78L12_SO8', positive({ pins: SO8_POSITIVE, source: 'TI LM78L 表 4-1' })),
  ...linear('LM78L05_TO92 LM78L12_TO92', positive({ pins: TO92_POSITIVE, source: 'TI LM78L 表 4-1', kicad: POWER })),
  // 78M は、データシートに標準値の表が無く、計算のモデルを持たない。
  ...linear('LM78M05_TO220 LM78M05_TO252', ldo('1:IN 2:GND 3:OUT', 'TI LM78M ピンの表', POWER)),
  ...linear('MC78M05_TO252', ldo('1:IN 2:GND 3:OUT', 'onsemi MC78M00/D 1 頁の図', POWER)),

  ...linear('L7908 L7912 L7915', { kind: 'negative', pins: '1:GND 2:IN 3:OUT', source: 'ST DS0428 図 2 (TO-220)', kicad: POWER }),
  ...linear('LM7905_TO220 LM7912_TO220 LM7915_TO220', { kind: 'negative', pins: '1:GND 2:IN 3:OUT', source: 'TI SNOSBQ7 図 1', kicad: POWER }),
  ...linear('MC7905 MC7905.2 MC7906 MC7908 MC7912 MC7915 MC7918 MC7924', { kind: 'negative', pins: '1:GND 2:IN 3:OUT', source: 'onsemi MC7900/D 1 頁の図', kicad: POWER }),
  ...linear(`${each('L79L', '05 08 12 15', '_SOT89')} ${each('L79L', '05 08 12 15', '_TO92')}`, { kind: 'negative', pins: '1:GND 2:IN 3:OUT', source: L79L, kicad: POWER }),
  ...linear(each('L79L', '05 08 12 15', '_SO8'), { kind: 'negative', pins: '1:OUT 2:IN 3:IN 4:NC 5:GND 6:IN 7:IN 8:NC', source: L79L }),

  ...linear(`${each('AMS1117-', '1.5 1.8 2.5 2.85 5.0')} ${each('AMS1117CD-', '1.5 1.8 2.5 2.85 3.3 5.0')}`, ldo(LOW_FIRST, 'Advanced Monolithic Systems AMS1117 PIN CONNECTIONS', POWER)),
  ...linear(each('AMS1117CS-', '1.5 1.8 2.5 2.85 3.3 5.0'), ldo('1:GND 2:OUT 3:OUT 4:IN 5:NC 6:OUT 7:OUT 8:NC', 'Advanced Monolithic Systems AMS1117 PIN CONNECTIONS (8L SOIC)', POWER)),
  ...linear(each('AP1117-', '15 18 25 33 50'), ldo(LOW_FIRST, 'Diodes DS31009 (SOT223)', POWER)),
  ...linear(each('AZ1117-', '1.2 1.5 1.8 2.5 2.85 3.3 5.0'), ldo(LOW_FIRST, 'Diodes AZ1117 Pin Assignments (SOT223)', POWER)),
  ...linear(`${each('LD1117S', '12 18 25 33 50', 'TR_SOT223')} LD1117V LD1117V18 LD1117V33 LD1117V50`, ldo(LOW_FIRST, 'ST DS2572 図 2', POWER)),
  ...linear(`${each('LM1117DT-', '1.8 2.5 3.3 5.0')} ${each('LM1117MP-', '1.8 2.5 3.3 5.0')} LM1117S-3.3 LM1117S-5.0 ${each('LM1117T-', '2.5 3.3 5.0')}`, ldo(LOW_FIRST, 'TI LM1117 表 6-1', POWER)),
  ...linear(each('LM1117LD-', '1.8 2.5 3.3 5.0'), ldo('1:GND 2:IN 3:IN 4:IN 5:OUT 6:OUT 7:OUT 8:NC 9:OUT', 'TI LM1117 表 6-1 (WSON)', POWER)),
  ...linear(`${each('NCP1117-', NCP, '_SOT223')} ${each('NCP1117-', NCP, '_TO252')} NCP1117-1.9_TO252`, ldo(LOW_FIRST, 'onsemi NCP1117/D 1 頁の図', POWER)),
  ...linear('AMS1117 AMS1117CD', adjustable('Advanced Monolithic Systems AMS1117 PIN CONNECTIONS')),
  ...linear('AP1117-ADJ', adjustable('Diodes DS31009 (SOT223)')),
  ...linear('AZ1117-ADJ', adjustable('Diodes AZ1117 Pin Assignments (SOT223)')),
  ...linear('LM1117DT-ADJ LM1117MP-ADJ LM1117S-ADJ LM1117T-ADJ', adjustable('TI LM1117 表 6-1')),
  ...linear('NCP1117-ADJ_SOT223 NCP1117-ADJ_TO252', adjustable('onsemi NCP1117/D 1 頁の図')),
  ...linear('LM317_SOT-223 LM317_TO-220 LM317_TO-263', adjustable('TI LM317 Pin Functions', { native: 'regulator', model: 'LM317' })),

  ...linear(each('AP2112K-', '1.2 1.8 2.5 2.6'), ldo(LDO5, 'Diodes AP2112 (SOT25)', POWER_LONG)),
  ...linear(each('AP2127K-', '1.0 1.2 1.5 1.8 2.5 2.8 3.0 3.3 4.2 4.75'), ldo(LDO5, 'Diodes AP2127 Pin Descriptions (SOT-23-5)', POWER_LONG)),
  ...linear(`${each('AP2127N-', '1.0 1.2 1.5 1.8 2.5 2.8 3.0 3.3')} AP2127N3-1.2 AP2127N3-1.5`, ldo(LOW_FIRST, 'Diodes AP2127 Pin Descriptions (SOT-23)', POWER)),
  ...linear('AP2127R-3.3', ldo('1:GND 2:IN 3:OUT', 'Diodes AP2127 Pin Descriptions (SOT-89)', POWER)),
  ...linear(each('AP7361C-', '10E 12E 15E 18E 25E 28E 33E'), ldo('1:IN 2:GND 3:OUT', 'Diodes AP7361C Pin Descriptions (SOT223)', POWER)),
  ...linear(each('LP5907MFX-', '1.2 1.5 1.8 2.5 2.8 2.85 2.9 3.0 3.1 3.2 3.3 4.5'), ldo(LDO5, 'TI LP5907 Pin Functions (SOT-23)')),
  ...linear(`${each('TLV700', '12 13 15 18 19 25 30 32 33 36', '_SOT23-5')} ${each('TLV700', '12 15 18 25 28 30 33', '_SOT353')}`, ldo(LDO5, 'TI TLV700 Pin Functions')),
  ...linear(each('TLV700', '12 15 18 25 28 29 30 31 33 36', '_WSON6'), ldo(LDO6_PLAIN, 'TI TLV700 Pin Functions (WSON)')),
  ...linear(each('TLV702', '12 15 18 25 28 30 31 33 35 37 45 475', '_SOT23-5'), ldo(LDO5, 'TI TLV702 Pin Functions')),
  ...linear(each('TLV702', '25 28 29 33 36 37', '_WSON6'), ldo(LDO6_PLAIN, 'TI TLV702 Pin Functions (WSON)')),
  ...linear('TLV71209_SOT23-5 TLV71210_SOT23-5 TLV71211_SOT23-5', ldo(LDO5, 'TI TLV712 (SOT-23)')),
  ...linear(each('TLV713', '10 11 12 15 18 185 25 28 285 30 33', 'PDBV'), ldo(LDO5, 'TI TLV713P Pin Functions')),
  ...linear(each('TLV733', '10 11 12 15 18 25 28 285 30 33', 'PDBV'), ldo(LDO5, 'TI TLV733P Pin Functions')),
  ...linear(`${each('TLV755', `09 19 29 ${TI_SMALL}`, 'PDBV')} ${each('TLV757', `09 19 29 ${TI_SMALL}`, 'PDBV')}`, ldo(LDO5, 'TI TLV755P・TLV757P Pin Functions (DBV)')),
  ...linear(`${each('TLV755', `09 19 29 ${TI_SMALL}`, 'PDRV')} ${each('TLV757', `09 19 40 ${TI_SMALL}`, 'PDRV')}`, ldo(LDO6, 'TI TLV755P・TLV757P Pin Functions (DRV)')),
  ...linear(each('LP2985-', '1.8 2.5 2.8 2.9 3.0 3.1 3.3 5.0 10.0'), ldo(LDO5_BYPASS, 'TI LP2985 Pin Functions', { ...POWER_LONG, EN: 'ON//OFF', BYP: 'BP' })),
  ...linear(each('MIC5205-', '2.5 2.7 2.8 2.85 2.9 3.0 3.1 3.2 3.3 3.6 3.8 4.0 5.0', 'YM5'), ldo(LDO5_BYPASS, 'Microchip DS20005785 表 3-1', { BYP: 'BP' })),
  ...linear(each('MIC5219-', '2.5 2.6 2.7 2.8 2.85 2.9 3.0 3.1 3.3 3.6 5.0', 'YM5'), ldo(LDO5_BYPASS, 'Microchip DS20006021 表 3-1 (SOT23-5)', { BYP: 'BP' })),
  ...linear(each('MIC5219-', '2.5 2.85 3.0 3.3 3.6 5.0', 'YMM'), ldo('1:EN 2:IN 3:OUT 4:BYP 5:GND 6:GND 7:GND 8:GND', 'Microchip DS20006021 表 3-1 (MSOP-8)', { BYP: 'BP' })),
  ...linear(each('MCP1700x-', MCP, 'xxTT'), ldo(LOW_FIRST, 'Microchip DS20001826 表 3-1 (SOT-23)', POWER)),
  ...linear(`${each('MCP1700x-', MCP, 'xxMB')} ${each('MCP1700x-', MCP, 'xxTO')}`, ldo('1:GND 2:IN 3:OUT', 'Microchip DS20001826 表 3-1 (SOT-89・TO-92)', POWER)),
  ...linear(each('MCP1703Ax-', MCP3, 'xxTT'), ldo(LOW_FIRST, 'Microchip DS20005122 表 3-1 (SOT-23A)', POWER)),
  ...linear(each('MCP1703Ax-', MCP3, 'xxMB'), ldo('1:GND 2:IN 3:OUT', 'Microchip DS20005122 表 3-1 (SOT-89)', POWER)),
  ...linear(each('MCP1703Ax-', MCP3, 'xxDB'), ldo('1:IN 2:GND 3:OUT', 'Microchip DS20005122 表 3-1 (SOT-223)', POWER)),
};

// ---- トランジスタ ----
const bjt = (names, kind, pins, source, more) => family('Transistor_BJT', names, (name) => ({ kind, native: kind, model: name, pins, source, ...more }));
const fet = (names, kind, pins, source) => family('Transistor_FET', names, (name) => ({ kind, native: kind, model: name, pins, source }));
/** ダーリントン。計算では断るのが正しい (標準のトランジスタで代用すると、数が大きく違う)。 */
const darlington = (names, kind, pins, source) => bjt(names, kind, pins, source, { native: undefined, model: undefined });
const [SOT23, FET23] = ['1:B 2:E 3:C', '1:G 2:S 3:D'];
const [TO220, FET220] = ['1:B 2:C 3:E', '1:G 2:D 3:S'];
const SOT23_RULE = '1 頁の図 (番号は SOT-23 の決まり)';

export const TRANSISTORS = {
  ...bjt('BC846 BC847 BC848 BC849 BC850', 'npn', SOT23, 'onsemi BC846ALT1/D STYLE 6'),
  ...bjt('BC856 BC857 BC858 BC859', 'pnp', SOT23, 'onsemi BC856ALT1/D STYLE 6'),
  ...bjt('BC807', 'pnp', SOT23, 'onsemi BC807-16LT1/D STYLE 6'),
  ...bjt('BC847W BC848W', 'npn', SOT23, 'onsemi BC846AWT1/D STYLE 3 (SOT-323)'),
  ...bjt('BC856W BC857W BC858W', 'pnp', SOT23, 'onsemi BC856BWT1/D STYLE 3 (SOT-323)'),
  ...bjt('BC817W', 'npn', SOT23, 'onsemi BC817-40W/D STYLE 3 (SOT-323)'),
  ...bjt('BC807W', 'pnp', SOT23, 'onsemi BC807-25W/D STYLE 3 (SOT-323)'),
  ...bjt('MMBT2222A', 'npn', SOT23, 'onsemi MMBT2222LT1/D STYLE 6'),
  ...bjt('MMBT3904', 'npn', SOT23, 'onsemi MMBT3904LT1/D STYLE 6'),
  ...bjt('MMBT3906', 'pnp', SOT23, 'onsemi MMBT3906LT1/D STYLE 6'),
  ...bjt('MMBT5550L MMBT5551L', 'npn', SOT23, 'onsemi MMBT5550LT1/D STYLE 6'),
  ...bjt('MMBTA06', 'npn', SOT23, 'onsemi MMBTA05LT1/D STYLE 6'),
  ...bjt('MMBTA42', 'npn', SOT23, 'onsemi MMBTA42LT1/D STYLE 6'),
  ...bjt('MMBTA56', 'pnp', SOT23, 'onsemi MMBTA55LT1/D STYLE 6'),
  ...bjt('MMBTA92', 'pnp', SOT23, 'onsemi MMBTA92LT1/D STYLE 6'),
  ...bjt('BC546 BC547 BC548 BC549 BC550', 'npn', '1:C 2:B 3:E', 'onsemi BC550/D 1 頁の図 (TO-92)'),
  ...bjt('BC556 BC557 BC558', 'pnp', '1:C 2:B 3:E', 'onsemi BC556B/D STYLE 17 (TO-92)'),
  ...bjt('BC327', 'pnp', '1:C 2:B 3:E', 'onsemi BC327/D 1 頁の図 (TO-92)'),
  ...bjt('MPSA42', 'npn', '1:E 2:B 3:C', 'onsemi MPSA42/D STYLE 1 (TO-92)'),
  // 同じ資料の寸法図の表 (STYLE 14) は 2 番と 3 番が逆。1 頁の回路図に従う。
  ...bjt('MPSA92', 'pnp', '1:E 2:B 3:C', 'onsemi MPSA92/D 1 頁の回路図 (TO-92)'),
  ...bjt('BD135 BD137 BD139', 'npn', '1:E 2:C 3:B', 'onsemi BD135/D 1 頁の図 (TO-225)'),
  ...bjt('BD136 BD138 BD140', 'pnp', '1:E 2:C 3:B', 'onsemi BD136/D 1 頁の図 (TO-126)'),
  ...bjt('TIP41 TIP41A TIP41B TIP41C', 'npn', TO220, 'onsemi TIP41A/D STYLE 1 (TO-220)'),
  ...bjt('TIP42 TIP42A TIP42B TIP42C', 'pnp', TO220, 'onsemi TIP41A/D STYLE 1 (TO-220)'),
  ...bjt('TIP3055 TIP3055G', 'npn', TO220, 'onsemi TIP3055/D STYLE 1'),
  ...bjt('TIP2955 TIP2955G', 'pnp', TO220, 'onsemi TIP3055/D STYLE 1'),
  ...bjt('MJE13003', 'npn', TO220, 'onsemi MJE13003/D STYLE 3 (TO-225)'),
  ...bjt('MJE13005G', 'npn', TO220, 'onsemi MJE13005/D STYLE 1 (TO-220)'),
  ...bjt('MJE13007G', 'npn', TO220, 'onsemi MJE13007/D 1 頁の図 (TO-220)'),
  ...bjt('MJE13009G', 'npn', TO220, 'onsemi MJE13009/D STYLE 1 (TO-220)'),
  ...darlington('TIP120 TIP121 TIP122', 'npn', TO220, 'onsemi TIP120/D 1 頁の図 (TO-220)'),
  ...darlington('TIP125 TIP126 TIP127', 'pnp', TO220, 'onsemi TIP120/D 1 頁の図 (TO-220)'),

  ...fet('2N7002E 2N7002H 2N7002K', 'nmos', FET23, `Diodes 2N7002E・2N7002H・2N7002K ${SOT23_RULE}`),
  ...fet('BSS123', 'nmos', FET23, 'onsemi BSS123LT1/D 1 頁の図'),
  ...fet('DMG2302U DMG3402L DMG3404L DMG3406L DMG3414U DMG3418L', 'nmos', FET23, `Diodes の型番ごとの資料 ${SOT23_RULE}`),
  ...fet('DMN2041L DMN2056U DMN3042L DMN3404L DMN6140L', 'nmos', FET23, `Diodes の型番ごとの資料 ${SOT23_RULE}`),
  ...fet('DMG2301L DMP3099L', 'pmos', FET23, `Diodes の型番ごとの資料 ${SOT23_RULE}`),
  ...fet('IRLML0030 IRLML2060 IRLML6244', 'nmos', FET23, 'Infineon (IR) の型番ごとの資料 1 頁の図'),
  ...fet('IRLML6402', 'pmos', FET23, 'Infineon (IR) IRLML6402PbF 1 頁の図'),
  ...fet('FDN340P', 'pmos', FET23, 'onsemi FDN340P/D 1 頁の図'),
  ...fet('IRF3205 IRLZ44N', 'nmos', FET220, 'Infineon の型番ごとの資料 1 頁の図 (TO-220)'),
  ...fet('IRF4905', 'pmos', FET220, 'Infineon IRF4905PbF 1 頁の図 (TO-220)'),
};

// ---- ロジック ----
const logic = (names, part) => family('74xx', names, { kind: 'box', ...part });
const cmos = (names, part) => family('4xxx', names, { kind: 'box', ...part });
/** 部品カードの役割を使う。同じ番号なら、74 シリーズの LS・HC・HCT・AHC は同じ並び。 */
const like = (card, kicad) => ({ card, ...(kicad === undefined ? {} : { kicad }) });
const count = (last, from = 1) => Array.from({ length: last - from + 1 }, (_, index) => index + from);
const run = (last, write, from = 1) => count(last, from).map(write).join(' ');
/** `1D` `1Q` … (1 から) → `D0` `Q0` … (0 から)。 */
const OCTAL = `${run(8, (n) => `${n}D`)} ${run(8, (n) => `${n}Q`)}`;
const OCTAL_D = (q) => `${run(7, (n) => `D${n}`, 0)} ${run(7, (n) => `${q}${n}`, 0)}`;
const LETTERS8 = 'A B C D E F G H';
const BUFFER_TI = '1A1 1A2 1A3 1A4 1Y1 1Y2 1Y3 1Y4 2A1 2A2 2A3 2A4 2Y1 2Y2 2Y3 2Y4';
const BUFFER = letters(BUFFER_TI, '1A0 1A1 1A2 1A3 1Y0 1Y1 1Y2 1Y3 2A3 2A2 2A1 2A0 2Y3 2Y2 2Y1 2Y0');
const BUFFER_LS = letters(`${BUFFER_TI} 1OE 2OE 1G 2G`, 'I0a I1a I2a I3a O0a O1a O2a O3a I0b I1b I2b I3b O0b O1b O2b O3b OEa OEb OEa OEb');
/** ゲート 1 つずつに分けた記号。1 組めの 4 個と 2 組めの 4 個に、通しの番号を付ける。 */
const BUFFER_SPLIT = letters(`${BUFFER_TI} 1OE 2OE`, `${run(4, (n) => `${n}A`)} ${run(4, (n) => `${n}Y`)} ${run(8, (n) => `${n}A`, 5)} ${run(8, (n) => `${n}Y`, 5)} OE1 OE2`);
const FLOP = letters('1CLR 1CLK 1PRE 2CLR 2CLK 2PRE', '/R C /S /R C /S');
const ONE_SHOT = letters('1R 1CX 1RXCX 2R 2CX 2RXCX', 'Clr Cext RCext Clr Cext RCext');
const COUNTER = letters('CLR CLK A B C D ENP ENT LOAD QA QB QC QD RCO', '/MR CP D0 D1 D2 D3 CEP CET /PE Q0 Q1 Q2 Q3 TC');
const REGISTER = letters(`CLR CLK ${OCTAL}`, `/Mr Cp ${OCTAL_D('Q')}`);
const SHIFT = letters(`${LETTERS8} SH/LD CLK CLKINH SER QH /QH`, `${run(7, (n) => `D${n}`, 0)} /PL CP /CE DS Q7 /Q7`);
/** CD4000 系の資料は、入力を A から、出力をその続きの字で書く。ゲートごとの番号に直す (資料の図の組)。 */
const QUAD_GATE = letters('A B J C D K E F L G H M', '1A 1B 1Y 2A 2B 2Y 3A 3B 3Y 4A 4B 4Y');
const HEX_GATE = letters('A G B H C I D J E K F L', '1A 1Y 2A 2Y 3A 3Y 4A 4Y 5A 5Y 6A 6Y');
const quad = (source) => ({ source, pins: '1:1A 2:1B 3:1Y 4:2A 5:2B 6:2Y 7:GND 8:3Y 9:3A 10:3B 11:4Y 12:4A 13:4B 14:VCC' });
const hex = (source) => ({ source, pins: '1:1A 2:1Y 3:2A 4:2Y 5:3A 6:3Y 7:GND 8:4Y 9:4A 10:5Y 11:5A 12:6Y 13:6A 14:VCC' });
const latch = (names, source, clock) => logic(names, { source, kicad: letters(`${OCTAL} CK`, `${OCTAL_D('O')} ${clock}`),
  pins: '1:OE 2:1Q 3:1D 4:2D 5:2Q 6:3Q 7:3D 8:4D 9:4Q 10:GND 11:CK 12:5Q 13:5D 14:6D 15:6Q 16:7Q 17:7D 18:8D 19:8Q 20:VCC' });
const decoder = (names, source, kicad) => logic(names, { source, kicad, pins: '1:A0 2:A1 3:A2 4:EA 5:EB 6:EC 7:Y7 8:GND 9:Y6 10:Y5 11:Y4 12:Y3 13:Y2 14:Y1 15:Y0 16:VCC' });
const LOW_OUTPUTS = letters(run(7, (n) => `Y${n}`, 0), run(7, (n) => `/Y${n}`, 0));
const HEX_LEVEL = '1:VCC 2:1Y 3:1A 4:2Y 5:2A 6:3Y 7:3A 8:VSS 9:4A 10:4Y 11:5A 12:5Y 14:6A 15:6Y';

export const LOGIC = {
  ...logic('74HCT00', like('74HC00')),
  ...logic('74HCT02', like('74HC02')),
  ...logic('74AHC04 74AHCT04 74HCT04', like('74HC04')),
  ...logic('74LS10', like('74HC10')),
  ...logic('74LS11', like('74HC11')),
  ...logic('74LS14', like('74HC14')),
  ...logic('74LS20', like('74HC20')),
  ...logic('74LS27', like('74HC27')),
  ...logic('74LS30', like('74HC30')),
  ...logic('74HCT74', like('74HC74', FLOP)),
  ...logic('74HCT85 74LS85', like('74HC85', letters('LTIN EQIN GTIN GTOUT EQOUT LTOUT', 'Ia<b Ia=b Ia>b Oa>b Oa=b Oa<b'))),
  ...logic('74LS86', like('74HC86')),
  ...logic('74LS112', like('74HC112', FLOP)),
  ...logic('74AHCT123 74HCT123 74LS123', like('74HC123', ONE_SHOT)),
  ...logic('74AHCT125 74LS125', like('74HC125')),
  ...logic('74LS126', like('74HC126')),
  ...logic('74LS132', like('74HC132')),
  ...logic('74HCT138', like('74HC138', letters('A B C G2A G2B G1', 'A0 A1 A2 /E0 /E1 E2'))),
  ...logic('74LS138', like('74HC138', letters(`A B C G2A G2B G1 ${run(7, (n) => `Y${n}`, 0)}`, `A0 A1 A2 E1 E2 E3 ${run(7, (n) => `O${n}`, 0)}`))),
  ...logic('74LS139', like('74HC139', letters('1G 1A 1B 1Y0 1Y1 1Y2 1Y3 2G 2A 2B 2Y0 2Y1 2Y2 2Y3', 'E A0 A1 O0 O1 O2 O3 E A0 A1 O0 O1 O2 O3'))),
  ...logic('74LS151', like('74HC151', letters(`${run(7, (n) => `D${n}`, 0)} Y W G A B C`, `${run(7, (n) => `I${n}`, 0)} Z /Z /E S0 S1 S2`))),
  ...logic('74LS153', like('74HC153', letters('1G 2G A B 1C0 1C1 1C2 1C3 2C0 2C1 2C2 2C3 1Y 2Y', 'Ea Eb S0 S1 I0a I1a I2a I3a I0b I1b I2b I3b Za Zb'))),
  ...logic('74LS154', like('74HC154', letters(`${run(15, (n) => `Y${n}`, 0)} E1 E2`, `${run(15, (n) => `S${n}`, 0)} E0 E1`))),
  ...logic('74LS157', like('74HC157', letters('A/B G 1A 1B 1Y 2A 2B 2Y 3A 3B 3Y 4A 4B 4Y', 'S E I0a I1a Za I0b I1b Zb I0c I1c Zc I0d I1d Zd'))),
  ...logic('74LS161', like('74HC161', COUNTER)),
  ...logic('74LS163', like('74HC163', COUNTER)),
  ...logic('74HCT164', like('74HC164', letters('A B QA QB QC QD QE QF QG QH CLK CLR', `DSA DSB ${run(7, (n) => `Q${n}`, 0)} CP /MR`))),
  ...logic('74LS165', like('74HC165', SHIFT)),
  ...logic('74LS174', like('74HC174', REGISTER)),
  ...logic('74LS175', like('74HC175', { ...REGISTER, ...letters('/1Q /2Q /3Q /4Q', '/Q0 /Q1 /Q2 /Q3') })),
  ...logic('74HCT193 74LS193', like('74HC193')),
  ...logic('74LS194', like('74HC194', letters('MR DSR DSL CP D0 D1 D2 D3', 'Mr Dsr Dsl Cp P0 P1 P2 P3'))),
  ...logic('74AHC240 74AHCT240 74HCT240', like('74HC240', BUFFER)),
  ...logic('74AHC244 74AHCT244 74HCT244', like('74HC244', BUFFER)),
  ...logic('74LS240', like('74HC240', BUFFER_LS)),
  ...logic('74LS244', like('74HC244', BUFFER_LS)),
  ...logic('74LS240_Split', { ...like('74HC240'), as: BUFFER_SPLIT }),
  ...logic('74LS244_Split', { ...like('74HC244'), as: BUFFER_SPLIT }),
  ...logic('74LS245', like('74HC245', letters(`DIR OE ${run(8, (n) => `A${n}`)} ${run(8, (n) => `B${n}`)}`, `A->B CE ${run(7, (n) => `A${n}`, 0)} ${run(7, (n) => `B${n}`, 0)}`))),
  ...logic('74AHC273 74AHCT273 74HCT273 74LS273', like('74HC273', REGISTER)),
  // 部品カード (TI の CD74HC283) は桁を 0 から、KiCad は 1 から数える。
  ...logic('74LS283', like('CD74HC283', letters('S0 S1 S2 S3 A0 A1 A2 A3 B0 B1 B2 B3 CIN COUT', 'S1 S2 S3 S4 A1 A2 A3 A4 B1 B2 B3 B4 C0 C4'))),
  ...logic('74LS390', like('74HC390', letters('1CLKA 1CLKB 1CLR 1QA 1QB 1QC 1QD 2CLKA 2CLKB 2CLR 2QA 2QB 2QC 2QD', '/CP0 /CP1 MR Q0 Q1 Q2 Q3 /CP0 /CP1 MR Q0 Q1 Q2 Q3'))),
  ...logic('74LS393', like('74HC393', letters('1CLK 1CLR 1QA 1QB 1QC 1QD 2CLK 2CLR 2QA 2QB 2QC 2QD', 'CP MR Q0 Q1 Q2 Q3 CP MR Q0 Q1 Q2 Q3'))),
  ...logic('74HCT4051', like('74HC4051')),
  ...logic('74AHC541 74AHCT541 74HCT541 74LS541', like('74HC541', letters(`OE1 OE2 ${run(8, (n) => `A${n}`)} ${run(8, (n) => `Y${n}`)}`, `G1 G2 ${run(7, (n) => `A${n}`, 0)} ${run(7, (n) => `Y${n}`, 0)}`))),
  ...logic('74LS573', like('74HC573', letters(`${OCTAL} LE`, `${OCTAL_D('Q')} Load`))),
  ...logic('74HCT574 74LS574', like('74HC574', letters(`${OCTAL} CLK`, `${OCTAL_D('Q')} Cp`))),
  ...logic('74AHC595 74AHCT595 74HCT595 74LS595', like('74HC595')),

  ...logic('74LS03', quad('TI SDLS028 1 頁の図')),
  ...logic('74LS09', quad('TI SDLS034 1 頁の図')),
  ...logic('74LS26', quad('TI SDLS087 1 頁の図')),
  ...logic('74LS37', quad('TI SDLS103 1 頁の図')),
  ...logic('74LS38', quad('TI SDLS105 1 頁の図')),
  ...logic('74LS136', quad('TI SDLS048 1 頁の図')),
  ...logic('74LS33', { source: 'TI SDLS101 1 頁の図', pins: '1:1Y 2:1A 3:1B 4:2Y 5:2A 6:2B 7:GND 8:3A 9:3B 10:3Y 11:4A 12:4B 13:4Y 14:VCC' }),
  ...logic('74LS21', { source: 'TI SDLS139 1 頁の図', pins: '1:1A 2:1B 3:NC 4:1C 5:1D 6:1Y 7:GND 8:2Y 9:2A 10:2B 11:NC 12:2C 13:2D 14:VCC' }),
  // TI の SN74LS05 の図は 9 番を 5A と刷っている (11 番も 5A)。ほかの 6 回路の反転と同じ 4A と読む。
  ...logic('74LS05', hex('TI SDLS030 1 頁の図')),
  ...logic('74LS06 74LS06N 74LS07', hex('TI SDLS020・SDLS021 1 頁の図')),
  ...latch('74HC373 74HCT373 74LS373', 'TI SN74HC373・CD74HCT373・SN74LS373 1 頁の図', 'LE'),
  ...latch('74LS374', 'TI SDLS165 1 頁の図', 'Cp'),
  ...decoder('74HC137 74HCT137', 'TI CD74HC137・CD74HCT137 1 頁の図', { ...letters('EA EB EC', '/LE /E1 E2'), ...LOW_OUTPUTS }),
  ...decoder('74HC237 74HCT237', 'TI CD74HC237・CD74HCT237 1 頁の図', letters('EA EB EC', '/LE /E1 E2')),
  ...decoder('74HC238 74HCT238', 'TI CD74HC238・CD74HCT238 1 頁の図', letters('EA EB EC', '/E1 /E2 E3')),
  ...logic('74LS221', { source: 'TI SN74LS221 1 頁の図', kicad: letters('1CLR 1CX 1RXCX 2CLR 2CX 2RXCX 1A 2A', '/CLR Cext RCext /CLR Cext RCext /A /A'), pins: '1:1A 2:1B 3:1CLR 4:/1Q 5:2Q 6:2CX 7:2RXCX 8:GND 9:2A 10:2B 11:2CLR 12:/2Q 13:1Q 14:1CX 15:1RXCX 16:VCC' }),
  ...logic('74LS241', { source: 'TI SDLS144 1 頁の図', kicad: BUFFER_LS, pins: '1:1G 2:1A1 3:2Y4 4:1A2 5:2Y3 6:1A3 7:2Y2 8:1A4 9:2Y1 10:GND 11:2A1 12:1Y4 13:2A2 14:1Y3 15:2A3 16:1Y2 17:2A4 18:1Y1 19:2G 20:VCC' }),
  ...logic('74LS243', { source: 'TI SDLS145 1 頁の図', kicad: letters('GAB GBA A1 A2 A3 A4 B1 B2 B3 B4', 'OEa OEb A0 A1 A2 A3 B0 B1 B2 B3'), pins: '1:GAB 2:NC 3:A1 4:A2 5:A3 6:A4 7:GND 8:B4 9:B3 10:B2 11:B1 12:NC 13:GBA 14:VCC' }),
  ...logic('74HC594', { source: 'TI SN74HC594 1 頁の図', kicad: { SRCLR: '/SRCLR', RCLR: '/RCLR' }, pins: "1:QB 2:QC 3:QD 4:QE 5:QF 6:QG 7:QH 8:GND 9:QH' 10:SRCLR 11:SRCLK 12:RCLK 13:RCLR 14:SER 15:QA 16:VCC" }),

  ...cmos('4001', { ...like('CD4001B'), as: QUAD_GATE }),
  ...cmos('4011', { ...like('CD4011B'), as: QUAD_GATE }),
  ...cmos('4070', { ...like('CD4070B'), as: QUAD_GATE }),
  ...cmos('4071', { ...like('CD4071B'), as: QUAD_GATE }),
  ...cmos('4081', { ...like('CD4081B'), as: QUAD_GATE }),
  ...cmos('4077', { source: 'TI SCHS055 1 頁の図', pins: '1:1A 2:1B 3:1Y 4:2Y 5:2A 6:2B 7:VSS 8:3A 9:3B 10:3Y 11:4Y 12:4A 13:4B 14:VDD' }),
  ...cmos('40106', { ...like('CD40106B'), as: HEX_GATE }),
  ...cmos('4069', { ...like('CD4069UB'), as: HEX_GATE }),
  ...cmos('4049 4050', { source: 'TI SCHS046 1 頁の図', pins: HEX_LEVEL }),
  ...cmos('4013', like('CD4013B', letters('Q1 /Q1 CLOCK1 RESET1 D1 SET1 Q2 /Q2 CLOCK2 RESET2 D2 SET2', 'Q /Q C R D S Q /Q C R D S'))),
  ...cmos('4027', { source: 'TI SCHS032 1 頁の図', kicad: letters('Q1 /Q1 CLOCK1 RESET1 J1 K1 SET1 Q2 /Q2 CLOCK2 RESET2 J2 K2 SET2', 'Q /Q C R J K S Q /Q C R J K S'),
    pins: '1:Q2 2:/Q2 3:CLOCK2 4:RESET2 5:K2 6:J2 7:SET2 8:VSS 9:SET1 10:J1 11:K1 12:RESET1 13:CLOCK1 14:/Q1 15:Q1 16:VDD' }),
  ...cmos('4017', like('CD4017B', letters('CO INH CLOCK RESET', 'Cout CKEN CLK Reset'))),
  // 部品カード (TI の CD4040B) は段を 1 から、KiCad は 0 から数える。
  ...cmos('4040', like('CD4040B', letters(`${run(12, (n) => `Q${n}`)} CLOCK R`, `${run(11, (n) => `Q${n}`, 0)} CLK Reset`))),
  ...cmos('4051', like('74HC4051', letters(`${run(7, (n) => `A${n}`, 0)} A E S0 S1 S2 GND VCC`, `${run(7, (n) => `X${n}`, 0)} X Inh A B C VSS VDD`))),
  ...cmos('4052', like('74HC4052', letters('A0 A1 A2 A3 AN B0 B1 B2 B3 BN E S0 S1 GND VCC', 'X0 X1 X2 X3 X Y0 Y1 Y2 Y3 Y Inh A B VSS VDD'))),
  ...cmos('4053', like('74HC4053', letters('A0 A1 AN B0 B1 BN C0 C1 CN E S0 S1 S2 GND VCC', 'X0 X1 X Y0 Y1 Y Z0 Z1 Z Inh A B C VSS VDD'))),
  // 9 番と 10 番の上線が TI の資料と逆なのは、74HC4060 の記号と同じ (`parts.mjs`)。
  ...cmos('4060', like('74HC4060', letters('QD QE QF QG QH QI QJ QL QM QN GND VCC CLKO /CLKO CLKI', 'Q4 Q5 Q6 Q7 Q8 Q9 Q10 Q12 Q13 Q14 VSS VDD /Φ0 Φ0 /Φ1'))),
  ...cmos('4066', like('74HC4066', letters('GND VCC', 'VSS VDD'))),
};

export const FAMILIES = { ...REGULATORS, ...TRANSISTORS, ...LOGIC };
