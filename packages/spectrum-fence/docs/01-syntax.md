# spectrum フェンスの書き方

Markdown の ` ```spectrum ` フェンスに YAML を書くと、Markdown プレビューで
**スペクトラムアナライザの画面**になる。1 つのフェンスで 2 つの型の計器を描く —
**FFT 型** (Analog Discovery の Spectrum) と**掃引型** (tinySA)。どちらかは `device:` で決まる。
信号を波形発生器の語 (`square 100MHz -10dBm`) で書けば測る前の「見えるはずの画面」が実線で描け、
**測った CSV** (`data:`) を書けば実線で重なり、理想のほうは破線に変わる。
MAX HOLD の画面は掃引を並べた `hold:` で描く。
ここは文法の全部。1 画面にまとめた物は [02-cheatsheet.md](02-cheatsheet.md)、
形ごとの例は [examples/](../examples/README.md) にある。

## 目次

- [機種 (`device:`)](#機種-device)
- [掃引 (`sweep:` `center:` `span:`)](#掃引-sweep-center-span)
- [題 (`title:`)](#題-title)
- [信号 (`signal:`)](#信号-signal)
- [FFT 型の設定 (`samples:` `window:`)](#fft-型の設定-samples-window)
- [掃引型の設定 (`points:` `rbw:` `atten:` `lna:`)](#掃引型の設定-points-rbw-atten-lna)
- [レベルと単位 (`ref:` `scale:` `unit:` `floor:`)](#レベルと単位-ref-scale-unit-floor)
- [測った値 (`data:`)](#測った値-data)
- [マーカー (`markers:`)](#マーカー-markers)
- [MAX HOLD (`hold:`)](#max-hold-hold)
- [注釈 (`notes:`)](#注釈-notes)
- [まだ書けないもの (画面の中の注釈・delta・noise・ゼロスパン)](#まだ書けないもの-画面の中の注釈deltanoiseゼロスパン)
- [見た目 (`style:`)](#見た目-style)
- [読み値](#読み値)
- [言われること](#言われること)
- [上限](#上限)

## 機種 (`device:`)

**`device:` は必須。** 計器の型で計算の道が変わるので、既定を作らない
(書かなければ「device: は … のどれかを書きます」と断り、格子だけ描く)。

| `device:` | 型 | 機種 | 範囲 | 縦軸の既定 |
| --- | --- | --- | --- | --- |
| `ad2` | FFT | Analog Discovery 2 | 0〜30 MHz | dBm、REF 15 dBm |
| `ad3` | FFT | Analog Discovery 3 | 0〜30 MHz | dBm、REF 15 dBm |
| `tinysa` | 掃引 | tinySA (Basic) | 0〜960 MHz | dBm、REF −10 dBm |
| `tinysa-ultra` | 掃引 | tinySA Ultra | 0〜6 GHz | dBm、REF −10 dBm |
| `generic` | 掃引 | ほかのスペアナ・SDR | 0〜10 GHz | dBm、REF −10 dBm |

- **AD の範囲は BNC アダプター使用時の −3 dB 帯域 (30 MHz+)**。AD3 は −0.5 dB で 15 MHz、
  −0.1 dB で 6 MHz。**BNC 無しの 2×15 ヘッダーは −3 dB で 9 MHz** (−0.5 dB で 2.9 MHz) なので、
  ヘッダーで測る図は `sweep:` を 0〜9 MHz 以内に書く。WaveForms は標本化の 1/4 まで設定できるが、
  結果はアナログ帯域で決まる。入力は 14 bit、AD3 は最大 125 MS/s (AD2 は 100 MS/s)、
  ±25 V、1 MΩ ‖ 24 pF (出典: Digilent の AD3 / AD2 の仕様)
- **tinySA Ultra の範囲**は通常モードで 100 kHz〜800 MHz、ULTRA モードで 6 GHz まで
  (直線性は 5.3 GHz まで ±2 dB、6 GHz まで ±5 dB。出典: [tinySA wiki](https://www.tinysa.org/wiki/pmwiki.php?n=TinySA4.Specification))。
  入力の絶対最大は +6 dBm (推奨は +0 dBm 以下、DC は ±5 V)
- **FFT 型**は信号を標本化して窓を掛け FFT する。題は窓・分解能・リーク
- **掃引型**は信号の線スペクトルを受信機 (RBW の山・アッテネータ・LNA・ノイズフロア) でなぞる
- **片方の型にしか無いキーは、もう片方の機種では断る** (「ad2 では rbw: は書けません
  (分解能は samples: と掃引の幅で決まります。いまは 6.250 Hz)」)。キーの意味は型で変わらない
- 掃引が機種の範囲を外れたらお知らせで言う (図は描く)
- 範囲・DANL・既定の一部 (AD の帯域、tinySA の REF の既定・DANL など) は仕様表から置いた値で、
  実機でまだ確かめていない

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図01 tinySA Ultra で 10 MHz の正弦を 0〜50 MHz
device: tinysa-ultra
sweep: 0..50M 450
rbw: 300kHz
ref: 0dBm
signal: sine 10MHz -20dBm
markers:
  - 10M
```

