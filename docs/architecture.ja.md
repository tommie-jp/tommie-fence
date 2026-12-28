# tommie-fence のしくみ

このリポジトリが Markdown のフェンスをどうやって図にしているかの案内。
コードを読み始める人が、どのパッケージのどのファイルから読めばよいかを
掴むために書いた (2026-12-25 の main 時点)。

図は PlantUML で書いた。VS Code の PlantUML 拡張か `plantuml` コマンドで描ける。
横断の作法は直下の [CLAUDE.md](../CLAUDE.md)、各パッケージの細かい約束は
`packages/*/CLAUDE.md` が正で、ここはその地図に当たる。

## 1. 9 つの関数と、それを呼ぶホスト

**フェンスは 9 つあり、どれも 1 つの純粋な関数で図になる。** 関数はフェンスの字
(YAML に近い) を受け取り、3 つの物を返す。外の資源を参照しない SVG、読めなかった
行の報告、数で突き合わせられる結果 (ネットリストや読み値) である。
VS Code 拡張・CLI・ブラウザの playground は、どれもこの関数を呼ぶホストにすぎない。

| フェンス | パッケージ | 描くもの | 描き方 |
| --- | --- | --- | --- |
| ` ```circuit ` | circuit-fence | 回路図 | 自前の描き手 (`src/core/draw/`) が記号の表と線から SVG を組む |
| ` ```bread ` | breadboard-fence | ブレッドボードの実体配線図 | SVG を自分で組む |
| ` ```perf ` | perfboard-fence | ユニバーサル基板の実体配線図 | SVG を自分で組む |
| ` ```copper ` | copper-fence | 銅張り基板の寸法図 (mm) | SVG を自分で組む |
| ` ```vna ` | vna-fence | NanoVNA の画面 | モデルを ABCD 行列で計算し、Touchstone を重ねる |
| ` ```scope ` | scope-fence | オシロスコープの画面 | 理想の波を 8192 点で計算し、CSV を重ねる |
| ` ```spectrum ` | spectrum-fence | スペクトラムの画面 | `device:` で FFT 型と掃引型を選ぶ |
| ` ```graph ` | graph-fence | 教科書の x-y グラフ | 式か点列を破線、CSV を ○ |
| ` ```logic ` | logic-fence | ロジックアナライザの画面 | 0 / 1 のレーンとバス |

前の 4 つ (circuit・bread・perf・copper) は**部品と配線を置く図**で、ネットリストと
マップ (ドラッグで直せるエディタ) を持つ。後の 5 つは**計器の画面とグラフ**で、
マップを持たず、`data:` で実測のファイルを重ねられる (logic はまだ)。

## 2. パッケージの構成

```plantuml
@startuml packages
skinparam componentStyle rectangle
skinparam defaultFontName "Noto Sans CJK JP"
left to right direction

package "ホスト (コアを呼ぶ側)" {
  [tommie-fence\n(VS Code 拡張)] as ext
  [playground\n(GitHub Pages)] as pg
  [各コアの CLI\n(check / render)] as cli
  [fence-check\n(図の崩れを数える)] as fc
  [fence-sim\n(回路図を ngspice で回す)] as sim
  [fence-mcp\n(MCP サーバー)] as mcp
}

package "コア (9 つのフェンス)" {
  package "部品と配線の図 (マップあり)" {
    [circuit-fence] as circuit
    [breadboard-fence] as bread
    [perfboard-fence] as perf
    [copper-fence] as copper
  }
  package "計器の画面・グラフ (マップなし)" {
    [vna-fence] as vna
    [scope-fence] as scope
    [spectrum-fence] as spectrum
    [graph-fence] as graph
    [logic-fence] as logic
  }
}

package "共通" {
  [fence-kit] as kit
  [part-card\n(*.part.yaml を読む)] as card
  [part-index\n(KiCad の記号の全文検索。\n描く経路には入らない)] as index
  [kicad-symbols\n(内蔵の KiCad の記号。\nCC-BY-SA 4.0)] as kicad
}

