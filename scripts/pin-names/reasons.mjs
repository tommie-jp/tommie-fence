// カードの名前と違う呼び方をする組と、そのわけ。**ここに無い漏れは npm run pin-names が落とす。**
// 当たる組が無くなった行も落ちる (直したら消す)。`open` はわけではなく、まだ直していない印。
export const REASONS = [
  {
    id: 'sot-adapter',
    why: '3 ピンの変換基板は、穴の並びが基板ごとに違う。名前は穴に書く (ブレッドボードの `f3(B)`)',
    covers: ({ kind, look, status }) => kind === 'discrete' && /^sot.*-dip$/.test(look ?? '') && status === 'number',
  },
  {
    id: 'other-package',
    why: 'カードの並びは別のパッケージのもの (2SC1815 は TO-92 の足の順) で、SOT の端子の番号とは合わない',
    covers: ({ kind, look, pkg, status }) => kind === 'discrete' && ['sot23', 'sot346', 'sot89'].includes(look)
      && pkg.replace('-', '').toLowerCase() !== look && status === 'number',
  },
  {
    id: 'row-adapter',
    why: 'SOP・TSSOP の並びが DIP と同じとは、カードからは言えない。名前は `pins:` に書く',
    covers: ({ kind, look, status }) => kind === 'chip' && ['sop', 'tssop'].includes(look) && status === 'number',
  },
  {
    id: 'board-number',
    why: 'マイコンボードは、ピンの印字 (`U1.GP0`) で書く。ブレッドボードと回路図は番号を受けない',
    covers: ({ kind, status }) => kind === 'board' && status === 'unnumbered',
  },
  {
    id: 'copper-lead-names',
    open: true,
    why: '銅張り基板の足のある `transistor` は B C E、`regulator` は IN GND OUT で決め打ち。FET や LM317 を書いても名前が変わらず、お知らせも出ない (FET は `mosfet` と書けば G D S)',
    covers: ({ fence, look, status }) => fence === 'copper' && ['to92', 'to220'].includes(look) && status === 'other',
  },
  {
    id: 'sip-repeated',
    open: true,
    why: 'ブレッドボードの `sipN` は、2 本ある印字 (`GND` `NC`) を 2 本とも同じ名前で呼ぶ。ほかは番号。直すと `J1.GND` と書いた文書が断られる',
    covers: ({ fence, type, status, pins }) => fence === 'breadboard' && type.startsWith('sip') && status === 'other' && new Set(pins).size < pins.length,
  },
];
