# fence-mcp

tommie-fence の 9 つのフェンスを、**MCP (Model Context Protocol) のサーバー**として AI に渡す。
英語は [README.md](README.md)。

AI にフェンスを書かせると、文法を推測で書いてしまう。このサーバーは、AI が**書く前に手引きを読み、
書いた後に自分で確かめ、図にして目で見る**ための道具を 7 つ渡す。どの道具も読むだけで、
ファイルを書き換えない。

| 道具 | すること |
| --- | --- |
| `fence_guide` | 書き方の手引き (回路図は「はじめの 1 枚」の `quickstart`、ほかは早見表。文法リファレンスも) と、描き方の流儀・点検表 (`drawing`) を返す |
| `fence_examples` | 検査を通ることを確かめてある例を引く・言葉 (日本語か英語) で探す |
| `fence_check` | ネットリスト・読み取り値・読めなかった所・お知らせ・検査 (ERC) を返す |
| `fence_compare` | 同じ回路を描いた図 (回路図・ブレッドボード図・基板図) のつなぎ方と部品の値を突き合わせる |
| `fence_parts` | 型番を書くとピンの名前が付く部品の表を、型番か言葉で引く。LED や抵抗は、写せる 1 行を返す |
| `fence_render` | 確かめた上で図にして、PNG の画像か SVG の文字で返す |
| `fence_simulate` | (試験中) 回路図を ngspice で回し、動作点・利得・時間波形の数と、結果の `graph` フェンスを返す。部品の値を振る・差し替えることもできる |

`fence_check` の文面は、各フェンスの CLI の `check` と同じ (例とエラー例の全部で、
標準出力・標準エラー・終了コードが一致することを試験で見ている)。

`fence_check` は、文面の後ろに次の 7 つを足す (CLI には無い)。

- **ブレッドボード図の、どこにもつながっていないピン。** その列にほかの部品も線も来ていないピンを並べる。
  つなぎ忘れか、使わないピンかは図からは決まらないので、お知らせの数には入れず、事実として並べるだけ
- **回路図の、重なるかつながって読める字。** 部品の値のすぐ隣に次の部品の名前が来ると、図では 1 つの語に読める
  (`240 µH` と `VC1` が `240 µHVC1`)。字どうしが重なる組と、同じ行で間が語の間より狭い (4 px 未満) 組を並べる
  (`L1 の値 と VC1 の名前 (間 0.5px)`。構造化した結果では `figures[].labels`)。ネットリストは合っているので、
  図を見られない相手は気づけない。これも事実として並べるだけで、`ok` もお知らせの数も変えない。
  字の幅は見積もり (読み手の字体で 1 px ほど変わる)
- **回路図の、ピンの番地。** IC・トランジスタなどのピンが、どの番地 (`列,行`) に来るかを部品ごとに並べる
  (`U1 (5,5): 左 CLK(10) 3.25,5 / 右 QA(9) 6.75,2.5 …`。構造化した結果では `figures[].pins`)。箱の幅は種類と `pitch` で変わり、
  書いただけでは分からない。言わないと、AI は試し描きを重ねて画像から読み取ろうとする
- **回路図の、このままでは動かないかもしれない所。** 電源か GND のピンがつながっていない IC・配線で短絡した部品・
  抵抗を共用する並列の LED・**逆向きの LED**・**電源と GND の短絡**を、直し方まで言う (`figures[].doubts`)。逆向きの LED と電源の短絡は、ブレッドボードとユニバーサル基板でも言う。
  信号や交流につながる LED は、向きを決められないので言わない。
  **抜けた線とずれた線**も、回路図とブレッドボードで言う (何も来ていない番地や列で終わる線・1 本だけ空いたトランジスタのピン・使っているオペアンプやゲートの空いた入力など)。
  わざと空けた所は、`points:` で名前を付けるか、注釈で名指せば言わない。あれば、文面の終わりで「まだ完成ではありません」と言う。GND の記号を IC のピンと同じ番地に置いても、つながりはしない (図では触れて見える)。
  名札を見せるだけの図もあるので、`ok` もお知らせの数も変えない
- **回路図を見やすくする助言。** 部品の間が空きすぎ・電池で描いた電源・消し忘れた升目の 3 つを、書き替え方まで 1 行で言う
  (`style: に pitch: 1.4 を書くと詰まります`。`figures[].tips`)。勧める `pitch` は、崩れが増えないことを確かめてから言う。
  回路としては正しいので、`ok` もお知らせの数も変えない
- **回路図に直す所が 1 つも無いときの、終わりの合図。** 「直す所はありません。fence_render で 1 回描けば完成です。」と言う。
  言わないと、できている図を描き直し続ける AI がいる
- **`layout: true` で、図の崩れ。** 部品の重なり・線が部品を横切る・線どうしの十字・名札の衝突を数える
  (fence-check と同じ検査。circuit / breadboard / perfboard だけ)。1 件ごとに読める文を添え、終わりに項目ごとの直し方を言う。
  頼まなければ、崩れがあるときに**件数だけ**を 1 行で言う (中身を毎回並べないのは、正しい図にも避けられない交差があるため)。
  どちらも `ok` は変えない

`fence_render` も同じ文面を返す。画像を返した回は、文面の終わりに 1 行を足す —
**画像が利用者に見えないクライアントもある**ので、見えていないときは playground のリンクを返事に載せるか、
`format: svg` で呼び直す、と AI に言う (Gemini のカスタムアプリでは、画像の本体が会話に出なかった。2026-12-21)。

## 描き方の流儀 (`fence_guide` の `drawing`)

文法が正しく、つながりも合っているのに読みにくい図を避けるための決めごとと、図を見て確かめる点検表。
種類ごとに `doc: drawing` で読める。別にスキルを入れなくてよい。