node "外部の依存" {
  [yaml] as yaml
  [ngspice\n(機械の物か WebAssembly 版)] as ngspice
}

ext --> circuit
ext --> bread
ext --> vna
pg --> circuit
pg --> bread
cli ..> circuit : 同じパッケージの\nsrc/cli
fc --> circuit : scenesOf*
fc --> bread : scenesOf*
fc --> perf : scenesOf*
mcp --> circuit : 9 つ全部
mcp --> card
mcp --> sim : fence_simulate
sim --> circuit : ネットリスト
sim --> ngspice

circuit --> kit
bread --> kit
perf --> kit
copper --> kit
vna --> kit
scope --> kit
spectrum --> kit
graph --> kit
logic --> kit
card --> kit
circuit --> kicad : kicad の部品
kicad --> kit : S 式を読む

circuit --> yaml
bread --> yaml
vna --> yaml
@enduml
```

(矢印は代表だけを引いた。拡張と playground は 9 つ全部を呼ぶ。)

依存の決まりは 3 つ。

- **fence-kit はソースのまま束ねる。** モノレポの中では npm に出さず、使う側の
  esbuild が中に取り込む。だから `devDependencies` に書く。入口は `fence-kit`
  (DOM も Node も使わない本体)、`fence-kit/cli` (Node を使ってよい CLI 用)、
  `fence-kit/webview` (マップの webview) の 3 つ
- **先回りして共通化しない。** fence-kit にあるのは、実際に 2 つ以上のフェンスで
  重複したものだけ (フェンスの取り出し・エスケープ・部品の胴とパッケージ・
  抵抗のカラーコード・ネットリストの組み立て・周波数の読み書き・波の計算・
  複数枚 (`sheets:`) の分け方・`expect:` など)
- **実行時の外部依存は `yaml` だけ。** TeX は使わない (circuit も自前の描き手で SVG を組む)

各コアのパッケージは同じ形をしている。

```text
packages/<名前>-fence/
  src/core/            図を描く本体 (DOM も Node も使わない)
    parser/            字 → 文書モデル
    model/             盤面・回路・ネット・計算 (計器系はここに物理の計算)
    placement/ router/ 置き方と線の引き方 (bread・perf)
    render/            モデル → SVG とエラーの帯
    edit/              マップのエディタ (FenceEditor の実装。マップのある 4 つ)
    write/             モデル → フェンスの字 (マップでの書き換え用)
    index.ts           公開する関数 (renderXxx / compileCircuit / scenesOfXxx)
  src/markdownItPlugin.ts  markdown-it に差し込む口
  src/cli/             CLI (check / render)
  docs/                文法リファレンスと早見表 (02-cheatsheet.md)
  examples/            例の .md と PNG
```

## 3. 1 枚の図ができるまで (共通の流れ)

どのフェンスも、入口の関数 (`renderBreadboard` `renderVna` など) の中は次の順に進む。

```plantuml
@startuml common-flow
skinparam defaultFontName "Noto Sans CJK JP"
start
:フェンスの中身 (字);
:改行を揃える\n(normalizeNewlines。以後 \\n だけを見る);
if (sheets: がある?) then (ある)
  :枚に分ける (splitSheets)\n各枚を同じ流れで描き、つなぐ;
else (ない)
endif
:parseFence\n字 → 文書モデル + 読めなかった行;
note right
  読めない行があっても止めない。
  読めた所まで組んで描く
  (書きかけでも図が出る)
