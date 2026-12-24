// ロジックの残り (families.mjs の LOGIC に無い物)。**資料の並びの図を、1 番のピンから順に書き写した**表。
//
// 1 行めが資料の名前、2 行めが KiCad の記号の名前で、違うピンだけを書く (同じか、名前の無いピンは `.`)。
import { family } from './family.mjs';

/** 並びの図 1 つ分。`roles` と `names` は 1 番から順。 */
export function dip(source, roles, names = '') {
  const [from, to] = [roles.trim().split(/\s+/), names.trim() === '' ? [] : names.trim().split(/\s+/)];
  if (to.length > 0 && to.length !== from.length) throw new Error(`${source}: 名前の数が違います (${from.length} と ${to.length})`);
  const kicad = Object.fromEntries(to.flatMap((name, index) => (name === '.' ? [] : [[from[index], name]])));
  return { kind: 'box', source, pins: from.map((role, index) => `${index + 1}:${role}`).join(' '), kicad };
}
const ti = (sheet) => `TI ${sheet} の並びの図`;
const ttl = (names, sheet, roles, kicad) => family('74xx', names, dip(ti(sheet), roles, kicad));
const cmos = (names, sheet, roles, kicad) => family('4xxx', names, dip(ti(sheet), roles, kicad));

const LATCH = 'OE 1Q 1D 2D 2Q 3Q 3D 4D 4Q GND CLK 5Q 5D 6D 6Q 7Q 7D 8D 8Q VCC';
const LATCH_KICAD = (clock) => `. O0 D0 D1 O1 O2 D2 D3 O3 . ${clock} O4 D4 D5 O5 O6 D6 D7 O7 .`;
const LATCH_HC = 'OE Q0 D0 D1 Q1 Q2 D2 D3 Q3 GND CP Q4 D4 D5 Q5 Q6 D6 D7 Q7 VCC';
const LATCH_HC_KICAD = '. O0 . . O1 O2 . . O3 . Cp O4 . . O5 O6 . . O7 .';
const COMPARE_HC = '/E A0 B0 A1 B1 A2 B2 A3 B3 GND A4 B4 A5 B5 A6 B6 A7 B7 Y VCC';
const COMPARE_KICAD = 'G P0 R0 P1 R1 P2 R2 P3 R3 . P4 R4 P5 R5 P6 R6 P7 R7 P=R .';
const REGISTER_HC = '/OE1 /OE2 Q0 Q1 Q2 Q3 CP GND /E1 /E2 D3 D2 D1 D0 MR VCC';
const REGISTER_KICAD = 'Oe1 Oe2 Q0 Q1 Q2 Q3 Cp . E1 E2 D3 D2 D1 D0 Mr .';
const COUNTER_590 = 'QB QC QD QE QF QG QH GND /RCO /CCLR CCLK /CCKEN RCLK /OE QA VCC';
const COUNTER_590_KICAD = 'Q1 Q2 Q3 Q4 Q5 Q6 Q7 . . /MRC CPC /CE CPR . Q0 .';
const UP_DOWN = 'B QB QA DOWN UP QC QD GND D C /LOAD /CO /BO CLR A VCC';
const SELECT = 'A/B 1A 1B 1Y 2A 2B 2Y GND 3Y 3B 3A 4Y 4B 4A /G VCC';
const SELECT_KICAD = (enable) => `S I0a I1a Za I0b I1b Zb . Zd I1d I0d Zc I1c I0c ${enable} .`;
const SEGMENT = 'B C /LT /BI/RBO /RBI D A GND e d c b a g f VCC';
const HEX_ENABLE = (first, second) => `${first} A1 Y1 A2 Y2 A3 Y3 GND Y4 A4 Y5 A5 Y6 A6 ${second} VCC`;
const PAIR_ENABLE = '/1G 1A1 1Y1 1A2 1Y2 1A3 1Y3 GND 1Y4 1A4 2Y1 2A1 2Y2 2A2 /2G VCC';
const DECODE_1OF10 = '0 1 2 3 4 5 6 GND 7 8 9 D C B A VCC';
const DUAL_DECODE = '1C /1G B 1Y3 1Y2 1Y1 1Y0 GND 2Y0 2Y1 2Y2 2Y3 A /2G /2C VCC';
const DUAL_DECODE_KICAD = 'Ea1 Ea2 A1 Q3a Q2a Q1a Q0a . Q0b Q1b Q2b Q3b A0 Eb1 Eb2 .';
const BUS10 = 'NC A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 GND B10 B9 B8 B7 B6 B5 B4 B3 B2 B1 /OE VCC';
const BUS_2X5 = '/1OE 1B1 1A1 1A2 1B2 1B3 1A3 1A4 1B4 1B5 1A5 GND /2OE 2A1 2B1 2B2 2A2 2A3 2B3 2B4 2A4 2A5 2B5 VCC';
const MUX16 = 'COMMON I7 I6 I5 I4 I3 I2 I1 I0 S0 S1 GND S3 S2 /E I15 I14 I13 I12 I11 I10 I9 I8 VCC';
const HEX_BUFFER = '1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC';
const QUAD_ENABLE = '1OE 1A 1Y 2OE 2A 2Y GND 3Y 3A 3OE 4Y 4A 4OE VCC';
const NOR_FIRST = '1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC';

