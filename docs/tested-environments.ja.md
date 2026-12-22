# テスト済みの環境

tommie-fence がどの OS とどの使い方で動くと確かめてあるかの一覧。2026-12-22 時点。

**対象にする OS は Windows 11・macOS・Linux の 3 つ。** Node.js は 20 以上 (どのパッケージも `engines` に書いてある)。
ただし、確かめた深さは OS と使い方ごとに違う。試験を全部回しているのは Linux だけで、
Windows と macOS は CI の一部と手での確認にとどまる。下の表の印は次のとおり。

| 印 | 意味 |
| --- | --- |
| CI | GitHub Actions で push のたびに回している |
| 手 | 人が実際に使って確かめた (日付は確かめた日) |
| 未 | 確かめていない。動かないと分かっているわけではない |

## まとめ

| 使い方 | Linux | Windows 11 | macOS |
| --- | --- | --- | --- |
| CLI (`circuit-fence` などの 9 つと `fence-check`) | CI | 未 | 未 |
| VS Code 拡張 (デスクトップ) | CI・手 | 手 (WSL につないで) | 未 |
| VS Code 拡張 (web 版) | CI (Chromium) | — | — |
| playground (ブラウザ) | CI (単体試験) | 未 | 未 |
| MCP サーバー (手元版・stdio) | CI・手 | CI・手 (デスクトップ拡張) | CI (デスクトップ拡張) |
| MCP サーバー (公開版・HTTP) | 手 (サーバーは Linux の Docker) | — | — |

playground は iPhone (Safari・Chrome、ホーム画面に置いた形も) で手で確かめてある。

## CLI

| OS | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 全パッケージの型検査・単体試験・ビルド、例と文法の図の作り直し (SVG がコミット済みの物と 1 バイトも違わないこと)、`npm pack` の中身 | CI | [ci.yml](../.github/workflows/ci.yml) |
| Linux (Windows 11 の WSL2、Ubuntu) | 教科書の図を CLI で描き、`check` で確かめる | 手 | 普段の作業の環境 |
| Windows 11 | — | 未 | 依存はどれも Node と sharp だけで、OS に依存する所は少ない |
| macOS | — | 未 | 同上 |

## VS Code 拡張

拡張の名前は `tommie-fence`。下限の版は VS Code 1.90 (`engines.vscode`)。

| OS | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 本物の VS Code (stable と下限の 1.90) の中で、有効化・プレビューが立つか・Problems に載るか | CI | 画面の無い機械なので `xvfb-run` の中で |
| web 版 (Chromium) | `@vscode/test-web` で、同じ試験を web の拡張として | CI | `.md` の隣の CSV を読む `data:` はデスクトップだけ |
| Windows 11 + WSL2 (Remote - WSL) | プレビュー・マップの編集を普段使っている | 手 | 拡張は WSL の側で動き、画面は Windows の VS Code |
| Windows 11 (WSL を使わない) | — | 未 | |
| macOS | — | 未 | |

## playground

GitHub Pages に置いた 1 枚の頁。サーバーは要らない。

| 環境 | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- |
| Linux (ubuntu-latest) | 型検査・単体試験 (頁の一部は jsdom)・ビルド。通れば Pages に出す | CI | [pages.yml](../.github/workflows/pages.yml) |
| iPhone (Safari・Chrome) | 図を描く・マップで部品を動かす・ファイルの保存、ホーム画面に置いた形 (PWA) | 手 (2026-09) | |
| Windows 11 / macOS のブラウザ | — | 未 | 普段は WSL から開いた Windows のブラウザで使っている |

## MCP サーバー (fence-mcp)

渡し方は 3 つある。詳しくは [packages/fence-mcp](../packages/fence-mcp/README.ja.md)。

### サポートする環境

| 渡し方 | つなぐ相手 (クライアント) | 動かす OS | 要る物 |
| --- | --- | --- | --- |
| デスクトップ拡張 (`.mcpb`) | Claude Desktop | Windows 11 (x64)・macOS (Apple シリコン・Intel) | 無し (Node と依存を束に入れてある) |
| 手元版 (stdio) | Claude Code・Claude Desktop・ほかの stdio の MCP クライアント | Windows 11・macOS・Linux | Node.js 20 以上と、リポジトリでの `npm ci` |
| 公開版 (Streamable HTTP) | claude.ai のコネクタ (同じアカウントの Claude Desktop・モバイルアプリにも出る)・Claude Code・ほかの HTTP の MCP クライアント | (使う側は問わない) | アクセスキー |

公開版は自分で建てることもできる (Docker。サーバーは Linux で動かしている)。

### 確かめたこと

| 渡し方 | 環境 | 確かめたこと | 印 | メモ |
| --- | --- | --- | --- | --- |
| 手元版 | Linux (ubuntu-latest) | 束ねたサーバーを起こして MCP で話し、各フェンスの CLI と結果を 1 字ずつ突き合わせる。PNG も焼く | CI | [ci.yml](../.github/workflows/ci.yml) の `check (fence-mcp)` |
| 手元版 | Linux (WSL2) + Claude Code | 6 つの道具を普段使っている | 手 | |
| デスクトップ拡張 | Windows (windows-latest)・macOS (macos-15 = arm64、macos-15-intel = x64) | 同じ `.mcpb` を開いた中身だけで起動・道具の一覧・回路図と基板図の PNG・読める範囲の外を断る | CI | [mcpb.yml](../.github/workflows/mcpb.yml)。各 OS の PNG を成果物に上げる |
| デスクトップ拡張 | Windows 11 + Claude Desktop | 回路図・ブレッドボード図・ユニバーサル基板図・スミスチャートを描く、会話の中に図の画面が出る | 手 (2026-12-17) | 日本語の値と BMP の外の漢字 (`𠮷`) も出た (2026-12-18) |
| デスクトップ拡張 | macOS + Claude Desktop | — | 未 | CI では起動と PNG まで |
| 公開版 | claude.ai のコネクタ | 道具を呼び、図が返る | 手 | |
| 公開版 | MCP Inspector | 道具 6 つの一覧・回路図の PNG | 手 | |
| 公開版 | ChatGPT・Cursor ほか、Claude 以外のクライアント | — | 未 | MCP の決まりどおりに作ってあるが、確かめていない |

## 字の対応: 日本語

図の字は SVG の字として入り、**字体は描く側の環境のゴシック体** (`sans-serif`) で出る。
TeX のフォントは使わない。

| 環境 | 日本語の字体 | 印 | メモ |
| --- | --- | --- | --- |
| Windows 11 | 游ゴシック・メイリオなど OS のフォント | CI・手 | 入れる物は無い |
| macOS | ヒラギノ角ゴシック | CI | 入れる物は無い |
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
