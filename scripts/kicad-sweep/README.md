# KiCad の記号の試験

KiCad の公式の記号 (約 23,000 個) を、circuit フェンスが正しく描き、正しく結べるかを確かめる。どれも命令 1 つで回り、
合否は終了コード (0 = 合格、1 = 不合格、2 = 回せなかった) と最後の行に出る。

**ここの試験は、記号のデータを渡して描く。** 「どの環境でも描ける」ことは見ていない — 内蔵に無い記号を描けるのは、
そのデータを引ける所だけ (手元へ写した文書・索引を作った手元版の MCP・ライブラリを置いた公開版の MCP・playground)。
引いて描けるかは、全数を名前だけで頼む `npm run kicad:reach` (公開版の置き場と口) と、言葉で探す所から通す
`npm run kicad:find` (`-- --public` で公開版の置き場と口) が見る。

## 回し方

Node 22 以上で、リポジトリの根元から回す。初回だけ `npm ci` をしておく:

```bash
npm run kicad:all                    # 全部を順に回し、最後に合否をまとめる
npm run kicad:all -- --no-compare    # Docker の要る突き合わせ (KiCad に描かせる・渡す) を飛ばす
```

1 つずつ回すとき (時間は 8 並列で回したときの目安):

| 命令 | 確かめること | 正解にする物 | 時間 | 要る物 |
| --- | --- | --- | --- | --- |
| `npm run kicad:check` | 検査そのものの試験 | 手で書いた小さな記号 | 数秒 | |
| `npm run kicad:pads` | ピンの番号に合うパッドがあるか | KiCad のフットプリント | 数秒 | 初回に 12 MB を取る |
| `npm run kicad:nets` | 全部のピンに線を引いたネットリストと、図の線の端 | 記号に書かれたピンの場所 | 1〜2 分 | 初回に 12 MB を取る |
| `npm run kicad:sweep` | 8 つの向きで描けるか、字が重ならないか | 決まり (`checks.mjs` の `CHECKS`) | 1 分 | 同上 |
| `npm run kicad:reach` | **記号の字を渡さず、名前だけで** MCP の道具 (`fence_check`) に頼んで、公開版の置き場から引いて描けるか。図になった記号は、ピンの番号も比べる | 断ってよいのは `known.json` の `refused` だけ | 2 並列で 1 分半 (8 並列では測っていない) | 初回に 12 MB を取る。置き場 約 310 MB を使い捨ての場所に作る |
| `npm run kicad:circuits` | 資料で確かめた約 1,900 個 (よく使う 142 個と、レギュレーター・トランジスタ・ロジック・オペアンプ・ダイオードの系列) を回路の中で使い、つながり・計算した数・KiCad のネットリストが合うか | 資料のピン配置、手計算、今までの記号の図、KiCad 自身 | 40 秒 | Docker (`-- --no-kicad` なら要らない) |
| `npm run kicad:every` | **全部の記号**を回路に入れ、全部のピンが正しくつながるか | 記号に書かれたピン、KiCad 自身 | 6 分 (`-- --no-kicad` なら 2 分半) | Docker (`-- --no-kicad` なら要らない) |
| `npm run kicad:compare` | 図の線と字が KiCad の図と同じか | KiCad 自身が描いた図 | 4 分 | Docker と、初回に約 800 MB |
| `npm run kicad:roundtrip` | フェンスを `to-kicad` で書いた回路図の、つながり・名前と値・使った記号 (100 点満点。黙って違う図が 1 枚でもあれば不合格) | KiCad 自身が書いたネットリスト | 例の図で 20 秒 | Docker |

`kicad:compare`・`kicad:every`・`kicad:roundtrip` のほかは CI でも毎回回る (`kicad:circuits` は `--no-kicad` で、`kicad:nets` は 3 組に分けて別々のジョブで)。取った物は `~/.cache/tommie-fence/kicad/` に置き、次からは取り直さない。

## 名指しと一覧

```bash
npm run kicad:nets -- Timer Device/R          # 冊か 冊/記号 だけ (kicad:compare は冊だけ)
npm run kicad:nets -- --shard=2/3             # 全数を 3 組に分けたうちの 2 組め
npm run kicad:pads -- --list=pads.tsv         # 見つけた物を全部、表計算で開ける形で書き出す (nets・compare も)
npm run kicad:sweep -- Timer --html=out.html  # 落ちた図を並べた頁 (compare も。KiCad の図と並ぶ)
```

書き出した頁には KiCad の図が入るので、コミットしない。

## 不合格と言われたら