/** 向かい合う 2 列の並び。`left` は 1 番から上から下へ、`right` は最後の番号から上から下へ (資料の図の見たまま)。 */
const facing = (left, right) => `${left} ${right.split(' ').reverse().join(' ')}`;
const BUS_2X10 = facing('NC 1A1 1A2 1A3 1A4 1A5 1A6 GND 1A7 1A8 1A9 1A10 2A1 2A2 VCC 2A3 GND 2A4 2A5 2A6 2A7 2A8 2A9 2A10',
  '/1OE /2OE 1B1 1B2 1B3 1B4 1B5 GND 1B6 1B7 1B8 1B9 1B10 2B1 2B2 2B3 GND 2B4 2B5 2B6 2B7 2B8 2B9 2B10');
const BUS_2X10_KICAD = BUS_2X10.replace(/\/([12])OE/g, '$1/OE');
const EXCHANGE_12 = facing('S0 1A1 1A2 2A1 2A2 3A1 3A2 GND 4A1 4A2 5A1 5A2 6A1 6A2 7A1 7A2 VCC 8A1 GND 8A2 9A1 9A2 10A1 10A2 11A1 11A2 12A1 12A2',
  'S1 S2 1B1 1B2 2B1 2B2 3B1 GND 3B2 4B1 4B2 5B1 5B2 6B1 6B2 7B1 7B2 8B1 GND 8B2 9B1 9B2 10B1 10B2 11B1 11B2 12B1 12B2');
const TRANSCEIVER_16 = facing('T/R1 B0 B1 GND B2 B3 VCC B4 B5 GND B6 B7 B8 B9 GND B10 B11 VCC B12 B13 GND B14 B15 T/R2',
  '/OE1 A0 A1 GND A2 A3 VCC A4 A5 GND A6 A7 A8 A9 GND A10 A11 VCC A12 A13 GND A14 A15 /OE2');
const SHIFTER_16 = facing('1DIR 1B1 1B2 GND 1B3 1B4 VCCB 1B5 1B6 GND 1B7 1B8 2B1 2B2 GND 2B3 2B4 VCCB 2B5 2B6 GND 2B7 2B8 2DIR',
  '/1OE 1A1 1A2 GND 1A3 1A4 VCCA 1A5 1A6 GND 1A7 1A8 2A1 2A2 GND 2A3 2A4 VCCA 2A5 2A6 GND 2A7 2A8 /2OE');
/** KiCad は桁を 0 から数え、電源を `VCC(A)` と書く。 */
const SHIFTER_16_KICAD = SHIFTER_16.replace(/(\d[AB])(\d)/g, (_, side, digit) => `${side}${digit - 1}`).replace(/VCC([AB])/g, 'VCC($1)').replace('/2OE', '2/OE').replace('/1OE', '1/OE');
const DRIVER_20 = facing('1OE1 1Y1 1Y2 GND 1Y3 1Y4 VCC 1Y5 1Y6 1Y7 GND 1Y8 1Y9 1Y10 2Y1 2Y2 2Y3 GND 2Y4 2Y5 2Y6 VCC 2Y7 2Y8 GND 2Y9 2Y10 2OE1',
  '1OE2 1A1 1A2 GND 1A3 1A4 VCC 1A5 1A6 1A7 GND 1A8 1A9 1A10 2A1 2A2 2A3 GND 2A4 2A5 2A6 VCC 2A7 2A8 GND 2A9 2A10 2OE2');

