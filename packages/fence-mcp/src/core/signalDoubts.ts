/**
 * **信号の線の、抜けと取り違え。** 回路図・ブレッドボード・ユニバーサル基板が同じ見方を使う。
 *
 * どのピンにも相手がいるので、つなぎ忘れの検査は通ってしまう: 隣の列へずれて、同じモジュールの 2 本の信号が同じ線に乗った図、
 * I2C の片方だけがマイコンに届いていない図。計器とプルアップの抵抗は、相手に数えない。
 */
type Net = { readonly refs: readonly string[]; readonly name?: string };
type Part = { readonly id: string; readonly type: string; readonly value?: string };

/** 別々の線を行く信号。1 本にまとめる使い方は無い。 */
const LANES: readonly RegExp[] = [/^(SCK|SCLK|CLK)$/i, /^(MOSI|SDI|DIN)$/i, /^(CS|CSN|NCS|SS)$/i, /^SDA$/i, /^SCL$/i, /^U?TXD?$/i, /^U?RXD?$/i];
const GPIO = /^(GP|GPIO|IO|D|A)\d+$/i;
const BOARD = /^(pico|tang-nano)/;
const EARTH = /^[ADPSU]?GND[\d_]*$/i;
const PROBE = /^([1-4][+-]|CH?\d[+-]?|DIO\d+)$/i;
/** TX と RX を 1 本で兼ねる線 (半二重のサーボやモータードライバー)。 */
const ONE_WIRE = /^(DATA|DQ|BUS|SIG(NAL)?|PDN(_UART)?|UART|SWIM|UPDI|LIN)$/i;
/** 使わない入力をまとめて寄せる先。 */
const STRAP = /^([ADPSU]?GND[\d_]*|VCC|VDD|VIN|VBUS|\+|-|\d+V\d*)$/i;
/** 相手に数えない部品 (プルアップ・フィルター・電源の記号)。 */
const PASSIVE = /^(resistor|e?cap|capacitor|vcc|vee|ground|led|inductor|ferrite-bead|flag|voltmeter|voltage-probe|detector)/;

const splitRef = (ref: string): readonly [string, string] => {
  const dot = ref.indexOf('.');
  return dot < 0 ? [ref, ''] : [ref.slice(0, dot), ref.slice(dot + 1)];
};

const laneOf = (pin: string): number => LANES.findIndex((lane) => lane.test(pin));

/** 同じ部品の、別々の線を行くはずのピンが同じネットにいる所。 */
function mergedLines(nets: readonly Net[], typeOf: (id: string) => string): string[] {
  return nets.flatMap((net) => {
    const pins = net.refs.map(splitRef).filter(([, pin]) => pin !== '');
    // 折り返しの試験 (TX と RX、GPIO どうしを直につなぐ) は、その 2 本だけの線になる。
    const isLoop = pins.filter(([, pin]) => !PROBE.test(pin)).length <= 2 || pins.some(([, pin]) => ONE_WIRE.test(pin));
    const isStrap = net.refs.some((ref) => /^(vcc|vee|ground)$/.test(typeOf(ref))) || pins.some(([, pin]) => STRAP.test(pin));
    return [...new Set(pins.map(([id]) => id))].flatMap((id) => {
      const own = pins.filter(([other]) => other === id).map(([, pin]) => pin);
      const lanes = own.filter((pin) => laneOf(pin) >= 0);
      const isGrounded = own.some((pin) => EARTH.test(pin));
      const talks = own.find((pin) => /^U?TXD?$/i.test(pin));
      // GPIO を 2 本束ねて LED を光らせたり、出した信号を自分で測ったりする図では、相手の部品がいない。
      const hasPartner = pins.some(([other, pin]) => other !== id && !PASSIVE.test(typeOf(other)) && !PROBE.test(pin));
      const both = new Set(lanes.map(laneOf)).size >= 2 ? lanes.slice(0, 2)
        : hasPartner && BOARD.test(typeOf(id)) && own.filter((pin) => GPIO.test(pin)).length >= 2 ? own.filter((pin) => GPIO.test(pin)).slice(0, 2) : [];
      if (talks !== undefined && isGrounded) return [`${id}.${talks} が GND と同じ所につながっています (${net.refs.join(', ')})。送信の線が 0 V に固定されるので、通信できません。線の端が 1 つずれていないか確かめます`];
      if (both.length < 2 || isLoop || isStrap) return [];
      return [`${id}.${both[0]} と ${id}.${both[1]} が同じ線につながっています (${net.refs.join(', ')})。別々の信号なので、線の端が隣へずれていないか確かめます`];
    });
  });
}

