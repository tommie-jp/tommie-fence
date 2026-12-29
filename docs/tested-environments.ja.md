# テスト済みの環境

tommie-fence がどの OS とどの使い方で動くと確かめてあるかの一覧。2026-12-25 時点。

**対象にする OS は Windows 11 と Linux の 2 つ。macOS は当分サポートの対象外** (2026-12-23 に CI の試験も止めた)。
Node.js は 20 以上 (どのパッケージも `engines` に書いてある)。
ただし、確かめた深さは OS と使い方ごとに違う。全パッケージの単体試験とビルドは 2 つの OS の CI で回している。
型検査・lint・例の図の作り直しは Linux だけで回す (OS に依らないか、Linux でしか回せないため)。
本物の VS Code の試験は、API で見る物を Linux で、`.vsix` を画面から入れて操作する物を Windows で回す。
下の表の印は次のとおり。

| 印 | 意味 |
| --- | --- |
| CI | GitHub Actions で push のたびに回している |
| 手 | 実機で確かめた。人が使ったか、手元で試験を回した (日付は確かめた日) |
| 未 | 確かめていない。動かないと分かっているわけではない |

## まとめ

| 使い方 | Linux | Windows 11 | macOS |
| --- | --- | --- | --- |
| CLI (`circuit-fence` などの 9 つと `fence-check`) | CI | CI | 対象外 |
| VS Code 拡張 (デスクトップ) | CI・手 | CI・手 | 対象外 |
| VS Code 拡張 (web 版) | CI (Chromium) | — | — |
| playground (ブラウザ) | CI (単体試験) | CI (単体試験) | 対象外 |
| MCP サーバー (手元版・stdio) | CI・手 | CI・手 (デスクトップ拡張) | 対象外 |
| MCP サーバー (公開版・HTTP) | 手 (サーバーは Linux の Docker) | — | — |

「単体試験」は Node の上で回す試験で、本物の VS Code やブラウザの中では動かしていない。
playground は iPhone (Safari・Chrome、ホーム画面に置いた形も) で手で確かめてある。

## CLI

| OS | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 全パッケージの型検査・単体試験・ビルド、例と文法の図の作り直し (SVG がコミット済みの物と 1 バイトも違わないこと)、`npm pack` の中身 | CI | [ci.yml](../.github/workflows/ci.yml) |
| Linux (Windows 11 の WSL2、Ubuntu) | 教科書の図を CLI で描き、`check` で確かめる | 手 | 普段の作業の環境 |
| Windows (windows-latest) | 全パッケージの単体試験とビルド | CI | [ci.yml](../.github/workflows/ci.yml) の `test (windows-latest)`。改行は LF のまま取り出して回す。CI の機械は Windows Server で、Windows 11 そのものではない |

## VS Code 拡張

拡張の名前は `tommie-fence`。下限の版は VS Code 1.90 (`engines.vscode`)。

| OS | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 本物の VS Code (stable と下限の 1.90) の中で、有効化・プレビューが立つか・Problems に載るか | CI | 画面の無い機械なので `xvfb-run` の中で |
| web 版 (Chromium) | `@vscode/test-web` で、同じ試験を web の拡張として | CI | `.md` の隣の CSV を読む `data:` はデスクトップだけ |
| Windows 11 + WSL2 (Remote - WSL) | プレビュー・マップの編集を普段使っている | 手 | 拡張は WSL の側で動き、画面は Windows の VS Code |
| Windows (windows-latest) | 拡張の単体試験とビルド (`vscode` はスタブ) | CI | |
| Windows (windows-latest) | 本物の VS Code (stable) に `.vsix` を画面から入れ、プレビュー・ひな形・Problems・図のエディタをキーとマウスで操作する | CI | [ci.yml](../.github/workflows/ci.yml) の `vsix (windows-latest)`。CI の機械は Windows Server |
| Windows 11 (WSL を使わない) | 同じ試験 (`npm run test:ui:windows`) を、公開した `.vsix` で | 手 (2026-12-29) | 拡張 0.167.0、VS Code 1.151.1。空の設定・英語表示で。日本語表示と、ほかの拡張が入った状態は未確認 |