![図01 tinySA Ultra で 10 MHz の正弦を 0〜50 MHz](out/01-syntax-1.svg)

画面は横 10 目盛・縦 10 目盛。上の 2 行 (状態の行) に機種と掃引・点数、受信機
(`RBW 300 kHz` `ATT 0 dB`) と表示 (`REF 0 dBm` `10 dB/div`) が出る。山の間の平らな所が
ノイズフロア (tinySA Ultra の RBW 300 kHz で −92 dBm)。

## 掃引 (`sweep:` `center:` `span:`)

`sweep:` は**開始..終了**。掃引型は後ろに点数を書ける (`sweep: 0..960M 450`)。
FFT 型は点数を書かない (bin の数は `samples:` と掃引の幅で決まる)。点は**実機と同じく線形**。
区切りの `-` (`1M-300M`) は古い綴りで、同じに読む。

`center:` と `span:` は**対で**書く (`sweep:` とどちらか片方)。**`span:` は常に幅** —
開始..終了を書きたいときは `sweep:`。

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図02 center と span — 100 MHz のまわり 2 MHz
device: tinysa-ultra
center: 100MHz
span: 2MHz
points: 290
rbw: 30kHz
ref: -10dBm
signal: sine 100MHz -20dBm
markers:
  - peak
```

![図02 center と span — 100 MHz のまわり 2 MHz](out/01-syntax-2.svg)

- 周波数は `960M` `100MHz` `300kHz` `2.4G` `0` のどれでも書ける (接頭辞か `Hz` が要る。
  素の `1000` は断る。`0` だけは単位が要らない)
- 状態の行は書いた形で出る (`START 0 Hz` `STOP 960 MHz` か `CENTER 100 MHz` `SPAN 2 MHz`)
- 書かなければ機種の範囲いっぱいで描き、そう言う。上の端は 10 GHz

## 題 (`title:`)

図の左上に出る。本文から「図01 を見る」と指せるよう、例と文書の図には
`title: 図NN …` を付けてある (ほかのフェンスと同じ作法)。60 字まで。
**題にコロンと空白の並び (`a: b` の形) を入れない** (YAML が値を読めない)。

## 信号 (`signal:`)

**波の書き方は scope と同じ** (fence-kit の波)。1 行なら 1 つ、並びなら**和** (16 本まで)。

| 形 | 例 | 線 |
| --- | --- | --- |
| `sine` | `sine 100MHz -10dBm` | 1 本 |
| `square` | `square 1kHz 1V` | 奇数次 (1/n)。`duty` を書けば偶数次も |
| `triangle` | `triangle 1kHz 1V` | 奇数次 (1/n²) |
| `sawtooth` | `sawtooth 1kHz 1V` | 全部の次数 (1/n) |
| `pulse` | `pulse 1MHz 1V duty 10%` | sinc の包絡。duty を書かなければ 25 % (言う) |
| `dc` | `dc 0.5V` | 0 Hz だけ |

- 周波数は `sweep:` やマーカーと同じ綴り — **`100M` でも `100MHz` でもよい** (`1k` `1kHz`)。
  素の数 (`1000`) は断る (`0` も波の周波数には書けない)
- **振幅は peak** (発生器の Amplitude)。`2Vpp` は半分、`0.707Vrms` は sine だけ。
  **`-10dBm` は 50 Ω に入れた正弦の電力** (peak 0.1 V) で、方形波に書いても同じ peak に直す —
  方形波の基本波は 4/π 倍なので −7.90 dBm に立つ
- `offset 0.5V` (0 Hz の線になる)・`phase` (画面は電力しか見ないので効かない)・`duty` は順不同
- **操作 (`| rc 1ms` など) は書けない** — 加工した波は scope で描く
- 同じ周波数の線は電力で足す (波どうしの位相は決まっていないので)

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図03 2 つの信号の和 — 大きい信号の横の小さい信号
device: tinysa-ultra
center: 10MHz
span: 1MHz
points: 101
rbw: 10kHz
ref: -10dBm
signal:
  - sine 10MHz -20dBm
  - sine 10.2MHz -70dBm
markers:
  - 10M
  - 10.2M
```

