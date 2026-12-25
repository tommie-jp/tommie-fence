// kicad:circuits が試す部品の表。よく使う 100 個と、それに無い内蔵の記号と、同じ回路で試せる系列 (`families.mjs`)。
//
// **ピンの役割は KiCad の記号から書かない** (記号から取ると、記号の誤りも読み違いも同じ答えになって通る)。`pins` は
// データシートか規格を見て書いた `番号:役割` で、`source` がその出どころ。同梱の部品カードがある記号は、カードの名前を使う
// (カードもデータシートで確かめてある)。`kicad` は、役割と KiCad の名前の綴りが違うところだけの読み替え。
//
// 100 個は、公開されている KiCad の回路図 3,546 枚で使っている人の多い順 (2026-12-25 に数えた)。
import { FAMILIES } from './families.mjs';
import { ieeeOf } from './ieee.mjs';
import { letters } from './letters.mjs';

/** 向きの無い 2 ピン。役割の取り違えが無い。 */
const EITHER = { pins: '1:A 2:B', source: '向きの無い部品', isSame: true };
/** ダイオードの仲間。実物の印は帯で、番号は KiCad とフットプリントの決まり (1 番がカソード)。 */
const DIODE = { pins: '1:K 2:A', source: 'IPC-7351 の決まり (1 番がカソード)' };
/** 極性のあるコンデンサ。KiCad の記号のピンに名前は無く、1 番の側に + が描いてある。 */
const POLAR = { pins: '1:+ 2:-', source: 'IPC-7351 の決まり (1 番が +)', kicad: { '+': '', '-': '' } };
/** 実物ごとに番号の違う部品の、汎用の記号。資料が無いので、KiCad の記号の絵に従う。 */
const GENERIC = '汎用の記号 (番号は実物ごとに違うので、記号の絵に従う)';
const SUPPLY = { pins: '1:+ 2:-', source: GENERIC };
const BOX = { kind: 'box' };

const count = (last, from = 1) => Array.from({ length: last - from + 1 }, (_, index) => index + from);
/** 並んだだけのコネクタ。1 番を電源、2 番を GND に使い、残りは信号。 */
const header = (last) => ({
  kind: 'box', source: GENERIC, pins: ['1:VCC', '2:GND', ...count(last, 3).map((one) => `${one}:S${one}`)].join(' '),
  kicad: { VCC: 'Pin_1', GND: 'Pin_2', ...Object.fromEntries(count(last, 3).map((one) => [`S${one}`, `Pin_${one}`])) },
});
const GATE_LS = (gate, source) => ({ kind: 'box', pins: gate, source });
const TYPE_C = 'A1:GND A4:VBUS A5:CC1 A6:Dp1 A7:Dn1 A9:VBUS A12:GND B1:GND B4:VBUS B5:CC2 B6:Dp2 B7:Dn2 B9:VBUS B12:GND SH:SHIELD';
const TYPE_C_KICAD = { Dp1: 'D+', Dn1: 'D-', Dp2: 'D+', Dn2: 'D-' };
const USB_C = 'USB Type-C Cable and Connector Specification 表 3-4';
/** 資料で確かめられなかった部品の `source` (今は 0 個)。 */
export const UNCONFIRMED = null;

const FLOP = letters('1CLR 1CLK 1PRE 2CLR 2CLK 2PRE', '/R C /S /R C /S');
const BUFFER = letters('1A1 1A2 1A3 1A4 1Y1 1Y2 1Y3 1Y4 2A1 2A2 2A3 2A4 2Y1 2Y2 2Y3 2Y4', '1A0 1A1 1A2 1A3 1Y0 1Y1 1Y2 1Y3 2A3 2A2 2A1 2A0 2Y3 2Y2 2Y1 2Y0');

