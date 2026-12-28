// 入門書や電子工作の記事によく出るのに、GitHub の回路図では少ない部品。**手で選んだ表**で、数は無い。
//
// `kicad:reach` は `ref` を名前だけで頼み、**1 個でも描けなければ不合格**にする。`kicad:find` は `ask` の言葉で探して、`ref` が先に出るかを見る。
// 言葉が広くて `ref` のほかも正しいときは、`like` に当たる物ならよい。
// きっかけは UJT (公開版だけで描けず、どの試験も気づかなかった)。描けない部品を、通すために外さない。
export const CLASSICS = [
  { ask: 'ユニジャンクショントランジスタ', ref: 'Device/Q_NUJT_BEB' },
  { ask: '2N2646', ref: 'Transistor_BJT/2N2646' },
  { ask: 'ネオンランプ', ref: 'Device/Lamp_Neon' },
  { ask: 'トライアック', ref: 'Device/Q_Triac' },
  { ask: 'ダイアック', ref: 'Device/DIAC' },
  { ask: 'サイリスタ', ref: 'Device/Q_SCR_AGK' },
  { ask: 'フォトレジスタ', ref: 'Device/R_Photo' },
  { ask: '真空管', ref: 'Valve/ECC83', like: /^Valve\// },
  { ask: 'トンネルダイオード', ref: 'Device/D_Tunnel' },
  { ask: 'バリスタ', ref: 'Device/Varistor' },
  { ask: 'クリスタルイヤホン', ref: 'Device/Earphone' },
  { ask: 'アンテナ', ref: 'Device/Antenna' },
  { ask: 'トランス', ref: 'Device/Transformer_1P_1S' },
  { ask: '太陽電池', ref: 'Device/Solar_Cell' },
  { ask: 'ダイオードブリッジ', ref: 'Device/D_Bridge_+-AA' },
  { ask: 'ダーリントントランジスタ', ref: 'Device/Q_NPN_Darlington', like: /^(Device\/Q_[NP]+_Darlington|Transistor_(Array|BJT)\/)/ },
  { ask: 'フォトトランジスタ', ref: 'Device/Q_Photo_NPN' },
  { ask: '2SC1815', ref: 'Transistor_BJT/2SC1815' },
  { ask: '2SA1015', ref: 'Transistor_BJT/2SA1015' },
  { ask: '2N3055', ref: 'Transistor_BJT/2N3055' },
  { ask: 'LM386', ref: 'Amplifier_Audio/LM386' },
  { ask: 'LM741', ref: 'Amplifier_Operational/LM741' },
  { ask: 'TL431', ref: 'Reference_Voltage/TL431LP' },
  { ask: 'LM3914', ref: 'Driver_LED/LM3914N' },
  { ask: 'ICL7660', ref: 'Regulator_SwitchedCapacitor/ICL7660' },
  { ask: 'ULN2003A', ref: 'Transistor_Array/ULN2003A' },
  { ask: 'L293D', ref: 'Driver_Motor/L293D' },
  { ask: '74LS47', ref: '74xx/74LS47' },
  { ask: 'PC817', ref: 'Isolator/PC817' },
  { ask: 'LM393', ref: 'Comparator/LM393' },
];