![図03 2 つの信号の和 — 大きい信号の横の小さい信号](out/01-syntax-3.svg)

M1 −20.00 dBm、M2 −70.00 dBm。フロアは RBW 10 kHz の −106.8 dBm。RBW を広げると
小さい信号の山は大きい信号の裾とフロアに埋もれる。

入力の上限 (tinySA は +10 dBm、Ultra は絶対最大 +6 dBm の電力の和、AD は ±25 V の peak の和) を
超えればお知らせで言う。

## FFT 型の設定 (`samples:` `window:`)

`ad2` `ad3` だけ。**標本化の速さは掃引の終わり × 2.56**、分解能 (bin の幅) は
その ÷ `samples:`。0〜20 kHz・8192 点なら 20 kHz × 2.56 ÷ 8192 = 6.25 Hz。

| キー | 書くもの | 既定 |
| --- | --- | --- |
| `samples` | 1024〜65536 の 2 の冪 (`samples: 8192`)。数えた数なので単位は無い | 8192 |
| `window` | `rect` (Rectangular) / `hann` / `flattop` (Flat Top) | `flattop` |

- 窓の利得は割り戻すので、**bin に乗った正弦は窓によらず同じ値**。bin の間に落ちた正弦は
  `rect` で最大 3.9 dB 低く、`flattop` ではほぼ正しい (山は太い)
- `samples:` `window:` を書かなければ既定で描き、信号か `floor:` があればそう言う
- Nyquist (fs ÷ 2) より上の線は落とす (実機と同じく折り返さない)
- bin が 20 個に届かない狭い掃引は言う

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図04 Analog Discovery 2 — 1 kHz の方形波 (FFT 型)
device: ad2
sweep: 0..10kHz
samples: 8192
window: flattop
ref: 25dBm
signal: square 1kHz 1V offset 0.5V
markers:
  - 0
  - 1kHz
  - 3kHz