分かっている食い違いは、記号の名前と件数だけを表 (`known*.json`) に載せてある。**表より増えても減っても不合格になる。**

- **増えた物がある**: 直前の変更で壊れたか、KiCad の版を上げて記号が変わった。`--list` や `--html` で中身を見て、こちらの誤りなら直す
- **減った物がある**: 直った。表を書き直す
- 中身を確かめて、これでよいと決めたら、その命令に `-- --update` を付けて表を書き直し、表の差分も一緒にコミットする

**中身を見ずに `--update` をしない。** 壊れた数がそのまま「分かっている物」になる。

| 表 | 載っている物 |
| --- | --- |
| `known.json` | `kicad:sweep`。わざと断る記号 (ピンの無い物など) も入る |
| `known-kicad.json` | `kicad:compare` |
| `known-nets.json` | `kicad:nets` (今は 0 件) |
| `../kicad-circuits/known-circuits.json` | `kicad:circuits`。**資料と KiCad の記号が違うピン** (番号の抜け、別のピンの名前、出力なのに入力の種類) |
| `../kicad-circuits/known-every.json` | `kicad:every`。KiCad の検査 (ERC) が、KiCad の記号そのものに言う誤り (同じ番号のピンが 2 本ある、など) |
| `known-pads.json` | `kicad:pads`。**KiCad のデータの側の食い違い** (放熱用のパッドにピンが無い、指すフットプリントが無い、など) |
| `noted.mjs` | 元から字が重なる記号の控え (わけつき) |

記号のデータは KiCad のまま使う方針なので、KiCad の側の食い違いは直さずに控える。

## 名前だけで頼む試験 (`kicad:reach`)

ほかの試験は記号の字を渡して描くので、**記号を引く側 (宿主) の穴は見えない。** 公開版が内蔵の 153 個しか引けなかったときも、
どの試験も通っていた。`kicad:reach` は `U1: kicad 5,5 ライブラリ/記号` の 1 行だけを `fence_check` に渡し、宿主に引かせる。

```bash
npm run kicad:reach                         # 公開版と同じ置き場 (1 記号 1 ファイルに開いた物) と口で、全数
npm run kicad:reach -- Device Timer/NE555P  # 名指しした物だけ
npm run kicad:reach -- --host=local         # 索引のある手元版の口で (1 個に 0.5 秒ほどかかるので、無作為の 200 個。--sample=0 で全数)
npm run kicad:reach -- --host=bare          # 索引の無い手元版の口で、全数。断るのが正しく、断りが索引の作り方を言うかを見る
npm run kicad:reach -- --names=classics     # 名前の表の物だけ (classics・github・textbook・all)
npm run kicad:reach -- --url=http://127.0.0.1:8787/mcp --names=classics --sample=100 --per-minute=300
                                            # 動いているサーバーに HTTP で (定番と、無作為の 100 個)。配備の後の確かめに使う
npm run kicad:reach -- --list=out.tsv       # 見つけた物を全部、1 行ずつ書き出す
npm run kicad:image                         # 公開版のイメージを作り、配備と同じ形で起こして、HTTP で全数 (Docker が要る)
```

| 見つける物 | 中身 | 合否 |
| --- | --- | --- |
| `refused` | 名前だけで頼んで、断られた | `known.json` の `refused` (わざと断る記号) と同じなら合格。**多ければ、宿主が引けない記号がある** |
| `wrong` | 断らずに、書庫の記号と違うピンの番号を描いた (別の記号を引いた) | 1 件でも不合格 |
| `misled` | 描けない記号 (ピンが無いなど) なのに、「手元に写すと描けます」と勧めた | 1 件でも不合格 |
| `unguided` | 断ったのに、次の手を言わない (公式ライブラリに無い名前には探し直すこと、`--host=bare` では索引の作り方) | 1 件でも不合格 |
| `failed` | 道具が倒れた・答えを読めない | 1 件でも不合格 |

- ユニットに分かれた記号は、道具がそう言ったら 1 つ目 (`U1A`) で頼み直す。見るのは最初のユニットだけ (全部のユニットと向きは `kicad:sweep`)
- **表は書き直さない。** `refused` は `kicad:sweep` の表で、ここに `--update` は無い。合わないときは、宿主か読み手を直す
- 道具を直に呼ぶので、公開版のイメージ (Dockerfile)・読むだけの置き場・メモリの上限の誤りは見えない。それは `npm run kicad:image` が見る
  (使うメモリの最大が上限 768 MB の 85% を越えるか、コンテナが止まったら不合格)。CI でも回る (PR では関係する所を触ったときだけ)

