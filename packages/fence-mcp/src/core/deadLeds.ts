/**
 * **片側だけが電源に届いている LED。** 反対の側をたどっても、別の LED の逆向きの側か行き止まりにしか着かない。
 *
 * 2 本の LED のカソードどうしをつないだだけで GND へ下ろし忘れた図は、どのピンにも相手がいるので、つなぎ忘れとしては
 * 見つからない (ベンチマークの LED 2 個の題で、AI がこれに気づかないまま完成とした)。
 * **分からない物に着いたら電源に届いたと見る** — 言い過ぎると、正しい図を直させてしまう。
 */
export type DeadNet = { readonly refs: readonly string[]; readonly fed?: boolean };

export type DeadInput = {
  readonly nets: readonly DeadNet[];
  /** LED の ID と、アノード・カソードのピンの名前。 */
  readonly leds: readonly { readonly id: string; readonly anode: string; readonly cathode: string }[];
  /** 電流が両向きに通る 2 ピンの部品の ID (抵抗・スイッチ・コイルなど)。LED は含めない。 */
  readonly through: ReadonlySet<string>;
};

const splitRef = (ref: string): readonly [string, string] => {
  const dot = ref.indexOf('.');
  return dot < 0 ? [ref, ''] : [ref.slice(0, dot), ref.slice(dot + 1)];
};

type Side = 'anode' | 'cathode';

export type DeadLed = { readonly id: string; readonly side: Side; readonly pin: string; readonly refs: readonly string[] };

export function deadLedsOf({ nets, leds, through }: DeadInput): DeadLed[] {
  const netOf = (ref: string): DeadNet | undefined => nets.find(({ refs }) => refs.includes(ref));
  /** `start` から電流の向き (カソードの先なら下流、アノードの先なら上流) にたどって、電源か、分からない物に着くか。 */
  const reaches = (start: DeadNet, side: Side, own: string): boolean => {
    const seen = new Set([start]);
    const queue = [start];
    for (let net = queue.pop(); net !== undefined; net = queue.pop()) {
      if (net.fed === true) return true;
      for (const ref of net.refs) {
        const [id, pin] = splitRef(ref);
        if (id === own) continue;
        const led = leds.find((one) => one.id === id);
        if (led === undefined && !through.has(id)) return true;
        // LED は、下流へはアノードから、上流へはカソードからしか通れない。
        if (led !== undefined && pin !== (side === 'cathode' ? led.anode : led.cathode)) continue;
        for (const next of nets) {
          if (seen.has(next) || !next.refs.some((other) => splitRef(other)[0] === id)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return false;
  };
  return leds.flatMap(({ id, anode, cathode }): DeadLed[] => {
    const [up, down] = [netOf(`${id}.${anode}`), netOf(`${id}.${cathode}`)];
    if (up === undefined || down === undefined || up === down) return [];
    const [isFed, isReturned] = [reaches(up, 'anode', id), reaches(down, 'cathode', id)];
    // どちらにも届かないのは、部品を並べて見せるだけの図。
    if (isFed === isReturned) return [];
    return [isFed ? { id, side: 'cathode', pin: `${id}.${cathode}`, refs: down.refs } : { id, side: 'anode', pin: `${id}.${anode}`, refs: up.refs }];
  });
}

/** 言うこと。同じネットで行き止まりになっている LED は 1 行にまとめる。 */
export function deadLedLines(dead: readonly DeadLed[]): string[] {
  const keyOf = ({ side, refs }: DeadLed): string => `${side}|${refs.join()}`;
  return [...new Set(dead.map(keyOf))].map((key) => {
    const group = dead.filter((one) => keyOf(one) === key);
    const { side, refs } = group[0]!;
    const goal = side === 'cathode' ? '電源の − (GND)' : '電源の +';
    return `${group.map(({ id }) => id).join(' と ')} に電流が流れません。${side === 'cathode' ? 'カソード' : 'アノード'}の側のネット (${refs.join(', ')}) から先が、${goal}につながっていません。このネットを${goal}へつなぎます`;
  });
}