```

![図04 Analog Discovery 2 — 1 kHz の方形波 (FFT 型)](out/01-syntax-4.svg)

M1 は offset の 0.5 V (+6.99 dBm)、M2 は基本波 (4/π V peak = +12.10 dBm)、M3 は 3 次 (+2.56 dBm)。

## 掃引型の設定 (`points:` `rbw:` `atten:` `lna:`)

`tinysa` `tinysa-ultra` `generic` だけ。

| キー | 書くもの | 既定 |
| --- | --- | --- |
| `points` | 点数。`sweep:` の後ろに書いてもよい (片方だけ) | 機種の既定 (290 / 450 / 450) |
| `rbw` | 分解能帯域 (`300kHz`)。**メニューにある値だけ** | 掃引の幅 ÷ 点数 以上の最小の選択肢 (言う) |
| `atten` | アッテネータ (`20dB`) | 0 dB |
| `lna` | `on` / `off` (tinySA Ultra だけ。利得 20 dB) | `off` |

| 機種 | 点数 | RBW |
| --- | --- | --- |
| `tinysa` | 51 / 101 / 145 / 290 | 3k / 10k / 30k / 100k / 300k / 600k Hz |
| `tinysa-ultra` | 51 / 101 / 145 / 290 / 450 | 200 / 1k / 3k / 10k / 30k / 100k / 300k / 600k / 850k Hz |
| `generic` | 51〜1001 の整数 | 1 Hz〜10 MHz の何でも |

- 選択肢に無い点数は一番近い選択肢に丸めて言う。メニューに無い RBW は読めない
- **フロア = 機種の DANL (RBW 30 kHz で −102 dBm) + 10 log10(RBW ÷ 30 kHz) + ATT − LNA の利得**。
  RBW を 1/10 にするとフロアが 10 dB 下がり、アッテネータはフロアだけを上げる (信号の読みは補正される)
- `generic` は DANL を持たないので**フロアを `floor:` で書く** (書かなければ −100 dBm で描いて言う)。
  tinySA の 2 つに `floor:` は書けない
- 山の形は RBW の幅のガウス (−3 dB が ±RBW/2)。点の間に落ちた線も、その点が受け持つ幅の
  最大を取るので消えない

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図05 generic — 他社のスペアナはフロアを書く
device: generic
sweep: 0..3G 401
rbw: 3MHz
atten: 10dB
ref: 0dBm
floor: -90dBm
signal: square 500MHz -20dBm duty 25%
markers:
  - peak
  - 1G
```

![図05 generic — 他社のスペアナはフロアを書く](out/01-syntax-5.svg)

duty 25 % の方形波は 4 次ごとに線が消える (2 GHz)。フロアは `floor:` の −90 dBm に ATT の 10 dB を
足した −80 dBm。

## レベルと単位 (`ref:` `scale:` `unit:` `floor:`)

| キー | 書くもの | 既定 |
| --- | --- | --- |
| `ref` | 格子の上端 (`-10dBm` `0dBV`) | 機種の既定 (上の表) |
| `scale` | 1 目盛の幅 (`10dB`。0.1〜50) | 10 dB |
| `unit` | 縦軸の単位 `dBm` (50 Ω の電力) / `dBV` (電圧の rms) | **どの型も dBm** (FFT 型の REF は 15 dBm)。dBV は `unit: dBV` で選ぶ (上端の既定は 0 dBV) |
| `floor` | 理想のノイズフロア (`-100dBV`)。FFT 型と `generic` だけ | 無し (FFT 型) / −100 dBm (generic) |

- **単位を付ける** (`ref: -10` は断る)。dBm と dBV は **+13.01 dB** 違う (50 Ω で 1 V rms = +13.01 dBm)。
  `ref:` を `unit:` と違う単位で書けば換算する
- **同じ波は 2 つの型で同じ dBm になる** (FFT 型を `unit: dBm` にして比べる)
- 見た目の既定 (`ref:` `scale:` `unit:`) は状態の行と目盛に出るので、お知らせでは言わない
- ただし**一番高い山が REF より 3 目盛以上下か、REF より上で切れる**ときは、書く `ref:` の値を添えて言う
  (「一番高い山 (−27.10 dBm、686.000 kHz) は REF (10 dBm) より 3.7 目盛下です (ref: -10dBm なら上端から 1.7 目盛)」)。
  山は `data:` があれば実測、無ければ理想。目盛は `scale:` で数える

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図06 FFT 型を dBm で — 50 Ω に揃えて tinySA と比べる
device: ad2
sweep: 0..10kHz
samples: 8192
window: hann
unit: dBm
ref: 30dBm
scale: 20dB
floor: -100dBV
signal: sine 1kHz 1V
markers:
  - 1kHz