## playground

GitHub Pages に置いた 1 枚の頁。サーバーは要らない。

| 環境 | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 型検査・単体試験 (頁の一部は jsdom)・ビルド。通れば Pages に出す | CI | [pages.yml](../.github/workflows/pages.yml) |
| iPhone (Safari・Chrome) | 図を描く・マップで部品を動かす・ファイルの保存、ホーム画面に置いた形 (PWA) | 手 (2026-09) | |
| Windows (windows-latest) | 単体試験 (頁の一部は jsdom)・ビルド | CI | ブラウザの中では動かしていない |
| Windows 11 のブラウザ | — | 未 | 普段は WSL から開いた Windows のブラウザで使っている |

## MCP サーバー (fence-mcp)

渡し方は 3 つある (手元版は npm からも、リポジトリからも入れられる)。詳しくは [packages/fence-mcp](../packages/fence-mcp/README.ja.md)。

### サポートする環境

| 渡し方 | つなぐ相手 (クライアント) | 動かす OS | 要る物 |
| --- | --- | --- | --- |
| デスクトップ拡張 (`.mcpb`) | Claude Desktop | Windows 11 (x64) | 無し (Node と依存を束に入れてある) |
| 手元版 (stdio) | Claude Code・Claude Desktop・ほかの stdio の MCP クライアント | Windows 11・Linux | Node.js 20 以上 (npm の `tommie-fence-mcp` か、リポジトリで束ねた物) |
| 公開版 (Streamable HTTP) | claude.ai のコネクタ (同じアカウントの Claude Desktop・モバイルアプリにも出る)・Claude Code・ほかの HTTP の MCP クライアント | (使う側は問わない) | アクセスキー |

公開版は自分で建てることもできる (Docker。サーバーは Linux で動かしている)。

### 確かめたこと

| 渡し方 | 環境 | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- | --- |
| 手元版 | Linux (ubuntu-latest) | 束ねたサーバーを起こして MCP で話し、各フェンスの CLI と結果を 1 字ずつ突き合わせる。PNG も焼く | CI | [ci.yml](../.github/workflows/ci.yml) の `check (fence-mcp)` |
| 手元版 | Windows (windows-latest) | Linux と同じ試験 (サーバーを起こして話す・CLI との突き合わせ・PNG) | CI | `test (windows-latest)` |
| 手元版 | Linux (WSL2) + Claude Code | 道具を普段使っている。`fence_simulate` はベンチマークの題で回した (2026-12-24) | 手 | |
| 手元版 (npm) | Windows 11 (x64、Node 24) の `cmd /c npx` | 起動と、回路図・ブレッドボード図・ユニバーサル基板図・グラフの PNG | 手 (2026-12-26) | 0.33.1 は英数字が明朝体になる。直した束では、そろって出た (0.34.0 に入れた) |
| 手元版 (npm) | Windows 11 (x64、Node 24) + Claude Code 2.1.358 | `claude mcp add` で `cmd /c npx -y tommie-fence-mcp` を登録し、会話からブレッドボード図を検査して描く。PNG も Claude に届く | 手 (2026-12-26) | fence-mcp 0.34.0。Claude Code 2.1.109 では、描画は通るが PNG が Claude に届かなかった (2.1.358 に更新すると届いた) |
| 手元版 (npm) | Windows 11 + Claude Desktop | — | 未 | |
| デスクトップ拡張 | Windows (windows-latest) | 同じ `.mcpb` を開いた中身だけで起動・道具の一覧・回路図と基板図の PNG・読める範囲の外を断る | CI | [mcpb.yml](../.github/workflows/mcpb.yml)。Linux と Windows の PNG を成果物に上げる |
| デスクトップ拡張 | Windows 11 + Claude Desktop | 回路図・ブレッドボード図・ユニバーサル基板図・スミスチャートを描く、会話の中に図の画面が出る | 手 (2026-12-17) | 日本語の値と BMP の外の漢字 (`𠮷`) も出た (2026-12-18) |
| 公開版 | claude.ai のコネクタ | 道具を呼び、図が返る | 手 | |
| 公開版 | iPhone・iPad mini の Claude アプリ | 会話で頼むと図が出る | 手 (2026-12-27) | 実機。Android は未確認 |
| 公開版 | MCP Inspector | 道具の一覧・回路図の PNG | 手 | `fence_simulate` を足す前に確かめた |
| 公開版 | ChatGPT・Cursor ほか、Claude 以外のクライアント | — | 未 | MCP の決まりどおりに作ってあるが、確かめていない |

