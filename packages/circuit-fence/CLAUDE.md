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

1. **コアは同期の純関数に保つ**: 「YAML → 検証 → 中間モデル → circuitikz TeX 生成」
   までは DOM・Node API・子プロセス・WASM を使わない (`src/core/`)。
   TeX → SVG の描画だけをガワ側 (`src/host/`) に置く。VS Code のプレビュー・CLI・
   サーバー側描画のどこから呼んでも同じ結果になることが、この設計の存在理由。
2. **実行時の依存を増やさない**: 依存は YAML パーサと描画エンジンだけ。
   スキーマ検証ライブラリは圧縮後 320KB 増えた経緯があるので手書きで通す。
3. **図に出る文字は必ずエスケープする**: プレビューは拡張が返した HTML を
   サニタイズしない。TeX に渡す文字列も同様に検証する
   (**ユーザー入力から任意の TeX を生成させない**)。値は `src/core/tex/escape.ts`
   の関門を必ず通し、許可した文字種だけを通す。
   **フェンスの TeX には、書き手の字を 1 字も渡さない** (約束 7)。渡るのは字の幅の数だけで、字は描き上がった SVG に
   差し込む (`escapeHtml` を通す。添字の `<tspan>` を組むのは `tex/figureText.ts` だけ)。
   書き出す `.tex` では、TeX の記法として読まれる字 (`\` `$` `{` `}` `^` `~` `#` `&`) を `escapeTex` が 1 字ずつ
   無害な綴りに直す。字を図に出す道を足すときは、`tex/marks.test.ts` の「TeX の記法の字」の試験にその道を足す。
4. **入力に上限を置く**: 他人の書いたノートを描く前提。部品数・配線数・
   ラベル長などの上限は `src/core/limits.ts` に集約する。
5. **エラーを握りつぶさない**: 読めなかった行は行番号つきで図の下の帯に出す。
   **検証は全部 YAML 層で終わらせ、TeX には検証済みの形しか渡さない**。
   それでも TeX が落ちたときのために、生成 TeX に `% line N` を埋めて
   TeX のエラー行を元の YAML 行番号へ引き戻す。
6. **生成する TeX は実機検証済みのパターンだけに限定する**: 記号は 1 つずつ
   実機に通してから `src/core/parts.ts` の表に載せる。フェンス側の TeX (WASM) は
   **フォントが無いと例外ではなくプロセスごと落ちる**ため、確かめるときは
   1 記号 = 1 プロセスで回す。**落ちなくても字形が壊れる記号がある**ので、
   通ったら図も見る。**通っても回路図の慣習と形が違う記号がある**ので、
   横に引いた図で見る。いま置き換えてあるのは 11 種類
   (`eC` / `op amp` / `ohmmeter` / `thRn`・`thRp` はフォントが無いため、
   `V` / `sV` / `sqV` / `vsourcetri` は中身が 90 度寝るため、
   `ammeter` / `voltmeter` は指針の矢が入るため、`transformer` は空芯のため。
   `vR` は矢の向きだけをフェンス側で返す。理由は parts.ts の表の頭)。
7. **フェンス向けと `.tex` 向けの違いは、字の組み方と、フェンス側の制約が強いる分だけにする**:
   いまは 3 つ (字の組み方・siunitx・`op amp` の記号)。それ以外を変えると、
   プレビューで位置を確かめてから書き出す使い方が壊れる。
   **circuitikz の版差を吸収する指定はこの 3 つに入らない** (`vR` の矢の向き。
   フェンスは 1.0 で固定、手元の LaTeX はもっと新しい)。TeX の綴りは違うが
   **出る図は同じ形**になるので、確かめた図と書き出した図は食い違わない。
   **フェンスは図の字を TeX に組ませない** (52 の docs/182 の段 1)。TeX には目印の色の 1 文字だけを描かせて、
   描き上がった SVG に字を差し込む (`src/core/render/noteText.ts`)。注釈・題・ピンの名前・部品の値と ID・
   `l=` `i=` `v=`・電源レールの電圧・升目の番号・計器の丸の中の字まで、こちらが書く字は全部この道。
   字体は読み手の環境のゴシックで、書き出す `.tex` (TeX のフォント) とは違うが、**出る字と置き場は同じ**。
   - **目印と差し込む字は同じ所で書く** (`src/core/tex/marks.ts`)。目印の TeX のすぐ後ろに字を包んだ札を付け、
     組み終わった TeX から札を順に抜く。差し込みは目印の出てくる順で当たるので、並びを別の関数で数え直さない
   - 部品まわりの字は、目印を**字の幅ぶんの箱** (`\makebox`) に入れて位置と寄せを TeX に決めさせ、差し込む字は
     箱の真ん中に揃える。幅は字送りの表 (`tex/advance.generated.ts`。`scripts/advance.py` が Noto Sans CJK JP から作る)
   - 添字と字の上の点は SVG の `<tspan>` で組む (`src/core/tex/figureText.ts`)
   - **TeX が今も組む字は、circuitikz の記号の中の字だけ** (DIP のピン番号・電圧の ±・論理記号の `&` `≥1`・
     バリスタの `U`)。記号を自前で描く段 (docs/182 の段 2) まで残る
   - **字を置く道や記号を足したら `node scripts/mark-order.mjs examples docs/01-syntax.md` を回す。**
     目印が書いた順のまま SVG に出るか、差し込んだあとに目印が残らないかを実機で見る
     (同じノードに並んだ目印はエンジンが 1 つの器にまとめる。試験は TeX を回さないので、これでしか見つからない)

8. **自前の描き手 (`src/core/draw/`) は、TeX の図と同じ図を描く** (52 の docs/185。TeX を外す道筋の段 2)。
   正は TeX (circuitikz) の図で、寸法・字の置き場・外枠・描く順は TeX の図を測って写す。
   - **描けない物が 1 つでもある図は描かない** (`isDrawable`)。一部だけ自前にすると、同じ図の中で記号の形が混ざる
   - **書き手には選ばせない。** CLI は既定で自前で描き、環境変数 `CIRCUIT_FENCE_DRAW=tex` のときだけどの図も TeX で描く。
     VS Code のプレビュー (`markdownItPlugin.ts`) も既定で自前で描き、置き場にも TeX にも積まない (`draw: false` で TeX)。
     web 版の拡張でも、描ける図は出る。MCP の `fence_render` と playground も同じく、描ける図は TeX を回さない
   - **記号や字の置き方を足したら `node scripts/draw-diff.mjs examples docs/01-syntax.md` を回す。**
     同じフェンスを TeX と自前で描き、字の置き場・外枠・絵の重なりを数で突き合わせる。合った図も 1 度は PNG で見る (`--out <dir> --all`)
   - 字の置き場の決まりは circuitikz 1.0 の `pgfcirclabel.tex` の写し (`draw/labelPlace.ts`)。数を変えるときは TeX の図を測り直す
   - **記号の形は TeX の図から機械で取り出す** (`scripts/symbols.mjs` → `draw/symbols.generated.ts`。生成物なので手で直さない)。
     横向きに 1 つずつ描かせ、パスを記号の真ん中を原点にして控える。`standard:` ごとに取り出し、american と形の違う種類だけを別に持つ。
     **取り出すのは線の太さ 0.8 pt の形**なので、ほかの太さの図では使わない (抵抗とコンデンサの american だけは式にしてあり、太さを選ばない)。
     種類を足すときは `TYPES` に足して回し直し、8 方向に置いた図を `draw-diff.mjs` に掛ける。
     **引数を付けて回すと、表がその種類だけで書き直される** (試しに使うだけにして、最後は引数なしで回す)。
     可変の矢のある記号は置いた向きで `mirror` `invert` が付くので、`種類|向き` の鍵に向きごとの形を控える (`TUNABLE`)。
     3 本目のピン (ポテンショメータの `wiper`) は赤い点で座標を読む (`ANCHORS`)。
     記号の上下の外枠 (`extent`) も、名札と値を抜いた図から読む — 体の高さからの式では、はみ出す線 (サーミスタの斜めの線・LED の光の矢) の分が合わない。
     描き手は縦か横に置いた記号でだけ使い、斜めの記号は形の点から数える
     american の電圧 (`v=` の ± と値) の線からの距離も同じ台で種類ごとに測る (`VOLTAGES`)。線に沿った置き場が式と合わない種類 (電源) は控えず TeX に任せる。
     TeX が自分で描く `−` はフォントの中の番号 (cmsy10 の `¡`) なので、字に直す表 (`GLYPHS`) を `svgShapes.mjs` に置き、`draw-diff.mjs` も使う
   - **多端子の記号は形とアンカーと外枠を TeX の図から取り出す** (`scripts/multipoles.mjs` → `draw/multipoles.generated.ts`。生成物)。
     部品を 1 つ置いた図から名札を消し、アンカーごとに赤い点を打って座標を読む。外枠も取り出す (弧は制御点まで数えられ、式からは出ない)。
     **反転で形の変わる記号** (トランスの巻線は反転すると描き直され、鏡写しにならない) は `種類|mirror` の鍵に反転した形を控え、
     描き手はそれを回すだけにする。
     **外枠は赤い点を打たない図から読む** (形の外にあるアンカー — リレーの `value` — の点が外枠を広げる)。
     箱の部品 (ボード・USB・端子台・リレー) はアンカーを `parts.ts` から引き (`anchorsOf`)、記号の中の字は消して描き手が刷る。
     ボードと SIP は図の `pitch` の刻み (`headerStepOf`) で形が変わるので、既定の刻みのほかに教科書の多い刻み (pitch 1.2 の 0.48) の形を
     `種類@刻み` の鍵で控える (`STEPS`)。ほかの刻みの図は TeX に任せる。
     **DIP (`dip8` など) は取り出さずに circuitikz の式から組む** (`draw/dip.ts`) — 型番の名前で箱の幅が 0.1 刻みに変わるため。
     型番の分からない DIP は circuitikz が番号を刷るので、描き手も同じ所に刷る (`putDipNumbers`)
   - 印の付く 2 端子 (NTC・PTC サーミスタ) は印の無い種類と同じ記号で、名札だけが 2 行 (`l2_`。`placeStackedLabel`)。斜めに置いた物は TeX に任せる
     字 (型番と名札) の置き場の決め方は `tex/multiPlace.ts` と `tex/valueAnchor.ts` の `besideStemPlace` を TeX の道と共有する —
     **決め方を変えるときは両方の道が同じ関数を通る**ので、片方だけ直さない
   - 自前で宣言した箱 (機器 `device`・働きで並べた IC `ic`) は取り出さずに、TeX の道と同じ寸法の関数
     (`tex/shapes.ts` の `headerGeometry`・`tex/icShape.ts` の `icGeometry`) から組む (`draw/header.ts`)。数は TeX に書く数と同じに丸めてある
   - 外枠は TikZ と同じ数え方: 線は通る点から太さの半分だけ外まで、字と記号のノードは箱 (`draw/canvas.ts`)
   - **速さは `node scripts/draw-bench.mjs examples docs/01-syntax.md` で段ごとに測る** (組む・自前で描く・TeX・仕上げ・PNG、初回は別)。
     速さを人に言うときは「描く所の比」と「1 枚を仕上げるまでの比」を分けて言う。PNG に焼く所 (数十 ms) が残るので、
     PNG までの比は描く所の比よりずっと小さい (52 の docs/182)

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
   `examples/out` と `docs/out` の差分も一緒に
   コミットする (`.tex` はスナップショットテストの期待値であり、
   `.md` が貼る図でもある)。**PNG は手元のフォント環境で焼ける** —
   TeX フォント (cmr10 など) の無いマシンで作り直すと `Ω` が化けた図が
   コミットされるので、作り直しは図を目で見てからにする。