/** I2C の片方だけが、相手の部品に届いていない所。 */
function halfBuses(nets: readonly Net[], typeOf: (id: string) => string): string[] {
  const partiesOf = (net: Net, own: string): readonly string[] => net.refs.map(splitRef)
    .filter(([id, pin]) => id !== own && !PASSIVE.test(typeOf(id)) && !PROBE.test(pin)).map(([id]) => id);
  const said = nets.flatMap((net) => net.refs.map(splitRef).flatMap(([id, pin]) => {
    const other = /^SDA$/i.test(pin) ? 'SCL' : /^SCL$/i.test(pin) ? 'SDA' : null;
    if (other === null || partiesOf(net, id).length > 0) return [];
    const partner = nets.find(({ refs }) => refs.includes(`${id}.${other}`));
    // 何も来ていないピンは、つなぎ忘れの検査が言う。
    if (net.refs.length < 2 || partner === undefined || partiesOf(partner, id).length === 0) return [];
    return [`${id}.${pin} がマイコンに届いていません (つながっているのは ${net.refs.filter((ref) => ref !== `${id}.${pin}`).join(', ')} だけ)。${id}.${other} と同じ相手の、${pin} のピンへ線を引きます`];
  }));
  return [...new Set(said)];
}

export function signalLines(nets: readonly Net[], parts: readonly Part[]): string[] {
  const types = new Map(parts.map(({ id, type }) => [id, type]));
  const typeOf = (id: string): string => types.get(id) ?? '';
  return [...mergedLines(nets, typeOf), ...halfBuses(nets, typeOf)];
}

/**
 * 回路図の、**名前だけが来ていて、線の来ていないピン**。`Q8` という端子があるのに `U2.Q8` が空いている図。
 * 電圧が同じだけの電源の記号 (`3.3V` と、マイコンボードの `3V3`) は、線を引かない描き方もあるので言わない。
 */
export function namesakeLines(nets: readonly Net[], parts: readonly Part[], rows: readonly { readonly part: string; readonly pins: readonly { readonly name: string }[] }[]): string[] {
  const wired = new Set(nets.flatMap(({ refs }) => refs));
  const marks = parts.filter(({ type }) => type === 'port' || type === 'vcc');
  const open = rows.flatMap(({ part, pins }) => (pins.some(({ name }) => wired.has(`${part}.${name}`))
    ? pins.filter(({ name }) => !wired.has(`${part}.${name}`)).map(({ name }) => ({ part, name })) : []));
  return marks.flatMap(({ id }) => {
    const net = nets.find(({ refs }) => refs.includes(id));
    if (net === undefined || net.refs.length < 2) return [];
    const found = open.filter(({ name }) => name === id);
    // 同じ部品の別のピンや、同じ名前のピンが来ていれば、そちらの名前。
    const isTaken = net.refs.map(splitRef).some(([part, pin]) => pin === id || found.some((one) => one.part === part));
    if (found.length !== 1 || isTaken) return [];
    const [{ part, name }] = found as [(typeof open)[number]];
    return [`${part}.${name} がどこにもつながっていません。同じ名前の ${id} (${net.refs.filter((ref) => ref !== id).join(', ')}) はあるので、${part}.${name} から ${id} まで線を引きます`];
  });
}
