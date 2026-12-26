# data/

アプリ本体のマスターデータを JSON として管理するフォルダです（`index.html` から `fetch()` で読み込みます）。

- `meridians.json` — 十四経脈（じゅうしけいみゃく）の名称・よみがな・五行・流注（るちゅう）の向き・起始・停止・役割・**Acu361 準拠の複数セグメント経路座標**・神経と臓器のラベルの位置・要穴よみがな辞書
- `acupoints.json` — WHO標準経穴（**主要67穴**）の **Acu361 準拠 3D 座標**・要穴分類・効果・近接筋/神経/血管・西洋医学的メカニズム（`western`）・エビデンス区分（`evidence`）

- `anatomy.json` — 骨・筋肉の図鑑。`parts` は 3D モデルの部品ごと、`families` は三角筋や脊柱起立筋のようなまとまり

## 骨・筋肉のデータを直すとき

- `id` は URL に入るので変えない。`part` は 3D モデルの中の名前で、変えると部品が見つからなくなる。名前の直しは `ja`・`kana`・`en` だけを変える
- `how` は名前の照合の結果。`direct`（出典に同じ項目がある）・`composed`（親の名前と部分の名前、または番号を組み合わせた）・`none`（確かめられていない。画面に「未確認」と出て、クイズに出ない）
- `cover: true` は、下の筋肉を覆い隠す膜。「表示」で求められたときだけ出す
- 直したら `npm run check:anatomy` で欠けが無いことを確かめる

## ツボを追加するとき
1. `acupoints.json` の `acupoints` 配列に新しいオブジェクトを追加（`kana`・`muscle`・`muscleIds`・`nerve`・`vessel`・`western`・`evidence` を必須記入）。`muscleIds` は `anatomy.json` の筋肉かまとまりの `id` で、図鑑の「近くのツボ」もここから出る。
2. `Acu361` の座標変換式：`scene = [x * 0.002, y * 0.002 - 1.71, z * 0.002]`（`side = "L"` または `"M"`）。
3. JSON 構文チェック（例：`python3 -m json.tool data/acupoints.json > /dev/null`）。
4. `npm test` で確かめる。

## クレジット
3D 座標・流注経路は Acu361 v1.0.1（CC BY-SA 4.0 / Z-Anatomy / BodyParts3D 由来）を変換して利用しています。
