# data/

アプリ本体のマスターデータを JSON として管理するフォルダです（`index.html` から `fetch()` で読み込みます）。

- `meridians.json` — 十四経脈（じゅうしけいみゃく）の名称・よみがな・五行・流注（るちゅう）の向き・起始・停止・役割・**Acu361 準拠の複数セグメント経路座標**・神経と臓器のラベルの位置・要穴よみがな辞書
- `acupoints.json` — WHO 標準経穴（**361 穴**）の **Acu361 準拠 3D 座標**・場所と取り方・要穴分類・効果・近接筋/神経/血管・西洋医学的メカニズム（`western`）・エビデンス区分（`evidence`）・出典・未確認の項目

- `anatomy.json` — 骨・筋肉の図鑑。`parts` は 3D モデルの部品ごと、`families` は三角筋や脊柱起立筋のようなまとまり

- `symptoms/` — 検査フロー。`index.json` が症状の一覧、症状ごとに 1 ファイル
- `tests/` — 部位ごとの検査の一覧。`index.json` が部位とファイルの一覧。`upper.json` は首・肩・肘・手、`lower.json` は股関節・膝・足。腰の検査は `symptoms/low-back-pain.json` のものを一緒に並べる
- `care/` — 原因の候補ごとの施術。`index.json` が症状とファイルの対応
- `rig.json` — 検査と手技の動きに使う、関節・姿勢・強調する場所と、その場所を見る向き
- `animations.json` — 検査と手技の手順の動き。手技の名前は `care-` で始まる
- `terms.json` — 文章に出てくる神経の名前のよみがな

## 症状を増やすとき

1. `symptoms/low-back-pain.json` を手本に、症状のファイルを作る。中身は次のとおり
   - `candidates`: 原因の候補
   - `items`: 危険なサインの確認（`check`）・問診（`question`）・検査（`test`）。答えごとに、どの候補をどう動かすかを `effects` に書く
   - `items` の `explain`: なぜ分かるか。`mechanism`（仕組みの段。仮説の段は「【仮説】」で始める）・`positive` と `negative`（言えること `shows`・言えないこと `limits`）・`next`（点と答えごとの、次へ進む理由）・`compare`・`hypotheses`・`sources`・`unverified`
   - `flow`: 点と線。`next` に、答えごとの行き先を書く。それまでの答えで行き先を変えるときは、`[{ "when": { "node": "spread", "answer": "buttock" }, "to": "…" }, { "to": "…" }]` のように並べ、最後は条件の無いものにする。図には「お尻のとき」のように答えの短い名前が出る。それで意味が通じないときは、`say` に言葉を書く（例: `"say": "仙腸関節が陽性のとき"`）
   - 同じ検査を 2 か所で使うときは、点に `label`（図に出す短い名前）と `note`（もう一度調べる理由）を付ける
   - `flow.overview`: おおまかな図の箱と線。点が多いときに書く。無ければ、詳しい図だけになる
   - `alerts`: 途中で気づいた危険なサインの行き先
   - `outcomes`: 終わり。受診・紹介（`refer`）とまとめ（`summary`）
   - `sources`: 出典。実際に開いて確かめたものだけを載せる
2. `symptoms/index.json` に 1 行足す
3. `npm run check:symptoms` と `npm test` を通す

`effects` の書き方:

| 書くもの | いつ | 動く幅 |
|---|---|---|
| `lr`（尤度比）と `source` | 出典に値がある | 値から計算する（`docs/design.md` の表） |
| `lr` と `weak`（理由） | 値はあるが、小さな研究 1 件だけなど | 1 段階まで |
| `dir`（`up`・`down`・`none`）と `why` | 値が無い、または研究で食い違う | 1 段階まで。画面に「未確認」と出る |

検査には `steps` と同じ数以上の動きが要る。新しい動きは `animations.json` に足し、`rig.json` にある関節と場所の名前で書く。`hands`（札）の `who` は `op`（施術者の手）・`self`（本人の動き）・`ask`（確かめること）。`swing` は行って戻る動きの幅で、2 往復する。

## 部位ごとの検査を足すとき

`tests/lower.json` を手本にする。項目は、目的・なぜ分かるか（`explain`）・姿勢・手順・見方・注意・限界・出典・未確認。`redflags` は受診をすすめるサインで、`regions` に書いた部位の検査の前に出る。`npm run check:tests` を通す。

## 施術のデータを直すとき

`care/low-back-pain.json` の `causes` は、症状のデータの `candidates` と同じ `id` を使う。原因を特定できないときの施術は `extra` に置き、症状のデータの `care.undetermined` で指す。

- `needle`（鍼灸）: ねらい・ツボ・刺し方・灸・効果の確かさ・指針・根拠の区分（`level` と、その理由 `levelReason`）・注意・未確認。番号の無い奇穴は `code` を `null` にする
- `manual`（徒手）: ねらい・手技（姿勢・手順・量・中止する反応・動き）・しないこと・効果の確かさ・根拠の区分・未確認
- `exercise`: 運動と助言
- `stop`・`manualStop`・`safety`・`legal`: 始めない場合とやめる場合・徒手をしない状態・安全の決まり・資格の決まり

研究で使われた量や深さは、そのまま「試験で使った値」と書き、すすめる値に言い換えない。効くと言い切る言い方は `npm run check:care` が見つける。

## 骨・筋肉のデータを直すとき

- `id` は URL に入るので変えない。`part` は 3D モデルの中の名前で、変えると部品が見つからなくなる。名前の直しは `ja`・`kana`・`en` だけを変える
- `how` は名前の照合の結果。`direct`（出典に同じ項目がある）・`composed`（親の名前と部分の名前、または番号を組み合わせた）・`none`（確かめられていない。画面に「未確認」と出て、クイズに出ない）
- `cover: true` は、下の筋肉を覆い隠す膜。「表示」で求められたときだけ出す
- 直したら `npm run check:anatomy` で欠けが無いことを確かめる

## ツボを直すとき

361 穴はそろっているので、番号は増やさない。奇穴のように番号の無いツボは、この配列には入れない。

| 項目 | 書くもの |
|---|---|
| `location`・`find` | WHO 標準の位置と、体の上での取り方 |
| `muscle`・`muscleIds` | すぐ下の筋肉。`muscleIds` は `anatomy.json` の筋肉かまとまりの `id` で、図鑑の「近くのツボ」もここから出る |
| `nerve`・`vessel` | すぐ下の神経と血管。`terms.json` に無い神経の名前を書いたら、よみがなを足す |
| `practical`・`study` | 分け方の印。決まりは [docs/points.md](../docs/points.md) |
| `depths` | 刺す深さ。出典があるものだけを、測り方の種類（`kind`: 試験で使った深さ・研究が示した目安・構造までの距離）ごとに書く。1 つの値にまとめない |
| `cautions` | 出典のある注意 |
| `sources`・`unverified` | 出典の `id` と、確かめられなかったこと |

1. 座標は `Acu361` の値を `scene = [x * 0.002, y * 0.002 - 1.71, z * 0.002]` で変換する（`side = "L"` または `"M"`）。直した 2 穴は docs/points.md に書いてある
2. `npm run check:points` で、数・要穴・必須の項目・出典・字のそろえ方を確かめる
3. `npm test` を通す

## クレジット
3D 座標・流注経路は Acu361 v1.0.2（CC BY-SA 4.0 / Z-Anatomy / BodyParts3D 由来）を変換して利用しています。
