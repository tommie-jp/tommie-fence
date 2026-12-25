# kicad-symbols

KiCad の公式の記号ライブラリから、tommie-fence の同梱の部品に対応する記号と、計算できる汎用の記号
(R・電池・スイッチ、`Simulation_SPICE/` の電源など) を**1 文字も変えずに**写したもの。circuit フェンスの `kicad` (`U1: kicad 5,4 Timer/NE555P`) が描く。

**このパッケージだけライセンスが違う**: CC-BY-SA 4.0 (KiCad の例外つき)。出どころと帰属は [NOTICE.md](NOTICE.md)、
条文は [LICENSE.md](LICENSE.md)。tommie-fence のほかのパッケージ (MIT) のコードには、KiCad 由来の字を入れない。

| 物 | 中身 |
| --- | --- |
| `symbols.json` | 写す記号の一覧 (`ライブラリ/記号`) と、ピンの名前を借りる部品カードの型番。出どころのコミット |
| `symbols/` | 写し (`*.kicad_symdir/*.kicad_sym`)。`extends` の親も一緒 |
| `SHA256SUMS` | 写しの検査の値 |
| `src/bundled.gen.ts` | 写しを束ねられる形に包んだ物 (字は同じ)。`npm run gen` が作る |
| `src/index.ts` | 引く口 (`bundledKicadSymbol` `bundledKicadRefs` `kicadCardPinNames` `KICAD_SOURCE`) |

記号を足すときは、`symbols.json` に参照を足して `npm run vendor -- <kicad-symbols の場所>` と `npm run gen` を回す
(手順は NOTICE.md)。S 式を読むのは fence-kit の純関数 (`readKicadSymbol`)。

試験は、束ねた字が写しと同じか・全部の記号が読めるか・ピンの数が対応するカードと合うかを見る。
