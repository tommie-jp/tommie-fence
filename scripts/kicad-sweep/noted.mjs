// **KiCad のデータに元から重なりがある**記号の控え。わけと、重なる字の組を書く。
//
// KiCad の部品のデータは、直さずにそのまま使う決め。重なって見えても、字を動かしたり消したりしない。
// ここに書いた組は `overlap` に数えない。**同じ記号でも、ほかの組が重なれば落ちる。** 書いた組が重ならなくなっても落ちる (消させる)。
// KiCad 自身が描いた図でも同じ所に字が来る (`npm run kicad:compare` で比べてある)。
const LOWERED = {
  why: '枠の中の字を、空の行を前に足して下げてある。r90 か r180 で読める向きに起こすと、空の行が反対側に回り、上の字に掛かる。向きを変えなければ重ならない',
  pairs: ['CONTROL LOGIC × STROBE'],
};

export const NOTED_OVERLAPS = {
  'Analog_DAC/DAC1006LCN': LOWERED,
  'Analog_DAC/DAC1006LCWM': LOWERED,
  'Analog_DAC/DAC1007LCN': LOWERED,
  'Analog_DAC/DAC1008LCN': LOWERED,
  'Display_Character/DE122-XX-XX': {
    why: '表示の絵の `:` を、数字の列に重ねて置いてある (どの向きでも)',
    pairs: [': × 8.8.8.8.8.8', '8.8.8.8.8.8 × :'],
  },
};
