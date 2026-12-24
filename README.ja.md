# tommie-fence

[English](README.md) | [日本語](README.ja.md)

> **本プロジェクトは現在、αバージョンです。** およそ動きますが、細かい動きが
> まだ不安定です。[プレイグラウンド](https://tommie-jp.github.io/tommie-fence/)ですぐ
> お試しできます。

[![Markdown に書くと、電子工作の図になる](docs/images/social-card.ja.png)](https://tommie-jp.github.io/tommie-fence/)

電子工作の図を描く Markdown フェンス言語のファミリーを、1 つのモノレポで育てる:
回路図、ブレッドボード、ユニバーサル基板、銅張り基板、VNA (NanoVNA) の画面、オシロスコープの画面、スペクトラムの画面、教科書の x-y グラフ、ロジックアナライザの画面。

| パッケージ | フェンス | 描くもの |
| --- | --- | --- |
| circuit-fence | ` ```circuit ` | 回路図 — 部品を番地で置き、ネットリストを導出する |
| breadboard-fence | ` ```bread ` | ブレッドボード実体配線図 — ボード内部の導通からネットリストを導出する |
| perfboard-fence | ` ```perf ` | ユニバーサル基板の配線図 — 全穴が独立していて、導通は配線でしか生まれない |
| copper-fence | ` ```copper ` | 銅張り基板の寸法図 — 位置は mm、導通は銅の形そのもの。線路の Z0 を図に出す |
| vna-fence | ` ```vna ` | VNA (NanoVNA) の画面 — Log Mag・Smith チャート・SWR・TDR。理想の模型から計算し、測った Touchstone を重ねる |
| scope-fence | ` ```scope ` | オシロスコープの画面 — 時間波形・トリガ・カーソル・Measurements。波形発生器の波と通す操作 (RC・頭打ち) から計算し、測った CSV (WaveForms) を重ねる |
| spectrum-fence | ` ```spectrum ` | スペクトラムの画面 — FFT 型 (Analog Discovery の Spectrum) と掃引型 (tinySA) を `device:` で分ける。波形発生器の波から窓と FFT か受信機 (RBW・ATT・フロア) で計算する |
| graph-fence | ` ```graph ` | 教科書の x-y グラフ — 周波数応答 (共振曲線・ボード線図) と特性曲線を、式か表の点から描く。対数の軸、測った CSV は ○ で重ねる。計器の画面ではない |
| logic-fence | ` ```logic ` | ロジックアナライザの画面 — レーン・値の見えるバス・時間軸・カーソル・突き合わせ済みのトリガの印・UART の読み下し (WaveForms / Analog Discovery 3)。クロック・パターン・カウンタから計算する |

` ```bread ` / ` ```perf ` は短い綴りで、長い綴り (` ```breadboard ` / ` ```perfboard `) も
同じように図になる。長い綴りで書いた文書は、書き直さなくてよい。

言語は別、作法は同じ: YAML をホストにしたフェンス、番地で書く位置、
Markdown の行番号とその行の中身で返るエラー (vna・scope・spectrum・graph・logic は基板を描かないので、
位置は周波数か時間か軸の値。ネットリストとマップは無い)。

## 何も入れずに試す

**[playground を開く](https://tommie-jp.github.io/tommie-fence/)** —
アカウントも登録も要らない。**`.md` を開いて、中のフェンスを直して、
`.md` に書き戻す** — 拡張がしていることと同じ手順を、ブラウザだけでなぞる。
**9 つとも描ける** — 回路図も、ほかのフェンスと同じくその場で描く。**開くと、図を掴んで
動かすマップが出ている** — 部品をドラッグするとフェンスの番地が書き換わる、
拡張と同じものが動く。`.md` の字と描いた図は「Markdown」の窓で見る。例は各パッケージの `examples/` の `.md` がそのまま 74 本。
手元のファイルを開いて (釦・落とす・`?doc=`)、直して、書き戻せる。

[![Codespaces で開く](https://github.com/codespaces/badge.svg)](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1)

**9 つとも本物で動かすなら Codespaces。** ブラウザの中に VS Code が立ち上がり、
拡張が入った状態で [examples/try-me.md](examples/try-me.ja.md) が開く。
プレビュー (`Ctrl+Shift+V`) でフェンスが図になり、`.md` のタブそのものを
図のエディタにもできる。GitHub のアカウントが要る (無料枠は月 120 コア時間)。

フェンスの中身は YAML。書き方の要点は [YAML の書き方](examples/yaml.ja.md)。

拡張 (`tommie-fence` の 1 つ) は Releases の `.vsix` から入る。
**この場でソースからは組まない** —
デモで見せるのは公開した版で、main の途中ではない。

## 状況

**ここが circuit-fence と breadboard-fence の新しい家。** 元の 2 つの
リポジトリ ([circuit-fence](https://github.com/tommie-jp/circuit-fence) /
[breadboard-fence](https://github.com/tommie-jp/breadboard-fence)) は
2026-09-01 に archive した。履歴は全コミットがこちらにあり、
`git log packages/circuit-fence` で最初のコミットまで遡れる。

**リリースはここから出る。** 版タグはパッケージ名を接頭辞にする
(`breadboard-fence-v0.4.0` / `circuit-fence-v0.3.1`)。archive したリポジトリに
残るのは `v0.3.0` までで、それ以降は
[Releases](https://github.com/tommie-jp/tommie-fence/releases) にある。
**拡張には `.vsix`、9 つのライブラリには `npm pack` の tarball** が
`SHA256SUMS` つきで付く。npm レジストリには出していないので、
別のアプリから使うときはこの tarball を落として `file:` で指す。

パッケージは npm workspaces でリポジトリ直下からビルド・テスト・
パッケージできる。

```text
tommie-fence
├── packages/fence-kit          共有: 改行の正規化、フェンス抽出、markup のエスケープ
├── packages/part-card         部品カード (*.part.yaml) を読む
├── packages/part-index        KiCad の公式の記号の全文検索
├── packages/kicad-symbols     内蔵の KiCad の記号 (公式ライブラリの写し。CC-BY-SA 4.0)
├── packages/circuit-fence     ライブラリ + CLI
├── packages/breadboard-fence  ライブラリ + CLI
├── packages/perfboard-fence   ライブラリ + CLI
├── packages/copper-fence      ライブラリ + CLI
├── packages/vna-fence         ライブラリ + CLI
├── packages/scope-fence       ライブラリ + CLI
├── packages/spectrum-fence    ライブラリ + CLI
├── packages/graph-fence       ライブラリ + CLI
├── packages/logic-fence       ライブラリ + CLI
├── packages/tommie-fence      VS Code 拡張。9 つを 1 つに畳んだもの
├── packages/fence-mcp         MCP サーバー。9 つを AI から呼ぶ (手引き・例・確かめる・突き合わせる・部品を引く・図にする)
└── packages/playground        9 つをブラウザで試す 1 枚の頁 (拡張ではない)
```

`fence-kit` に入れるのは、**実際に重複してから引き上げたものだけ**。
使う側の esbuild がソースのまま束ねるので、実行時の依存を持たない。
外へ配るのは、図を掴んで動かすエディタを VS Code の外で動かす出口 2 つだけ
([packages/fence-kit](packages/fence-kit/README.ja.md))。

表に無い部品は、コードを書かずに**部品カード** (`*.part.yaml`) を置けば足せる
([packages/part-card](packages/part-card/README.ja.md))。

## ドキュメント

文法リファレンスと作例は、パッケージごとに持っている。
**[examples/](examples/README.ja.md) が入口** —
どのフェンスにも、そのフェンスを描いた図が並べてある。
描ける部品を全部見るなら **[部品ギャラリー](examples/parts-gallery.ja.md)** (ブレッドボード・ユニバーサル基板・回路図)。

[![RC ローパス](packages/circuit-fence/examples/out/01-rc-lowpass.png)](examples/README.ja.md)

[![ブレッドボードの LED と抵抗](packages/breadboard-fence/examples/out/01-led.png)](examples/README.ja.md)

| パッケージ | 文法 | 早見表 | 例 |
| --- | --- | --- | --- |
| circuit-fence | [docs/01-syntax.md](packages/circuit-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/circuit-fence/docs/02-cheatsheet.md) | [examples/](packages/circuit-fence/examples/) — 回路 15 本、エラー例 5 本 |
| breadboard-fence | [docs/01-syntax.md](packages/breadboard-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/breadboard-fence/docs/02-cheatsheet.md) | [examples/](packages/breadboard-fence/examples/) — 回路 13 本、エラー例 2 本 |
| perfboard-fence | [docs/01-syntax.md](packages/perfboard-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/perfboard-fence/docs/02-cheatsheet.md) | [examples/](packages/perfboard-fence/examples/) — 例 17 本、エラー例 1 本 |
| copper-fence | [docs/01-syntax.md](packages/copper-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/copper-fence/docs/02-cheatsheet.md) | [examples/](packages/copper-fence/examples/) — 治具 9 本、エラー例 1 本 |
| vna-fence | [docs/01-syntax.md](packages/vna-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/vna-fence/docs/02-cheatsheet.md) | [examples/](packages/vna-fence/examples/) — 測る物 5 本、エラー例 1 本 |
| scope-fence | [docs/01-syntax.md](packages/scope-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/scope-fence/docs/02-cheatsheet.md) | [examples/](packages/scope-fence/examples/) — 画面 5 本、エラー例 1 本 |
| spectrum-fence | [docs/01-syntax.md](packages/spectrum-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/spectrum-fence/docs/02-cheatsheet.md) | [examples/](packages/spectrum-fence/examples/) — 画面 6 本、エラー例 1 本 |
| graph-fence | [docs/01-syntax.md](packages/graph-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/graph-fence/docs/02-cheatsheet.md) | [examples/](packages/graph-fence/examples/) — グラフ 7 本、エラー例 1 本 |
| logic-fence | [docs/01-syntax.md](packages/logic-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/logic-fence/docs/02-cheatsheet.md) | [examples/](packages/logic-fence/examples/) — 画面 5 本、エラー例 1 本 |

例はどのフェンスの直後にも**そのフェンスを描いた図** (`examples/out/`) を貼って
あるので、Markdown プレビューで開くとそのまま読み物になる。作り直しは
`npm run examples --workspace=<パッケージ>`。

どの OS と使い方 (CLI・VS Code 拡張・playground・MCP サーバー) で確かめてあるか、日本語の字の対応は
[docs/tested-environments.ja.md](docs/tested-environments.ja.md) にまとめてある。

## 開発

しくみ (パッケージの構成・1 枚の図ができるまで・拡張への組み込み) は
[docs/architecture.ja.md](docs/architecture.ja.md) に PlantUML の図つきでまとめてある。

`npm install` はリポジトリ直下で 1 回。lock も 1 本だけ。

```bash
npm install
npm run check                                # 全パッケージの型チェック + テスト
npm run check --workspace=circuit-fence      # 1 つだけ
npm run examples --workspace=circuit-fence   # 図を作り直す
npm run build --workspace=playground         # 試す頁を組む (dist/ に出る)
./doBuild.sh                                 # .vsix を作って VS Code に入れ直す
./doVersion.sh circuit-fence minor           # 版を上げる
```

**`vsce` は直に呼ばない。** workspaces は依存を直下の `node_modules` へ
巻き上げるので、`vsce package` はパッケージの外へ依存を探しに行き、同じ
ファイルを 2 通りの経路で拾って詰めるのを拒む。`doBuild.sh` はパッケージ単体を
作業場へ写して単独で install してから詰める。`.vsix` を作る道はこれだけ。

段取りは `Makefile` が持っていて、`doBuild.sh` は引数を make の目標に訳すだけ。
**触っていないパッケージは作り直さない。** make を直に呼んでもよい:

```bash
make                  # .vsix を作る (変わっていれば)
make install          # 上に加えて VS Code に入れ直す
make tommie-fence     # 拡張だけ
make CHECK=0 install  # 型チェックとテストを飛ばす
make clean            # 作り直しの記録・作業場・.vsix を捨てる
make help             # 目標の一覧
```

## ライセンス

MIT

**`packages/kicad-symbols` だけは別**: [KiCad の公式の記号ライブラリ](https://gitlab.com/kicad/libraries/kicad-symbols)から
一部の記号を 1 文字も変えずに写したもので、CC-BY-SA 4.0 (KiCad の例外つき)。circuit フェンスの `kicad` が使い、
拡張・CLI・MCP・playground の束にも入る。出どころと帰属は [packages/kicad-symbols/NOTICE.md](packages/kicad-symbols/NOTICE.md)。
この記号で描いた図には、KiCad の例外によりこのライセンスは及ばない。

Raspberry Pi は Raspberry Pi Ltd の商標です。図の Debug Probe と Pico は機能の描写で、ロゴは描いていません。
