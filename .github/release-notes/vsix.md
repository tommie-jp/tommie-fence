<!-- markdownlint-disable-file MD041 -->

## インストール

要る物は VS Code 1.90 以上だけ。

1. このページの下の Assets から `tommie-fence-{{VER}}.vsix` を落とす
2. VS Code で拡張機能の画面 (`Ctrl+Shift+X`) を開く
3. その画面の右上の **…** → **VSIX からのインストール…** (Install from VSIX...) で、落としたファイルを選ぶ
4. フェンスを書いた `.md` を開いて `Ctrl+Shift+V` を押す。プレビューでフェンスが図になれば完了

試す `.md` が無ければ、[README の「書き方の例」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/README.ja.md#書き方の例)を写す。
入れずに試すなら [プレイグラウンド](https://tommie-jp.github.io/tommie-fence/)。

### 困ったとき・ほかの入れ方

- **コマンドで入れる** (落としたフォルダで): `code --install-extension tommie-fence-{{VER}}.vsix`。
  VSCodium は `codium`、Cursor は `cursor` に替える
- **上書きで入る。** 前の版を消す必要はない。入れたら VS Code を再読み込み
  (コマンドパレットの「開発者: ウィンドウの再読み込み」) する
- **WSL / Remote SSH / Dev Container** では、リモート側のウィンドウで同じコマンドを
  実行する (Markdown の拡張はワークスペースの側で動くため)
- **フェンスごとの古い拡張** (`tommie.circuit-fence` / `tommie.breadboard-fence` /
  `tommie.perfboard-fence`) を入れていたら、先に消す (図が 2 枚ずつ出る):
  `code --uninstall-extension tommie.circuit-fence` など
- 落としたファイルの確かめ: `sha256sum -c SHA256SUMS` (Windows は
  `certutil -hashfile tommie-fence-{{VER}}.vsix SHA256` の値を `SHA256SUMS` と見比べる)