const TTL = {
  ...ttl('7400', 'SDLS025D', '1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC'),
  ...ttl('7402', 'SDLS027', NOR_FIRST),
  // KiCad の 7454 は、出力が 6 番 (資料では 8 番)。74LS54 の並びと混ざっている。
  ...ttl('7454', 'SDLS115 (SN7454N)', 'A C D E F NC GND Y G H NC NC B VCC'),
  ...ttl('74LS54N', 'SDLS115 (SN74LS54N)', 'A B C D E Y GND NC F G H I J VCC'),
  ...ttl('74LS51', 'SDLS113', '1A 2A 2B 2C 2D 2Y GND 1Y 1D 1E 1F 1B 1C VCC'),
  ...ttl('74AHC373 74AHCT373', 'SCLS235K・SCLS239P', LATCH.replace('CLK', 'LE'), LATCH_KICAD('.')),
  ...ttl('74AHC374 74AHCT374', 'SCLS240K・SCLS241O', LATCH, LATCH_KICAD('Cp')),
  ...ttl('74HC374 74HCT374', 'SCHS183E', LATCH_HC, LATCH_HC_KICAD),
  ...ttl('74HC173 74HCT173', 'SCHS158F', REGISTER_HC, REGISTER_KICAD),
  ...ttl('74LS173', 'SDLS067A', 'M N 1Q 2Q 3Q 4Q CLK GND /G1 /G2 4D 3D 2D 1D CLR VCC', REGISTER_KICAD),
  ...ttl('74HC192', 'SCHS163F', 'P1 Q1 Q0 CPD CPU Q2 Q3 GND P3 P2 /PL /TCU /TCD MR P0 VCC', 'B QB QA DOWN UP QC QD . D C /LOAD /CO /BO CLR A .'),
  ...ttl('74LS192', 'SDLS074', UP_DOWN),
  // 資料は段を 1 から、KiCad は 0 から数える。
  ...ttl('74HC4024', 'SCHS202D', 'CP MR Q7 Q6 Q5 Q4 GND NC Q3 NC Q2 Q1 NC VCC', '/CP . Q6 Q5 Q4 Q3 . . Q2 . Q1 Q0 . .'),
  ...ttl('74HC590 74HC590A', 'SCLS039F', COUNTER_590, COUNTER_590_KICAD),
  ...ttl('74LS590', 'SN74LS590', 'QB QC QD QE QF QG QH GND /RCO /CCLR CCK /CCKEN RCK /G QA VCC', 'Q1 Q2 Q3 Q4 Q5 Q6 Q7 . . /MRC CPC /CE CPR /OE Q0 .'),
  ...ttl('74HC688 74HCT688', 'SCHS196E', COMPARE_HC, COMPARE_KICAD),
  ...ttl('74LS688', 'SN74LS688', '/G P0 Q0 P1 Q1 P2 Q2 P3 Q3 GND P4 Q4 P5 Q5 P6 Q6 P7 Q7 /P=Q VCC', COMPARE_KICAD),
  ...ttl('74LVC125 SN74LV4T125', 'SCAS290T・SCLS749C', QUAD_ENABLE),
  ...ttl('SN74LS07 SN74LS07N', 'SDLS021D', HEX_BUFFER),
  ...ttl('74LV14', 'SCLS386L', HEX_BUFFER, `${'. '.repeat(13)}3.3V`),
  ...ttl('74LV8154', 'SCLS589B', 'CLKA CLKB /GAL /GAU /GBL /GBU RCLK /RCOA /CLKBEN GND /CCLR Y7 Y6 Y5 Y4 Y3 Y2 Y1 Y0 VCC', 'CKLA . . . . . . . . . . . . . . . . . . .'),
  ...ttl('CD74AC238', 'SCHS331B', 'A B C /G2A /G2B G1 Y7 GND Y6 Y5 Y4 Y3 Y2 Y1 Y0 VCC', 'A0 A1 A2 /E1 /E2 E3 . . . . . . . . . .'),
  ...ttl('CD74HC4067M CD74HC4067SM', 'SCHS209D', MUX16, `COM ${'. '.repeat(23)}`),
  ...ttl('74CBTLV3257', 'SCDS040N', 'S 1B1 1B2 1A 2B1 2B2 2A GND 3A 3B2 3B1 4A 4B2 4B1 /OE VCC'),
  ...ttl('74CBT3861 74CBTD3861 74CBTLV3861', 'SCDS061D・SCDS084G・SCDS041H', BUS10),
  ...ttl('SN74CB3Q3384ADBQ SN74CB3Q3384APW', 'SCDS114E', BUS_2X5),
  ...ttl('74LS107', 'SDLS036', '1J /1Q 1Q 1K 2Q /2Q GND 2J 2CLK /2CLR 2K 1CLK /1CLR VCC', '. . . . . . . . C /R . C /R .'),
  ...ttl('74LS109', 'SN74LS109A', '/1CLR 1J /1K 1CLK /1PRE 1Q /1Q GND /2Q 2Q /2PRE 2CLK /2K 2J /2CLR VCC', '/R . . C /S . . . . . /S C . . /R .'),
  ...ttl('74LS73', 'SDLS118', '1CLK /1CLR 1K VCC 2CLK /2CLR 2J /2Q 2Q 2K GND 1Q /1Q 1J', 'C /R . . C /R . . . . . . . .'),
  ...ttl('74LS121', 'SDLS042A', '/Q NC A1 A2 B Q GND NC Rint Cext Rext/Cext NC NC VCC', '. . . . . . . . . . R/Cext . . .'),
  ...ttl('74LS122', 'SDLS043', 'A1 A2 B1 B2 /CLR /Q GND Q Rint NC Cext NC Rext/Cext VCC', '. . . . Clr . . . . . . . R/Cext .'),
  ...ttl('74LS145', 'SN74LS145', DECODE_1OF10, 'Q0 Q1 Q2 Q3 Q4 Q5 Q6 . Q7 Q8 Q9 P3 P2 P1 P0 .'),
  ...ttl('74LS42', 'SDLS109', DECODE_1OF10, '. . . . . . . . . . . A3 A2 A1 A0 .'),
  ...ttl('74LS148', 'SDLS053B', '4 5 6 7 EI A2 A1 GND A0 0 1 2 3 GS EO VCC', 'I4 I5 I6 I7 . S2 S1 . S0 IO I1 I2 I3 . . .'),
  ...ttl('74LS348', 'SDLS161', '4 5 6 7 EI A2 A1 GND A0 0 1 2 3 GS EO VCC', '. . . . . . . . . . . . . . E0 .'),
  ...ttl('74LS155 74LS156', 'SDLS057', DUAL_DECODE, DUAL_DECODE_KICAD),
  ...ttl('74LS158', 'SN74LS158', SELECT, SELECT_KICAD('E')),
  ...ttl('74LS257 74LS258', 'SDLS148', SELECT, SELECT_KICAD('OE')),
  ...ttl('74LS166', 'SN74LS166A', 'SER A B C D CLKINH CLK GND /CLR E F G QH H SH//LD VCC', 'Ds . . . . CE Clk . Clr . . . Qh . PE .'),
  ...ttl('74LS169', 'SDLS134', 'U//D CLK A B C D /ENP GND /LOAD /ENT QD QC QB QA /RCO VCC', '. CP P0 P1 P2 P3 /CEP . /PE /CET Q3 Q2 Q1 Q0 /TC .'),
  ...ttl('74LS191', 'SDLS072', 'B QB QA /CTEN D//U QC QD GND D C /LOAD MAX/MIN /RCO CLK A VCC', 'P1 Q1 Q0 Ce D/U Q2 Q3 . P3 P2 Pl Tc Rc Cp P0 .'),
  ...ttl('74LS181', 'SN54LS181', '/B0 /A0 S3 S2 S1 S0 Cn M /F0 /F1 /F2 GND /F3 A=B /P Cn+4 /G /B3 /A3 /B2 /A2 /B1 /A1 VCC', 'B0 A0 . . . . . . F0 F1 F2 . F3 . X . Y B3 A3 B2 A2 B1 A1 .'),
  // ゲート 1 つずつに分けた記号。1 組めの 4 個と 2 組めの 4 個 (資料の `2A1` …) に、通しの番号を付けて書く。
  ...ttl('74LS241_Split', 'SDLS144D', 'OE1 1A 8Y 2A 7Y 3A 6Y 4A 5Y GND 5A 4Y 6A 3Y 7A 2Y 8A 1Y OE2 VCC'),
  ...ttl('74LS242', 'SDLS145', '/GAB NC A1 A2 A3 A4 GND B4 B3 B2 B1 NC GBA VCC', 'OEa . A0 A1 A2 A3 . B3 B2 B1 B0 . OEb .'),
  ...ttl('74LS47', 'SDLS111', SEGMENT, '. . LT BI RBI . . . . . . . . . . .'),
  ...ttl('74LS247', 'SN74LS247', SEGMENT, '. . Lt Rbo Rbi . . . . . . . . . . .'),
  ...ttl('74LS49', 'SDLS111', 'B C /BI D A e GND d c b a g f VCC'),
  ...ttl('74LS251', 'SDLS085', 'D3 D2 D1 D0 Y W /G GND C B A D7 D6 D5 D4 VCC', 'I3 I2 I1 I0 . /Y /OE . S2 S1 S0 I7 I6 I5 I4 .'),
  ...ttl('74LS253', 'SDLS147', '/1G B 1C3 1C2 1C1 1C0 1Y GND 2Y 2C0 2C1 2C2 2C3 A /2G VCC', 'OEa A1 I3a I2a I1a I0a Za . Zb I0b I1b I2b I3b A0 OEb .'),
  ...family('74xx', '74LS256', dip('Motorola SN54/74LS256 の並びの図', 'A0 A1 Da Q0a Q1a Q2a Q3a GND Q0b Q1b Q2b Q3b Db /E /CL VCC')),
  ...family('74xx', '74LS28', dip('Motorola SN54/74LS28 の並びの図', NOR_FIRST)),
  ...ttl('74LS259', 'SDLS086', 'S0 S1 S2 Q0 Q1 Q2 Q3 GND Q4 Q5 Q6 Q7 D /G /CLR VCC', 'A0 A1 A2 . . . . . . . . . . E Clr .'),
  ...ttl('74LS279', 'SDLS093', '/1R /1S1 /1S2 1Q /2R /2S 2Q GND 3Q /3R /3S1 /3S2 4Q /4R /4S VCC', '. /S /S . . . . . . . /S /S . . . .'),
  ...ttl('74LS280', 'SDLS152', 'G H NC I EVEN ODD GND A B C D E F VCC', '. . . . Even Odd . . . . . . . .'),
  // KiCad の 74LS293 は、NC の 1・3 番に 74LS290 の名前 (Ms1・Ms2) が残っている。
  ...ttl('74LS293', 'SDLS097', 'NC NC NC QC QB NC GND QD QA CKA CKB R0(1) R0(2) VCC', '. . . Q2 Q1 . . Q3 Q0 Cp0 Cp1 Mr1 Mr2 .'),
  ...ttl('74LS298', 'SN74LS298', 'B2 A2 A1 B1 C2 D2 D1 GND C1 WS CLK QD QC QB QA VCC', 'I1b I1a I0a I0b I1c I1d I0d . I0c S Cp Qd Qc Qb Qa .'),
  ...ttl('74LS399', 'SDLS174', 'WS QA A1 A2 B2 B1 QB GND CLK QC C1 C2 D2 D1 QD VCC', 'S Qa I0a I1a I1b I0b Qb . CP Qc I0c I1c I1d I0d Qd .'),
  ...ttl('74LS299', 'SDLS156', "S0 /G1 /G2 G/QG E/QE C/QC A/QA QA' /CLR GND SR CLK B/QB D/QD F/QF H/QH QH' SL S1 VCC", '. OE1 OE2 IO6 IO4 IO2 IO0 Q0 Mr . Ds0 Cp IO1 IO3 IO5 IO7 Q7 Ds7 . .'),
  ...ttl('74LS365', 'SN74LS365A', HEX_ENABLE('/G1', '/G2'), 'E1 I1 O1 I2 O2 I3 O3 . O4 I4 O5 I5 O6 I6 E2 .'),
  ...ttl('74LS367 74LS368', 'SN74LS367A・SN74LS368A', PAIR_ENABLE, 'OEa I1 O1a I2 O2a I3 O3a . O4a I4 O5b I5 O6b I6 OEb .'),
  ...ttl('74LS375', 'SN74LS375', '1D /1Q 1Q 1C2C 2Q /2Q 2D GND 3D /3Q 3Q 3C4C 4Q /4Q 4D VCC', 'D0 /Q0 Q0 E01 Q1 /Q1 D1 . D2 /Q2 Q2 E23 Q3 /Q3 D3 .'),
  ...ttl('74LS75', 'SDLS120', '/1Q 1D 2D 3C4C VCC 3D 4D /4Q 4Q 3Q /3Q GND 1C2C /2Q 2Q 1Q', '/Q0 D0 D1 E23 . D2 D3 /Q3 Q3 Q2 /Q2 . E01 /Q1 Q1 Q0'),
  ...ttl('74LS377', 'SDLS167', '/G 1Q 1D 2D 2Q 3Q 3D 4D 4Q GND CLK 5Q 5D 6D 6Q 7Q 7D 8D 8Q VCC', '/E Q0 D0 D1 Q1 Q2 D2 D3 Q3 . CP Q4 D4 D5 Q5 Q6 D6 D7 Q7 .'),
  ...ttl('74LS378', 'SDLS167', '/G 1Q 1D 2D 2Q 3D 3Q GND CLK 4Q 4D 5Q 5D 6D 6Q VCC', '/E Q0 D0 D1 Q1 D2 Q2 . C Q3 D3 Q4 D4 D5 Q5 .'),
  ...ttl('74LS540', 'SDLS180', '/G1 A1 A2 A3 A4 A5 A6 A7 A8 GND Y8 Y7 Y6 Y5 Y4 Y3 Y2 Y1 /G2 VCC', 'G1 A0 A1 A2 A3 A4 A5 A6 A7 . Y7 Y6 Y5 Y4 Y3 Y2 Y1 Y0 G2 .'),
  ...ttl('74LS629', 'SDLS186', '2FC 1FC 1RNG 1CX1 1CX2 /1EN 1Y OSC_GND GND 2Y /2EN 2CX2 2CX1 2RNG OSC_VCC VCC', '. . . . . EN . OSC . . EN . . . OSC .'),
  ...ttl('74LS670', 'SDLS193', 'D2 D3 D4 RB RA Q4 Q3 GND Q2 Q1 /GR /GW WB WA D1 VCC', '. . . Rb Ra . . . . . /Er /Ew Wb Wa . .'),
  ...ttl('74LS90', 'SDLS940A', 'CKB R0(1) R0(2) NC VCC R9(1) R9(2) QC QB GND QD QA NC CKA', 'CP1..3 . . . . . . Q2 Q1 . Q3 Q0 . CP0'),
  ...ttl('74LS92', 'SDLS940A', 'CKB NC NC NC VCC R0(1) R0(2) QD QC GND QB QA NC CKA', 'CP1..3 . . . . . . Q3 Q2 . Q1 Q0 . CP0'),
  ...ttl('74LS93', 'SDLS940A', 'CKB R0(1) R0(2) NC VCC NC NC QC QB GND QD QA NC CKA', 'CP1..3 . . . . . . Q2 Q1 . Q3 Q0 . CP0'),
  ...ttl('74CB3Q16210DGG 74CB3Q16210DGV 74CB3Q16210DL', 'SCDS166', BUS_2X10, BUS_2X10_KICAD),
  ...ttl('74CB3T16210DGG 74CB3T16210DGV', 'SCDS156B', BUS_2X10, BUS_2X10_KICAD),
  ...ttl('74CBT16210CDGG 74CBT16210CDGV 74CBT16210CDL', 'SCDS115C', BUS_2X10, BUS_2X10_KICAD),
  ...ttl('74CBTD16210DGG 74CBTD16210DGV 74CBTD16210DL', 'SCDS049H', BUS_2X10, BUS_2X10_KICAD),
  ...ttl('74CBTLV16212', 'SCDS044I', EXCHANGE_12),
  ...family('74xx', 'MC74LCX16245DT', dip('onsemi MC74LCX16245/D の並びの図', TRANSCEIVER_16, TRANSCEIVER_16.replace(/T\/R/g, 'T//R'))),
  ...ttl('SN74ALVC164245DGG SN74ALVC164245DL', 'SCAS416Q', SHIFTER_16, SHIFTER_16_KICAD),
  ...ttl('SN74AVC16827DGGR', 'SCES176I', DRIVER_20),
};

