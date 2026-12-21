# data/

アプリ本体のマスターデータを JSON として管理するフォルダです（`index.html` から `fetch()` で読み込みます）。

- `meridians.json` — 十四経脈（じゅうしけいみゃく）の名称・よみがな・五行・流注（るちゅう）の向き・起始・停止・役割・**Acu361 準拠の複数セグメント経路座標**・神経ラベルアンカー・要穴よみがな辞書
- `acupoints.json` — WHO標準経穴（**主要67穴**）の **Acu361 準拠 3D 座標**・要穴分類・効果・近接筋/神経/血管・西洋医学的メカニズム（`western`）・エビデンス区分（`evidence`）

## ツボを追加するとき
1. `acupoints.json` の `acupoints` 配列に新しいオブジェクトを追加（`kana`・`muscle`・`nerve`・`vessel`・`western`・`evidence` を必須記入）。
2. `Acu361` の座標変換式：`scene = [x * 0.002, y * 0.002 - 1.71, z * 0.002]`（`side = "L"` または `"M"`）。
3. JSON 構文チェック（例：`python3 -m json.tool data/acupoints.json > /dev/null`）。
4. ローカルサーバーで確認（`python3 -m http.server 8000`）。

## クレジット
3D 座標・流注経路は Acu361 v1.0.1（CC BY-SA 4.0 / Z-Anatomy / BodyParts3D 由来）を変換して利用しています。