原本は [electronics-drawing-skills](https://github.com/tommie-jp/electronics-drawing-skills) のスキルで、
ここに写しは置かない。`package.json` にコミットを決めて書いた開発用の依存から、束ねるときに本文を取り込む
([src/host/drawing.ts](src/host/drawing.ts))。新しい版にするときは、そのコミットを替えて `npm install` を回す。
circuit フェンスの寸法の目安だけは、このリポジトリの
[readable-schematic](../../.claude/skills/readable-schematic/SKILL.md) から取る。

| 種類 | スキル |
| --- | --- |
| `circuit` | readable-schematic |
| `breadboard` | breadboard-wiring |
| `perfboard` | perfboard-wiring |
| `copper` | copper-board |
| `vna` `scope` `spectrum` `logic` | instrument-screen |
| `graph` | readable-graph |

## 図どうしを突き合わせる (`fence_compare`)

Markdown 1 本を渡すと、**題が同じ図**を組にして (頭の「回路図03」「図03」は落として比べる)、
回路図を基準にネットリストを突き合わせる。線の抜け・行き先の違い・ショートが、合わないピンの組として返る。

- 題の違う図は組まない (別の回路どうしを比べて食い違いを言わないため)。`figures` (何枚目か) と `base` で選ぶ
- つなぎ方のほかに、**部品の値の違い** (`330` と `3.3k`)、**基板図に置き忘れた部品**、**名前の付け違い**、**電源の電圧の違い**も言う。
  並列の 2 本で作った値は、合わせた値で比べる。抵抗の小文字の `m` (`100m`) は、ミリかメガか決まらないので比べない
- 電源の記号 (`vcc`・`ground`・電池) は、基板図の電源の機器・計器の GND・IC の電源ピンと同じ物として比べる。
  抵抗のように向きの無い部品と、可変抵抗・スイッチの端の入れ替えは、逆に挿してあっても同じと読む
- 片方にしか無いラベルや計器は、名前を挙げて比べから外す
- 部品の名前が図で違う (`U1` と `MCU`)、ピンの呼び名が違う (`Vout` と `3`) ときは、比べから外して名前を挙げる。
  `same` に `"U1=MCU"` や `"U1.Vout=U1.3"` (左が基準の名前) と書くと比べる
- 「同じ回路です」と言うのは、比べなかった物が無いときだけ。あれば「比べた所は合いました」と言い、外した物を並べる

CLI では `fence-check compare` が同じことをする ([fence-check](../fence-check/README.md))。

## 回路図を回す (`fence_simulate`)

回路図 1 枚をネットリストにして ngspice で回す。何を回すかは引数の `analysis` か、フェンスの `spice:` の欄に書く
(下の表)。見る場所は `out` という名前の端子。
書き方は [circuit-fence の文法](../circuit-fence/docs/01-syntax.md) の「計算のための値」。

| `analysis` | 分かること |
| --- | --- |
| `op` / `ac dec 50 10 1M` / `tran 1u 5m` | 動作点 / 利得と位相 / 時間波形 |
| `dc V1 0 5 0.1` / `dc V1 0 5 0.1 I1 0A 50u 10u` | 電源を振った特性 / 2 つめの電源ごとの線の族 (トランジスタの特性曲線) |
| `dc temp -40 85 5` | 温度を振った特性 |
| `fft 1u 20m` | 高調波の大きさ (dBV、実効値) とひずみ率 |
| `noise dec 10 10 100k` | 出口の雑音、入口に直した雑音、部品ごとの割合 |
| `pz` / `tf` / `sens` | 極と零点 / 直流の利得と入出力抵抗 / 出口の直流に効く部品の順 |
| `disto dec 5 100 100k` | 小さい振幅での 2 次・3 次のひずみ |
| `sp dec 20 1M 1G` | S パラメータ (口は 50 Ω) |

- 返す物: 動作点の電圧と電流、利得の山と −3 dB の周波数、時間波形の大きさとひずみ率、ネットリスト、結果の `graph` フェンス
  (そのまま `fence_render` に渡すと描ける)
- **答えにする前に確かめる物がある。** ngspice の `pz` は極を黙って落とすことがあるので、周波数特性と合わない極は返さずに断る。
  `sens` は直流だけ (ngspice 42 の交流の感度は、値を変えて回した差と合わなかった)
- **動作点で切れているトランジスタと FET は、名前を挙げて知らせる** (`tran` `fft` `dc` を除く)。バイアスの誤りで増幅しない回路に気づける。
  スイッチとしてわざと切っている回路でも出る
- `sweep` で部品の値を振ると、組ごとの表を返す。選んだ値を `values` に書いて呼び直すと、値を差し替えた回路図も返す
- 計算するのは、機械に入っている `ngspice` (47 で確かめた)。無ければ束に入れた WebAssembly 版 (47)。
  環境変数 `FENCE_MCP_SIM` で選ぶ (下の「言葉と画面の設定」)。どちらで回したかは結果に出る。
  結果の図の下にも `tommie-fence の ngspice 47 で計算` と字で出る。回す前に知りたいときは `fence_guide` を引数なしで呼ぶ
- 回せるのは R・C・L・電源・ダイオード・トランジスタ・FET・オペアンプ・トランスと、よく使う IC (`LM358` `LM324` `TL071` `TL072` `NE555` `TLC555`、
  78xx・78Lxx・`LM317`)、UJT (`2N2646` `2N2647`。KiCad の記号で描く)。IC と UJT はデータシートの標準値に合わせて自分で書いた簡単なモデルで、メーカーのモデルではない。
  ほかの IC やマイコンは断る。`spice:` に `U1: state=off` と書けば、その部品だけを外して計算する。
  モデルの無い型番は標準のモデルで代用し、そう言う。**結果はモデルの上の計算で、測定ではない**
- 時間波形では、図に置いた電流計の電流も、電圧とは別の枠に載る
- **部品のモデルは `models` で渡せる** (`{ "BAS16": ".model BAS16 D(IS=2.52n N=1.752 RS=0.568)" }`)。図の値か `model=` と同じ名前にする。
  受けるのは数だけの `.model` (`D` `NPN` `PNP` `NMOS` `PMOS` `NJF` `PJF` `VDMOS`。16 個まで)。**`.subckt` 〜 `.ends` も受ける** (式も読む。コードモデル・デジタル・`LAPLACE` は断る)。ここだけは数を SPICE の読み方で読む (`1M` は 1 ミリ)。
  **使ってよいかは、モデルを配っている所の条件で確かめる** (公開版に渡すと、作者のサーバーに送ることになる)
- **SPICE の字は、そのまま ngspice に渡さない。** 受けるのは、フェンス・解析の語・部品の値と、上の `.model` と `.subckt` だけ。種類・鍵・数に読み直し、
  知っている物だけで組み直す (ファイルを読む種類や、外のプログラムを起こす種類は断る)。`ngspice` を起こすときは、
  使い捨ての一時フォルダにネットリストを書き、終わったら消す

## 手元で使う (stdio)

Node.js 20 以上が要る。npm の [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) を、MCP のクライアントに登録する。
図は手元の機械の中で描く。

Claude Code:

```sh
claude mcp add tommie-fence -- npx -y tommie-fence-mcp
```

Claude Desktop (`claude_desktop_config.json`) など:

```json
{
  "mcpServers": {
    "tommie-fence": {
      "command": "npx",
      "args": ["-y", "tommie-fence-mcp"]
    }
  }
}
```

- Windows では `cmd` を通して起こす。Claude Code なら `claude mcp add tommie-fence -- cmd /c npx -y tommie-fence-mcp`、
  設定ファイルなら `"command": "cmd"` と `"args": ["/c", "npx", "-y", "tommie-fence-mcp"]`
- Windows の 0.33.1 では、PNG の英数字が明朝体になることがある (0.34.0 で直した。「[PNG の字](#png-の字)」)。Claude Desktop なら、下の「デスクトップ拡張」が手軽
- `path` で読めるファイルの範囲は「[読めるファイルの範囲](#読めるファイルの範囲-手元版)」
- 版を決めて使うときは `tommie-fence-mcp@<版>` と書く

### リポジトリから束ねる

main の途中の物を使うときは、リポジトリから束ねる。

```sh
npm ci
npm run build --workspace=fence-mcp
```

できた `packages/fence-mcp/dist/server.cjs` を、MCP のクライアントに登録する。

Claude Code:

```sh
claude mcp add tommie-fence -- node /path/to/tommie-fence/packages/fence-mcp/dist/server.cjs
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "tommie-fence": {
      "command": "node",
      "args": ["/path/to/tommie-fence/packages/fence-mcp/dist/server.cjs"]
    }
  }
}
```

`node_modules` の `sharp` (PNG) は束に入れていない。
`dist/` だけを別の場所へ写すと動かないので、リポジトリの中のまま指す
(依存ごと 1 つにまとめた物が要るときは、下の「デスクトップ拡張」)。

## 言葉と画面の設定

手元版と公開版のどちらにも効く、環境変数 3 つ。読めない値が書いてあれば、どの変数かを言って始めない。

| 環境変数 | 既定 | 意味 |
| --- | --- | --- |
| `FENCE_MCP_LANG` | `ja` | AI が読む言葉 (道具の説明・引数の説明)。`ja` か `en` |
| `FENCE_MCP_VIEW` | `1` | 会話の中に図を出す画面を配るか。`0` で配らない (道具は同じに使える) |
| `FENCE_MCP_SIM` | `auto` | `fence_simulate` の計算の仕方。`auto` (機械の `ngspice`、無ければ WebAssembly 版)・`process` (機械の `ngspice` だけ)・`wasm`・`off` (道具を出さない) |

`en` にしても、**確かめた結果の文面は日本語のまま** (CLI の `check` と同じ文面をそのまま返すため)。
道具の名前・引数の名前・返す JSON の形も変わらない。変わるのは説明の言葉と、図の中の言葉の既定
(`lang` を書かなければ英語の図。部品表の見出しなど)。手引きと例の本文も日本語のまま。

公開版は、アドレスでも選べる。`https://<公開する名前>/mcp?lang=en` と書いた相手にだけ英語で答える
(アドレスの `?lang=` が先、無ければ `FENCE_MCP_LANG`、それも無ければ日本語)。

## 読めるファイルの範囲 (手元版)

手元版は、`path` で渡された `.md` `.markdown` `.yaml` `.yml` `.kicad_sch` を読む。読むのは、サーバーを起こしたフォルダ
(Claude Code なら開いているプロジェクト) の下のファイルだけで、シンボリックリンクで外へ出る道も断る。
AI が読み込んだ文書に唆されて、機械のどこかの設定ファイルを読まされないための既定。
範囲を変えるときは `FENCE_MCP_ROOT` にフォルダを 1 つ書く (ホーム全体を読ませるなら `"$HOME"`)。
アプリがサーバーをファイルシステムの根 (`/`) やホームで起こすとき (設定ファイルに手で登録したときに起きる) は、
範囲が決まらないので `path` を読まない。そのときも `FENCE_MCP_ROOT` を書く。

```sh
claude mcp add tommie-fence -e FENCE_MCP_ROOT="$PWD" -- node /path/to/tommie-fence/packages/fence-mcp/dist/server.cjs
```

デスクトップ拡張は、入れるときにフォルダを選ぶ (既定は書類のフォルダ)。公開版は `path` を受けない。

## 会話の中に図を出す画面

`fence_render` が描いた図を、会話の中にそのまま出す画面 (MCP Apps。HTML 1 枚、約 23 KB)。
MCP Apps に対応したクライアントは、道具の返事と一緒にこの画面を開く。対応していないクライアントは
画面を無視して、今までどおり PNG と文面を受け取る。

- **見るだけ。** 図を大きくする (ボタンか、スマホなら 2 本指のピンチ)・元に戻す、全画面にする (「全画面」を押し、「元に戻す」で会話の中へ。全画面に対応したクライアントだけ)、図が何枚もあれば切り替える。読めなかった所・検査 (ERC)・お知らせは図の下に並ぶ
- 図の下の「レイヤー」の釦で、基板・銅箔・升目・配線・部品・はんだ・部品表・文字を 1 つずつ隠したり出したりできる。文字は一番手前の層にある。
  回路図と基板の図 (ブレッドボード・ユニバーサル基板・銅張り基板) だけで、画面が SVG を受け取れたときに出る
- スマホを横にすると、図の枠を画面の高さに合わせる。回しても、倍率と見ていた所を保つ
- PC では、図の上でマウスのホイールを回すと拡大・縮小し、拡大した図は引いて動かせる
- 「プレイグラウンドで開く」で、同じ図を [playground](https://tommie-jp.github.io/tommie-fence/) で開く
  (クライアントが開くのを断ったら、アドレスを字で出す)。**図を直すのはそちらで。** 画面の中では直せない
- 「図をコピー」で、図を PNG の画像としてクリップボードへ写す。クリップボードを使わせないクライアントでは写せないので、右クリック (スマホは長押し) で写す
- 「URL をコピー」で、共有用の URL を写す。開くと playground に同じ図が出る。図の中身は URL の中に入っていて、サーバーには預けない。
  **URL を渡した相手は、図の中身を読める。** 図が長すぎて URL に収まらないときは、このボタンは出ない
- 画面は外から何も読み込まない (スクリプトも字も絵も 1 枚の中)。色と明暗はクライアントに合わせる。
  画面の言葉は、クライアントの言葉が日本語なら日本語、それ以外は英語
- クライアントが画像を画面へ渡さないときは、画面が自分で `fence_render` をもう一度呼んで図を受け取る

`fence_render` の図の右下には、フェンスの版に続けて、`fence-mcp` の版と、呼び出した AI のアプリの名前
(`circuit-fence 0.96.0 · fence-mcp 0.38.1 · Claude Code`) を刻む。収まらなければ下の行へ折り返す。名前はアプリの名乗りから取り、
分からなければ出さない。モデルの名前 (Opus や GPT など) は MCP では届かないので出せない。`style:` の `stamp: off` で全部消える。

画面とクライアントの話し方は、公式の実装 (`@modelcontextprotocol/ext-apps` の `AppBridge`) を相手にした試験と、
束ねた画面を jsdom で動かす試験で確かめてある。Windows の Claude Desktop では、会話の中に
この画面が出ることを確かめた (2026-12-17)。

## 公開版 (Streamable HTTP)

**`https://fence-mcp.tommie.jp/mcp` で動いている。許可した人だけが使える。** アクセスキーが要り、
管理者が 1 人に 1 本ずつ配る (欲しいときは管理者に頼む)。キーが無い要求は、すべて `401` で断る。
キーは 48 桁の 16 進で、パスワードと同じに扱う。渡し方は 2 通り。

- アドレスに入れる: `https://fence-mcp.tommie.jp/mcp/<キー>` (claude.ai や、ヘッダを足せないクライアント向け)
- ヘッダに入れる: `https://fence-mcp.tommie.jp/mcp` に `Authorization: Bearer <キー>`

Claude Code なら次のとおり。

```sh
claude mcp add --transport http tommie-fence https://fence-mcp.tommie.jp/mcp --header "Authorization: Bearer <キー>"
```

道具の説明を英語にするなら、アドレスに `?lang=en` を足す (`…/mcp?lang=en`、キーを入れる形なら `…/mcp/<キー>?lang=en`)。
渡した図はこのサーバーへ送られる (保存はしない)。外へ送りたくない図や、キーが無いときは、手元版で描く。

### claude.ai のコネクタに登録する

1 回登録すると、同じアカウントの claude.ai・Claude Desktop・モバイルアプリのチャットで使える ([公式の説明](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp))。
文法も描き方の流儀も `fence_guide` で読めるので、スキルは別に入れなくてよい。画面の名前は、版と言語で少し違うことがある。

1. [claude.ai/customize/connectors](https://claude.ai/customize/connectors) を開く
2. **+ 追加 (Add)** → **カスタムコネクタを追加 (Add custom connector)** を押す
3. URL に `https://fence-mcp.tommie.jp/mcp/<キー>` を入れて、**続ける (Continue)** を押す
4. 名前を確かめ、**サインインの方法 (Sign-in method)** は **サインインなし (No sign-in)** を選んで、**追加 (Add)** を押す
5. 新しいチャットの入力欄の **+** → **コネクタ (Connectors)** で、オンになっているか見る

確かめるには、「tommie-fence の fence_guide を kind: circuit、doc: drawing で呼んで、冒頭を見せて」と頼む。
スキルの名前と版 (`readable-schematic 0.8.1` など) が出ればつながっている。

- 無料プランで登録できるカスタムコネクタは 1 つ
- Team と Enterprise では、先に管理者が組織の設定 (Organization settings → Connectors) で追加する
- Claude Desktop にデスクトップ拡張 (.mcpb) も入れていると、同じ道具が 2 組並ぶ。どちらかをオフにする。
  手元のファイルを `path` で読ませるなら拡張、どの端末でも使うならコネクタ

### 自分で動かす

中身は、同じ 7 つの道具を、HTTP で待ち受ける入口。**サインインは無く、何も保存しない**
(要求ごとにサーバーを作って捨てる。セッションを持たない。ディスクに書くのは `fence_simulate` の計算の間の一時ファイルだけで、終わると消す。
描いた回路図を 100 枚までメモリーに覚えておくだけで、誰が渡した図かは覚えない)。手元のファイルは読めないので、`path` の引数は無い。

```sh
npm ci
npm run build --workspace=fence-mcp
node packages/fence-mcp/dist/http.cjs      # http://127.0.0.1:8787/mcp で待つ
```

自分で公開するときは、MCP のクライアントに `https://<公開する名前>/mcp` を登録する。

設定は環境変数だけで渡す。

| 環境変数 | 既定 | 意味 |
| --- | --- | --- |
| `FENCE_MCP_HOST` | `127.0.0.1` | 待ち受ける住所。既定は同じ機械の中からだけ届く |
| `FENCE_MCP_PORT` (無ければ `PORT`) | `8787` | 待ち受けるポート |
| `FENCE_MCP_ALLOWED_HOSTS` | (空 = 何でも受ける) | 受け付ける `Host` ヘッダーの名前。カンマ区切り。外れたら 403 |
| `FENCE_MCP_TRUST_PROXY` | `0` | `1` なら、相手の住所を `X-Forwarded-For` のいちばん右から読む。**手前に中継を置くときだけ** `1` にする |
| `FENCE_MCP_RATE_PER_MINUTE` | `120` | 相手 1 人が 1 分に呼べる回数。越えたら 429 |
| `FENCE_MCP_LANG`・`FENCE_MCP_VIEW`・`FENCE_MCP_SIM` | `ja`・`1`・`auto` | 上の「言葉と画面の設定」 |
| `FENCE_MCP_KICAD` | (空 = 内蔵の記号だけ) | KiCad の公式の記号 (約 23,000 個) を置いたフォルダ (絶対パス)。`node dist/kicad-library.cjs <フォルダ>` で作る。書いたのに引けなければ、起きずに止まる |

**HTTPS は持たない。** 外へ出すときは、手前に HTTPS の中継 (Caddy や nginx) を置いて、
`127.0.0.1:8787` へ渡す。Caddy なら次の 3 行 (名前は自分の物に替える)。

```text
fence-mcp.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

このとき `FENCE_MCP_TRUST_PROXY=1` と `FENCE_MCP_ALLOWED_HOSTS=fence-mcp.example.com` を渡す
(渡さないと、回数の上限が中継 1 台ぶんにまとめて掛かる)。

### 口

| 口 | 返す物 |
| --- | --- |
| `POST /mcp` | MCP (JSON-RPC)。返事は JSON 1 つ |
| `GET /healthz` | `ok` (生きているかを見る口。`Host` の検査をしない) |
| `GET /` | 何のサーバーかを 1 行 |
| それ以外 | `/mcp` に `GET` と `DELETE` は 405、ほかの道は 404 |

ブラウザーの中のクライアントから呼べるように、どの返事にも `access-control-allow-origin: *` を付ける
(サインインもクッキーも無いので、呼ぶ元を絞っても守る物が無い)。

### 公開版の上限

知らない相手から、いくらでも来る前提で切ってある ([src/host/config.ts](src/host/config.ts))。
道具の引数の上限 (下の「上限」) は、手元版と同じ物がそのまま掛かる。

- 要求 1 つの本文は 4 MiB まで (越えたら 413)
- 相手 1 人は 1 分に 120 回まで (越えたら 429 と `retry-after`)。まとめて送る要求 (バッチ) は、中の数だけ数える
- 同時に抱える要求は 16 個まで (越えたら 503)。数えるのは本文を受け取り終えてから。受け取っている途中の要求は別に数え、
  全部で 64 個、相手 1 人で 16 個まで (ゆっくり送る相手が、ほかの人の枠を埋めないように)
- 相手は住所で見分ける。IPv6 は先頭の 64 ビットで 1 人と数える
- 道具は受け口とは別のスレッドで動かす。返事が 20 秒途絶えたら、スレッドごと止めて「打ち切りました」と返し、次の呼び出しで立て直す
  (その間も `/healthz` は答える)。順番を待てる呼び出しは 32 個までで、越えた分は「混んでいます」と返す
- `fence_simulate` の計算は同時に 1 本だけ。受けるのは計算中の物を入れて 4 つまで、相手 1 人では 2 つまでで、越えた分は「混んでいます」と返す
- 要求を受け取りきるまで 30 秒、ヘッダーまで 10 秒 (ゆっくり送り続ける相手を切る)

### 記録に書く物

標準出力に、要求 1 つにつき 1 行の JSON を書く。**図の中身・相手の住所・相手が書いた文字は書かない。**

```json
{"time":"2026-12-16T16:53:18.497Z","method":"POST","path":"/mcp","status":200,"ms":819,"bytesIn":246,"rpc":"tools/call","tool":"fence_render"}
```

`path` は `/mcp` `/healthz` `/` `other` のどれか、`rpc` は決まった名前のどれか (それ以外は `other`)、
`tool` はこのサーバーの道具の名前だけ。思いがけず落ちたときは、エラーの種類と落ちた場所 (3 行まで) を足す
(エラーの文面は書かない — 入力が混じるため)。始まりと終わりの知らせは標準エラーに出す。

### コンテナ

[Dockerfile](Dockerfile) は、リポジトリの直下で作る。

```sh
docker build -f packages/fence-mcp/Dockerfile -t fence-mcp \
  --build-arg GIT_HASH="$(git rev-parse --short=9 HEAD)" \
  --build-arg GIT_DATE="$(git show -s --format=%cI HEAD)" .
docker run -d --name fence-mcp --restart unless-stopped --memory=1536m \
  -p 127.0.0.1:8787:8787 \
  -e FENCE_MCP_TRUST_PROXY=1 -e FENCE_MCP_ALLOWED_HOSTS=fence-mcp.example.com \
  fence-mcp
```

中では一般ユーザー (`node`) で走り、書き込むのは一時フォルダだけ (fontconfig の設定と覚え、計算の間のネットリストと結果)。
日本語の字のために Noto Sans CJK を入れてある。

**KiCad の公式の記号 (約 23,000 個) もイメージに入る。** 作るときに、版を固定した公式ライブラリ (約 12 MB) を gitlab.com から取り、
中身の指紋を確かめ、1 記号 1 ファイルに開いて索引を作る (取れない・引けないときは、ビルドが落ちる)。イメージは約 310 MB 大きくなる。
置き場は `/app/kicad` (`FENCE_MCP_KICAD`)。記号は CC-BY-SA 4.0 (KiCad の例外つき) で、出どころとライセンスを同じフォルダに置く。
この記号を引いて測ったメモリは (2026-12-28、fence-mcp 0.35.1、x86-64 の Linux)、起きた直後に約 100 MB、公式の記号を 1,000 個続けて描いて約 290 MB、
ユニットの多い FPGA の図を 16 本同時に頼んで約 520 MB だった。

メモリは、起きた直後に約 95 MB だった。以下は TeX を外す前の測定で (x86-64 の Linux)、回路図を 1 枚描くと約 430 MB、
違う回路図を 120 枚続けて描いて約 760 MB、例の全部を描いた直後に約 880 MB だった。今は TeX のエンジンを読み込まないので小さいはずだが、測り直していない。
`--memory` は 1.5 GB を目安にする。

## 配り方

相手に試してもらう道は 4 つ。

| 道 | 相手がすること | 中身 |
| --- | --- | --- |
| 公開版のアドレス | アドレス 1 つを登録する ([claude.ai での手順](#claudeai-のコネクタに登録する)) | 上の「公開版」 |
| プラグイン | プラグイン 1 つを入れる | 公開版のアドレスと、使い方のスキル |
| デスクトップ拡張 (.mcpb) | Claude Desktop の設定から、ファイル 1 つを入れる | 手元版と、その依存の全部 |
| npm (`tommie-fence-mcp`) | `npx -y tommie-fence-mcp` を 1 行登録する ([手順](#手元で使う-stdio)) | 手元版。依存は npm が入れる |

### プラグイン

[plugin/](plugin/) が、Claude のプラグイン。公開版へのつなぎ方 (`.mcp.json`) と、段取りを教える短いスキル
(`skills/tommie-fence/SKILL.md`) の組。リポジトリの直下の `.claude-plugin/marketplace.json` が、これを配る棚。

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

つなぐ先の既定は、公開版 (`https://fence-mcp.tommie.jp/mcp`)。アクセスキーが要る (「公開版」の節)。キーが無いときや、ほかのサーバーにつなぐときは、`server_url` を替える
([plugin/README.ja.md](plugin/README.ja.md))。

```sh
claude plugin validate packages/fence-mcp/plugin   # プラグインの検査
claude plugin validate .                           # 棚の検査
```

### デスクトップ拡張 (.mcpb)

Claude Desktop に、ファイル 1 つで手元版を入れるための束。中身は `manifest.json`
([mcpb/manifest.json](mcpb/manifest.json)) と `server/server.cjs` と、束に入らない依存
(`sharp` とその先の依存) の全部。図は相手の機械の中で描き、外へは何も送らない。

#### 入れ方

**Claude Desktop (Windows のアプリ) の設定から入れる** ([公式の説明](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop))。
画面の名前は、アプリの版と言語で少し違うことがある。

1. [Release の一覧](https://github.com/tommie-jp/tommie-fence/releases) で、いちばん新しい `fence-mcp-v<版>` を開き、
   **Assets** の `tommie-fence-<版>.mcpb` を押して落とす (「ダウンロード」などの分かりやすい場所に置く)。
   **Release の URL からは直に入れられない** ので、必ずいったんファイルに落とす。
   自分で作ったとき (下の「作り方」) は、できたファイルを同じように置く。WSL の中で作ったときは、
   エクスプローラーで `\\wsl$` を開いて Windows の側へコピーする
2. Claude Desktop で **≡** (左上のメニューのアイコン) → **ファイル** → **設定** → **デスクトップアプリ** →
   **拡張機能の管理** を開く
3. この画面に `tommie-fence-<版>.mcpb` をドラッグする。または **詳細設定 (Advanced settings)** を押し、
   **Extension Developer** の欄の **Install Extension…** からファイルを選ぶ
4. 説明の言葉 (`ja` か `en`) と、読んでよいフォルダ (既定は書類のフォルダ) を決める

![拡張機能の画面: 入れた後の tommie-fence と、.mcpb をドラッグして入れる案内](docs/images/claude-desktop-extensions.png)

#### 入った版を確かめる

同じ画面の下の **ローカル MCP サーバー** で `tommie-fence` を選び、**ログを表示** を押す。起きるたびに、
動いている版と、入っている描き方のスキルの版が 2 行出る (0.2.0 から。出なければ古い版が動いている)。

```text
fence-mcp 0.2.0 (Node v24.14.0, win32 x64, lang ja)
fence-mcp drawing skills: readable-schematic 0.8.1, breadboard-wiring 0.11.0, …
```

会話の中で「fence_guide の kind: circuit、doc: drawing の冒頭を見せて」と頼んでも、スキルの名前と版が分かる。

#### 間違えやすい画面

**「プラグイン」の画面には入らない。** 下の画面は Skills とプラグインを入れる所で、`.mcpb` を置くと
「.zip、.plugin、.skill、.md ファイルのみ使用できます。」と断られる。

![間違えやすい画面: 「プラグイン」のアップロード画面に .mcpb を置いて断られた所](docs/images/claude-plugin-upload.png)

設定に「デスクトップアプリ」も「拡張機能」も無いときは、ブラウザ版の claude.ai を開いていないか、アプリが古くないかを見る。
Team と Enterprise では、管理者が拡張機能を止めていることがある。

#### 作り方

```sh
npm ci
npm run build --workspace=fence-mcp -- --production
npm run mcpb --workspace=fence-mcp                                      # .build/mcpb/tommie-fence に中身を揃える
npx @anthropic-ai/mcpb pack .build/mcpb/tommie-fence "tommie-fence-<版>.mcpb"   # zip にする (版を入れた 1 行は、上の npm run mcpb が最後に出す)
```

`sharp` は OS と CPU ごとに別の実装を持つ。[scripts/mcpb.mjs](scripts/mcpb.mjs) は、入れる OS を `--targets` で選ぶ
(既定は `darwin-arm64,darwin-x64,win32-x64`)。この機械に入っていない OS の分は、**`package-lock.json` に
書かれた版を取り、書かれたハッシュと同じであることを確かめてから**入れる。版 (`version`) と動く OS
(`compatibility.platforms`) は、揃えるときに `package.json` と `--targets` から入れる。

できる物は約 40 MB (開くと約 100 MB)。

Windows (x64) では、CI ([mcpb.yml](../../.github/workflows/mcpb.yml)) が同じ `.mcpb` を開き、
中身だけで起きること・回路図と基板図が PNG になること・読める範囲の外を断ることを見ている
([scripts/mcpb-smoke.mjs](scripts/mcpb-smoke.mjs))。字はその OS のフォントで描くので、各 OS の PNG (成果物の `png-*`) を目で見る。できた `.mcpb` は、その実行の成果物 (`tommie-fence-mcpb`) から取れる。
版を決めて配る物は、`fence-mcp-v<版>` のタグを打つと [Release](https://github.com/tommie-jp/tommie-fence/releases) に付く (release.yml が同じ手順で詰める)。
Windows の Claude Desktop に入れて、回路図・ブレッドボード図・ユニバーサル基板図・スミスチャートが描けることを
確かめた (2026-12-17)。**macOS は当分サポートの対象外。** 束には macOS 用の `sharp` も入れてあるが、動くことは確かめていない。

### npm

ここは出す側の手順。

`packages/fence-mcp` をそのまま出さず、[scripts/npm.mjs](scripts/npm.mjs) が `tommie-fence-mcp` という名前で出す物だけを揃える
(手元版の束・文書・同梱物の表示。公開版の入口は入れない)。元の `package.json` は `private: true` のまま。

```sh
npm run build --workspace=fence-mcp -- --production
npm run npm:stage --workspace=fence-mcp             # .build/npm/tommie-fence-mcp に中身を揃える
npm pack --dry-run ./.build/npm/tommie-fence-mcp    # 出る物の一覧を見る
```

`fence-mcp-v<版>` のタグを打つと、[release.yml](../../.github/workflows/release.yml) が Release を作ったあとに同じ版を出す。
動くのは、リポジトリの変数 `NPM_PUBLISH` を `true` にしてあるときだけ。鍵は置かず、npm の Trusted Publishing で認証する。
始めに 1 度だけ、次を用意する。

1. 上の手順で揃え、`npm publish ./.build/npm/tommie-fence-mcp` を手で回して名前を取る
2. npmjs.com のパッケージの設定の Trusted Publisher に、`tommie-jp/tommie-fence` と `release.yml` を登録し、
   `npm publish` を許す (選ばないと `npm stage publish` しか通らない)
3. GitHub のリポジトリの変数 (Settings → Secrets and variables → Actions → Variables) に `NPM_PUBLISH` = `true` を足す

### 同梱物のライセンス

fence-mcp そのものは MIT ([LICENSE](LICENSE))。ただしデスクトップ拡張 (`.mcpb`) は、動かすのに要る依存を
**中に入れて配る**。その中に、MIT より条件の付くライセンスの物がある。

| 同梱物 | ライセンス | 何に使うか |
| --- | --- | --- |
| libvips ([`@img/sharp-libvips-*`](https://github.com/lovell/sharp-libvips)、Windows は `@img/sharp-win32-x64` の中) | LGPL-3.0-or-later | PNG に焼く。sharp が使う |
| [`sharp`](https://sharp.pixelplumbing.com/) | Apache-2.0 | PNG に焼く |

- 回路図を回す `server/sim-worker.mjs` には、eecircuit-engine (MIT) と、その中の ngspice 47 (修正 BSD。`numparam` と KLU は LGPL-2) が
  入っている。フェンスから使えない工場の部品モデルは抜いてある。著作権の表示は `server/THIRD_PARTY.md`
- ほかの依存は MIT・Apache-2.0・ISC・BSD などの、条件の緩いライセンス。束 (`server/server.cjs`) に
  取り込んだ依存 (`yaml`・`zod`・MCP の SDK など) も同じ。
- どの同梱物も、**手を加えずに**、自分のライセンスの文書を付けたまま `node_modules/` に入っている。
  ライセンスの全文は、`.mcpb` を開いた中の `node_modules/<名前>/` にある `LICENSE` (`LICENCE`) で読める。
- 入っている版は [package-lock.json](../../package-lock.json) に書いてある。ソースは、その版を npm から
  取れば手に入る (`npm pack <名前>@<版>`)。GPL と LGPL の物は、同じ版のソースを各リポジトリでも配っている。
- LGPL の libvips は、束に混ぜず、sharp が読み込む別のファイル (共有ライブラリ。Windows は `libvips-42.dll`)
  として入っている。
- **GPL-3.0 の部品を一緒に配っている**ので、`.mcpb` をさらに配り直す人も、GPL-3.0 の条件
  (ライセンスの文書を付ける・ソースを手に入れられるようにする) に従う。

手元版を `npm ci` で入れて使う・公開版のコンテナを自分で作って動かすだけなら、依存は npm が各自の機械に
入れるので、ここに書いた配る側の条件は掛からない。

## 渡し方

`fence_check` と `fence_render` は、次のどれか 1 つで文書を受ける
(`fence_compare` は図を 2 枚以上読むので、`markdown` か `path`)。

- `markdown` — フェンスを含む Markdown 1 本。9 種類のフェンスを全部読む
- `kind` と `source` — フェンス 1 枚の中身 (YAML)
- `path` — 手元のファイル (`.md` か `.yaml`)。隣の `data:` のファイルと部品カード
  (`*.part.yaml`) も、CLI と同じ探し方で読む。**手元版だけ**
- `path` に KiCad の回路図 (`.kicad_sch`) を書くと、回路図のフェンス 1 枚に直して確かめ、描く。`fence_check` は直したフェンスも返す。
  ファイルは書かない。文書に残すときと、フェンスから `.kicad_sch` を作るときは、CLI (`circuit-fence from-kicad` `to-kicad`) か
  VS Code の命令を使う。公開版は受けない (図面の字は数十万字になり、AI を通して渡すには大きすぎる)

`data:` で隣のファイルを読むフェンス (vna・scope・spectrum・graph) には、`files` で
名前と中身を渡す。

表に無い型番にピンの名前を付ける**部品カード** (`*.part.yaml`) は、`cards` で名前と中身を渡す
(circuit / breadboard / perfboard)。`path` で渡したときは、CLI と同じ探し方で隣のカードを読むので書かない。
`fence_parts` に `cards` を渡すと、そのカードの部品も一緒に引ける。

手元版は、**KiCad の公式の記号** (約 23,000 個) も `fence_parts` で探せる。先に `part-card kicad-fetch` か `kicad-index` で
[索引を作る](https://github.com/tommie-jp/tommie-fence/blob/main/packages/part-card/README.ja.md#kicad-の記号を探す)。
索引があれば、手元に写していない記号も描く (取った記号を結果に書く)。
公開版は、ライブラリを置いてあれば (`FENCE_MCP_KICAD`。[コンテナ](#コンテナ) のイメージには入っている) 同じように探して描く。
索引が無い手元版と、ライブラリを置いていない公開版では、部品が見つからなければ、KiCad の記号は探していないと言う。
**描けるのはその MCP サーバーの中だけ。** 文書に残すなら `.tommie-fence/kicad/` に写す (VS Code のプレビューと CLI は、写した記号だけを描く)。

`kind` に書けるのは `circuit` `breadboard` `perfboard` `copper` `vna` `scope` `spectrum`
`graph` `logic` と、フェンスに書く短い綴りの `bread` `perf`。

## 上限

1 回の呼び出しで抱える量を切ってある ([src/core/limits.ts](src/core/limits.ts))。

- Markdown 1 本は 40 万字、フェンス 1 枚は 10 万字、読む図は 100 枚まで
- `files` は 8 個 (1 つ 1 MB)、`cards` は 50 枚、`same` は 50 個まで
- `fence_examples` が探した例を並べるのは 30 本まで (写せる行を添えるのは先頭の 8 本)
- `fence_parts` が全部の欄を返すのは 8 個まで。それより多く当たったら名前だけを 60 個まで並べる
- 1 回に返す図は 4 枚まで。図の多い文書は `figure` で 1 枚ずつ描く
- PNG は長い辺が 2576 px、1 枚が 4784 トークン (28 px 四方が 1 トークン) に収まる倍率で焼く
  (Claude が縮めずに読める大きさ)。SVG を文字で返すのは 12 万字まで
  (`standalone` を付けると 60 万字まで。下地を敷いて文字色を決め、単体で見られる SVG にする)。
  会話の中の画面は、まず PNG を出し、そのあと単体の SVG に差し替える (拡大してもぼけない)
- 長い手引きは目次を返す。節は `section` で選ぶ。見出しに無い言葉なら、本文に出てくる行を 6 節まで見せる
- 確かめた結果は、1 枚の図の 1 種類の指摘 (読めなかった所・お知らせ・検査・読み値) を 60 件まで、
  1 枚ぶんの文面を 3 万字まで、全体の文面を 12 万字までで切る。切ったときは、切ったことと元の数を言う
  (同じ誤りを何万行も繰り返した入力は、入力の何倍もの結果になる)。まとめの行の数は、切る前の本当の数
- `fence_simulate` は 1 回 10 秒まで。1 本 50 万点・計算 400 万歩・部品 300 個、振るのは部品 4 つ・64 組まで ([fence-sim の limits.ts](../fence-sim/src/core/limits.ts))
- 崩れの検査 (`layout`) は 200 件まで。届いたら残りの図は見ずに、見ていない枚数を言う
  (崩れの件数は線の本数の 2 乗で増える)

## 外の AI から試す

本物のクライアントの AI (Claude Duet、VS Code の Claude Code など) に道具を呼ばせて確かめる手順と、
AI に貼って使うプロンプトは [docs/testing.ja.md](docs/testing.ja.md)。道具が見えるか、結果と図が AI に届くか、
図に書ける字と長さの範囲 (通る字・断る字・見えない字・24 字と 60 字の境目) を、番号つきの表で報告させる。

AI を通さずに見るなら MCP Inspector。`npm run inspector` が、Inspector の CLI で道具の一覧と主な呼び出し (16 個) を
順に通す (`-- --url <アドレス>` で公開版)。1 つずつ呼ぶコマンドと画面の起こし方も同じ文書にある。CI には入れていない。

## AI の出来を測る (ベンチマーク)

AI の CLI (Claude Code・GitHub Copilot・Codex など) に同じお題を流し、できた図を機械で採点している。
題・採点の決まり・結果は [benchmark/](benchmark/README.ja.md)、描かれた図は [結果の一覧](benchmark/reports/README.md)。
目的は AI の順位付けではなく、AI がつまずく所 (手引き・例・エラー文) を見つけて直すこと。
ほかの種類も合わせた今の点は [ベンチマークのまとめ](../../docs/benchmarks.ja.md) にある。

## 速さを測る

計測の入口は、リポジトリの直下の `npm run bench` 1 つ。引数なしで種類の一覧が出て、
`npm run bench -- all` で AI の利用枠を使わない計測を続けて回す (描く速さ・メモリ・束の大きさ・KiCad の記号の全数)。

```sh
npm run bench -- speed                          # 手元版 (束ね直して、起こして測る)
npm run bench -- speed --public                 # 公開版 (約 2 分)
npm run bench -- speed --url http://127.0.0.1:8787/mcp # 自分で動かしている公開版
npm run bench -- speed --size large --runs 1    # 大規模だけを 1 回
```

同梱の例から選んだ 9 種類 × 3 規模の 27 枚を `fence_render` に 1 枚ずつ渡し、返事を全部受け取るまでの時間を出す。
AI は通さない。`--json` で JSON になる。1 枚でも描けなければ、終了コードが 1 になる。

- **公開版の数には通信の時間が入る。** 何もしない往復の時間を、表の下に別に出す
- 公開版は回数の上限があるので、1 分に 90 回までに抑えて呼ぶ

2026-12-25 の手元版の実測 (fence-mcp 0.23.1、ms、3 回の中央値)。開発に使っている PC の WSL2 で、ほかの作業も動いている中で測った。
機械と混み具合で倍ほど変わるので、比べるときは同じ機械で測り直す。公開版は、回路図から TeX を外したあとは測っていない。

| 種類 | 簡単 | 中規模 | 大規模 |
| --- | ---: | ---: | ---: |
| circuit | 21 | 101 | 193 |
| breadboard | 104 | 282 | 548 |
| perfboard | 36 | 71 | 1029 |
| ほかの 6 種類 | 35〜49 | 39〜77 | 46〜138 |

## 負荷を測る

```sh
FENCE_MCP_RATE_PER_MINUTE=100000 FENCE_MCP_PORT=8788 node packages/fence-mcp/dist/http.cjs   # 試験だけに使うサーバー
npm run bench -- load --url http://127.0.0.1:8788/mcp                         # 1 → 2 → 4 → 8 → 16 → 32 人を 3 分ずつ
npm run bench -- load --url http://127.0.0.1:8788/mcp --users 1,4 --duration 30 --think 0
```

公開版を同時に何人まで使えるかを測る。1 人は 1 つの MCP の会話を持ち、AI が図を 1 枚描くときの呼び出し
(`fence_guide` (ときどき `doc: drawing` も)・`fence_examples`・`fence_check` を 2〜4 回・`fence_render` を 1〜2 回) を、
同梱の 27 枚から乱数で選んだ図で、呼び出しの間に 2〜10 秒「考えて」(`--think`) 繰り返す。
回路図は毎回ちがう題にして、サーバーが覚えている図を返さないようにする。AI は通さない。

人数を段ごとに増やす。段ごとに呼んだ数・p95 の待ち時間・失敗の種類 (`429`・`503`・`busy`・`timeout`・`5xx`・`tool`・`render`・`other`。
種類ごとに最初の文面も) を出し、p95 が `--p95` (3000 ms) を越えるか、失敗の割合が `--error-rate` (1 %) を越えた段で止める。
`--keep-going` で全部の段を回す。`--json` で JSON になる。

- **試験だけに使うサーバーに掛ける。人が使っているサーバーには掛けない。** 公開版のアドレスは `--production` が無ければ断る
- **そのサーバーの回数の上限を外す** (`FENCE_MCP_RATE_PER_MINUTE`)。全員が 1 つの住所から呼ぶので、外さないと住所ごとの上限を測ることになる
- キーが要るサーバーなら、環境変数 `FENCE_MCP_KEY` に入れる (`Authorization: Bearer` で送る)
- 本物のサーバーと同じ機械 (コンテナなら同じ上限) で測る。回している間は `docker stats` でメモリを見る。上限に近づいたコンテナは落とされる手前
- 失敗した呼び出しのあとは 1 秒置いてから続ける (断っている相手を叩き続けない)

## PNG の字

PNG は sharp で焼く。回路図の字は、起動のときに fontconfig の設定を一時フォルダへ書き、
`sans-serif` を Noto Sans CJK JP に向けて出す (その機械に無ければ、あるフォントで出る)。
`FONTCONFIG_FILE` を自分で決めてあれば、それをそのまま使う。

**Windows では、起動した後に決めた `FONTCONFIG_FILE` が効かない。** 字が別のフォントになるので、
起こす側が環境変数で渡す。デスクトップ拡張と npm の版 (0.34.0 から) は、自分で渡している ([mcpb/fonts.conf](mcpb/fonts.conf))。
リポジトリから起こすときは、`dist/server.cjs` の代わりに `dist/start.cjs` を登録すると、同じ設定を渡して起こす。
別のフォントにしたいときは、MCP のクライアントの設定の `env` に、自分の設定ファイルを `FONTCONFIG_FILE` で書く。SVG で受け取る分には関係ない。

## 作り

```text
src/core/    SDK を知らない純関数 (確かめる・図にする・手引きと例を引く)
src/host/    ファイル・PNG に触る所
src/tools.ts 道具の表 (名前・引数・説明)
src/server.ts 表を MCP の SDK に登録する
src/stdio.ts 手元版の入口
src/start.ts npm の入口 (Windows では、フォントの設定を渡して手元版を起こす)
src/http.ts  公開版の入口 (設定を読んで待ち受けを始めるだけ)
src/httpServer.ts 公開版の受け口 (道・上限・回数・記録)
src/toolWorker.ts 公開版で道具を動かすスレッド (立てる・止めるのは src/host/toolThread.ts)
src/words/   AI が読む言葉 (道具と引数の説明)。日本語と英語の 2 枚
src/view/    会話の中に図を出す画面 (束ねて HTML 1 枚にする。main.ts だけが DOM に触る)
plugin/      プラグイン (公開版へのつなぎ方と、使い方のスキル)
mcpb/        デスクトップ拡張の定義 (manifest.json)
scripts/mcpb.mjs デスクトップ拡張の中身を揃える
scripts/npm.mjs npm に出す中身を揃える
scripts/bench.mjs 図を描く速さを測る (測る図の表は bench-lib.mjs)
```

入口は、`createServer` にホストを渡して自分の伝え方につなぐ。
`local` を渡さなければ、道具の引数に `path` は現れない (公開版は渡さない)。

```sh
npm run check --workspace=fence-mcp   # 型チェックと試験 (束ねたサーバーを起こして話す試験を含む)
```

## 同梱している他者のデータ

`kicad` の部品は、[KiCad の公式の記号ライブラリ](https://gitlab.com/kicad/libraries/kicad-symbols)の記号を描く。
選んだ記号の逐語の写しを束に入れてあり、そのライセンスは CC-BY-SA 4.0 (KiCad の例外つき。
[出どころと帰属](https://github.com/tommie-jp/tommie-fence/blob/main/packages/kicad-symbols/NOTICE.md))。
この例外により、描いた図にはこのライセンスは及ばない。
