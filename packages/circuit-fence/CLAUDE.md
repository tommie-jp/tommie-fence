# プロジェクト指示 (circuit-fence)

Markdown の ` ```circuit ` フェンス (YAML) を回路図としてレンダリングする
**ライブラリ + CLI**。全体像は [README.ja.md](README.ja.md) (英語は
[README.md](README.md))、文法は [docs/01-syntax.md](docs/01-syntax.md)。
VS Code に出る拡張は `packages/tommie-fence` の 1 つで、このコアはそこに
束ねられる (52 の docs/19)。

**tommie-fence モノレポの 1 パッケージ**。`npm` のコマンドはリポジトリ直下で
`--workspace=circuit-fence` を付けて実行する。`.vsix` を作るのは直下の
`./doBuild.sh` (拡張は tommie-fence の 1 つ)、版を上げるのは `./doVersion.sh circuit-fence`。
**`vsce` を直に呼ばない** — workspaces が依存を直下へ巻き上げるため失敗する。

## このプロジェクトの存在理由

回路図をテキストで描く手段自体は枯れている (CircuiTikZ / Schemdraw / Lcapy)。
**争点は描画品質ではなく、次の 2 点だけ**。ここを外すと作る意味がない。

1. **位置指定が番地で直接書けること** — Lcapy は制約グラフ + ダミーノードで
   間接的に配置を操る。図を直すとネットの節点名が動く。
2. **間違いが行番号で返ること** — Lcapy は配置が破綻すると Python の traceback で
   落ち、どの部品が原因かを出さない (公式ドキュメントも認めている)。
   LLM に書かせて自己修正ループを回す用途では、ここが一番効く。

分岐の黒丸の自動化と circuitikz 品質の図は **Lcapy が既に達成済み**なので、
売りにしない (必須装備として実装はする)。

## 設計上の約束

1. **コアは同期の純関数に保つ**: 「YAML → 検証 → 中間モデル → 図の組み立て (SVG)」
   までは DOM・Node API・子プロセス・WASM を使わない (`src/core/`)。
   ファイルや外部ライブラリに触る所 (ファイルの読み書き・PNG に焼く) は呼ぶ側 (CLI・拡張・MCP) に置く。VS Code のプレビュー・CLI・
   サーバー側描画のどこから呼んでも同じ結果になることが、この設計の存在理由。
   図は自前の描き手 (`src/core/draw/`) が同期で SVG にする (TeX は使わない。52 の docs/182・docs/185)。
2. **実行時の依存を増やさない**: 依存は YAML パーサだけ。
   スキーマ検証ライブラリは圧縮後 320KB 増えた経緯があるので手書きで通す。
3. **図に出る文字は必ずエスケープする**: プレビューは拡張が返した HTML を
   サニタイズしない。値は `src/core/tex/escape.ts` の関門を必ず通し、許可した文字種だけを通す。
   書き手の字は描き上がった SVG に差し込む (`escapeHtml` を通す。添字の `<tspan>` を組むのは `tex/figureText.ts` だけ)。
   字を図に出す道を足すときは、`tex/marks.test.ts` の試験にその道を足す。
   (内部にはまだ TeX の文字列を組む段 `src/core/tex/generate.ts` と字の表が残る。外すのは「3b」で、それまで関門は変えない)
4. **入力に上限を置く**: 他人の書いたノートを描く前提。部品数・配線数・
   ラベル長などの上限は `src/core/limits.ts` に集約する。
5. **エラーを握りつぶさない**: 読めなかった行は行番号つきで図の下の帯に出す。
   **検証は全部 YAML 層で終わらせ、描き手には検証済みの形しか渡さない**。
6. **記号は 1 つずつ描いて図で確かめてから `src/core/parts.ts` と `draw/` の表に載せる**:
   落ちなくても字形が壊れる記号や、回路図の慣習と形が違う記号があるので、
   載せたら図を PNG にして、横に引いた図で目で見る。
   (`draw/symbols.generated.ts` と `draw/multipoles.generated.ts` は、かつて TeX の図から取り出して作った表。
   TeX を外したので作り直せず、**今は手で保つ表**。名前に `generated` が残っているだけ)
7. **図の字は描き上がった SVG に差し込む**: 部品の値と ID・`l=` `i=` `v=`・電源レールの電圧・升目の番号・
   計器の丸の中の字・注釈・題・ピンの名前は、描き手が SVG の字として置く (`src/core/render/noteText.ts`)。
   字体は読み手の環境のゴシック (Noto Sans CJK JP があればそれ。TeX のフォントは使わない)。
   - 字の置き場は circuitikz 1.0 の決まりの写し (`draw/labelPlace.ts`)。字の幅は字送りの表
     (`tex/advance.generated.ts`。`scripts/advance.py` が Noto Sans CJK JP から作る) で数える
   - 添字と字の上の点は SVG の `<tspan>` で組む (`src/core/tex/figureText.ts`)
   - **字を置く道や記号を足したら**、試験 (`tex/marks.test.ts` など) を足し、`examples` の図を PNG にして目で見る

8. **自前の描き手 (`src/core/draw/`) が図を描く唯一の道** (52 の docs/185。TeX は外した)。
   寸法・字の置き場・外枠・描く順は、かつて circuitikz の図を測って写した (経緯は docs/185)。
   - **描けない物が 1 つでもある図は描かない** (`isDrawable`)。一部だけ描くと、同じ図の中で記号の形が混ざる
   - **CLI・VS Code のプレビュー (デスクトップも web も)・MCP の `fence_render`・playground・fence-check の部品カードは、どれも同じ描き手を同期で呼ぶ**
   - **記号の形の表 (`draw/symbols.generated.ts` `draw/multipoles.generated.ts`) は手で保つ。**
     かつては TeX の図から機械で取り出していた (線の太さ 0.8 pt の形を取り、太さで形の変わる種類は 1.6 pt の形との按分、
     反転で形の変わる記号は向きごとの形、DIP は circuitikz の式から組む)。
     取り出すスクリプトは消えたので、形を直すときは表の数を直接直し、図を PNG で見て確かめる
   - 線の太さが既定でない図では、太さで形の変わる 8 種類 (american の電池・ヒューズ・可変抵抗、XOR・XNOR など) は 0.8 pt の形で描く (近似)。
     european の素の線 (`short`) の `v=` は jis のまっすぐな矢で描く (近似)
   - 外枠は TikZ と同じ数え方: 線は通る点から太さの半分だけ外まで、字と記号のノードは箱 (`draw/canvas.ts`)
   - 自前で宣言した箱 (機器 `device`・働きで並べた IC `ic`) は寸法の関数 (`tex/shapes.ts` の `headerGeometry`・`tex/icShape.ts` の `icGeometry`) から組む (`draw/header.ts`)

9. **webview の中で動くものは `src/webview/` に置く**: 掴む・置く・消すの
   決め事は `mapState.ts` に**純関数**で書き (DOM も vscode も知らないので
   node のテストに掛かる)、DOM を触る側は `map.ts` に薄く保つ。esbuild が
   `dist/map.js` へ束ね、パネルは `asWebviewUri` で読み込む。
   **DOM の型を知るのはここだけ** (`tsconfig.webview.json`。根の設定に DOM を
   足すと、core が DOM を触っても型で気づけなくなる)。HTML の殻に文字列で
   スクリプトを書かない — テストが「その字が入っているか」しか見られず、
   道具・パレット・インスペクタで膨らむ一方になる。

## 運用ルール

1. **マージは fast-forward のみ**: マージコミットを作らない。作業ブランチを切って
   コミットし、`git merge --ff-only` で main に取り込み、ブランチを消す。
2. **コミットは conventional commits 形式** (`feat:` / `fix:` / `docs:` / `chore:` など)。
3. **TDD**: テストを先に書いて落とし、実装で通す。
   `npm run check --workspace=circuit-fence` (型チェック + テスト) を通してから
   コミットする。カバレッジは 80% 以上を維持する。
4. **Markdown は lint を通す**:
   `npx markdownlint-cli 'README.md' 'README.ja.md' 'CHANGELOG.md' 'docs/*.md' 'examples/**/*.md'`。
   設定は `.markdownlint.json` (MD013 行長・MD033 インライン HTML は無効)。
5. **README は 2 本を同時に直す**: `README.md` が英語、`README.ja.md` が日本語。
   **日本語が正で、英語が追随する** (書くのが日本語のため)。節の構成は
   2 本で 1 対 1 に保ち、片方だけ節が増えた状態でコミットしない。
   日本語のままのドキュメントへ英語から張るリンクには "(Japanese)" を添える。
6. **サンプルは再生成してコミット**: 描画を変えたら
   `npm run examples --workspace=circuit-fence` と
   `npm run docs --workspace=circuit-fence` を実行し、
   `examples/out` と `docs/out` の差分 (`.svg` と `.png`) も一緒に
   コミットする。**PNG は手元のフォント環境で焼ける** —
   日本語のフォント (Noto Sans CJK JP) の無いマシンで作り直すと字が化けた図が
   コミットされるので、作り直しは図を目で見てからにする。