end note
:モデルを組む\n(盤面・配置・配線 / 回路 / 計算);
:結果を出す\n(ネットリスト・ERC・読み値);
:expect: で承知したお知らせを差し引く\n(applyExpectations);
:描く\nSVG と、図の下に貼るエラーの帯 (HTML);
:RenderResult を返す\n{ svg, errorHtml, errors, notices, netlist / readings };
stop
@enduml
```

この流れは次の約束を守っている。

- **純粋関数。** 同じ入力なら同じ出力 (乱数は種を固定)。ファイルも DOM も触らない。
  外の物 (部品カード・`data:` のファイル) は引数か `withCards` で渡す
- **図は必ず描く。** 読めなかった行は `errors` に入れ、図からは抜いて描き続ける
- **報告は図の外。** `errorHtml` は SVG の外に置くので、書き出した SVG を貼っても
  エラーの帯は付いてこない
- **行番号はフェンスの中で数える。** Markdown の行へずらすのはホスト
  (markdown-it の口が `offset` を渡す)
- **エスケープはコアの中で済ませる。** VS Code のプレビューは返した HTML を
  サニタイズしないので、ホストは字をそのまま貼るだけにしてある

## 4. 盤面の図 (breadboard・perfboard)

ブレッドボードを例にとると、`renderBreadboard` の 1 枚ぶん (`renderOneSheet`) は
次の関数を順に呼ぶ。

```plantuml
@startuml bread-flow
skinparam defaultFontName "Noto Sans CJK JP"
left to right direction
rectangle "parseFence\n(parser/)" as p
rectangle "createBoard\n盤面と導通\n(model/board.ts)" as b
rectangle "placeParts\n部品を穴に\n(placement/)" as pl
rectangle "createLayout\n描く座標\n(model/layout.ts)" as l
rectangle "planCables /\nrelocateParts /\nlayoutDevices\n基板の外の機器" as dev
rectangle "routeWires\n線の道\n(router/route.ts)" as r
rectangle "computeNets\n穴の導通 → ネット\n(fence-kit/nets.ts)" as n
rectangle "renderDocument\nSVG\n(render/)" as d
rectangle "breadboardScene\n幾何\n(fence-check 用)" as s
p --> b
b --> pl
pl --> l
l --> dev
dev --> r
r --> n
n --> d
d --> s
@enduml
```

- **盤面モデル** は「どの穴とどの穴が最初からつながっているか」を持つ。
  ブレッドボードには 5 穴の列と電源レールがあり、ユニバーサル基板は全穴が独立
  している。この違いのため、perfboard は breadboard の盤面モデル・配置・ルーターを
  使えない。perfboard が breadboard から引き継いだのは描画層の方
- **ネットリスト** は穴の導通・部品のピン・配線から `computeNets` が組む。
  これが `check` の出す「数で突き合わせられる結果」の中心
- **Scene** (`fence-kit/scene.ts`) は胴の長方形・ピンの点・線の折れ線だけの幾何。
  fence-check がこれを見て、胴の重なり・線の横切り・十字・名札の衝突 (重なりと、つながって読める並び) を数える。
  図そのもの (SVG) を読み直さずに崩れを数えるための別の出口

## 5. 回路図 (circuit) — 記号の表から SVG を組む

circuit の SVG は、自前の描き手 (`src/core/draw/`) が記号の表と線から組む
(かつては circuitikz の TeX を WASM の TeX で SVG にしていたが、外した)。
描き手は同期の純関数なので、markdown-it の差し替えも**同期**で図を返せる。

```plantuml
@startuml circuit-compile
skinparam defaultFontName "Noto Sans CJK JP"
start
:parseFence (parser/);
:buildCircuit\n番地 (x,y) を座標に、部品を記号に\n(model/circuit.ts);
:computeNets (model/nets.ts);
if (ERC を頼まれた? (check のとき)) then (はい)
  :checkErc\nつないでも動かない所\n(model/erc.ts);
endif
:drawCircuit\n記号の表と線から SVG を組む\n(draw/drawCircuit.ts);
:CompileResult\n{ svg, netlist, erc, errors, notices };
stop
@enduml
```

プレビューは、控えも順番待ちも要らない。

```plantuml
@startuml circuit-sync
skinparam defaultFontName "Noto Sans CJK JP"
participant "VS Code\nプレビュー" as prev
participant "circuitPlugin\n(markdownItPlugin.ts)" as plug