```

![図06 FFT 型を dBm で — 50 Ω に揃えて tinySA と比べる](out/01-syntax-6.svg)

1 V peak の正弦は 0.707 V rms = −3.01 dBV = **+10.00 dBm**。平らな所は `floor:` の −100 dBV (= −86.99 dBm)。

## 測った値 (`data:`)

`data:` に **2 列 (周波数・レベル) の CSV / TXT** のファイル名を書くと、同じ色の**実線**で重なり、
マーカーは測った点を読む (見出しが「実測」に変わる)。

```yaml
data: 11-12-fm.csv
```

- **`.md` と同じ場所の通常のファイルだけ**。`/` や `..` は書けず、**シンボリック
  リンクも辿らない**。1 MB・10001 行まで
- 凡例と読み値の見出しには **`実測 (ファイル名)`** と出る。**測っていない値** (シミュレータで計算した CSV など) を重ねるときは、ファイル名の後に凡例の名前を書く (20 字まで)。読み手に計算の値を実測と取り違えさせないため (`data: 11-12-fm.csv 計算` → 凡例は「計算 (11-12-fm.csv)」)
- 読むのは**宿主** — CLI は入力の `.md` の隣、VS Code の拡張はプレビューしている
  文書の隣。**playground と web 版の VS Code では読めない** (お知らせで言い、理想だけ描く)
- **tinySA の SAVE TRACES** — 見出し無し、Hz と dBm (`unit:` を書けばその単位で読む)。
  値が MHz で書かれているように見えれば MHz として読み、そう言う
- **WaveForms の Spectrum の Export** — `#` の頭書き (読み捨てる) と見出し
  `Frequency (Hz),Trace 1 (dBV)`。見出しの単位 (`(kHz)` `(MHz)` `(GHz)`、`(dBm)` `(dBV)`) を読む
- 区切りは `,` / `;` / タブ。列が 2 つでない・周波数が戻る・小数点がコンマ、は断る (お知らせ)
- 描くのは掃引の中の点だけ

例 ([examples/05-antenna.md](../examples/05-antenna.md)) に計算で作った CSV がある。

## マーカー (`markers:`)

周波数か `peak` で 4 つまで (M1〜M4)。1 つなら `markers: peak` と 1 行でも書ける。

```yaml
markers:
  - 100M        # 一番近い点に吸い付く
  - 30.5MHz
  - 0           # 直流
  - peak        # 一番高い点
```

- **周波数は一番近い点に吸い付く** (実機と同じ)。線がその点の受け持つ幅にあれば、
  読み値の周波数は線の周波数 (`100.000 MHz`)
- `peak` は一番高い点。`data:` があれば実測の点から選ぶ
- 掃引の外のマーカーは描かずに言う
- 点の上に ▼ と番号が付く (格子の上の縁に近ければ ▲ を点の下に返す)

### 名札 (`- 7.26M: 字`)

マーカーの後ろにコロンと字を書くと、そのマーカーに名札が付く (`peak` にも付く)。
名札は**書き手の注釈**で、計器の画面には無い物なので、マーカーの色ではなく注釈の色 (赤) で刷る。

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図07 マーカーの名札 — 7 MHz 帯の短波放送
device: tinysa-ultra
sweep: 7.0M..7.5M 450
rbw: 3kHz
lna: on
ref: -60dBm
signal:
  - sine 7.26MHz -71dBm
  - sine 7.325MHz -81dBm
  - sine 7.41MHz -76dBm
markers:
  - 7.26M: 強い短波放送の例
  - 7.325M: 弱めの放送の例
  - 7.41M: 中くらいの放送の例
  - 7.1M: 局の無い所 (床を読む)