/** 出どころ (`source`) が null の部品は、資料を取れていない物。描いて試すが、合格に数えず「未確認」と出す。 */
export const TOP = {
  'Device/R': { kind: 'divider', native: 'resistor', ...EITHER },
  'Device/C': { kind: 'lowpass', native: 'capacitor', ...EITHER },
  'Device/LED': { kind: 'led', native: 'led', ...DIODE },
  'Device/C_Small': { kind: 'lowpass', native: 'capacitor', ...EITHER },
  'Switch/SW_Push': { kind: 'contact', native: 'button', ...EITHER },
  'Connector/TestPoint': { kind: 'point', native: 'none', pins: '1:T', source: '1 ピン', kicad: { T: '1' } },
  'Device/R_Small': { kind: 'divider', native: 'resistor', ...EITHER },
  'Connector_Generic/Conn_01x02': header(2),
  'Device/L': { kind: 'resonance', native: 'inductor', ...EITHER },
  'Device/C_Polarized': { kind: 'lowpass', native: 'ecap', ...POLAR },
  'Connector_Generic/Conn_01x04': header(4),
  'Device/R_US': { kind: 'divider', native: 'resistor', ...EITHER },
  'Device/D_Schottky': { kind: 'rectifier', native: 'schottky', ...DIODE },
  'Device/D': { kind: 'rectifier', native: 'diode', ...DIODE },
  'Connector/Conn_01x02_Pin': header(2),
  'Connector/Screw_Terminal_01x02': header(2),
  'Device/Crystal': { kind: 'crystal', ...EITHER },
  'Device/Crystal_GND24': { kind: 'crystal', pins: '1:A 2:GND 3:B 4:GND', source: GENERIC, kicad: { A: '1', B: '3', GND: 'G' } },
  'Connector/USB_C_Receptacle_USB2.0_16P': { ...BOX, pins: `${TYPE_C} A8:SBU1 B8:SBU2`, source: USB_C, kicad: TYPE_C_KICAD },
  'Device/R_Small_US': { kind: 'divider', native: 'resistor', ...EITHER },
  'Jumper/SolderJumper_2_Open': { kind: 'contact', native: 'switch', ...EITHER },
  'Device/L_Small': { kind: 'resonance', native: 'inductor', ...EITHER },
  'Switch/SW_SPDT': { kind: 'selector', native: 'spdt', pins: '1:NO 2:COM 3:NC', source: GENERIC, kicad: { NO: 'A', COM: 'B', NC: 'C' } },
  'Switch/SW_SPST': { kind: 'contact', native: 'switch', ...EITHER },
  'Device/Fuse': { kind: 'series', native: 'fuse', ...EITHER },
  'Connector/Conn_01x04_Pin': header(4),
  'Device/Battery_Cell': { kind: 'battery', native: 'battery', ...SUPPLY },
  'Connector_Generic/Conn_02x05_Odd_Even': header(10),
  'Device/R_Potentiometer': { kind: 'pot', native: 'potentiometer', pins: '1:END1 2:WIPER 3:END2', source: GENERIC, kicad: { END1: '1', WIPER: '2', END2: '3' } },
  'Regulator_Linear/AMS1117-3.3': { kind: 'ldo', pins: '1:GND 2:OUT 3:IN', source: 'Advanced Monolithic Systems AMS1117 (SOT-223)', kicad: { OUT: 'VO', IN: 'VI' } },
  'Connector/Conn_Coaxial': { ...BOX, pins: '1:SIG 2:GND', source: GENERIC, kicad: { SIG: 'In', GND: 'Ext' } },
  'Device/C_Polarized_Small': { kind: 'lowpass', native: 'ecap', ...POLAR },
  'Device/D_Zener': { kind: 'zener', native: 'zener', ...DIODE },
  'Device/Polyfuse': { kind: 'series', native: 'fuse', ...EITHER },
  'Device/LED_Small': { kind: 'led', native: 'led', ...DIODE },
  'Connector_Generic/Conn_02x03_Odd_Even': header(6),
  'Device/FerriteBead': { kind: 'series', native: 'lamp', ...EITHER },
  'Diode/1N4148': { kind: 'rectifier', native: 'diode', model: '1N4148', ...DIODE },
  'Device/FerriteBead_Small': { kind: 'series', native: 'lamp', ...EITHER },
  'Jumper/Jumper_2_Open': { kind: 'contact', native: 'switch', ...EITHER },
  'Power_Protection/USBLC6-2SC6': { ...BOX, pins: '1:IO1 2:GND 3:IO2 4:IO2 5:VBUS 6:IO1', source: 'ST USBLC6-2 1 頁の図', kicad: { IO1: 'I/O1', IO2: 'I/O2' } },
  'Connector/Conn_01x02_Socket': header(2),
  'Device/Crystal_GND24_Small': { kind: 'crystal', pins: '1:A 2:GND 3:B 4:GND', source: GENERIC, kicad: { A: '1', B: '3', GND: 'G' } },
  'Device/D_TVS': { kind: 'clamp', ...EITHER },
  'Memory_Flash/W25Q128JVS': { ...BOX, pins: '1:/CS 2:DO 3:/WP 4:GND 5:DI 6:CLK 7:/HOLD 8:VCC', source: 'Winbond W25Q128JV 3.3 節', kicad: { DO: 'DO/IO1', '/WP': '/WP/IO2', DI: 'DI/IO0', '/HOLD': '/HOLD//RESET/IO3' } },
  'Device/D_Small': { kind: 'rectifier', native: 'diode', ...DIODE },
  'Device/C_Polarized_US': { kind: 'lowpass', native: 'ecap', ...POLAR },
  'Connector/Conn_01x04_Socket': header(4),
  'Transistor_FET/2N7002': { kind: 'nmos', native: 'nmos' },
  'Device/Buzzer': { kind: 'series', native: 'speaker', ...SUPPLY },
  'Regulator_Linear/AP2112K-3.3': { kind: 'ldo', pins: '1:IN 2:GND 3:EN 4:NC 5:OUT', source: 'Diodes AP2112 (SOT25)', kicad: { IN: 'VIN', OUT: 'VOUT' } },
  'Device/Polyfuse_Small': { kind: 'series', native: 'fuse', ...EITHER },
  'MCU_RaspberryPi/RP2040': {
    ...BOX, source: 'RP2040 Datasheet 1.4.1 図 3',
    pins: '1:IOVDD 2:GPIO0 3:GPIO1 4:GPIO2 5:GPIO3 6:GPIO4 7:GPIO5 8:GPIO6 9:GPIO7 10:IOVDD 11:GPIO8 12:GPIO9 13:GPIO10 14:GPIO11 15:GPIO12 16:GPIO13 17:GPIO14 18:GPIO15 19:TESTEN 20:XIN 21:XOUT 22:IOVDD 23:DVDD'
      + ' 24:SWCLK 25:SWDIO 26:RUN 27:GPIO16 28:GPIO17 29:GPIO18 30:GPIO19 31:GPIO20 32:GPIO21 33:IOVDD 34:GPIO22 35:GPIO23 36:GPIO24 37:GPIO25 38:GPIO26/ADC0 39:GPIO27/ADC1 40:GPIO28/ADC2 41:GPIO29/ADC3 42:IOVDD'
      + ' 43:ADC_AVDD 44:VREG_VIN 45:VREG_VOUT 46:USB_DM 47:USB_DP 48:USB_VDD 49:IOVDD 50:DVDD 51:QSPI_SD3 52:QSPI_SCLK 53:QSPI_SD0 54:QSPI_SD2 55:QSPI_SD1 56:/QSPI_SS 57:GND',
  },
  'Transistor_FET/AO3400A': { kind: 'nmos', native: 'nmos', pins: '1:G 2:S 3:D', source: 'Alpha & Omega AO3400A 1 頁の図 (番号は SOT-23 の決まり)' },
  'Transistor_FET/AO3401A': { kind: 'pmos', native: 'pmos', pins: '1:G 2:S 3:D', source: 'Alpha & Omega AO3401A 1 頁の図 (番号は SOT-23 の決まり)' },
  'Device/Battery': { kind: 'battery', native: 'battery', ...SUPPLY },
  'Connector/Barrel_Jack_Switch': { ...BOX, pins: '1:VCC 2:GND 3:DET', source: GENERIC, kicad: { VCC: '', GND: '', DET: '' } },
  'Device/R_Pack04': { ...BOX, pins: '1:R1_1 2:R2_1 3:R3_1 4:R4_1 5:R4_2 6:R3_2 7:R2_2 8:R1_2', source: GENERIC, kicad: Object.fromEntries(count(4).flatMap((n) => [[`R${n}_1`, `R${n}.1`], [`R${n}_2`, `R${n}.2`]])) },
  'Connector/USB_A': { ...BOX, pins: '1:VBUS 2:D- 3:D+ 4:GND SH:SHIELD', source: 'USB 2.0 Specification 表 6-1', kicad: { SHIELD: 'Shield' } },
  'Connector/USB_B_Micro': { ...BOX, pins: '1:VBUS 2:D- 3:D+ 4:ID 5:GND SH:SHIELD', source: 'Micro-USB Cables and Connectors Specification 1.01 表 4-2', kicad: { SHIELD: 'Shield' } },
  'Diode/1N4148W': { kind: 'rectifier', native: 'diode', model: '1N4148', ...DIODE },
  'Transistor_FET/BSS138': { kind: 'nmos', native: 'nmos', pins: '1:G 2:S 3:D', source: 'onsemi BSS138 (SOT-23)' },
  'Transistor_BJT/2N3904': { kind: 'npn', native: 'npn', model: '2N3904' },
  'Device/RotaryEncoder_Switch': { ...BOX, pins: 'A:A B:B C:COM S1:SW1 S2:SW2', source: GENERIC, kicad: { COM: 'C', SW1: 'S1', SW2: 'S2' } },
  '74xx/74LS04': GATE_LS('1:1A 2:1Y 3:2A 4:2Y 5:3A 6:3Y 7:GND 8:4Y 9:4A 10:5Y 11:5A 12:6Y 13:6A 14:VCC', 'TI SDLS029C 1 頁'),
  '74xx/74LS32': GATE_LS('1:1A 2:1B 3:1Y 4:2A 5:2B 6:2Y 7:GND 8:3Y 9:3A 10:3B 11:4Y 12:4A 13:4B 14:VCC', 'TI SDLS100 1 頁の図'),
  'Device/C_Polarized_Small_US': { kind: 'lowpass', native: 'ecap', ...POLAR },
  'Device/D_Schottky_Small': { kind: 'rectifier', native: 'schottky', ...DIODE },
  'Regulator_Linear/XC6206PxxxMR': { kind: 'ldo', pins: '1:GND 2:OUT 3:IN', source: 'Torex XC6206 ETR0305 PIN ASSIGNMENT (SOT-23)', kicad: { OUT: 'VO', IN: 'VI' } },
  'Connector/TestPoint_Small': { kind: 'point', native: 'none', pins: '1:T', source: '1 ピン', kicad: { T: '1' } },
  'Regulator_Linear/L7805': { kind: 'regulator', native: 'regulator', model: '7805' },
  '74xx/74LS00': BOX,
  'Regulator_Linear/LM7805_TO220': { kind: 'regulator', native: 'regulator', model: '7805', pins: '1:IN 2:GND 3:OUT', source: 'TI LM340/LM7805 (TO-220)', kicad: { IN: 'VI', OUT: 'VO' } },
  'Device/Crystal_Small': { kind: 'crystal', ...EITHER },
  'Connector/USB_C_Receptacle_USB2.0_14P': { ...BOX, pins: TYPE_C, source: USB_C, kicad: TYPE_C_KICAD },
  'LED/WS2812B': { ...BOX, pins: '1:VDD 2:DOUT 3:VSS 4:DIN', source: 'Worldsemi WS2812B のピンの表' },
  'Amplifier_Operational/TL072': { kind: 'opamp', native: 'opamp', model: 'TL072' },
  'Amplifier_Operational/LM358': { kind: 'opamp', native: 'opamp', model: 'LM358' },
  'Motor/Motor_DC': { kind: 'series', native: 'motor', ...SUPPLY },
  'Diode/1N4007': { kind: 'rectifier', native: 'diode', model: '1N4007', ...DIODE },
  'Device/Thermistor_NTC': { kind: 'divider', native: 'thermistor-ntc', ...EITHER },
  'Switch/SW_DPDT_x2': { ...BOX, pins: '1:NO1 2:COM1 3:NC1 4:NO2 5:COM2 6:NC2', source: GENERIC, kicad: { NO1: 'A', COM1: 'B', NC1: 'C', NO2: 'A', COM2: 'B', NC2: 'C' } },
  '74xx/74HC595': BOX,
  'Switch/SW_MEC_5E': { ...BOX, pins: '1:SW1 2:SW2 3:LED_K 4:LED_A', source: GENERIC, kicad: { SW1: '1', SW2: '2', LED_K: 'K', LED_A: 'A' } },
  'Device/Speaker': { kind: 'series', native: 'speaker', ...EITHER },
  'RF_Module/ESP32-S3-WROOM-1': {
    ...BOX, source: 'Espressif ESP32-S3-WROOM-1 Datasheet v1.8 表 3-1', kicad: { IO19: 'USB_D-', IO20: 'USB_D+', EPAD: 'GND' },
    pins: '1:GND 2:3V3 3:EN 4:IO4 5:IO5 6:IO6 7:IO7 8:IO15 9:IO16 10:IO17 11:IO18 12:IO8 13:IO19 14:IO20 15:IO3 16:IO46 17:IO9 18:IO10 19:IO11 20:IO12 21:IO13 22:IO14 23:IO21 24:IO47 25:IO48 26:IO45 27:IO0 28:IO35'
      + ' 29:IO36 30:IO37 31:IO38 32:IO39 33:IO40 34:IO41 35:IO42 36:RXD0 37:TXD0 38:IO2 39:IO1 40:GND 41:EPAD',
  },
  '74xx/74LS08': GATE_LS('1:1A 2:1B 3:1Y 4:2A 5:2B 6:2Y 7:GND 8:3Y 9:3A 10:3B 11:4Y 12:4A 13:4B 14:VCC', 'TI SDLS033 1 頁の図'),
  // 古い手引き (Rev. 2.3) は 19〜26 番を A7〜A0 と逆に刷っている。新しい資料の並び (3V3 の側から A0) と基板の字に合わせる。
  'MCU_Module/Arduino_Nano_v3.x': {
    ...BOX, source: 'Arduino Nano のデータシート 5.1・5.2 節 (並び) と手引き Rev. 2.3 (番号)',
    pins: '1:D1/TX 2:D0/RX 3:/RESET 4:GND 5:D2 6:D3 7:D4 8:D5 9:D6 10:D7 11:D8 12:D9 13:D10 14:D11 15:D12 16:D13 17:3V3 18:AREF 19:A0 20:A1 21:A2 22:A3 23:A4 24:A5 25:A6 26:A7 27:+5V 28:/RESET 29:GND 30:VIN',
  },
  'Connector/Micro_SD_Card': { ...BOX, pins: '1:DAT2 2:DAT3/CD 3:CMD 4:VDD 5:CLK 6:VSS 7:DAT0 8:DAT1 SH:SHIELD', source: 'Transcend microSDHC10 Card Ver 1.2 Pin Definition' },
  'Connector/TestPoint_Probe': { kind: 'point', native: 'none', pins: '1:T', source: '1 ピン', kicad: { T: '1' } },
  'Device/Fuse_Small': { kind: 'series', native: 'fuse', ...EITHER },
  '74xx/74LS74': {
    ...BOX, source: 'TI SDLS119 1 頁の図', kicad: FLOP,
    pins: '1:1CLR 2:1D 3:1CLK 4:1PRE 5:1Q 6:/1Q 7:GND 8:/2Q 9:2Q 10:2PRE 11:2CLK 12:2D 13:2CLR 14:VCC',
  },
  'Diode/1N4001': { kind: 'rectifier', native: 'diode', model: '1N4001', ...DIODE },
  'Diode/1N5819': { kind: 'rectifier', native: 'schottky', model: '1N5819', ...DIODE },
  'Power_Protection/USBLC6-2P6': { ...BOX, pins: '1:IO1 2:GND 3:IO2 4:IO2 5:VBUS 6:IO1', source: 'ST USBLC6-2 1 頁の図', kicad: { IO1: 'I/O1', IO2: 'I/O2' } },
  'Connector/Raspberry_Pi_2_3': {
    ...BOX, source: 'Raspberry Pi 4 Model B Datasheet 図 3 (40 ピンの並びは前の機種と同じと書いてある)',
    pins: '1:3V3 2:5V 3:GPIO2 4:5V 5:GPIO3 6:GND 7:GPIO4 8:GPIO14 9:GND 10:GPIO15 11:GPIO17 12:GPIO18 13:GPIO27 14:GND 15:GPIO22 16:GPIO23 17:3V3 18:GPIO24 19:GPIO10 20:GND 21:GPIO9 22:GPIO25 23:GPIO11 24:GPIO8 25:GND'
      + ' 26:GPIO7 27:ID_SD 28:ID_SC 29:GPIO5 30:GND 31:GPIO6 32:GPIO12 33:GPIO13 34:GND 35:GPIO19 36:GPIO16 37:GPIO26 38:GPIO20 39:GND 40:GPIO21',
    // KiCad は `SDA/GPIO2` のように別の働きを `/` で並べる。役割はそのどれか 1 つと同じであればよい。
    isOneOf: true,
  },
  'Connector/Barrel_Jack': { ...BOX, pins: '1:VCC 2:GND', source: GENERIC, kicad: { VCC: '', GND: '' } },
  'Diode/1N4148WS': { kind: 'rectifier', native: 'diode', model: '1N4148', ...DIODE },
  '74xx/74LS02': GATE_LS('1:1Y 2:1A 3:1B 4:2Y 5:2A 6:2B 7:GND 8:3A 9:3B 10:3Y 11:4A 12:4B 13:4Y 14:VCC', 'TI SDLS027 1 頁の図'),
  'Transistor_BJT/BC817': { kind: 'npn', native: 'npn', pins: '1:B 2:E 3:C', source: 'onsemi BC817 (SOT-23)' },
};