prev -> plug : md.render(文書)
plug -> plug : compileCircuit\n→ svg
plug -> plug : finishSvg\n色の塗り替え・大きさ・注釈
plug --> prev : 図
@enduml
```

押さえておく点は 3 つある。

- **描けない物が 1 つでもある図は描かない。** 一部だけ描くと記号の形が混ざるので、
  描き手は図ごとに「描けるか」を先に見て (`isDrawable`)、描けなければ読めなかった所と同じ帯で知らせる
- **色は後から塗り替える。** 描き手は黒で描き、`finishSvg` / `recolorSvg` がテーマの色に
  塗り替える。エディタの地の色に追従するのは CSS (`circuit-auto` のクラス)
- **どのホストも同じ描き手を呼ぶ。** デスクトップも web 版の拡張も CLI も MCP も playground も同じ図が出る。
  web 版に無いのは、隣のファイルを読む `data:` と部品カードだけ

## 6. 計器の画面とグラフ (vna・scope・spectrum・graph・logic)

計器の画面とグラフには部品も配線も無い。かわりに、**理想のモデルを計算した線 (破線)** と
**測ったファイルの線 (実線や ○)** を同じ画面に重ねる。vna の `renderVna` を例にとると、
流れは次のようになる。

```plantuml
@startuml instrument-flow
skinparam defaultFontName "Noto Sans CJK JP"
start
:parseFence\ndevice / sweep / dut / data / traces / markers;
:機種の範囲を確かめる\n(範囲の外ならお知らせ);
fork
  :dut: のモデルを計算\nABCD 行列 → S パラメータ\n(model/abcd.ts・sparams.ts);
fork again
  :data: のファイルを読む\nTouchstone (.s1p / .s2p)\n(ホストが options.data で渡す);
end fork
:trace ごとに系列を作る\n(Log Mag・Smith・SWR・TDR);
:マーカーの読み値を出す\n(readings);
:枠を割り付ける\n(layout/);
:描く\n(render/panel.ts など);
:{ svg, errorHtml, readings };
stop
@enduml
```

- **`data:` の読み込みはホストの仕事。** コアはファイルを開かない。拡張のデスクトップ版は
  `.md` の隣のファイルを読んで渡し (`neighborData.ts`)、CLI は `fence-kit/cli` の
  `readNeighbor` で読む。web 版は読めない
- scope と spectrum は **波の書き方を共有**する (fence-kit の `wave.ts`)。scope は
  理想の波を 8192 点で計算して `| rc 1ms` のような操作を通す。spectrum は
  `device:` で道が分かれる — `ad2` `ad3` は標本化 → 窓 → FFT、`tinysa` などは
  線スペクトルを受信機の RBW・ATT・フロアでなぞる
- graph は式を自前の再帰下降で読む (`eval` は使わない)
- **マップは無い。** 拡張に渡すのは Problems の口 (`problemsOf`) だけ

## 7. VS Code 拡張 (packages/tommie-fence) への組み込み

VS Code に入る拡張はこの 1 つだけ。中身のほとんどは入口で、図を描くのは 9 つのコアである。

```plantuml
@startuml extension
skinparam defaultFontName "Noto Sans CJK JP"
skinparam componentStyle rectangle

package "packages/tommie-fence/src" {
  [extension.ts\nactivate] as act
  [activate.ts\nactivateWith] as aw
  [markdownItPlugin.ts\nallPlugins] as all
  [problems/\nProblems パネル] as prob
  [editor/\nマップのパネル・\nカスタムエディタ] as ed
  [cards/\n部品カードの読み込み] as cards
  [neighborData.ts\ndata: の隣のファイル] as nb
  [imageAfterFence.ts\n直後の GitHub 用画像を畳む] as img
}

[VS Code の\nMarkdown プレビュー] as vsprev
[9 つのコアの\nmarkdownItPlugin] as plugins
[fence-kit/shell\nsession・webview] as shell

