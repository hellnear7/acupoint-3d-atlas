// 出題。乱数は引数で受け取り、テストで再現できるようにする。
export function shuffle(items, random = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 1 問を作る。items は { id, label, near } の配列で、near が同じものを誤答に優先して使う。
 * answerId を渡すと、それを正解にする（まちがえた問題をもう一度出すとき）。
 * label が正解と同じものは、見分けがつかないので誤答にしない。
 */
export function makeQuestion(items, { exclude = null, answerId = null, random = Math.random, choices = 4 } = {}) {
  const pool = items.length > 1 ? items.filter(i => i.id !== exclude) : items;
  const answer = answerId ? items.find(i => i.id === answerId) : pool[Math.floor(random() * pool.length)];
  const used = new Set([answer.label]);
  const wrong = [];
  const others = shuffle(items.filter(i => i.id !== answer.id), random);
  for (const o of [...others.filter(o => o.near === answer.near), ...others.filter(o => o.near !== answer.near)]) {
    if (wrong.length === choices - 1) break;
    if (used.has(o.label)) continue;
    used.add(o.label);
    wrong.push(o);
  }
  return { answer, options: shuffle([answer, ...wrong], random) };
}
