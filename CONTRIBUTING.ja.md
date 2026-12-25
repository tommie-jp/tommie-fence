# 開発への参加

[English](CONTRIBUTING.md) | [日本語](CONTRIBUTING.ja.md)

不具合の報告も、部品や文法の提案も歓迎します。日本語でも英語でもかまいません。

## 不具合を報告する

[Issue](https://github.com/tommie-jp/tommie-fence/issues/new/choose) に、**フェンスの全文**と版を書いてください。
版は図の右下に出ています。図の画像だけでは再現できません。

脆弱性は Issue に書かず、[セキュリティ](SECURITY.ja.md)の手順で送ってください。

## 変更を提案する

- **誤字や小さな修正:** そのまま Pull Request を送ってください
- **文法・部品・新しい機能:** 先に Issue で相談してください。文法は一度配ると変えにくいので、書き方を決めてから作ります
  ([互換の約束](docs/compatibility.ja.md))
- **部品を 1 つ足したいだけ:** [部品カード](packages/part-card/README.ja.md)なら、コードを書かずに手元で足せます

部品を足すときは、ピンの並びの出どころ (メーカーのデータシートなど) を Pull Request に書いてください。

## 手元で動かす

Node.js 20 以上が要ります。OS は Linux か Windows 11 です。

```bash
git clone https://github.com/tommie-jp/tommie-fence.git
cd tommie-fence
npm ci
npm run check --workspace=circuit-fence      # 触ったパッケージの型チェックとテスト
npm run examples --workspace=circuit-fence   # 図が変わる直しなら、例の図を作り直す
npm run check                                # 送る前に、全パッケージ
```

Linux で PNG を焼くには、日本語のフォントが要ります (Ubuntu なら `fonts-noto-cjk`)。
`.vsix` の作り方は [README の「ビルドとテスト」](README.ja.md#ビルドとテスト)、パッケージの関係は
[しくみ](docs/architecture.ja.md)にあります。

## Pull Request を送る前に

- [ ] 直しや新しい動きを確かめるテストがある
- [ ] `npm run check` が通る
- [ ] 図が変わるなら、作り直した例の SVG も入れた
- [ ] 利用者に見える変化を、そのパッケージの `CHANGELOG.md` の `[Unreleased]` に書いた
- [ ] 文法を変えたなら、そのフェンスの `docs/01-syntax.md` と `docs/02-cheatsheet.md` も直した

コミットの題は [Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/) の形 (`fix(circuit): …`) にします。
履歴は 1 本の直線に保つので、main が先へ進んだときは、マージせずに rebase してください。
版は上げないでください。Release のときにまとめて上げます。

## ライセンス

送ってもらった変更は、このリポジトリと同じ [MIT](LICENSE) で公開します。
`packages/kicad-symbols` の記号は KiCad の公式ライブラリの写しなので、中身を書き換える変更は受け取れません。