act --> aw : cards・readers
act --> prob
act --> ed
act --> cards
aw --> all : extendMarkdownIt
vsprev --> all : md.use(...)
all --> plugins
all --> img
all ..> nb : vna・scope・\nspectrum・graph
ed --> shell
@enduml
```

- `extendMarkdownIt` は拡張ごとに 1 回しか呼ばれないので、`allPlugins` が 9 つの
  `md.use(...)` を重ねる。各プラグインは自分の言語のフェンス以外を素通しする
  (`isFenceOf`) ので、順番は関係ない
- **Problems パネル** (`problems/`) は文書の字からフェンスを切り出し、各コアの
  `problems` に行を訊いて診断に写す。マップの無い計器系もここに並ぶ
- **部品カード** (`cards/`) はデスクトップだけ。文書から上へ辿って
  `.tommie-fence/parts/*.part.yaml` を読み、文書ごとの表をプラグインへ渡す
- 移行の自動修正 (`problems/migrateFix.ts`) は古い綴りを新しい綴りに直す Code Action

## 8. マップ (殻) — ドラッグで直すエディタ

マップのある 4 つのフェンスは、図とは別の**升目の絵 (マップ)** を出し、部品を
ドラッグするとフェンスの字を書き換える。図そのもの (SVG) は意味の構造が
残らず、クリック位置から番地を引けないので、掴ませるのはマップの方。

殻 (fence-kit の `session.ts` と webview) は**フェンスの文法を知らない**。
フェンスごとの違いは、各コアの `src/core/edit/fenceEditor.ts` が実装する
`FenceEditor` の向こうに閉じ込めてある。殻と `FenceEditor` は文字列だけでやり取りし、
番地も書かれた綴りのまま渡す。だから同じ殻が、4 つのフェンスでも、playground でも、
VS Code の外のホストでも動く。

```plantuml
@startuml map-edit
skinparam defaultFontName "Noto Sans CJK JP"
actor "使う人" as user
participant "webview\n(fence-kit/webview)" as wv
participant "session\n(fence-kit/editor/session.ts)" as ses
participant "FenceEditor\n(各コアの edit/)" as fe
participant "SessionHost\n(拡張: vscodeHost.ts\nplayground: map/host.ts)" as host
participant "Markdown の文書" as doc

user -> wv : 部品をドラッグ
wv -> wv : 見た目だけ動かす\n(書き換えない)
user -> wv : 放す
wv -> ses : postMessage(move)
ses -> fe : 動かす (部品の名前, 番地の綴り)
fe --> ses : EditResult\n(行の書き換え or 断りの理由)
ses -> host : 文書を書き換える (WorkspaceEdit)
host -> doc : 1 回だけ書き換え
doc --> ses : 変わった
ses -> fe : マップを組み直す
fe --> ses : FenceView { map, issues, erc }
ses -> wv : postMessage(map)
note over doc
  プレビューは文書の変更で描き直る
  (どのフェンスも同期で描く)
end note
@enduml
```

入口は 2 つあり、中身 (session) は同じ。

- コマンドで横に開く**パネル** (`editor/panel.ts`)
- `.md` のタブそのものをマップにする**カスタムエディタ** (`editor/customEditor.ts`)。
  戻す・やり直すは VS Code に任せる

**殻の型を変えたら、fence-kit と 4 つのコアの版を同じ日に切る。** `FenceEditor` などの
型は、`fence-kit/shell` の `.d.ts` と、4 つのコアの `./core` の `.d.ts` の両方に写されている。
VS Code の外のホストはこの 2 つを構造で突き合わせるので、片方だけ切るとホストの型チェックが割れる。

## 9. 部品カード

型番から引く部品の表 (ピンの並び・パッケージ・役割) は、TS のコードではなく
**`*.part.yaml` のファイル**に置いてある (fence-kit の `parts/` に約 160 枚、
`boards/` `chips/` `discretes/` `modules/`)。

```yaml
# fence-kit/parts/chips/74HC00.part.yaml (抜粋)
models: [74HC00, SN74HC00, SN74HC00N]
package: dip14
role: 2 入力 NAND ×4
pins: [1A, 1B, 1Y, 2A, 2B, 2Y, GND, 3Y, 3A, 3B, 4Y, 4A, 4B, VCC]
```

```plantuml
@startuml cards
skinparam defaultFontName "Noto Sans CJK JP"
rectangle "同梱のカード\nfence-kit/parts/**/*.part.yaml" as bundled
rectangle "手元のカード\n<文書から上へ辿った>/.tommie-fence/parts/*.part.yaml" as local
rectangle "part-card\nYAML を読み、行番号つきで検査" as pc
rectangle "CardTable\n(buildCardTable)" as table
rectangle "withCards(table, () => 描く)" as with
rectangle "各コアの部品の表\n(DIP のピン名など)" as core

