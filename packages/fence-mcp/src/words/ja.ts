import { LIMITS } from '../core/limits.ts';
import type { Words } from './types.ts';

const WORKFLOW = '進め方は fence_guide → (fence_examples・fence_parts) → 書く → fence_check → (fence_compare) → fence_render。';

export const JA: Words = {
  instructions: [
    'tommie-fence は、Markdown のフェンスに YAML を書くと電子工作の図 (回路図・ブレッドボード図・ユニバーサル基板・銅張り基板・測定器の画面) になる道具です。',
    '文法は独自なので、書く前に fence_guide で手引きを読み、fence_examples で近い例を見ます。',
    'ふつうの回路図・ブレッドボード図・ユニバーサル基板の図は、fence_guide に kind: circuit / breadboard / perfboard を渡すと返る「はじめの 1 枚」だけで書けます。ほかの図と込み入った図は、doc: drawing の描き方の流儀と点検表も読みます。',
    '書いたら fence_check で確かめ (ネットリスト・読めなかった所・検査・見やすくする助言・ピンの番地)、「直す所はありません」と出たら fence_render で 1 回描いて完成です。',
    'どの道具も読むだけで、何も書き換えません。',
  ].join(''),
  guide: {
    title: 'tommie-fence の書き方',
    description: [
      'tommie-fence (Markdown のフェンスに YAML を書いて、回路図・ブレッドボード図・基板図・測定器の画面を描く道具) の書き方を返す。',
      'フェンスを書く前に必ず読む — 文法は独自で、推測では書けない。',
      'doc: drawing は、人が読みやすい図にする描き方の流儀 (配置・線の色・部品の値など) と点検表 (kind と一緒に書く)。',
      'kind を省くと種類の一覧と進め方、kind を書くと早見表 (circuit・breadboard・perfboard は、それだけで書き始められる「はじめの 1 枚」)、長い手引きは目次を返すので section で節を選ぶ。',
    ].join(''),
    kind: '図の種類。省くと、種類の一覧と進め方を返す',
    doc: '手引きの名前 (cheatsheet / syntax / drawing など。drawing は描き方の流儀と点検表)。kind と一緒に書く。省くと早見表 (circuit・breadboard・perfboard は quickstart)',
    section: '読みたい節の見出し (目次に出た字。一部でも探す — 同じ字の見出し、その字で始まる見出し、字を含む見出しの順)。kind と一緒に書く',
  },
  examples: {
    title: 'tommie-fence の例',
    description: [
      'tommie-fence の例 (どれも検査を通ることを確かめてある) を引く。',
      'kind を省くと全種類の一覧、kind で一覧、kind と name で本文、query で例の中の語を探す。',
      '書き方に迷ったら、近い例を写すのが確か。',
    ].join(''),
    kind: '図の種類。省くと全種類の一覧',
    name: '例の名前 (一覧に出た字。05 のような番号でも探す)。書くと本文を返す',
    query: '例の中の語で探す (部品名・キー名など)',
    file: '例が読む隣のファイルの名前 (.csv .s2p など)。書くと中身を返す',
  },
  doc: {
    markdown: `フェンスを含む Markdown 1 本 (${LIMITS.markdownChars} 字まで)。フェンスを全部確かめる`,
    kind: 'source を渡すときの図の種類',
    source: 'フェンス 1 枚の中身 (YAML。``` の行は書かない)',
    name: '結果の見出しに使う名前 (ファイル名など)',
    files: `data: が読む隣のファイル。名前 → 中身 (${LIMITS.files} 個まで)。vna / scope / spectrum / graph で使う`,
    cards: `部品カード。名前 (74LS00.part.yaml) → 中身 (${LIMITS.cards} 枚まで)。表に無い型番にピンの名前を付ける。circuit / breadboard / perfboard で使う`,
    lang: '図の中の言葉 (既定は ja)',
    path: '手元のファイル (.md か .yaml) のパス。隣の data: のファイルと部品カード (.tommie-fence/parts/) も読む。markdown / source の代わりに書く',
  },
  check: {
    title: 'フェンスを確かめる',
    description: [
      'tommie-fence のフェンスを確かめて、ネットリスト (どの端子がつながったか)・読み取り値・読めなかった所・お知らせ・検査 (ERC) を返す。回路図とブレッドボード図では、動かないかもしれない所と見やすくする助言と、ピンの場所 (回路図は線をまっすぐ引くための列,行、ブレッドボードは IC のピンの穴) も返す。図は描かない。',
      'Markdown 1 本 (markdown) か、フェンス 1 枚 (kind と source) を渡す。',
      '出る文面は tommie-fence の CLI の check と同じ。行番号は渡した文書の行。',
      'フェンスを書いたら、人に見せる前に必ずこれで確かめる。',
      WORKFLOW,
    ].join(''),
    layout: 'true で、図の崩れ (部品の重なり・線が部品を横切る・線どうしの十字・名札の衝突) の場所と直し方を 1 件ずつ言う。省くと件数だけを言う。circuit / breadboard / perfboard だけ',
  },
  compare: {
    title: '図どうしを突き合わせる',
    description: [
      '同じ回路を描いた図 (回路図・ブレッドボード図・基板図) のネットリストを突き合わせて、合ったネットの数、合わないピンの組、片方にしか無い部品、比べから外した物を返す。',
      '基板図を書いたら、回路図と同じつなぎ方になっているかをこれで確かめる (線の抜け・行き先の違い・ショートが分かる)。',
      'Markdown 1 本 (markdown) を渡す。省けば題が同じ図 (頭の「回路図03」「図03」と、末尾の「(実体配線図)」などを除いて同じ) を組にし、回路図を基準にする。題の違う図は figures と base で選ぶ。',
      '部品の名前が図で違う (U1 と MCU) ときと、ピンの呼び名が違う (Vout と 3) ときは、比べから外して名前を挙げる。same で教えると比べる。',
      '電源の記号・ラベルのように片方にしか無い物は比べない。「同じ回路です」と言うのは、比べなかった物が無いときだけ。',
    ].join(''),
    figures: '比べる図が何枚目か (1 始まり。fence_check の index と同じ番号)。省くと、題が同じ図を組にする',
    base: '基準にする図が何枚目か。省くと回路図 (無ければ先に書いた図)',
    same: '呼び名の違う同じ物を「基準の図での名前=比べる図での名前」で書く。部品は "U1=MCU"、ピンは "U1.Vout=U1.3"。右は比べる図に書いてある名前そのまま (部品の名前も違うなら "V1.1=PS.+")',
  },
  parts: {
    title: '部品の表を引く',
    description: [
      '型番を書くとピンの名前が付く部品 (IC・トランジスタ・レギュレータ・モジュール・マイコンボード) の表を、型番か言葉で引く。',
      '返すのは、書ける型番と別名、フェンスに書く種類 (dip8・transistor・pico など)、ピンの名前の並び、働き、注、確かめた資料。',
      'トランジスタの足の並び (E C B か E B C か) や IC のピン番号は型番ごとに違う。記憶で書かずに、ここで引く。',
      'サーバーの機械に KiCad の公式ライブラリの索引があれば、回路図に描ける記号 (kicad 5,4 ライブラリ/記号) も言葉から探して返す。',
      'query を省くと表の一覧。表に無い型番は部品カード (cards) で足せる。',
    ].join(''),
    query: '型番か探す言葉 (NE555、2SC1815、オペアンプ、NPN、pico)。空白で区切ると全部を含む部品。省くと表の一覧',
  },
  render: {
    title: 'フェンスを図にする',
    description: [
      'tommie-fence のフェンスを確かめた上で図にして、PNG の画像 (既定) か SVG の文字で返す。確かめた結果 (fence_check と同じ文面) も一緒に返す。',
      `1 回に返す図は ${LIMITS.images} 枚まで。図の多い文書は figure で 1 枚ずつ描く。`,
      '回路図 (circuit) も 1 枚 0.1 秒ほどで描ける。',
      WORKFLOW,
    ].join(''),
    figure: `何枚目を描くか (1 始まり)。省くと先頭から ${LIMITS.images} 枚`,
    format: 'png (既定。画像で返す) か svg (文字で返す。構造化した結果の figures[].svg にも入る)',
    scale: `PNG の倍率 (既定 ${LIMITS.scale.default})。長い辺は ${LIMITS.maxSide}px まで、1 枚は ${LIMITS.maxTokens} トークンまでに収める (越えるときは倍率を下げて、下げた倍率を言う)`,
    standalone: 'format: svg のとき、単体で見られる SVG にする (下地を敷き、線の色を決める)。ファイルに残すときに使う',
  },
  guideResource: (reading, kind) => `${reading} (${kind}) の手引き`,
  view: {
    title: 'tommie-fence の図',
    description: 'fence_render が描いた図を、会話の中で見る画面 (見るだけ。図は拡大・縮小できる)',
  },
};