### 名前の表 (`scripts/kicad-reach/names/`)

全数は「引けない記号が無いか」しか言わない。表は、よく使う部品ほど重く見た割合と、今の書庫に無い古い名前への断り方を見る。

| 表 | 中身 | 見る物 |
| --- | --- | --- |
| `classics.mjs` | 入門書によく出るのに GitHub では少ない部品 30 個 (UJT・ダイアック・真空管など)。手で選んだ | **1 個でも描けなければ不合格。** `kicad:find` が、日本語や型番で探せるかも見る |
| `github.json` | GitHub の回路図 370 枚の、公式の記号 521 個と、今の書庫に無い名前 48 個 | 使った枚数で重みを付けた割合。無い名前には、断って探し直すように言うか |
| `textbook.json` | 教科書 tommie-circuit-workbook の回路図 1,049 枚を `circuit-fence to-kicad` で書き出した物の、公式の記号 54 個 | 同じ割合 |

数え直すのは `names/count.mjs` (`.kicad_sch` のフォルダを渡す)。**入れるのは名前と枚数だけ**で、回路図と、その出どころの一覧は入れない。

## 回路の中で使う試験 (`kicad:circuits`)

ほかの試験は記号を 1 個ずつ見る。これは**部品を回路に入れて、使えるか**を見る。道具は `scripts/kicad-circuits/` にある:

| ファイル | 中身 |
| --- | --- |
| `parts.mjs` | 部品の表。よく使う上位 100 個と、それに無い内蔵の記号 42 個。**ピンの役割は資料で確かめて書く** (KiCad の記号から写さない) |
| `families.mjs` | 同じ回路で試せる系列 (レギュレーター・トランジスタ・ロジック)。1 つの資料が扱う型番を 1 行にまとめる |
| `logic.mjs` `opamps.mjs` `diodes.mjs` | 系列の続き。`logic.mjs` は資料の並びの図を 1 番のピンから順に書き写す |
| `ieee.mjs` | IEEE 形の記号の冊。74xx・4xxx の同じ品の並びを当てる |
| `kinds.mjs` | 回路の型 (分圧・整流・スイッチ・11 倍の増幅など) と、手計算の値 |
| `layout.mjs` | 型の回路を、線を交差させずに置く |
| `judge.mjs` | 描いて、つながりと図の崩れを見る |
| `compute.mjs` | ngspice で回し、手計算と、同じ回路を今までの記号で描いた図に比べる。モデルの無い部品は、断るのが合格 |
| `kicad.mjs` | 図の線の座標をそのまま KiCad の図面に書き、KiCad のネットリストと検査 (ERC) を見る |

- **部品を足す**: `parts.mjs` に、型 (`kind`)・資料で確かめたピンの役割 (`pins`) と資料の名前 (`source`) を 1 行足す。
  同梱の部品カードがある物は `pins` を省ける。資料で確かめられなければ `source` を `UNCONFIRMED` にする (「未確認」と数えて出る)
- **系列を足す**: `families.mjs` に、資料が挙げている型番を並べて足す。ピンの並びが同じ別の型番の部品カードを使うなら `card`、
  資料の名前を回路ごとの番号に直すなら `as`、KiCad の綴りとの違いは `kicad` に書く
- 回した部品が KiCad の公式の記号の何 % に当たるかは、結果の 1 行めに出る
- 図を見るなら `npm run kicad:circuits -- Timer --html=out.html`

### 全部の記号を回路に入れる (`kicad:every`)

同じ道具で、公式の記号の**全部**を回路に入れる (`every.mjs`)。ピンの役割は記号から取る (`autoPart.mjs`): 電源の入力は電源か GND へ、
残りのピンは 1 本ずつ別の端子へ。ピンの多い部品は何枚かの図に分け、全部のピンをつなぐ。見るのは描けるか・つながり・図の崩れと、
KiCad に渡したときのネットリストと ERC。**役割を KiCad の記号から取るので、資料と合うかは分からない** — それは `kicad:circuits` が見る。

## KiCad の版を上げるとき

記号・フットプリント・コンテナは同じ版にそろえる。

1. 記号: `packages/part-index/src/node.ts` の `KICAD_PIN` (内蔵の記号 `packages/kicad-symbols` と同じコミット)
2. フットプリント: `footprints.mjs` の `COMMIT`。回すとエラーに新しい指紋が出るので `DIGEST` に写す
3. コンテナ: `container.mjs` の `IMAGE`
4. `npm run kicad:all` を回し、差を見てから `--update` で表を書き直す