```

![図07 マーカーの名札 — 7 MHz 帯の短波放送](out/01-syntax-7.svg)

- 名札は点の周りの空いた所 (格子の内で、トレース・▼ と番号・ほかの名札に掛からない所) に置く
  (graph の点の名札と同じ置き方)。空きが無ければ重ねて描き、お知らせで言う (名札は省かない)
- 読み値の表の終わりに `名札` の欄が付く (名札のあるマーカーが 1 つでもあるときだけ)。`check` の読み値にも出る
- 24 字まで (長い字は切って `…`)。見えない字 (bidi・幅 0) は落とす。コロンの後ろが空なら断る
- 並びの 1 行書き (`markers: [7.26M, 7.1M]`) は今までどおり (名札は付けない)

## MAX HOLD (`hold:`)

tinySA の MAX HOLD (掃引を重ねて、点ごとの最大を残す) は `hold:` で書く。
**掃引ごとの信号を並べれば、点ごとの最大を包絡として描く。** 機種は選ばない
(掃引型も FFT 型 — WaveForms の Maximum — も同じ書き方)。

```yaml
signal: sine 88MHz -54.4dBm            # 今の掃引 (任意)
hold:
  - sine 74MHz..102MHz -54.4dBm        # 波を 74 から 102 MHz まで動かした掃引の全部
  - sine 90MHz -50dBm                  # 1 回の掃引 (波は signal: と同じ綴り)
  - [sine 80MHz -60dBm, sine 82MHz -60dBm]   # 1 回の掃引に波が複数 (和)
```

- **`hold:` の 1 行は 1 回の掃引** (`[波, 波]` なら 1 回の掃引の波の和)。1 行だけなら並びにしなくてよい
- **`from..to`** (`sine 74MHz..102MHz -54.4dBm`) は、周波数を動かしたときの掃引を全部積む
  (VC を回したときの発振など。**形・振幅・duty はそのまま動く**)。刻みを書かなければ
  **掃引の点ごと**に置く (山の平らな頂が途切れない)。`74MHz..102MHz/2MHz` と刻みも書ける —
  RBW より粗い刻みは山が離れる (言う)。範囲は 1 行に 1 つ、`[波, 波]` の中には書けない
- **FFT 型は刻みを書く** (`sine 1kHz..9kHz/2kHz 1V`)。位置ごとに FFT をするので、積めるのは 32 掃引まで
  (掃引型は 1000 掃引まで。超えたら打ち切って言う)
- 描くのは**保持したトレース**: 1 本目の色の線と、その下の薄い塗り。**`signal:` (今の掃引) も保持に入り**、
  書けば 2 本目の色の線で重なる。書かなければ今の掃引は描かない
- **マーカーは保持したトレースを読む** (実機のマーカーを MAX HOLD のトレースに置いたときと同じ)。
  見出しは「読み値 — MAX HOLD (計算)」、凡例は「MAX HOLD (計算 N 掃引)」、状態の行に `MAX HOLD`
- `data:` とは一緒に書けない (測った CSV はすでに保持したトレース)。言って `hold:` を外す

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図08 VC1 を回したときの発振の範囲 (MAX HOLD)
device: tinysa-ultra
sweep: 70M..110M 450
rbw: 100kHz
ref: -40dBm
signal: sine 88MHz -54.4dBm
hold: sine 74MHz..102MHz -54.4dBm
markers: [74M, 88M, 102M]
```

![図08 VC1 を回したときの発振の範囲 (MAX HOLD)](out/01-syntax-8.svg)

74〜102 MHz の間が−54.40 dBm の平らな帯になる (山の幅は RBW 100 kHz)。青い線が今の掃引 (88 MHz)。
M1〜M3 はどれも保持したトレースの値。

チャンネルが離れているときは 1 行ずつ書く。

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図09 nRF24 の 4 チャンネルのパケットを MAX HOLD で重ねる
device: tinysa-ultra
sweep: 2400M..2484M 450
rbw: 300kHz
ref: -30dBm
hold:
  - sine 2402MHz -52dBm
  - sine 2426MHz -48dBm
  - sine 2440MHz -50dBm
  - sine 2480MHz -54dBm
