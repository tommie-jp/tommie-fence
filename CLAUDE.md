# プロジェクト指示 (tommie-fence)

電子工作の図を描く Markdown フェンス言語のモノレポ。全体像は
[README.ja.md](README.ja.md) (英語は [README.md](README.md))。
各パッケージの設計上の約束は `packages/*/CLAUDE.md` にあり、
**そちらがそのパッケージについては正**。ここには横断の作法だけを書く。

## 構成

- `packages/circuit-fence` — ` ```circuit ` フェンス。回路図 (自前の SVG の描き手)
- `packages/breadboard-fence` — ` ```bread ` フェンス。ブレッドボード実体配線図
- `packages/fence-kit` — フェンスどうしで重複している部分の置き場。**モノレポの中では
  ソースのまま**使う側の esbuild が束ねる。入口は 3 つ: `fence-kit` (本体。
  **DOM も Node も使わない**)、`fence-kit/cli` (**CLI 専用。ここだけ Node を
  使ってよい**)、`fence-kit/webview`。**外へ配る出口は別に 2 つ** —
  `fence-kit/shell` と `fence-kit/map.web.js` (dist。マップの殻を VS Code の外で
  動かす宿主のため。52 の docs/59)。約束は
  [packages/fence-kit/CLAUDE.md](packages/fence-kit/CLAUDE.md)
- `packages/perfboard-fence` — ` ```perf ` フェンス。ユニバーサル基板。
  **一通り動く** (2 ピン・3 ピン・DIP / SIP、基板の外の機器、注釈、テーマ、
  文法リファレンスと例と CLI まで)。
  全穴が独立しているので、breadboard の `board` / `layout` / `place` /
  `router` はそのままでは使えない。**実測すると土台に
  なるのは盤面モデルではなく描画層のほう** (52 の docs/05)
- `packages/copper-fence` — ` ```copper ` フェンス。銅張り基板の寸法図
  (マイクロストリップ・CPW・Manhattan の島)。**番地が穴ではなく mm** で、導通は
  銅の形そのもの (触れ合う形は 1 つのネット)。線路の Z0 を図に出す。面実装の
  寸法は fence-kit の表 (mm) をそのまま使う (52 の docs/73・74)
- `packages/vna-fence` — ` ```vna ` フェンス。VNA (NanoVNA) の画面 (Log Mag・
  Smith・SWR・TDR)。**基板も部品も描かない** — 理想の模型 (`dut:`) を ABCD 行列で
  計算し、測った Touchstone (`data:`) を重ねる。**ネットリスト・ERC・マップ (殻) は
  無い**。拡張には `FenceEditor` を渡さず、Problems の口 (`problemsOf`) と、`.md` の
  隣を読む `data:` の口 (デスクトップだけ) を渡す (52 の docs/75・76)
- `packages/scope-fence` — ` ```scope ` フェンス。オシロスコープの画面 (時間波形・
  トリガ・カーソル・Measurements)。**vna と同じ形** — 理想の波 (波形発生器の波 + `| rc 1ms`
  のような通す操作) を 8192 点で計算して破線、測った CSV (`data:`、WaveForms) を実線で重ねる。
  ch は 1 つの格子に重ねる。**マップ (殻) は無い** (52 の docs/81・85)
- `packages/spectrum-fence` — ` ```spectrum ` フェンス。スペクトラムの画面。**1 つのフェンスで
  2 つの計器** — `device:` (必須) が計算の道を選ぶ: FFT 型 (`ad2` `ad3`、Analog Discovery の
  Spectrum。波を標本化 → 窓 → FFT) と掃引型 (`tinysa` `tinysa-ultra` `generic`。線スペクトルを
  受信機の RBW・ATT・フロアでなぞる)。波の書き方は scope と同じ (fence-kit の `wave.ts`)。
  片方の型にしか無いキーはもう片方で断る。**マップ (殻) は無い** (52 の docs/86・88)
- `packages/graph-fence` — ` ```graph ` フェンス。教科書の x-y グラフ (周波数応答・特性曲線)。
  **計器の画面ではない** — 画面を見せる題は scope・spectrum・vna、値を集めて描く題が graph。
  線は式 (自前の再帰下降。`eval` 無し) か点列で破線、測った CSV (`data:`) は ○ で打ち線で結ばない。
  単位の違う線は横軸を共有して縦に積んだ枠に置く。**マップ (殻) は無い** (52 の docs/92・96)