const ONE_SHOT = 'CX1 RXCX1 /RESET1 +TR1 -TR1 Q1 /Q1 VSS /Q2 Q2 -TR2 +TR2 /RESET2 RXCX2 CX2 VDD';
const ONE_SHOT_KICAD = 'Cx RxCx R Clk+ Clk- Q /Q . /Q Q Clk- Clk+ R RxCx Cx .';
const THREE_INPUT = '1A 1B 2D 2E 2F 2Y VSS 1C 1Y 3Y 3I 3H 3G VDD';
const FOUR_INPUT = '1Y 1A 1B 1C 1D NC VSS NC 2E 2F 2G 2H 2Y VDD';
const HEX_LEVEL = 'VCC 1Y 1A 2Y 2A 3Y 3A VSS 4A 4Y 5A 5Y NC 6A 6Y VDD';
const DUAL_COUNTER = 'CLOCKA ENABLEA Q1A Q2A Q3A Q4A RESETA VSS CLOCKB ENABLEB Q1B Q2B Q3B Q4B RESETB VDD';

const CD4000 = {
  ...cmos('4002 4012 4072', 'SCHS015C・SCHS021D・SCHS056D', FOUR_INPUT),
  ...cmos('4023 4025 4073 4075', 'SCHS021D・SCHS015C・SCHS057C・SCHS056D', THREE_INPUT),
  ...family('4xxx', '4007UB', { ...dip(ti('SCHS018C'), 'Q2PD Q2PS Q2G Q2NS Q2ND Q1G VSS Q1ND Q3NS Q3G Q3PD Q3NDPS Q1PS VDD'), isSame: true }),
  ...cmos('4009 4010', 'CD4009UB (Intersil CD4009UBMS)・SCHS379A', HEX_LEVEL),
  ...family('4xxx', '4016', { ...dip(ti('SCHS026E'), 'AIN AOUT BOUT BIN CONTROLB CONTROLC VSS CIN COUT DOUT DIN CONTROLD CONTROLA VDD'), isSame: true }),
  ...cmos('4020', 'SCHS030D', 'Q12 Q13 Q14 Q6 Q5 Q7 Q4 VSS Q1 CLOCK RESET Q9 Q8 Q10 Q11 VDD', 'Q11 Q12 Q13 Q5 Q4 Q6 Q3 . Q0 CLK Reset Q8 Q7 Q9 Q10 .'),
  ...cmos('4021', 'SCHS024C', 'PI8 Q6 Q8 PI4 PI3 PI2 PI1 VSS P/S CLOCK SERIN Q7 PI5 PI6 PI7 VDD', 'D7 Q5 Q7 D3 D2 D1 D0 . PL CP DS Q6 D4 D5 D6 .'),
  ...cmos('4022', 'SCHS027C', '1 0 2 5 6 NC 3 VSS NC 7 4 CARRYOUT CLKINH CLOCK RESET VDD', 'Q1 Q0 Q2 Q5 Q6 . Q3 . . Q7 Q4 Cout CKEN CLK Reset .'),
  ...cmos('4028', 'SCHS033C', '4 2 0 7 9 5 6 VSS 8 A D C B 1 3 VDD', 'S4 S2 S0 S7 S9 S5 S6 . S8 . . . . S1 S3 .'),
  ...cmos('4029', 'SCHS034C', 'PE Q4 JAM4 JAM1 /CARRYIN Q1 /CARRYOUT VSS BIN/DEC UP/DOWN Q2 JAM2 JAM3 Q3 CLOCK VDD', '. . J4 J1 Cin . Cout . B/D U/D . J2 J3 . CK .'),
  ...cmos('4046', 'SCHS043B', 'PHASEPULSES PC1OUT COMPIN VCOOUT INHIBIT C1(1) C1(2) VSS VCOIN DEMODOUT R1 R2 PC2OUT SIGIN ZENER VDD', 'PCP PC1 RefIn FOUT Inh C1 C2 . VCOin SFout . . PC2 SigIn ZOUT .'),
  ...cmos('4047', 'SCHS044C', 'C R RC_COMMON /ASTABLE ASTABLE -TRIGGER VSS +TRIGGER EXT_RESET Q /Q RETRIGGER OSC_OUT VDD'),
  ...cmos('4056', 'SCHS048C 図 3', 'STROBE 2^2 2^1 2^3 2^0 DFIN VEE VSS a b c d e g f VDD', '. . . . . FREQ.IN . . . . . . . . . .'),
  ...cmos('4098', 'SCHS065C', ONE_SHOT, 'Cx1 Rx1_Cx1 /Reset1 . . . . . . . . . /Reset2 Rx2_Cx2 Cx2 .'),
  ...cmos('14538 4538', 'SCHS093C', ONE_SHOT, ONE_SHOT_KICAD),
  // 1・15 番は、onsemi の資料では VSS (コンデンサのもう片方をつなぐ先)。Fairchild の CD4528BC では T1。
  ...family('4xxx', '4528', dip('Fairchild DS005998 の並びの図', 'T1A T2A CDA AAINPUT ABINPUT QA /QA VSS /QB QB BBINPUT BAINPUT CDB T2B T1B VDD', ONE_SHOT_KICAD)),
  ...cmos('4504', 'SCHS069D', 'VCC AOUT AIN BOUT BIN COUT CIN VSS DIN DOUT EIN EOUT SELECT FIN FOUT VDD', '. Aout Ain Bout Bin Cout Cin . Din Dout Ein Eout Select Fin Fout .'),
  ...cmos('4510', 'SCHS071B', 'PE Q4 P4 P1 /CARRYIN Q1 /CARRYOUT VSS RESET UP/DOWN Q2 P2 P3 Q3 CLOCK VDD', '. . A4 A1 CI . CO . RST U/D . A2 A3 . CLK .'),
  ...cmos('4518 4520', 'SCHS076D', DUAL_COUNTER, 'CK Enable Q1 Q2 Q3 Q4 Reset . CK Enable Q1 Q2 Q3 Q4 Reset .'),
  ...cmos('4543', 'SCHS086D', 'LD C B D A PHASE BLANKING VSS a b c d e g f VDD', '/LE D2 D1 D3 D0 PH BL . Qa Qb Qc Qd Qe Qg Qf .'),
  ...cmos('CD4033B', 'SCHS031B', 'CLOCK CLOCK_INHIBIT RIPPLE_BLANKING_IN RIPPLE_BLANKING_OUT CARRY_OUT f g VSS d a e b c LAMP_TEST RESET VDD'),
  ...cmos('HEF4093B', 'SCHS115D (CD4093B)', '1A 1B 1Y 2Y 2A 2B VSS 3A 3B 3Y 4Y 4A 4B VDD', '. . . . . . GND . . . . . . VCC'),
  // 資料は段を 1 から、KiCad は 0 から数える。
  ...cmos('HEF4094B', 'SCHS063B (CD4094B)', "STROBE DATA CLOCK Q1 Q2 Q3 Q4 VSS QS Q'S Q8 Q7 Q6 Q5 OE VDD", 'STR D CP QP0 QP1 QP2 QP3 . QS1 QS2 QP7 QP6 QP5 QP4 . .'),
};

export const MORE_LOGIC = { ...TTL, ...CD4000 };
