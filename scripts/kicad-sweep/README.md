# KiCad の記号の試験

KiCad の公式の記号 (約 23,000 個) を、circuit フェンスが正しく描き、正しく結べるかを確かめる。どれも命令 1 つで回り、
合否は終了コード (0 = 合格、1 = 不合格、2 = 回せなかった) と最後の行に出る。

## 回し方

Node 22 以上で、リポジトリの根元から回す。初回だけ `npm ci` をしておく:

```bash
npm run kicad:all                    # 全部を順に回し、最後に合否をまとめる
npm run kicad:all -- --no-compare    # Docker の要る kicad:compare を飛ばす
```

1 つずつ回すとき (時間は 8 並列で回したときの目安):

| 命令 | 確かめること | 正解にする物 | 時間 | 要る物 |
| --- | --- | --- | --- | --- |
| `npm run kicad:check` | 検査そのものの試験 | 手で書いた小さな記号 | 数秒 | |
| `npm run kicad:pads` | ピンの番号に合うパッドがあるか | KiCad のフットプリント | 数秒 | 初回に 12 MB を取る |
| `npm run kicad:nets` | 全部のピンに線を引いたネットリストと、図の線の端 | 記号に書かれたピンの場所 | 1〜2 分 | 初回に 12 MB を取る |
| `npm run kicad:sweep` | 8 つの向きで描けるか、字が重ならないか | 決まり (`checks.mjs` の `CHECKS`) | 1 分 | 同上 |
| `npm run kicad:compare` | 図の線と字が KiCad の図と同じか | KiCad 自身が描いた図 | 4 分 | Docker と、初回に約 800 MB |

`kicad:compare` のほかは CI でも毎回回る。取った物は `~/.cache/tommie-fence/kicad/` に置き、次からは取り直さない。

## 名指しと一覧

```bash
npm run kicad:nets -- Timer Device/R          # 冊か 冊/記号 だけ (kicad:compare は冊だけ)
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
| `known-pads.json` | `kicad:pads`。**KiCad のデータの側の食い違い** (放熱用のパッドにピンが無い、指すフットプリントが無い、など) |
| `noted.mjs` | 元から字が重なる記号の控え (わけつき) |

記号のデータは KiCad のまま使う方針なので、KiCad の側の食い違いは直さずに控える。

## KiCad の版を上げるとき

記号・フットプリント・コンテナは同じ版にそろえる。

1. 記号: `packages/part-index/src/node.ts` の `KICAD_PIN` (内蔵の記号 `packages/kicad-symbols` と同じコミット)
2. フットプリント: `footprints.mjs` の `COMMIT`。回すとエラーに新しい指紋が出るので `DIGEST` に写す
3. コンテナ: `compare.mjs` の `IMAGE`
4. `npm run kicad:all` を回し、差を見てから `--update` で表を書き直す
