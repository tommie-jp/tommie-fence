# tommie-fence

[English](README.md) | [日本語](README.ja.md)

**Markdown に文字で書くと、電子工作の図になる。**
回路図・ブレッドボードやユニバーサル基板の実体配線図・測定器の画面など、9 種類の図を描ける。
自分で書いても、AI に書かせてもよい。

[![Markdown に書くと、電子工作の図になる](docs/images/social-card.ja.png)](https://tommie-jp.github.io/tommie-fence/)

**[ブラウザで試す (プレイグラウンド)](https://tommie-jp.github.io/tommie-fence/)** — インストールも登録も要らない。

> **現在はベータ版。** ひととおり使える。1.0 までは書き方が変わることがある ([互換の約束](docs/compatibility.ja.md))。

## 書き方の例

Markdown の中の、` ``` ` で囲んだ部分を**フェンス**と呼ぶ。先頭に `circuit` などの種類を書くと、中身が図になる。
電池と抵抗で LED を光らせる回路図なら、これだけで描ける。

````markdown
```circuit
title: 図01 LED と抵抗
parts:
  B1: battery 1,1 1,3 3
  R1: resistor 1,1 3,1 330
  D1: led 3,1 3,3 red
  G1: ground 1,3
wires:
  - 1,3 -- 3,3
```
````

<img src="packages/circuit-fence/examples/out/00-led.png" alt="図01 LED と抵抗" width="260">

- **位置は番地で書く。** `3,1` は左から 3 列目、上から 1 行目
- **つながりが分かる。** 回路図と基板の図からは、ネットリスト (どのピンがどこにつながるか) も出る
- **間違いは、行番号とその行の中身で返る。** 読めた所は、そのまま図になる

## 使い方を選ぶ

| したいこと | 使う物 | 要る物 |
| --- | --- | --- |
| すぐ試す | [プレイグラウンド](https://tommie-jp.github.io/tommie-fence/) | ブラウザだけ |
| AI に描かせる | [MCP サーバー](#mcp-サーバーを入れる) | Claude Code や Claude Desktop など、MCP を使える AI |
| 自分の Markdown に描く | [VS Code 拡張](#vs-code-拡張を入れる) | VS Code 1.90 以上 |
| 入れる前に拡張を試す | [Codespaces](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1) | GitHub のアカウント |

## AI に描かせる

MCP サーバー (AI のアプリに道具を足すしくみ) をつなぐと、AI は書く前に手引きを読み、書いた後に自分で確かめてから図を返す。
回路図は、回路シミュレーターの ngspice で計算して、利得や波形の数も出せる。
入れ方は[下の「MCP サーバーを入れる」](#mcp-サーバーを入れる)にある。

### ベンチマーク: AI はどこまで描けるか

同じお題を AI に渡し、返ってきた図をプログラムで採点している。
次の図は、Codex が「555 で LED を点滅させる」お題に返したブレッドボード図 (80 点満点の 80 点)。

[<img src="packages/fence-mcp/benchmark/reports/2026-12-24_1403/15-codex.png" alt="Codex が描いた、555 で LED を点滅させるブレッドボード図" width="420">](packages/fence-mcp/benchmark/reports/2026-12-24_1403/sheet-2026-12-24_1403.md)

基板の図を描く 5 題の平均 (2026-12-24、80 点満点、各題 2 回):

| AI | 平均 | いちばん低い回 |
| --- | --- | --- |
| Codex CLI | 79.1 | 75 |
| GitHub Copilot CLI | 78.8 | 75 |
| Claude Code (Sonnet) | 78.6 | 75 |

回数が少ないので、この差で順位は決められない。目的も順位付けではなく、AI がつまずく所を見つけて直すこと。

- **[ベンチマークのまとめ](docs/benchmarks.ja.md)** (検査の見逃し・KiCad の記号・描く速さも。今の点と動かし方)
- [お題・採点の決まり・全部の結果](packages/fence-mcp/benchmark/README.ja.md) (回路図や、シミュレーションを使うお題もある)
- [AI が描いた図の一覧](packages/fence-mcp/benchmark/reports/README.md)

## 描ける図

| 図 | フェンス | 描くもの | 読む |
| --- | --- | --- | --- |
| 回路図 | ` ```circuit ` | 部品を番地で置くと、ネットリストも出る | [例](packages/circuit-fence/examples/README.md)・[早見表](packages/circuit-fence/docs/02-cheatsheet.md)・[文法](packages/circuit-fence/docs/01-syntax.md) |
| ブレッドボード | ` ```bread ` | 実体配線図。ボードの中の導通もたどる | [例](packages/breadboard-fence/examples/README.md)・[早見表](packages/breadboard-fence/docs/02-cheatsheet.md)・[文法](packages/breadboard-fence/docs/01-syntax.md) |
| ユニバーサル基板 | ` ```perf ` | 実体配線図。穴は独立していて、配線した所だけがつながる | [例](packages/perfboard-fence/examples/README.md)・[早見表](packages/perfboard-fence/docs/02-cheatsheet.md)・[文法](packages/perfboard-fence/docs/01-syntax.md) |
| 銅張り基板 | ` ```copper ` (試験中) | mm で書く寸法図。線路の Z0 も出る | [例](packages/copper-fence/examples/README.md)・[早見表](packages/copper-fence/docs/02-cheatsheet.md)・[文法](packages/copper-fence/docs/01-syntax.md) |
| VNA (NanoVNA) の画面 | ` ```vna ` (試験中) | Log Mag・Smith チャート・SWR・TDR | [例](packages/vna-fence/examples/README.md)・[早見表](packages/vna-fence/docs/02-cheatsheet.md)・[文法](packages/vna-fence/docs/01-syntax.md) |
| オシロスコープの画面 | ` ```scope ` (試験中) | 時間波形・トリガ・カーソル・Measurements | [例](packages/scope-fence/examples/README.md)・[早見表](packages/scope-fence/docs/02-cheatsheet.md)・[文法](packages/scope-fence/docs/01-syntax.md) |
| スペクトラムの画面 | ` ```spectrum ` (試験中) | FFT 型 (Analog Discovery) と掃引型 (tinySA) | [例](packages/spectrum-fence/examples/README.md)・[早見表](packages/spectrum-fence/docs/02-cheatsheet.md)・[文法](packages/spectrum-fence/docs/01-syntax.md) |
| x-y グラフ | ` ```graph ` (試験中) | 教科書の共振曲線・ボード線図・特性曲線 | [例](packages/graph-fence/examples/README.md)・[早見表](packages/graph-fence/docs/02-cheatsheet.md)・[文法](packages/graph-fence/docs/01-syntax.md) |
| ロジックアナライザの画面 | ` ```logic ` (試験中) | レーン・バス・カーソル・トリガ・UART の読み下し | [例](packages/logic-fence/examples/README.md)・[早見表](packages/logic-fence/docs/02-cheatsheet.md)・[文法](packages/logic-fence/docs/01-syntax.md) |

「試験中」のフェンスは、1.0 の後も書き方が変わることがある ([互換の約束](docs/compatibility.ja.md))。
回路図の `kicad` 部品と `spice:` の欄、KiCad の回路図の読み書き、部品カード、MCP の `fence_simulate` も試験中。

初めてなら **[例の一覧](examples/README.ja.md)** から。どのフェンスにも、それを描いた図が並べてある。

- 使える部品を見る: [部品ギャラリー](examples/parts-gallery.ja.md) (回路図・ブレッドボード・ユニバーサル基板)
- フェンスの中身の書き方: [YAML の書き方](examples/yaml.ja.md)
- 表に無い部品を足す: [部品カード](packages/part-card/README.ja.md) (`*.part.yaml` を置くだけで、コードは書かない)

測定器の画面とグラフは、理想のモデルや式から計算して描く。
VNA・オシロスコープ・スペクトラム・グラフでは、測ったデータ (Touchstone や CSV) を重ねられる。

## 使い方の詳細

### プレイグラウンド

`.md` を開いて、中のフェンスを直して、`.md` に書き戻せる。9 種類とも描ける。
部品を置く図は、マップの上で部品をドラッグすると、フェンスの番地が書き換わる。

### MCP サーバーを入れる

使っているアプリで選ぶ。どちらも、図は自分の PC の中で描く。

| 使うアプリ | 入れ方 | 先に要る物 |
| --- | --- | --- |
| Claude Desktop (Windows 11) | [ファイルを 1 つ入れる](#claude-desktop-に入れる) | 無し |
| Claude Code (Windows 11・Linux・WSL) | [コマンドを 1 行打つ](#npm-から入れる) | Claude Code と Node.js 20 以上 |

Windows で迷ったら、コマンドを使わない Claude Desktop のほうが簡単。
ブラウザやスマートフォンの claude.ai では、この 2 つは使えない (自分の PC のサーバーを起こせないため)。

#### Claude Desktop に入れる

1. [fence-mcp の Release](https://github.com/tommie-jp/tommie-fence/releases?q=fence-mcp) のいちばん上を開き、Assets の `tommie-fence-<版>.mcpb` を落とす
2. Claude Desktop の左上の **≡** → **ファイル** → **設定** → **デスクトップアプリ** → **拡張機能の管理** を開く
3. 落とした `.mcpb` を、その画面にドラッグする
4. 説明の言葉 (`ja` か `en`) と、読んでよいフォルダを決めて保存する
5. 新しい会話で「**555 で LED を点滅させるブレッドボード図を描いて**」と頼む。図が出れば完了

#### npm から入れる

Claude Code に、npm の [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) を登録する。

**1. 要る物を確かめる。** ターミナル (Windows はスタートメニューの「PowerShell」、WSL で使うなら WSL の中) で、次の 2 行を打つ。

```bash
node --version
claude --version
```

`node` が `v20` 以上で、`claude` も版の番号が出れば、次へ進む。出なければ、先に入れてターミナルを開き直す。

- `node`: [Node.js のダウンロード](https://nodejs.org/ja/download)
- `claude`: [Claude Code の入れ方](https://code.claude.com/docs/ja/setup)。Windows では `claude.exe` が入る

**2. 登録する。** 自分の OS のほうを 1 行だけ打つ。

Windows 11:

```bat
claude mcp add -s user tommie-fence -- cmd /c npx -y tommie-fence-mcp
```

Linux・WSL:

```bash
claude mcp add -s user tommie-fence -- npx -y tommie-fence-mcp
```

`-s user` は「どのフォルダで Claude Code を開いても使う」の意味。`npm install` は要らない。

**3. つながったかを確かめる。** `tommie-fence` の行に `Connected` と出ればよい。初回はダウンロードがあるので、だめなら少し待ってもう一度打つ。

```bash
claude mcp list
```

**4. 描かせる。** Claude Code を開き直して「**555 で LED を点滅させるブレッドボード図を描いて**」と頼む。

#### うまくいかないとき

| 出たこと | すること |
| --- | --- |
| `claude` が見つからない (`The term 'claude' is not recognized…`) | Claude Code が入っていないか、PATH が通っていない。入れたのに出るなら、下の「PATH を通す」 |
| `node` が見つからない | Node.js を入れて、ターミナルを開き直す |
| `tommie-fence` は登録済みと言われる (`already exists`) | そのまま使える。登録し直すなら、先に `claude mcp remove tommie-fence` |
| 図の画像が Claude に届かない | Claude Code が古いことがある。`claude update` で新しくする |
| Claude Desktop で `.mcpb` が断られる | 「プラグイン」の画面に置いている。**拡張機能の管理** の画面に置く |

**PATH を通す (Windows)。** `%USERPROFILE%\.local\bin` に `claude.exe` があるのを確かめてから、PowerShell で次を 1 回打つ。

```powershell
$bin = "$env:USERPROFILE\.local\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User").TrimEnd(";") + ";$bin", "User")
$env:Path += ";$bin"
```

#### ほかの入れ方

- **Claude Desktop に npm の物を登録する:** `claude_desktop_config.json` に次を足し、アプリを起動し直す (Windows 11 の形。この登録の仕方は、まだ試していない)

  ```json
  {
    "mcpServers": {
      "tommie-fence": {
        "command": "cmd",
        "args": ["/c", "npx", "-y", "tommie-fence-mcp"]
      }
    }
  }
  ```

- **ほかの MCP クライアント:** `npx -y tommie-fence-mcp` を起こすように登録すれば使える見込み
- **main の途中の物を使う:** [リポジトリから作る版](packages/fence-mcp/README.ja.md#リポジトリから束ねる)
- **ネット越しの公開版:** 使えるのは、管理者からアクセスキーをもらった人だけ ([入れ方の一覧](packages/fence-mcp/docs/introduction.ja.md#試し方))

### VS Code 拡張を入れる

要る物は VS Code 1.90 以上だけ。Marketplace にはまだ出していないので、ファイルを落として入れる。

1. [拡張の最新の Release](https://github.com/tommie-jp/tommie-fence/releases/latest) を開き、Assets の `tommie-fence-<版>.vsix` を落とす
2. VS Code で拡張機能の画面 (`Ctrl+Shift+X`) を開く
3. その画面の右上の **…** → **VSIX からのインストール…** で、落としたファイルを選ぶ
4. フェンスを書いた `.md` を開いて `Ctrl+Shift+V` を押す。プレビューでフェンスが図になれば完了

試す `.md` が無ければ、[上の「書き方の例」](#書き方の例)を写す。コマンドで入れるなら `code --install-extension tommie-fence-<版>.vsix`。
`.md` のタブを、図のエディタに切り替えることもできる。

### Codespaces

[![Codespaces で開く](https://github.com/codespaces/badge.svg)](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1)

ブラウザの中に VS Code が立ち上がり、拡張が入った状態で [examples/try-me.ja.md](examples/try-me.ja.md) を試せる。
入るのは公開した版で、main の途中の物ではない。無料枠は月 120 コア時間。

### 長い綴り

` ```bread ` と ` ```perf ` は、` ```breadboard ` と ` ```perfboard ` と書いても同じ図になる。

### 動く環境

対象の OS は Windows 11 と Linux。macOS は当分サポートの対象外。
どこまで確かめたかと、日本語の字の対応は [テスト済みの環境](docs/tested-environments.ja.md) にある。

## リリース

[Releases](https://github.com/tommie-jp/tommie-fence/releases) から、パッケージごとに出している。
版のタグは `circuit-fence-v0.3.1` のように、パッケージ名で始まる。

- 拡張は `.vsix`、9 つのライブラリは `npm pack` の tarball。どちらも `SHA256SUMS` つき
- MCP サーバーは、デスクトップ拡張の `.mcpb` (`SHA256SUMS` つき) と npm ([入れ方](#npm-から入れる))
- npm レジストリに出しているのは、MCP サーバー (`tommie-fence-mcp`) だけ。
  ライブラリを別のアプリから使うときは、tarball を落として `file:` で指す
- 元の [circuit-fence](https://github.com/tommie-jp/circuit-fence) と
  [breadboard-fence](https://github.com/tommie-jp/breadboard-fence) のリポジトリは、2026-09-01 に archive した。
  履歴は全コミットがこちらにある。向こうに残るリリースは `v0.3.0` まで

## 開発

しくみ (パッケージの構成・1 枚の図ができるまで・拡張への組み込み) は
[docs/architecture.ja.md](docs/architecture.ja.md) に図つきでまとめてある。

### パッケージの構成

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

### ビルドとテスト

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
