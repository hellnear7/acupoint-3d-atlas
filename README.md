# 経穴・経絡 3D逆引きスタディ

鍼灸師の学習用 3D 経穴・経絡逆引き Web アプリです。  
ビルド不要の静的構成なので、**GitHub Pages** でも **Cloudflare Pages** でもそのまま公開できます。

- リポジトリ: https://github.com/hellnear7/acupoint-3d-atlas
- GitHub Pages: https://hellnear7.github.io/acupoint-3d-atlas/

## 主な機能
- **高精度 3D 解剖レイヤー（Acu361 / Z-Anatomy 由来・Draco 圧縮済み）**
  - 外皮（`skin.glb` / 100 KB）: 初期 ON（半透明）
  - 神経（`nerve.glb` / 1.6 MB）: 初期 ON
  - 筋肉（`muscle.glb` / 2.5 MB）: 初期 OFF（**ON にした時だけ遅延読み込み**）
  - 骨格（`bone.glb` / 1.6 MB）: 初期 OFF（**ON にした時だけ遅延読み込み**）
  - 臓器（`organ.glb` / 約 906 KB）: 初期 OFF（**ON にした時だけ遅延読み込み**・五臓六腑を色分け＋クリック可能な経脈対応ラベル付き）
  - 読込失敗時は内蔵の簡易 3D モデルへ自動フォールバック
- **接写ズーム & 距離連動の精密ピン**
  - ツボの◯・ハロー・気の流れ粒子が拡大に応じて自動縮小し、正確な取穴位置や周辺の筋・骨・神経を確認可能
  - ホイール／ピンチは対数ズームで最小距離 `0.22` まで接写可能（ダブルクリック／「拡大」ボタンでも即フォーカス）
  - ラベルは `自動` / `全表示` / `OFF` の3段階切替（`自動` は選択中・ホバー・絞り込み時・接写時のみ表示して重なりを軽減）
  - キーボード操作：`R` 視点リセット / `M` 筋肉 / `B` 骨格 / `O` 臓器 / `L` ラベル切替 / `Esc` 閉じる
- **主要 67 穴（WHO 標準経穴・十四経脈）**
  - すべて Acu361 の実座標（Z-Anatomy 皮膚表面）に整列済み
  - 全項目によみがな・近接筋/神経/血管・西洋医学的メカニズム・エビデンス区分を併記
- **流注（るちゅう）アニメーション & 循環ツアー**
  - 十四経脈の実皮膚表面ルートに沿って光の粒子＋矢印が移動
- **クイズモード・逆引きフィルタ（効果 OR/AND・要穴・部位・エビデンス・お気に入り）**

## ローカルで動作確認する方法

```bash
cd acupoint-3d-atlas
python3 -m http.server 8000
```

ブラウザで `http://127.0.0.1:8000` を開いてください（終了は `Ctrl + C`）。  
※`data/*.json` と `models/*.glb` を `fetch()` で読み込むため、`file://` で直接開くのではなくローカルサーバー経由で開く必要があります。

## フォルダ構成

```text
acupoint-3d-atlas/
├── index.html              # アプリ本体（Three.js + GLTFLoader / DRACOLoader）
├── data/
│   ├── meridians.json      # 十四経脈・要穴よみがな・Acu361準拠の流注経路
│   ├── acupoints.json      # 主要67穴・解剖情報・西洋医学的根拠・エビデンス区分
│   └── README.md
├── models/
│   ├── manifest.json       # GLB レイヤー定義・マテリアル・クレジット
│   ├── skin.glb            # Draco 圧縮済み外皮モデル (約100KB)
│   ├── muscle.glb          # Draco 圧縮済み筋モデル (約2.5MB・遅延読込)
│   ├── bone.glb            # Draco 圧縮済み骨格モデル (約1.6MB・遅延読込)
│   ├── nerve.glb           # Draco 圧縮済み神経モデル (約1.6MB)
│   └── README.md
├── _headers                # Cloudflare Pages 用キャッシュ設定（GLB / JSON）
└── README.md
```

## クレジット・ライセンス表記（必須）

本リポジトリの `models/*.glb` および `data/meridians.json` / `data/acupoints.json` の 3D 座標データは、以下のオープンソースデータセットを改変（Draco 圧縮・座標変換・サンプリング）して利用しています。これらは **Creative Commons Attribution-ShareAlike** の条件のもとで公開されています。

- **Acu361** (`v1.0.1`): <https://github.com/Elwyn921/Acu361>
  - Data (`points.json`, `meridians.json`, `data/body/*.glb`): **CC BY-SA 4.0**
  - Code: MIT
- **"Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0"**: Gauthier Kervyn, Marcin Zielinski and contributors — <https://github.com/Z-Anatomy/Models-of-human-anatomy>
- **"BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan"**: Kousaku Okubo et al. — <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>

### 実施した改変内容
1. `Acu361` の `skin.glb` / `muscle.glb` / `bone.glb` / `nerve.glb` を `gltf-transform draco`（edgebreaker、position 12bit / normal 8bit）で圧縮して `models/` に配置（計 45.9 MB → 約 5.8 MB）。
2. `Acu361` の座標系（mm, `y = 0` 足底）を本アプリの座標系へ変換（`scale = 0.002`, `position = [0, -1.71, 0]`）。
3. `meridians.json` の皮膚表面経路を約 30 mm 間隔でサンプリングし、流注アニメーション向けに整形。
4. WHO 標準主要 67 穴に日本語名・よみがな・要穴・近接筋/神経/血管・西洋医学的根拠を統合。
