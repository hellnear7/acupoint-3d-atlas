# 経穴・経絡 3D逆引きスタディ

ツボ・経絡・骨・筋肉を 3D の人体で学ぶ、鍼灸師と学生のための Web アプリです。  
ビルド不要の静的構成なので、**GitHub Pages** でも **Cloudflare Pages** でもそのまま公開できます。

- リポジトリ: https://github.com/hellnear7/acupoint-3d-atlas
- GitHub Pages: https://hellnear7.github.io/acupoint-3d-atlas/

![脊柱起立筋を選んだときの図鑑の画面](docs/images/atlas.webp)

## 主な機能

- **ツボと経絡**: 主要 67 穴を、名前・よみがな・番号・症状・神経・経絡から探す。症状・要穴・部位・根拠の多さで絞り込める。流注（るちゅう）の向きを粒と矢印で示し、12 本を続けて見る循環ツアーがある
- **骨・筋肉の図鑑**: 骨・歯など 142 件、筋肉・腱・筋膜 273 件に、日本語名・よみがな・英語名が付いている。漢字・ひらがな・英語で探すか、3D を押して名前を知る。選ぶとその部位が光り、カメラが寄る。三角筋や脊柱起立筋のような「まとまり」でも選べる
- **行き来**: ツボから近くの筋肉・骨へ、骨・筋肉から近くのツボへ移れる
- **検査（症状から調べる）**: 「腰が痛い」から、危険なサインの確認・問診・検査を順に進め、原因の候補の可能性がどう動くかを見る。陽性でも陰性でも次の道が示され、フローチャートで今いる所が分かる。検査の手順は、関節の付いた 3D の体が動いて示す。**学習用で、診断の代わりにはならない**
- **クイズ**: ツボ・筋肉・骨の「光った所の名前」と「名前の場所を押す」。まちがえた問題だけをもう一度できる
- **お気に入りとメモ**: ツボごとに付けられる。記録はその端末のブラウザの中だけに残る

外部のサイトには通信しない。一度読み込めば、分析や広告のための送信も無い。

### 操作

| すること | マウス | タッチ | キー |
|---|---|---|---|
| 回す | 左ドラッグ | 1 本指 | 3D を選んで矢印 |
| 動かす | 右ドラッグ（Shift+左、中ボタンでも） | 2 本指 | |
| 拡大・縮小 | ホイール | ピンチ | `+` `-` |
| 層を出す・隠す | 下のボタン | 下のボタン | `S` 皮膚 `M` 筋肉 `B` 骨 `N` 神経 `O` 臓器 |
| 正面に戻す・名前の出し方・閉じる | | | `R`・`L`・`Esc` |

## ローカルで動作確認する方法

```bash
npm start
```

ブラウザで `http://127.0.0.1:8000` を開く。Node.js が要る（見るだけなら `npm install` もビルドも要らない）。データと 3D モデルを読み込むため、`index.html` を直接開いても動かない。

Node.js が無いときは `python3 -m http.server 8000` でも見られる。ただし、Python の簡易サーバーは一度にたくさんのファイルを頼まれると接続を切ることがある。「アプリを読み込めませんでした」と出たら「もう一度読み込む」を押す。

## 開発

```bash
npm install
```

| コマンド | すること |
|---|---|
| `npm start` | 開発用のサーバー |
| `npm test` | 単体テストと、PC 幅・スマホ幅のブラウザでのテスト（Google Chrome が要る） |
| `npm run check:anatomy` | 骨・筋肉の名前の欠けと、未確認の一覧を出す |
| `npm run check:symptoms` | 検査フローの行き止まりや、必要な項目の欠けを確かめ、未確認の一覧を出す |
| `npm run build:lib` | `lib/three.js` を作り直す（three を更新したとき） |

作りと、そうした理由は [docs/design.md](docs/design.md)、レビューの記録は [docs/reviews.md](docs/reviews.md) にある。

```text
index.html, css/     画面の骨組みと見た目
js/start.js          アプリの部品を読み損ねたときの知らせ
js/main.js           起動と、入口（ツボ・骨・筋肉・検査・クイズ）の切り替え
js/features/         入口ごとの画面
js/viewer/           3D の表示と操作
js/ui/               画面の部品
js/core/             検索・絞り込み・出題・保存・候補の計算（画面も 3D も使わない）
data/                ツボ・経絡・骨・筋肉・症状のデータ
models/              3D モデル
lib/                 Three.js（使う部分だけ）
tests/, scripts/     テストと確認用のスクリプト
_headers             Cloudflare Pages 用のキャッシュ設定
```

## クレジット・ライセンス表記（必須）

本リポジトリの `models/*.glb` および `data/meridians.json` / `data/acupoints.json` の 3D 座標データは、以下のオープンソースデータセットを改変（Draco 圧縮・座標変換・サンプリング）して利用しています。これらは **Creative Commons Attribution-ShareAlike** の条件のもとで公開されています。

- **Acu361** (`v1.0.2`、3D モデルは v1.0.1 と同じ): <https://github.com/Elwyn921/Acu361>
  - Data (`points.json`, `meridians.json`, `data/body/*.glb`): **CC BY-SA 4.0**
  - Code: MIT
- **"Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0"**: Gauthier Kervyn, Marcin Zielinski and contributors — <https://github.com/Z-Anatomy/Models-of-human-anatomy>
- **"BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan"**: Kousaku Okubo et al. — <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>

- **船戸和弥「解剖学用語（TA98）」**: <https://funatoya.com/funatoka/anatomy/TA/TA-contents.html> — 骨・筋肉の日本語名とよみがなの照合に使用（表の転載はしていない）
- **three.js**（MIT）、**Draco**（Apache-2.0）: `lib/` に同梱

### 実施した改変内容
1. `Acu361` の `skin.glb` / `muscle.glb` / `bone.glb` / `nerve.glb` を `gltf-transform draco`（edgebreaker、position 12bit / normal 8bit）で圧縮して `models/` に配置（計 45.9 MB → 約 5.8 MB）。
2. `Acu361` の座標系（mm, `y = 0` 足底）を本アプリの座標系へ変換（`scale = 0.002`, `position = [0, -1.71, 0]`）。
3. `meridians.json` の皮膚表面経路を約 30 mm 間隔でサンプリングし、流注アニメーション向けに整形。
4. WHO 標準主要 67 穴に日本語名・よみがな・要穴・近接筋/神経/血管・西洋医学的根拠を統合。
