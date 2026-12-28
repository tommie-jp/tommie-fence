/**
 * **KiCad の記号のピンの番号が、データシートの番号と違う型番**と、その注意。お知らせに出す (図・ピンの名前・ネットリストは変えない)。
 *
 * 記号のデータは直さない。番号だけをデータシートに合わせると、フットプリントのパッドと入れ違うことがある
 * (2N2646 がそう: 真ん中の足がエミッタで、KiCad はパッドの場所に合わせて番号を振っている)。
 * 載せてよいのは、データシートの**外形図**まで見て、パッドの場所と突き合わせた物だけ。
 */
const UJT_TO18 = '番号は KiCad のフットプリント TO-18-3 のパッドの番号で、データシートの番号 (1 E・2 B1・3 B2) とは違います。足の場所は合っています。フットプリントのタブの絵は実物と 90 度違うので、足の場所で挿します';

const NUMBERING: ReadonlyMap<string, string> = new Map([
  // Central Semiconductor R1 (2013-12-02) の TO-18 (UJT) の外形図、Multicomp V1.0 (2013-03-27) の図。タブはベース 2 とエミッタの間。
  ['Transistor_BJT/2N2646', UJT_TO18],
  ['Transistor_BJT/2N2647', UJT_TO18],
]);

/** 参照の番号の注意。無ければ空。 */
export const numberingCautions = (ref: string): readonly string[] => {
  const note = NUMBERING.get(ref);
  return note === undefined ? [] : [note];
};