bundled --> table : ビルド時に束ねる
local --> pc : 拡張 (デスクトップ)・CLI
pc --> table
table --> with
with --> core
@enduml
```

手元のカードを読めるのは、ファイルを開けるホスト (拡張のデスクトップ版と CLI) に限られる。
コアはファイルを開かず、`withCards` で渡された表を引く。

## 10. 同じコアを呼ぶほかのホスト

### CLI (各コアの `src/cli/`)

```bash
circuit-fence check  <ファイルかディレクトリ...>   # 読めなかった行・ネットリスト・ERC を出す。図は描かない
circuit-fence render <ファイルかディレクトリ...> --out <出力先>   # .svg を書き出す
```

`check` の役目は、**図を見なくても意図と突き合わせられる物** (ネットリスト・読み値・寸法)
を出すこと。AI が書いたフェンスを、本文の表と数で合わせるときに使う。
読めなかった行が 1 つでもあれば 0 以外で終わるので、CI にも乗る。

### playground (packages/playground)

ブラウザだけで 9 つのフェンスを試す静的なページ (GitHub Pages)。

- 9 つのコアを直に呼ぶ。描画の決め事は持たない
- circuit も自前の描き手でその場で描く (TeX の資材は無い)
- マップは **iframe を webview の代わりにする**。拡張と同じ `postMessage` の形を
  写したので、殻も文法も 1 行も変えずに動く。頁が肩代わりするのは送り口
  (`acquireVsCodeApi`)・色の変数 (`--vscode-*`)・カーソルの 3 つ
- KiCad の公式の記号を探して足せる。索引と記号は頁と同じ場所から、使うときだけ取る

### fence-check (packages/fence-check)

circuit / breadboard / perfboard の `scenesOf*` が返す幾何を見て、図の崩れを数える。
自分では描かない。部品カードを検査し、KiCad の記号を探して写す `part-card` コマンドも持つ (探すのは part-index)。
`compare` は、同じ回路を描いた図 (回路図・ブレッドボード図・基板図) のネットリストを突き合わせる。
比べる関数は fence-kit の `compareNetlists` で、題が同じ図を組にするのはここの `compareFigures`。

### fence-sim (packages/fence-sim)

circuit フェンスの回路図を ngspice で回し、数の表 (動作点・利得・−3 dB・ひずみ率など) と graph フェンスにする。3 つの層に分かれる。

- **書き出し** — circuit-fence の `src/core/spice/`。回路とつながりから SPICE のネットリストを組む同期の純関数。
  書き出せない部品が 1 つでもあれば断り (`state=off` と書いた IC だけは外す)、補った物と代用したモデルは言う。
  IC のモデルは `ics.ts` (`.subckt` の字)、ピンの結び方は `placeIc.ts`。
  渡された `.model` と `.subckt` を読み直して組み直すのは `givenModel.ts` `givenSubckt.ts` `subcktElements.ts` `subcktExpr.ts`、`.subckt` を図のピンにつなぐのは `placeSubckt.ts`
- **計算** — ここの `src/engines/`。受け取った字を回すだけの口が 2 つ: 機械の `ngspice` を起こす `process` と、
  束に入れた WebAssembly 版をスレッドで回す `wasm`。同じ契約の試験を両方に当てる
- **読み取り** — ここの `src/core/`。結果の並びから数を測り、graph フェンスの字にする。エンジンもファイルも知らない。
  解析ごとにどれを読むかは `src/outcomes.ts`。1 回で足りない解析 (`disto` `sp` `pz`) は、同じネットリストの 1 行だけを替えて回し足す

値を振るときは、本文の値の字を書き替えて (`replaceValues`) 読み直す。返す回路図と計算した回路は同じ本文から出る。

### fence-mcp (packages/fence-mcp)

9 つのコアを MCP (Model Context Protocol) の道具として AI に渡す。道具は 7 つ
(`fence_guide`・`fence_examples`・`fence_check`・`fence_compare`・`fence_parts`・`fence_render`・`fence_simulate`) で、どれも読むだけ。

- 確かめる文面は **CLI の `check` と同じ**。CLI の `main.ts` は外から呼べる形をしていないので、
  同じ並びをこちらで組み、例とエラー例の全部で CLI と突き合わせる試験を持つ
- 手引きと例は、束ねるときに各フェンスの `docs/` と `examples/` から集めて 1 つの JSON にする。
  描き方の流儀 (`drawing`) は別のリポジトリ electronics-drawing-skills の本文で、コミットを決めた開発用の依存から取る
- 回路図は CLI と同じ自前の描き手で描く。PNG は sharp で焼く (`sans-serif` が Noto Sans CJK JP を向くように、
  起動のときに fontconfig の設定を書く)
- 突き合わせ (`fence_compare`) は fence-check の `compareFigures` を、図の崩れ (`fence_check` の `layout`) は
  fence-check の検査を、そのまま呼ぶ。部品の表 (`fence_parts`) は part-card の表を引く
- 回路図を回すの (`fence_simulate`) は fence-sim の `simulate` を呼ぶ。同時に 1 本だけ回し、待ちが長ければ断る
  (`src/host/simulator.ts`)。計算の口はホストが渡し、渡さなければ道具も並ばない
- 道具の表 (`src/tools.ts`) と純関数 (`src/core/`) は SDK を知らない。入口は 2 つで、
  手元版 (stdio) と公開版 (Streamable HTTP)
- 公開版は状態を持たない。要求ごとにサーバーを作って捨て、サインインもセッションも無い。
  知らない相手を前提に、要求の大きさ・1 分の回数・同時の数を受け口 (`src/httpServer.ts`) で切る。
  道具は別のスレッド (`src/toolWorker.ts`) で動かし、返事が途絶えたらスレッドごと止める (コアの検査は途中で止められないため)。
  回路図は別のスレッドで同時に 1 枚だけ描き、長くかかったらスレッドごと止める。
  記録には図の中身・相手の住所・相手が書いた文字を出さない
- AI が読む言葉 (道具と引数の説明) は `src/words/` の日本語と英語の 2 枚。確かめた結果の文面は、
  どちらでも CLI と同じ日本語
- 会話の中に図を出す画面 (MCP Apps、`src/view/`) は、束ねて HTML 1 枚にして `fence_render` に添える。
  見るだけで、外から何も読み込まない。DOM に触るのは `main.ts` だけ (別の tsconfig で型を見る)
- 配り方は、公開版のアドレスのほかに 2 つ: プラグイン (`plugin/`。棚は直下の `.claude-plugin/marketplace.json`) と、
  手元版を依存ごと詰めたデスクトップ拡張 (`mcpb/manifest.json` と `scripts/mcpb.mjs`)

## 11. ビルドと配布

```plantuml
@startuml build
skinparam defaultFontName "Noto Sans CJK JP"
start
:./doBuild.sh (引数を make の目標に訳すだけ);
:make\n入力 (git ls-files) と .vsix の新しさで\n作り直しが要るかを決める;
:各パッケージの check\n(型チェック + lint + テスト);
:各パッケージの esbuild.mjs\nfence-kit をソースのまま束ねる;
:scripts/vsix.sh\nパッケージを .build/ の作業場へ写し、\nモノレポ内の依存を file: に書き換えて単独で install;
:vsce package → tommie-fence-x.y.z.vsix\n(拡張は 1 つ。9 つのコアは中に束ねる);
:code --install-extension\n(畳む前の古い拡張は消す);
stop
@enduml
```

- **`vsce` を直に呼ばない。** npm workspaces は依存を直下へ巻き上げるので、
  パッケージの中で `vsce package` を走らせると同じファイルを 2 通りの経路で拾って止まる
- **版はパッケージごとに独立**。タグはパッケージ名を接頭辞にする
  (`circuit-fence-v0.54.0`)。Release は直下の `./doRelease.sh` が出すべきものを
  まとめて push する
- ライブラリの出口は 9 つとも同じ形: `<パッケージ>/core` が dist (配る物)、
  `<パッケージ>/src/core` がソース (モノレポの中で型チェックを build 待ちにしないため)。
  型定義は `dts.mjs` が 1 ファイルに束ねる
- CI (`.github/workflows/`) は `ci.yml` (check)・`pages.yml` (playground)・
  `release.yml`・`mcpb.yml` (デスクトップ拡張を Windows で動かす) の 4 本。`npm run check` は型検査・ESLint・全パッケージの
  試験の前に、フェンスの名札・部品ギャラリーの索引・例の PNG の追跡・1 ファイル 800 行・PNG の字体・
  部品カード・KiCad の記号の検査も回す

## 12. 文法を決める方針

しくみの多くは次の前提から来ている。**フェンスを書くのは AI、図を読むのは人。**

1. 黙って別の意味に読まない (数には単位が要る。読めない値を既定で埋めない)
2. 補うのは既定値だけで、補ったらお知らせで言う
3. エラー文は直し方まで言う (受ける綴りの一覧か、正しい例を 1 つ)
4. 確かめは数で (`check` のネットリスト・読み値 → 最後に PNG を 1 度目で見る)
5. 正の書き方は 1 つ
6. 語彙は実物に揃える (計器のメニュー・部品の表記)
7. 同じ入力は同じ出力
8. 早見表 (`docs/02-cheatsheet.md`) を必ず置き、例は教科書の題から起こす

§3 の約束と `check` は、この方針を実装に落としたものである。純粋関数は 7 を、
`check` がネットリストや読み値を出すのは 4 を、エラーの帯に行番号と直し方を
添えるのは 3 を形にしている。

## 13. 読み始める順

| 知りたいこと | 最初に開くファイル |
| --- | --- |
| 全体と約束 | `CLAUDE.md`・`README.ja.md` |
| 1 つのフェンスの文法 | `packages/<名前>-fence/docs/02-cheatsheet.md` |
| 盤面の図の描き方 | `packages/breadboard-fence/src/core/index.ts` の `renderOneSheet` |
| 回路図の組み方 | `packages/circuit-fence/src/core/index.ts` の `compileCircuit` → `draw/drawCircuit.ts` |
| 回路図のプレビューの描画 | `packages/circuit-fence/src/markdownItPlugin.ts` |
| 計器の画面の計算 | `packages/vna-fence/src/core/index.ts` の `renderVna` |
| 拡張の組み立て | `packages/tommie-fence/src/extension.ts` → `activate.ts` → `markdownItPlugin.ts` |
| マップの殻 | `packages/fence-kit/src/editor/fenceEditor.ts` (型) → `session.ts` |
| 共通部品の一覧 | `packages/fence-kit/src/index.ts` |
| ビルドの段取り | `Makefile`・`scripts/vsix.sh` |
