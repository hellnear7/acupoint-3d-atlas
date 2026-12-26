# models/

`Acu361` v1.0.1（`Z-Anatomy` / `BodyParts3D` 由来）の Draco 圧縮済み 3D モデルを配置しています。

- `manifest.json` — 各レイヤー（`skin` / `muscle` / `bone` / `nerve`）の URL・変換・マテリアル・クレジット定義
- `skin.glb`（約 100 KB / 元 1.29 MB）— 外皮（初期 ON）
- `nerve.glb`（約 1.6 MB / 元 11.6 MB）— 神経（初期 ON）
- `bone.glb`（約 1.6 MB / 元 14.2 MB）— 骨格（**初期 OFF・遅延読み込み**）
- `muscle.glb`（約 2.5 MB / 元 18.9 MB）— 筋肉（**初期 OFF・遅延読み込み**）
- `organ.glb`（約 906 KB / 元 6.98 MB）— 臓器（**初期 OFF・遅延読み込み**・主要臓器を色分け表示）

## ライセンス・出典
- Acu361 (CC BY-SA 4.0): <https://github.com/Elwyn921/Acu361>
- "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0"
- "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan"

## 再圧縮・差し替え時のメモ
- `gltf-transform draco input.glb output.glb --method edgebreaker --quantize-position 12 --quantize-normal 8`
- 座標系は `scale: [0.002, 0.002, 0.002]`, `position: [0, -1.71, 0]` で `data/acupoints.json`・`data/meridians.json` と一致します。
- 部品の名前を変えたり部品を減らしたりしたら、`data/anatomy.json` の `part` も合わせる（`npm run check:anatomy` で食い違いが出る）。
- 読み込みに失敗すると、画面に「もう一度読み込む」が出る。
