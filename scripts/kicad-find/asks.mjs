// `kicad:find` の問い。言葉で探して出てほしい KiCad の記号と、実体図でも描ける部品かどうか。
//
// - `ref`: 正しい記号の形。同じ部品の姿違い (`_Small` など) はどれでもよい
// - `board`: ブレッドボードかユニバーサル基板に載せて使う部品か。面実装だけの部品と、基板に載せない部品は false (実体図の点に入れない)
// **問いは、点が上がるように選び直さない。** 描けない部品を外すと、足りない所が見えなくなる。
// ネオンランプの実体図は、ふつうのランプの姿でも描けたことにする (専用の姿は無い)。
import { CLASSICS } from '../kicad-reach/names/classics.mjs';

const exactly = (ref) => new RegExp(`^${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

export const ASKS = [
  { ask: 'ネオン管', ref: /^Device\/Lamp_Neon$/, board: true },
  { ask: 'neon lamp', ref: /^Device\/Lamp_Neon$/, board: true },
  { ask: 'ランプ', ref: /^Device\/Lamp/, board: true },
  { ask: 'resistor', ref: /^Device\/R/, board: true },
  { ask: '可変抵抗', ref: /^Device\/R_Potentiometer/, board: true },
  { ask: 'polarized capacitor', ref: /^Device\/C_Polarized/, board: true },
  { ask: 'コイル', ref: /^Device\/L/, board: true },
  { ask: '水晶', ref: /^Device\/Crystal/, board: true },
  { ask: 'ヒューズ', ref: /^Device\/(Poly)?[Ff]use/, board: true },
  { ask: 'varistor', ref: /^Device\/Varistor/, board: true },
  { ask: 'thermistor', ref: /^Device\/Thermistor/, board: true },
  { ask: '熱電対', ref: /^Device\/Thermocouple/, board: false },
  { ask: 'zener diode', ref: /^Device\/D_Zener|^Diode\//, board: true },
  { ask: '1N4007', ref: /^Diode\/1N4007$/, board: true },
  { ask: 'ブザー', ref: /^Device\/Buzzer$/, board: true },
  { ask: 'スピーカー', ref: /^Device\/Speaker/, board: true },
  { ask: 'マイク', ref: /^Device\/Microphone/, board: true },
  { ask: 'DC motor', ref: /^Motor\/Motor_DC/, board: false },
  { ask: 'リレー', ref: /^Relay/, board: true },
  { ask: 'push button', ref: /^Switch\/SW_(Push|MEC)/, board: true },
  { ask: 'rotary encoder', ref: /^Device\/RotaryEncoder/, board: true },
  { ask: 'フォトカプラ', ref: /^Isolator(_Analog)?\//, board: true },
  { ask: 'triac', ref: /^(Device\/.*TRIAC|Triac_Thyristor\/)/i, board: true },
  // 部品の表にも内蔵の記号にも無い部品。公式ライブラリを引けないと描けない。
  { ask: 'UJT', ref: /^(Device\/Q_[NP]UJT|Transistor_BJT\/2N264[67]$)/, board: false },
  { ask: 'NE555', ref: /^Timer\/NE555/, board: true },
  { ask: 'LM358', ref: /^Amplifier_Operational\/LM358/, board: true },
  { ask: '74HC595', ref: /^74xx\/74HC595/, board: true },
  { ask: '74LS138', ref: /^74xx\/74LS138$/, board: true },
  { ask: '2N3904', ref: /^Transistor_BJT\/2N3904$/, board: true },
  { ask: 'IRLZ44N', ref: /^Transistor_FET\/IRLZ44N$/, board: true },
  { ask: 'LM317', ref: /^Regulator_Linear\/LM317/, board: true },
  { ask: 'DS18B20', ref: /^Sensor_Temperature\/DS18B20/, board: true },
  { ask: 'MCP23017', ref: /^Interface_Expansion\/MCP23017/, board: true },
  { ask: 'MAX7219', ref: /^Driver_LED\/MAX7219$/, board: true },
  { ask: 'PCF8574', ref: /^Interface_Expansion\/PCF8574/, board: true },
  { ask: 'ATtiny85 DIP', ref: /^MCU_Microchip_ATtiny\/ATtiny85/, board: true },
  { ask: 'AMS1117-3.3', ref: /^Regulator_Linear\/AMS1117-3\.3$/, board: false },
  { ask: 'WS2812B', ref: /^LED\/WS2812B/, board: false },
  { ask: 'USB_C_Receptacle', ref: /^Connector\/USB_C_Receptacle/, board: false },
  // 定番の表 (kicad:reach と同じ物)。見るのは、探せるかと回路図に描けるか。実体図の点には入れない。
  ...CLASSICS.map(({ ask, ref, like }) => ({ ask, ref: like ?? exactly(ref), board: false })),
];

/** 無い部品。似た物を「当たり」として返すと、違う部品で図を描かせる。 */
export const ABSENT = ['XYZ123', 'zzzz', 'LM9999', '2SC99999', 'flux capacitor'];