## 回路図のシミュレーション (fence-sim)

MCP の道具 `fence_simulate` の計算の中身。機械に入れた `ngspice` があればそれを、無ければ束に入れた WebAssembly 版を使う。

| 環境 | 使う ngspice | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- | --- |
| Linux (ubuntu-latest) | WebAssembly 版 (47) と、apt のネイティブ版 | 同じ試験を両方に当て、答えを比べる | CI | [ci.yml](../.github/workflows/ci.yml) の `check (fence-sim)` |
| Linux (Debian trixie の Docker、backports) | ネイティブ版 (47) | 公開版の MCP サーバーと同じ版で試験を回す | CI | `ngspice 47 (fence-sim)` |
| Windows (windows-latest) | WebAssembly 版 (47) | 単体試験とビルド | CI | `test (windows-latest)`。ネイティブ版では確かめていない |

## 字の対応: 日本語

図の字は SVG の字として入り、**字体は描く側の環境のゴシック体** (`sans-serif`) で出る。
TeX のフォントは使わない。

| 環境 | 日本語の字体 | 印 | メモ |
| --- | --- | --- | --- |
| Windows 11 | 游ゴシック・メイリオなど OS のフォント | CI・手 | 入れる物は無い |
| Linux | Noto Sans CJK JP | CI・手 | **日本語のフォントを入れる必要がある** (Ubuntu なら `fonts-noto-cjk`)。無いと日本語は豆腐 (□) になる。CI は入れてから回し、`sans-serif` が Noto Sans CJK JP に当たることを試験で見る |
| iPhone | OS のフォント | 手 | |

PNG を焼くとき (CLI・MCP サーバー) は fontconfig が字体を選び、`sans-serif` を Noto Sans CJK JP に寄せる。
無ければその OS の日本語のフォントに落ちる。Windows で MCP サーバーをリポジトリから直に起こすときだけは、
クライアントの設定で `FONTCONFIG_FILE` を渡す必要がある (デスクトップ拡張は自分で渡している。
[packages/fence-mcp の「PNG の字」](../packages/fence-mcp/README.ja.md#png-の字))。

書ける字の範囲は次のとおり。

| 書く所 | 範囲 | 印 |
| --- | --- | --- |
| 回路図 (circuit) の部品の値・`l=` `i=` `v=`・注釈 | Shift_JIS (cp932) の全字、JIS X 0213、ラテン 1 補助と `€`、BMP の外の漢字の一部 (`𠮷` `𩸽`)。詳しくは [circuit-fence の「使える字と言語」](../packages/circuit-fence/docs/01-syntax.md#使える字と言語) | CI・手 |
| 全フェンスの題・注釈 | 日本語を書ける。改行しない空白・ソフトハイフンなど見えない字はお知らせで言う | CI |
| 絵文字 | 書けない (白黒のフォントに落ち、色付きの字や国旗は出ない) | — |
| ハングル・中国語の字形 | 対応していない | — |

確かめた結果のメッセージ (エラーやお知らせ) は日本語だけ。MCP サーバーの手引きは英語も選べる。