markers: [peak, 2402M, 2480M]
```

![図09 nRF24 の 4 チャンネルのパケットを MAX HOLD で重ねる](out/01-syntax-9.svg)

M1 は一番高い ch 26 (2426 MHz、−48 dBm)。

## 注釈 (`notes:`)

**書けるのは画面の外の字だけ** (画面の中の印・帯はまだ書けない)。読み方や断り書きを、スペクトルに
重ねずに画面の下か題の下に書く。

| 書き方 | 置く所 |
| --- | --- |
| `- text below: 字` | 画面の下 (読み値の上) |
| `- text above: 字` | 題の下 (画面の上) |
| `- text below red bold: 字` | 語は色 (配線の色の名前) と `bold` |

- `\n` で改行する。120 字・8 行まで。図の幅を越える行は `…` で切る。注釈は 20 個まで
- `- mark …` `- band …` など画面の中の注釈は断る (黙って捨てない)

```spectrum
# スペクトラムアナライザの画面 (tommie-fence の spectrum フェンス)
title: 図10 画面の外の字 — 方形波の高調波
device: tinysa-ultra
sweep: 0..960M 450
rbw: 300kHz
ref: 0dBm
signal: square 100MHz -10dBm
markers:
  - 100M
  - 300M
notes:
  - text above: 方形波は奇数次の高調波だけを持つ
  - text below red: 偶数次 (200 MHz・400 MHz) が出ていたら\nデューティ比が 50 % からずれている
```

![図10 画面の外の字 — 方形波の高調波](out/01-syntax-10.svg)

## まだ書けないもの (画面の中の注釈・delta・noise・ゼロスパン)

キーや語は予約してあり、**書くと「まだ書けません」と断る** (黙って捨てない)。

| 書き方 | 言われること |
| --- | --- |
| `notes:` の `- mark …` など画面の中の注釈 | この画面の notes: に書けるのは画面の外の字 … |
| `markers:` の `- delta 1M` / `- noise 1M` | マーカーの delta はまだ書けません |
| `span: 0` (ゼロスパン) | span: 0 (ゼロスパン) はまだ描けません |

## 見た目 (`style:`)

| 項目 | 書くもの | 既定 |
| --- | --- | --- |
| `theme` | `light` `dark` `mono` (白黒で刷る) | `light` |
| `width` | 図の幅 (px、120〜4000) | 描いた大きさ |
| `stamp` | 右下に処理系の版を刻む (`on` / `off`) | `on` |
| `debug` | お知らせを図の下の帯に出す (`on` / `off`) | `on` |

テーマだけなら `style: dark` と 1 語で書ける。

### 図の中の字の言語 (`lang:`)

`lang: en` と書くと、フェンスが出す固定の字 (読み値の見出しと表の見出し「Frequency」「Level」・
凡例・FFT 型の状態の「Resolution」・`data:` の凡例の既定の名前「Measured」) が英語になる。
`ja` (既定) か `en`。`title:` など書いた字は直さない。`renderSpectrum` の `options.lang` でも
渡せ、そちらが先に効く。エラーとお知らせの文は日本語のまま。

## 読み値

図の下の表は、**`data:` があれば測った点**、無ければ**理想の点**からマーカーを読む。
見出しにどちらか (「読み値 — 理想 (計算)」「読み値 — 実測 (11-12-fm.csv)」) を書く。
書式は実機のマーカーと同じ (`100.000 MHz` `−7.90 dBm`。負の印は − (U+2212))。

```text
  読み値 — 理想 (計算)
  M  周波数       レベル
  1  100.000 MHz  −7.90 dBm
