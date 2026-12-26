# 標準ターミナル ＋ Gemini CLI スタートガイド

## ステップ1：最初だけ入れるもの
1. **Node.js**（LTS版）を入れる（すでに入っていればスキップ）
2. ターミナルで以下を実行して **Gemini CLI** を入れる：
   ```bash
   npm install -g @google/gemini-cli
   ```
   ※GitHub操作をもっと楽にするなら、**GitHub CLI**（`gh`）も入れて `gh auth login` を済ませておくと便利です。

## ステップ2：このフォルダで Gemini CLI を起動する
解凍した `acupoint-3d-atlas` フォルダにターミナルで移動し、`gemini` と打って起動します。
（Macなら、ターミナルに `cd ` と打ってからフォルダをドラッグ＆ドロップ → Enter が一番簡単です）

```bash
cd <解凍した acupoint-3d-atlas フォルダのパス>
gemini
```

## ステップ3：あとは日本語で指示するだけ！
起動したら、最初にたとえばこう言ってみてください：

> このフォルダをGit初期化して、GitHubに `acupoint-3d-atlas` というPublicリポジトリを作ってpushして、GitHub Pagesを有効化する手順を案内して。

### 次回以降の指示の例
- 「WHO標準のツボをあと20穴追加して、ふりがなと西洋医学の根拠も入れてpushして」
- 「Acu361のGLBモデルを遅延読み込みできるように分割して」
- 「今の変更をGitHub Pagesに反映して」

※フォルダ内の `AGENTS.md` を Gemini CLI・Antigravity・Claude Code のどれでも自動で読み込むので、「よみがな」「文字大きめ」「筋肉・骨格デフォルトOFF」などの好みは毎回言い直さなくても引き継がれます。