- `packages/logic-fence` — ` ```logic ` フェンス。ロジックアナライザの画面 (WaveForms / Analog Discovery 3 の Logic)。
  **scope の ch が電圧の波なのに対し、レーンは 0 / 1** — 信号を `clock` `pulse` `pattern` `edges` と、
  前のレーンの edge を数える `counter` で書き、バス (`A3..A0 hex`)・カーソル (X1・X2)・トリガの印・UART の読み下しを描く。
  波は時間の関数と窓の中の変わり目の 2 つの道を同じ物から出し、**変わり目が 3 px より近いレーンは塗り**にして言う。
  トリガは書いた edge が本当にあるか確かめる。**マップ (殻) は無い**、`data:` はまだ無い
- `packages/tommie-fence` — **VS Code に出るのはこれだけ。** 9 つのフェンスを
  1 つの拡張に畳んだもの (52 の docs/19)。中身は入口だけで、図を描くのは
  上の 9 つのコア。**9 つは拡張ではなくライブラリ + CLI**
- `packages/playground` — 9 つのフェンスをブラウザだけで試す静的なページ
  (GitHub Pages)。**拡張ではない** ので `.vsix` の対象から外れ、`check` には乗る。
  約束は [packages/playground/CLAUDE.md](packages/playground/CLAUDE.md)
- `packages/kicad-symbols` — 内蔵の KiCad の記号 (52 の docs/197)。**KiCad の公式ライブラリの逐語の写しで、このパッケージだけ
  CC-BY-SA 4.0** (LICENSE.md・NOTICE.md)。circuit の `kicad` (`U1: kicad 5,4 Timer/NE555P`) が描く。**写しは 1 文字も変えない** —
  記号を足すときは `symbols.json` に参照を足して `npm run vendor` と `npm run gen` (試験が写しと束の一致を見る)。
  S 式を読むのは fence-kit の純関数 (`src/kicad/`)。内蔵に無い記号は、利用者が `.tommie-fence/kicad/` へ写した物を読む
  (`part-card vendor-kicad`。読み込みは `packages/part-card/src/kicadDir.ts`、表は部品カードと同じ `CardTable`)。**MIT のパッケージのソースに KiCad 由来の字を写さない**
  (試験の入力も手で書いた S 式にする)。Release の対象ではない (束に入って配られる)
- `packages/part-index` — KiCad の公式の記号 (約 23,000 個) の全文検索 (52 の docs/197 の期 C)。版を固定した公式ライブラリを取り、
  SQLite の索引を控えの場所に作る。使うのは `part-card search`・拡張のコマンド・MCP (手元版と公開版)・playground (WASM)。
  **コアの図を描く経路には入れない** — コアが描くのは渡された `.kicad_sym` だけ。索引から記号を取り出して渡すのは宿主の仕事で、
  手元版の MCP は利用者の索引を、公開版の MCP は置き場を名指ししたライブラリ (`FENCE_MCP_KICAD`。イメージを作るときに
  `dist/kicad-library.cjs` が 1 記号 1 ファイルに開く) を引く。CLI (`circuit-fence`・`fence-check`) と VS Code のデスクトップ版も、
  利用者の索引があれば引く (`createKicadFiller`。取り出した記号は覚えておく。`--no-cards` `--strict-cards` のときは引かない)。
  **引いて描いたら、必ずそう言う** (その機械でだけ描ける図になるので、残すなら写すように言う)。web 版の拡張は引かない。Release の対象ではない
- `packages/fence-check` — circuit / breadboard / perfboard の図の崩れ (胴の重なり・線が胴を
  通る・線の十字と 4 方向の交点・名札の衝突) を数える CLI (52 の docs/148)。**自分では描かない** —
  各コアの `scenesOf*` が返す幾何 (fence-kit の `Scene`) を見るだけ。`compare` は、同じ回路を描いた図の
  ネットリストを突き合わせる (比べる関数は fence-kit の `compareNetlists`)。Release の対象ではない
- `packages/fence-sim` — circuit フェンスの回路図を ngspice で回し、数の表と graph フェンスにする (52 の docs/202・203)。
  ネットリストを組むのは circuit-fence (`src/core/spice/`。同期の純関数で、計算はしない)、回すのはここのエンジン 2 つ
  (機械の `ngspice` と、束に入れた WebAssembly 版)。**エンジンは字を回すだけ**で、フェンスも上限も知らない。
  **外から来た SPICE の字を、そのままは渡さない** (`models` の `.model` と `.subckt` は、circuit-fence が読み直して、こちらの名前と数と式で組み直す。`spice:` の欄は語と数だけ)。値を替えるときは本文を書き替えて読み直す (`replaceValues`) ので、
  返す図と計算した回路が食い違わない。Release の対象ではない (fence-mcp の束に入って配られる)
- `packages/fence-mcp` — 9 つのフェンスを MCP のサーバーとして AI に渡す。道具は 7 つ
  (`fence_guide`・`fence_examples`・`fence_check`・`fence_compare`・`fence_parts`・`fence_render`・`fence_simulate`) で、**どれも読むだけ**。
  `fence_check` の文面は CLI の `check` と同じに保つ (`src/host/parity.test.ts` が例の全部で
  CLI と突き合わせる — **CLI の文面を変えたら、ここの試験が落ちる**)。入口は 2 つ: 手元版 (stdio、
  `dist/server.cjs`) と公開版 (Streamable HTTP、`dist/http.cjs`)。公開版は**サインイン無し・保存無し**で、
  **記録に図の中身・相手の住所・相手が書いた文字を出さない** (`src/httpServer.test.ts` が見張る)。
  AI が読む言葉は `src/words/` の日本語と英語 (**道具を足したら 2 枚とも直す** — `words.test.ts` が数を見張る)。
  会話の中に図を出す画面は `src/view/` (DOM に触るのは `main.ts` だけ)。配る形はプラグイン (`plugin/`) と
  デスクトップ拡張 (`mcpb/manifest.json` — **道具を足したらここにも足す**。`mcpb.test.ts` が見張る) と
  npm の `tommie-fence-mcp` (入口は `src/start.ts`。`scripts/npm.mjs` が揃えた物だけを出す。**元の `package.json` は `private` のまま**)。
  Release は `fence-mcp-vX.Y.Z` のタグで、`.mcpb` が付く (release.yml。0.2.8 から)。公開版のサーバーは Release と別に
  更新する (版の末尾は公開版を作るたびに上がる)
- `.claude/skills/tommie-fence` — Claude Code がフェンスを書くときに読む手引き
  (9 つの文法と早見表の所在、`check` → `render` → PNG で確かめる順、フェンスどうしで
  取り違えやすい書き方)。**文法は写さず所在を指す**。取り違えやすい書き方の表は
  実物 (CLI の `check`) で確かめてから書いたので、**番地・注釈・DIP・ERC・波や単位の
  綴りを変えたら表も直す**
- `.claude/skills/readable-schematic` — 人が読む回路図を circuit フェンスで描くときの番地の間の
  目安 (実測)。**流儀そのものは [electronics-drawing-skills](https://github.com/tommie-jp/electronics-drawing-skills)
  に置き、ここには写さない** (2 か所にあると片方だけ直る)。**記号や字の大きさ・置き方を変えたら目安を測り直す**。
  「circuit フェンスでの目安」の節は fence-mcp が手引き `drawing` に取り込む (`packages/fence-mcp/src/host/drawing.ts`。見出しを変えると試験が落ちる)
- `.claude/skills/part-dimensions` — 部品カードに寸法 (`reach:` `reach-far:` `row-span:` `outline:` など) を
  書くときの、資料を当たる順 (メーカーの寸法図 → フットプリントの F.Fab → 定規を当てた写真) と検算・出典の残し方。
  **端ごとに確かめ、両端を同じと決めつけない** (Tang Nano 9K の縁の出の直しから)

しくみの全体図 (パッケージの関係・描画の流れ・拡張と殻の組み込み) は
[docs/architecture.ja.md](docs/architecture.ja.md) (PlantUML)。**パッケージの分け方や
描画の流れを変えたら図も直す**。

言語は別、作法は同じ。**先回りして共通化しない** — 実際に重複してから引き上げる。
いま fence-kit にあるのは、実測で重複が確かめられたものだけ:
改行を揃える処理、フェンスの取り出し (言語名は引数)、markup のエスケープと
要素の組み立て、**盤面に依らない SVG の部品** (`num` / `svgText`)、
**実物の部品の話** (抵抗値とカラーコード、部品と配線の色、字幅の見積もり、
**部品の姿** — 2 ピンと 3 ピンの胴、DIP / SIP / マイコンボードのパッケージ)、
**ネットリストの組み立て** (`computeNets`。盤面ごとの事情は `preferredName` に寄せた)、
**CLI の共通部分** (`fence-kit/cli` — 引数の読み取り、入力ファイルの集め方、
ネットリストの出し方、`data:` で `.md` の隣を読む口 `readNeighbor`)、
**周波数の読み書き** (`parseHertz` — vna・copper・scope)、
**図の下の等幅の帯** (`mono.ts` — perfboard・copper・vna・scope)。
図の中身 (基板・部品・配線の形) は入っていない — circuit の描き手
(`src/core/draw/`) は記号の表と線を中心にした別の作りで、共有できるのが
breadboard と perfboard の 2 つだけ。perfboard が描き進むあいだも、
要ったものから 1 つずつ引き上げる。

## 文法の方針 — AI が書く前提で決める

**フェンスを書くのは AI (Claude Code など)、図を読むのは人。** 文法は、AI が表や
本文から 1 回で正しく書け、間違えたら `check` を 1 回回して直せる形に決める。
新しいフェンスだけでなく、**今ある全部のフェンスにこの方針を当てる** (52 の docs/87)。
合わない所の直し方は、パッケージの版で決まる (約束の全文は [docs/compatibility.ja.md](docs/compatibility.ja.md)):

- **0.x のパッケージと、試験中とした物:** 既に書かれた文書が壊れても直す
- **1.0 以上のパッケージ:** 書かれた文書を壊さない。新しい書き方を足し、古い書き方はお知らせを出して図にし続ける。
  外すのは 2.0。ただし、文書と違う図や誤ったネットリストの直しと、安全のための直しは 1.x でも入れる

壊していないかは `npm run compat` が見る。`scripts/compat/frozen/` に控えたフェンスのつながりと、部品の名前・キー・拡張の設定・
MCP の引数を今のソースと比べる (`npm run check` と CI にも入っている)。文法や部品を足したら `npm run compat -- --freeze` で
控えに足す。**落ちたときに控えを直して通さない** — 控え直してよいのは上の「ただし」の直しだけ (`--accept=<id>`)。
0.x の間に約束する範囲の文法を変えたときは、読めなくなった控えを手で消し、変えたことを変更履歴に書く

部品や姿 (`/sot23` など) を足したら `npm run pin-names` を回す。部品カードの全部を書ける姿の全部で描き、カードにピンの名前が
あるのに図が番号や別の名前で呼ぶ組を言う。呼べないわけがあるときだけ `scripts/pin-names/reasons.mjs` に書く

1. **黙って別の意味に読まない。** 書き手の意図と違う値に読める書き方は断る。
   数には単位を要る (`1V` `100Hz` `47p`)。素の数を受けてよいのは、単位が 1 つに
   決まっていて取り違えようのない所だけ (番地の列番号、点数、抵抗の Ω、
   電圧源の V)。**読めない値を既定で埋めない** — 断る。
   **同じ綴りの意味を変えない** — 変えるときは新しい綴りを作る。古い書き方を綴りで
   見分けられるので、フェンスの中に書き方の版を書かせずに済む
2. **補うのは既定値だけ、補ったら言う。** 書かなかったキーは既定で描き、
   何で描いたかをお知らせで言う (vna の `sweep:` と同じ)。言うのは**図の中身を
   決める既定** (値・規格・機種と範囲・描く物・基板の物性) だけで、見た目の既定
   (テーマ・大きさ) は言わない。綴りの推測はしない
3. **エラー文は直し方まで言う。** 行番号・綴りの印に加え、受ける綴りの一覧か、
   正しい例を 1 つ (「知らないキーです (書けるのは …)」の形)
4. **確かめは数で。** `check` は図を見なくても意図と突き合わせられる物を出す
   (ネットリスト・読み値・寸法)。AI はまずこれを本文の表と数で合わせ、
   図 (PNG) は最後に 1 度目で見る
5. **正の書き方は 1 つ。** 同じ意味の綴りを増やさない。別名は、配った文書を
   壊さないためだけに残す (フェンス名の `breadboard` や、1.x で書き方を替えたときの古い綴り) と、
   人が打つための種類の略記 (`r` `c`。**AI 向けの手引きと例には出さず、増やさない**)。
   **並べて書くのは、必ず書く物・値・向きと色の語まで。** 新しく足す、値を取る物は `鍵=値` で書く —
   並べるだけで意味が決まる語が増えると、値や番地と取り違える
6. **語彙は実物に揃える。** 計器のメニュー・部品の表記・本文の表に出る語で書く。
   AI は本文の表をそのまま写せ、人は画面と図を対応させて読める
7. **同じ入力は同じ出力。** 乱数は種を固定する。図と読み値が揺れると、
   スナップショットの試験も AI の突き合わせも効かない
8. **早見表 (`docs/02-cheatsheet.md`) を必ず置き、例は教科書の題から起こす。**
   AI が毎回読むのは早見表。Skill (`.claude/skills/tommie-fence`) は文法を写さず
   早見表を指す

## コマンドはリポジトリ直下で

npm workspaces なので、`npm install` は直下で 1 回。lock も直下の 1 本だけ。

```bash
npm install
npm run check                                # 全パッケージの型チェック + lint + テスト (と下の見張り)
npm run lint                                 # ESLint (非同期の取りこぼし)。パッケージごとに順に回す
npm run images                               # 例の PNG の追跡を、本文が指している物だけにそろえる
npm run check --workspace=circuit-fence      # 1 つだけ
npm run examples --workspace=circuit-fence   # 図を作り直す
npm run build --workspace=playground         # 試す頁 (playground) を組む
npm run bench                                # ベンチマークと計測の種類の一覧 (入口は 1 つ。`-- all` で AI を使わない物を全部)
npm run kicad:sweep                          # KiCad の公式の記号を全部描いて崩れを探す (約 23,000 個)
npm run kicad:nets                           # 同じ記号の全部のピンに線を引いて、ネットリストと線の端を確かめる
npm run kicad:pads                           # ピンの番号を、KiCad のフットプリントのパッドと突き合わせる
npm run kicad:circuits                       # 資料で確かめた部品 (約 1,900 個) を回路の中で使い、つながり・計算した数・KiCad のネットリストを確かめる
npm run kicad:every                          # 全部の記号を回路に入れて、全部のピンがつながるかを確かめる (約 6 分。`-- --no-kicad` なら 2 分半)
npm run kicad:reach                          # 全部の記号を名前だけで道具に頼み、公開版の置き場から引いて描けるかを確かめる (`-- --host=local` `--host=bare` で手元版の口)
npm run kicad:image                          # 公開版のイメージを配備と同じ形で起こし、HTTP で全部の記号を頼んで、メモリの最大も見る (Docker が要る)
npm run kicad:find                           # 部品を言葉で探して、回路図と実体図に描けるかを採点する (100 点満点。`-- --public` で公開版の置き場と口で)
npm run kicad:compare                        # 同じ記号を KiCad 自身に描かせて、線と字の置き場を比べる (Docker が要る)
npm run kicad:all                            # 上の KiCad の試験を全部、順に (使い方は scripts/kicad-sweep/README.md)
./doBuild.sh                                 # .vsix を作って入れ直す (拡張は 1 つ)
./doVersion.sh circuit-fence minor           # 版を上げる
```

**触っていないものは作り直さない。** 段取りは `Makefile` が持っていて、
`doBuild.sh` は引数を make の目標に訳すだけ。make を直に呼んでもよい:

```bash
make                  # .vsix を作る (変わっていれば)
make install          # 上に加えて VS Code に入れ直す (doBuild.sh の既定)
make tommie-fence     # 拡張だけ (チェックは飛ばさない)
make CHECK=0 install  # 型チェックとテストを飛ばす (doBuild.sh --fast と同じ)
make clean            # 作り直しの記録・作業場・.vsix を捨てる
make help             # 目標の一覧
```

作り直しが要るかどうかは、入力ファイル (`git ls-files` に見えているもの) と
`.vsix` の新しさで決まる。印と作業場は `.build/` に置く (`.gitignore` 済み)。
**作業場は依存を入れたまま残す** — 2 回目からの `npm install` が
5.4 秒 → 0.6 秒になるため。1 GB 近くなるので、片付けるときは `make clean`。

**見張りが 3 つある** (どれも `npm run check` と CI で回る。52 の docs/164):

- **例の PNG は本文から指している物だけを追跡する** (`scripts/images.mjs`)。図の右下に版が入るので、
  描き直すたびに PNG が全部変わり、差分で縮まずに履歴へ積もる。PNG は描き続けるが `.gitignore` 済みで、
  README などが指している物だけを追跡する。PNG を新しく指したら `npm run images` で足す
- **1 ファイル 800 行まで** (`scripts/file-size.mjs`)。越えたまま残っているファイルは表に今の行数を
  上限として載せてあり、**それ以上は大きくしない**。足すなら先に割る
- **ESLint は非同期の取りこぼしだけを見る** (`eslint.config.mjs`)。型チェックが見ている物は足さない

**KiCad の記号の読み手か描き手 (`fence-kit/src/kicad/`・circuit の `kicad*.ts`) を直したら、`npm run kicad:sweep` を回す**
(`scripts/kicad-sweep/`。1 分かからない。初回は公式ライブラリ 12 MB を取る)。`npm run check` には入っていない
(入っているのは、検査そのものの試験 `kicad:check` だけ)。

- 見るのは、描けるか・字の重なり・ピンを番号と名前で指せるか・結ぶ端の位置・読み飛ばした物。**KiCad の図と同じ形かは見ない**
  (それは `npm run kicad:compare`。8 つの向きの約 13 万枚で 4 分ほど、`-- --no-turns` なら回さない向きだけで 1 分ほど。
  初回に、版を固定した KiCad のコンテナ約 800 MB を取る。CI には入れていない。
  図形やピンの描き方を直したら、こちらも回す。既知の違いは `known-kicad.json`)
- ピンの番号・名前・ネットリスト (`model/nets.ts` も) を直したら `npm run kicad:nets` と `npm run kicad:pads` も回す
  (1 分あまりと数秒。Docker は要らず、CI でも回る)。`known-pads.json` は KiCad のデータの側の食い違いの控えで、直さない
- 計算 (`circuit-fence/src/core/spice/`・`fence-sim`) か結線を直したら `npm run kicad:circuits` (`scripts/kicad-circuits/`。40 秒ほど。
  Docker が動いていれば KiCad にも渡して比べる。CI では `--no-kicad`)。
  KiCad の記号の読み方・ピンの呼び方・ユニットを直したら `npm run kicad:every` も回す (CI には入れていない)
- 宿主が記号を引く所 (fence-mcp の `host/kicad.ts` `host/kicadLibrary.ts`・part-index の索引) を直したら `npm run kicad:reach` を回す
  (2 並列で 1 分半ほど。CI でも回る)。**上の試験はどれも記号の字を渡して描くので、引けない宿主を見つけられない** — ここだけが名前だけで頼む。
  断ってよいのは `known.json` の `refused` だけ。公開版の Dockerfile を直したら `npm run kicad:image` (Docker が要る。CI でも回る)
- **記号のデータは KiCad のまま使い、直さない。** 元から字が重なる記号は `noted.mjs` に、わけと字の組を控える (数えない)
- 分かっている不合格は `known.json` に数で載せてある。**増えたら落ち、減っても落ちる** — 直したら `-- --update` で書き直す
- `-- --html=<ファイル> --sample=300` で、落ちた図と無作為の図を 1 頁に並べる。頁には KiCad の図が入るのでコミットしない

## 約束

1. **`vsce` を直に呼ばない**。`.vsix` を作るのは `./doBuild.sh` (と、その中身の
   `make`) だけ。**拡張は `tommie-fence` の 1 つ**で、9 つのコアはその依存として
   作業場へ写される (`WSDEPS` は入れ子まで辿る)。
   **入れ直す前に畳む前の 3 つを消す** (`RETIRED`) — 残っていると文法も
   プレビューも二重に登録され、図が 2 つ出る。
   workspaces は依存を直下の `node_modules` へ巻き上げるので、パッケージの中で
   `vsce package` を走らせると依存を外に探しに行き、同じファイルを 2 通りの経路で
   拾って「同じパスが 2 つある」と言って止まる。`scripts/vsix.sh` はパッケージ単体を
   作業場へ写して単独で install してから詰める。**役割は 3 つに分けてある**:
   `doBuild.sh` が入口、`Makefile` が何をいつ作り直すか、
   `scripts/vsix.sh` が 1 つのパッケージの詰め方。
2. **パッケージは単体で install できる形を保つ**。1 の段取りが成り立つ前提。
   devDependencies を直下へ集約しない (各パッケージに置いたままにする)。
   パッケージのビルドが要るファイルは、そのパッケージの中に置く
   (`esbuild.mjs` を共通化しないのはこれが理由)。
3. **パッケージ間で依存するときは esbuild で束ねる**。`fence-kit` は
   external にしない。`.vsix` に実体は入らないので、依存の種類としては
   **devDependencies が正しい** (実行時には要らない)。
   `scripts/vsix.sh` は作業場へ写すとき、モノレポ内の依存を隣に置いて
   `file:` 指定に書き換える。npm 上に無いパッケージを探しに行かせないため。
   **npm は `file:` の依存を「中身が変わっただけ」では写し直さない**ので、
   詰める前に `node_modules` の側へ写し直している (これを外すと `fence-kit` の
   直しが `.vsix` に入らない)。
4. **版はパッケージごとに独立**。揃えない (揃えると直していないパッケージまで
   版が上がって CHANGELOG が嘘になる)。**タグはパッケージ名を接頭辞にする**:
   `circuit-fence-v0.4.0`。旧リポジトリの `v0.3.0` 形式は archive 側に残る。
5. **CI はリポジトリ直下の `.github/workflows` だけが動く**。
   パッケージの中に置いても GitHub は読まない。
6. **README の図と相対リンクは `vsce` が絶対 URL へ書き換える**。基準の既定は
   リポジトリ直下なので、モノレポでは `packages/<パッケージ>` の分が足りない。
   `scripts/vsix.sh` が `package.json` の `repository.directory` から基準を作って
   `--baseContentUrl` / `--baseImagesUrl` で渡している。**パッケージを別の
   深さへ動かすなら `repository.directory` も直す** — 忘れると Marketplace と
   拡張ページの図が黙って 404 になる (ローカルの相対リンクは正しいままなので
   気づけない)。`examples/` をパッケージの外へ出せないのも同じ理由。
7. **マージは fast-forward のみ**。作業ブランチを切ってコミットし、
   `git merge --ff-only` で main に取り込み、ブランチを消す。
8. **コミットは conventional commits 形式**。
9. **Markdown は lint を通す**:
   `npx markdownlint-cli 'README.md' 'README.ja.md' 'CLAUDE.md' 'docs/*.md' 'examples/*.md'`。
   パッケージの中は各パッケージの CLAUDE.md の指定に従う。
10. **README は日本語が正、英語が追随**。節の構成は 2 本で 1 対 1 に保つ。
    **例外は拡張の README** (`packages/tommie-fence/README.md`) — 拡張ビューと
    Marketplace に出るのは 1 本だけなので英語で書き、日本語はルートの
    `README.ja.md` へ送る。図とリンクは絶対 URL (`vsce` の書き換えは
    パッケージを基準にするので、`../` で上へ出るリンクを通さない)。
11. **ライブラリの出口は 9 つとも同じ形**。`<パッケージ>/core` は **dist**
    (`import` / `require` / `types`)、`<パッケージ>/src/core` は**ソース**。
    ソースの入口も要るのは、dist だけだと**型チェックの前に build しないと
    playground が通らない**ため。`src/**` は `.vsix` に入らないので、
    ソースの入口はモノレポの中でだけ生きる。`npm pack` で配るのは `dist/` だけ
    (`.npmignore`)。**型定義は `dts.mjs` が 1 ファイルに束ねる** — `fence-kit` は
    tgz に入らないので、ファイルごとに書き出すと `.d.ts` が解決できない指定子を
    持ったまま配られる。使う側が `skipLibCheck: true` なら**黙って any に落ちる**
    ので気づけない。tgz の中身は CI が見る (52 の docs/56)。
    **fence-kit も同じ形で 2 つだけ配る** (`fence-kit/shell` と
    `fence-kit/map.web.js`)。`"."` は src のまま — dist に向けると
    `from 'fence-kit'` を持つ 156 ファイルが build 待ちになる (52 の docs/59)。
12. **殻の型が変わったら 5 つ同時に切る。** `FenceEditor` などの殻の型は、
    `fence-kit/shell` の `.d.ts` と、マップのある 4 つのコア (circuit・breadboard・
    perfboard・copper) の `./core` の `.d.ts` の両方に
    写されている (rollup-plugin-dts が畳む)。宿主はこの 2 つを構造で突き合わせる
    ので、片方だけ切ると宿主の型チェックが割れる。fence-kit と 4 つのコアの版を
    同じ日に切る (52 の docs/59 の決め 9)。
13. **例の部品の値は E24 から選ぶ** (C と L は E12 を優先。系列に無い値は E24 の 2 本の
    直列・並列で作ってよい)。等価回路の例 (vna-fence の水晶・アンテナの模型など) は除く。
    流儀の本体は [electronics-drawing-skills](https://github.com/tommie-jp/electronics-drawing-skills)
    の readable-schematic §1 #13。

## パッケージ間で違っていて、揃えていないもの

**揃えるべきだが揃っていない**のではなく、**理由があって違う**。消さない。

| もの | circuit-fence | breadboard-fence | なぜ |
| --- | --- | --- | --- |
| web 版のエントリ | 専用の `extension.web.ts` (近隣ファイル `data:` と部品カードだけ無い) | 同じ `extension.ts` を束ね直すだけ | 回路図も同期で描くので web でもデスクトップと同じ図が出る。読めない物だけをスタブで断る |
| 実行時の依存 | `yaml` だけ | `yaml` だけ | どちらも SVG を自前で組む (TeX は使わない) |
| 図の組み立て | 自前の描き手 (`core/draw/`。記号の表と線から SVG を組み、色は後から塗り替える) | SVG を直に組み立てる | ただし `svg` `palette` `textFit` `title` にあたる共通の形は circuit に無い (描き手が別の作り)。`theme` は名前が同じだけで別物 (circuit は塗り替えの色、breadboard は色 + 穴の寸法)。**例外は移動エディタのマップ** (`core/edit/mapSvg.ts`) — あれは公開する図ではなく掴むための UI。形は**回路図になるべく寄せる**が、細部だけが違うものは同じ形に落とす |
| エラーの帯のキャレット | 全角を 2 桁と数えて位置を合わせる | 桁数だけ合わせる | 同じ `errorText.ts` という名前で別実装。**circuit の方が正しい**ので、揃えるなら breadboard を寄せる (未着手) |