```

CLI の `check` / `render` は同じ表を標準出力に出す。**図を見る前に、この数を本文の
「見るべき値」の表と突き合わせる**。

```bash
npx --no-install spectrum-fence check examples
```

## 言われること

読めなかった行は図の下の帯に、**行番号・行の中身・綴りを指す印**つきで出る。
格子は必ず描く (読めた所まで)。お知らせ (読めているが思ったとおりに出ない) は
同じ帯に、弱く出る。

| 言われること | 種類 |
| --- | --- |
| `device:` が無い・知らない機種 | 読めない |
| 知らないキー・単位の無い数・範囲の外・メニューに無い RBW | 読めない |
| 型に無いキー (`ad2` の `rbw:`、`tinysa` の `window:` など)、tinySA の `floor:`、LNA の無い機種の `lna: on` | 読めない |
| `sweep:` と `center:` の両方・`center:` だけ、点数を `sweep:` と `points:` の両方に | 読めない |
| `signal:` の操作 (`\|`) | 読めない |
| `hold:` の範囲 (始めが終わりより上・刻みが 0・FFT 型で刻み無し・`[波, 波]` の中の範囲)、`data:` と一緒 | 読めない |
| `hold:` の刻みが RBW より粗い・掃引が多すぎて打ち切った | お知らせ |
| `sweep:` `points:` `samples:` `window:` `rbw:` を書かなかった (何で描いたか)、generic のフロア、pulse の duty | お知らせ |
| 掃引が機種の範囲の外・点数を選択肢に丸めた・マーカーが掃引の外・入力の上限を超えた・bin が少ない | お知らせ |
| `data:` が読めない・見つからない・掃引の中に点が無い・MHz とみて読んだ | お知らせ |
| 一番高い山が REF より 3 目盛以上下・REF より上で切れる (書く `ref:` の値を添える) | お知らせ |

わざと読めなく書いた例は [examples/errors/](../examples/errors/01-unreadable.md)。

### 想定どおりのお知らせ (`expect:`)

わざと壊した見本や、範囲の外を見せる図では、お知らせが出るのが正しい。
`style: check: off` で黙らせると本当に壊れたときにも何も出ないので、**理由を添えて承知する**。

```text
expect:
  - match: までです
    why: わざとそう描いた理由
```

- `match` はお知らせの文の一部 (部分一致)。1 つの `match` が何行に当たってもよい。数が入る所は避ける
- **`why` は必須** (理由の無い承知は黙らせるのと変わらない)
- 当たったお知らせは**図の下の帯に出ない**。CLI の `check` では `[想定どおり: 理由] …` の形で出て、ふつうのお知らせとは別に数える。VS Code の Problems では一覧に出ない Hint になる (点に乗せれば理由が読める)。図は変わらない
- **当たらない `expect:` はお知らせで言う** (`expect: の「…」に当たるお知らせが出ていません (直ったなら消します)`)。承知だけが古びて残らない
- **エラーには効かない** (図が出ないものを想定どおりとは言わない)

### 見えない字

本文に**見えない字**があると、図は描いたうえでお知らせを出す。

```text
spectrum: 3 行目: 見えない字があります: (改行しない空白) (図には出ないか、空白に見えます。要らなければ消します)
```

改行しない空白 (U+00A0) やソフトハイフン (U+00AD)、ゼロ幅の空白は、Web やデータシートから貼ると紛れ込む。
どの環境でも見えないので、図を見ても本文を見ても気づけない。題・注記・ラベルのどこに書いても拾う (コメントの中も)。
半角と全角の空白、タブ、絵文字のつなぎ (ZWJ) には何も言わない。

値の途中の、空白のあとの `#` から後ろも、続きが字か数なら (`LED #1`、`#ff8800`) お知らせで言う。YAML がコメントとして捨てるので、
**題が切れ、色が消えても図は出てしまう**。字として書くなら値ごと `"…"` で囲む。コメントなら `# 説明` のように空白を入れる。

**見える字は断らない。** 欧文・ハングル・絵文字なども書ける。字形があるかどうかは図を見る側のフォントが決めるので、
フォントに無い字は箱になり、結合文字 (`e` + U+0301) は位置がずれることがある。回路図 (circuit) だけは使える字の表を持ち、
字形の無い字を断る。

## 上限

| 何 | 上限 |
| --- | --- |
| `signal:` の波 | 16 |
| `hold:` の行 | 64 (範囲 1 行で何回でも動かせる) |
| `hold:` の掃引 | 掃引型 1000・FFT 型 32 (超えれば打ち切って言う) |
| 線 (全部の波の高調波の和) | 4096 (超えれば打ち切って言う) |
| 掃引型の点数 | 51〜1001 (機種の選択肢の中) |
| FFT 型の `samples:` | 1024〜65536 |
| 周波数の上の端 | 10 GHz |
| レベル (`ref:` `floor:`) | −200〜40 |
| `scale:` | 0.1〜50 dB |
| マーカー | 4 (実機と同じ) |
| `data:` | 1 MB・10001 行 |
| 題 | 60 字 |