/** 100 個に無い内蔵の記号。役割は部品カードから。 */
export const BUNDLED = {
  'Transistor_BJT/2N3906': { kind: 'pnp', native: 'pnp', model: '2N3906' },
  'Transistor_BJT/PN2222A': { kind: 'npn', native: 'npn', model: '2N2222' },
  'Transistor_BJT/2SC1815': { kind: 'npn', native: 'npn', model: '2SC1815' },
  'Transistor_BJT/2SA1015': { kind: 'pnp', native: 'pnp', model: '2SA1015' },
  'Transistor_FET/2N7000': { kind: 'nmos', native: 'nmos', model: '2N7000' },
  'Transistor_FET/BS170': { kind: 'nmos', native: 'nmos' },
  'Transistor_FET/BSS84': { kind: 'pmos', native: 'pmos' },
  'Transistor_FET/IRF540N': { kind: 'nmos', native: 'nmos' },
  'Transistor_FET/IRF9540N': { kind: 'pmos', native: 'pmos' },
  'Regulator_Linear/L7905': { kind: 'negative', kicad: { IN: 'VI', OUT: 'VO' } },
  'Timer/NE555P': { kind: 'timer', native: 'ic', model: 'NE555', kicad: { RESET: '/RST' } },
  'Amplifier_Operational/LM324': { kind: 'opamp', native: 'opamp', model: 'LM324' },
  'Amplifier_Operational/LM741': { kind: 'opamp', native: 'opamp', model: 'LM741', kicad: { OFFSET1: 'NULL', OFFSET2: 'NULL' } },
  'Amplifier_Operational/NE5532': { kind: 'opamp', native: 'opamp', model: 'NE5532' },
  'Amplifier_Operational/NJM4556A': { kind: 'opamp', native: 'opamp', model: 'NJM4556A' },
  'Amplifier_Operational/TL071': { kind: 'opamp', native: 'opamp', model: 'TL071', kicad: { NC: 'NULL' } },
  'Amplifier_Audio/LM386': { ...BOX, isAmp: true, kicad: { GAIN1: 'GAIN', GAIN8: 'GAIN' } },
  'Comparator/LM393': { kind: 'comparator', native: 'opamp', model: 'LM393', isAmp: true },
  '74xx/74HC00': BOX, '74xx/74HC02': BOX, '74xx/74HC04': BOX, '74xx/74HC14': BOX, '74xx/74HC74': { ...BOX, kicad: FLOP }, '74xx/74HC85': { ...BOX, kicad: letters('LTIN EQIN GTIN GTOUT EQOUT LTOUT', 'Ia<b Ia=b Ia>b Oa>b Oa=b Oa<b') }, '74xx/74HC86': BOX,
  '74xx/74HC123': { ...BOX, kicad: letters('1R 1CX 1RXCX 2R 2CX 2RXCX', 'Clr Cext RCext Clr Cext RCext') }, '74xx/74HC138': { ...BOX, kicad: letters('A B C G2A G2B G1', 'A0 A1 A2 /E0 /E1 E2') }, '74xx/74HC164': { ...BOX, kicad: letters('A B QA QB QC QD QE QF QG QH CLK CLR', 'DSA DSB Q0 Q1 Q2 Q3 Q4 Q5 Q6 Q7 CP /MR') }, '74xx/74HC165': { ...BOX, kicad: letters('SH/LD CLK CLKINH SER A B C D E F G H QH /QH', '/PL CP /CE DS D0 D1 D2 D3 D4 D5 D6 D7 Q7 /Q7') }, '74xx/74HC193': BOX, '74xx/74HC240': { ...BOX, kicad: BUFFER }, '74xx/74HC244': { ...BOX, kicad: BUFFER },
  '74xx/74HC245': { ...BOX, kicad: letters('DIR OE A1 A2 A3 A4 A5 A6 A7 A8 B1 B2 B3 B4 B5 B6 B7 B8', 'A->B CE A0 A1 A2 A3 A4 A5 A6 A7 B0 B1 B2 B3 B4 B5 B6 B7') }, '74xx/74HC273': { ...BOX, kicad: letters('CLR CLK 1D 1Q 2D 2Q 3D 3Q 4D 4Q 5D 5Q 6D 6Q 7D 7Q 8D 8Q', '/Mr Cp D0 Q0 D1 Q1 D2 Q2 D3 Q3 D4 Q4 D5 Q5 D6 Q6 D7 Q7') }, '74xx/74HC4051': BOX, 
  // KiCad の 9 番と 10 番の上線は、TI の資料 (9 番が φO、10 番がその反転) と逆。記号は直さずに使い、図には部品カードの名前を出す。
  '74xx/74HC4060': { ...BOX, kicad: letters('QD QE QF QG QH QI QJ QL QM QN GND VCC CLKO /CLKO CLKI', 'Q4 Q5 Q6 Q7 Q8 Q9 Q10 Q12 Q13 Q14 VSS VDD /Φ0 Φ0 /Φ1') },
  'MCU_Microchip_ATmega/ATmega328P-P': { ...BOX, kicad: letters('PC6 PB6 PB7', '/RESET/PC6 XTAL1/PB6 XTAL2/PB7') },
  'Analog_ADC/MCP3008': { ...BOX, kicad: letters('DIN DOUT VREF VDD', 'Din Dout Vref Vdd') },
  'Driver_Motor/L293D': { ...BOX, kicad: letters('12EN 34EN GROUND', 'EN1,2 EN3,4 GND') },
  'Transistor_Array/ULN2003A': { ...BOX, kicad: letters('1B 2B 3B 4B 5B 6B 7B 1C 2C 3C 4C 5C 6C 7C', 'I1 I2 I3 I4 I5 I6 I7 O1 O2 O3 O4 O5 O6 O7') },
  'Isolator/ISO7721D': BOX,
  'Sensor/DHT11': { ...BOX, kicad: letters('VCC', 'VDD') },
};

const CONFIRMED = { ...TOP, ...BUNDLED, ...FAMILIES };
/** 同じ品の、IEEE 形の記号。 */
export const IEEE = ieeeOf(CONFIRMED);
export const PARTS = { ...CONFIRMED, ...IEEE };
