// 文章の中の名前を見つけ、よみがなを付けるための切り分け。長い名前を優先する（「大腿神経」より「外側大腿皮神経」）。
export class Kana {
  constructor(terms) {
    // 図鑑の名前は「頚」、説明の文章は「頸」。どちらの字でも同じよみがなを付ける
    this.terms = new Map([...terms].flatMap(([name, kana]) => [...new Set([name, name.replace(/頚/g, '頸'), name.replace(/頸/g, '頚')])].map(n => [n, kana])));
    const keys = [...this.terms.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    this.pattern = keys.length ? new RegExp(`(${keys.join('|')})`) : null;
  }
  /** [{ text, kana }] に分ける。同じ名前には最初の 1 回だけよみがなを付ける。seen を渡すと、いくつかの文章を通して 1 回だけにする。 */
  split(text, seen = new Set()) {
    const parts = this.pattern ? text.split(this.pattern) : [text];
    return parts.filter(Boolean).map(t => {
      const kana = this.terms.get(t);
      if (!kana || seen.has(t)) return { text: t };
      seen.add(t);
      return { text: t, kana };
    });
  }
}
