// クイズの出題と進行。画面も 3D も知らない。乱数は引数で受け取り、テストで再現できるようにする。
export const MIN_ITEMS = 4;

export function shuffle(items, random = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 選んだ範囲が 4 件に満たないときは、全体から出す。small はその知らせに使う。 */
export function chooseRange(chosen, all) {
  return chosen.length >= MIN_ITEMS ? { items: chosen, small: false } : { items: all, small: chosen.length < all.length };
}

/** 一方がもう一方を含むもの（環椎と頚椎など）は、どちらを答えても間違いとは言い切れない。 */
const overlaps = (a, b) => Boolean(a.parts && b.parts && a.parts.some(p => b.parts.includes(p)));

/** 正解と選択肢。items は { id, label, near, parts? } の配列で、near が同じものを誤答に優先して使う。 */
export function makeQuestion(items, { exclude = null, answerId = null, random = Math.random, choices = MIN_ITEMS } = {}) {
  const pool = items.length > 1 ? items.filter(i => i.id !== exclude) : items;
  const answer = answerId ? items.find(i => i.id === answerId) : pool[Math.floor(random() * pool.length)];
  const used = new Set([answer.label]);
  const wrong = [];
  const others = shuffle(items.filter(i => i.id !== answer.id && !overlaps(i, answer)), random);
  for (const o of [...others.filter(o => o.near === answer.near), ...others.filter(o => o.near !== answer.near)]) {
    if (wrong.length === choices - 1) break;
    if (used.has(o.label)) continue;
    used.add(o.label);
    wrong.push(o);
  }
  return { answer, options: shuffle([answer, ...wrong], random) };
}

/** 1 回のクイズの進行。only を渡すと、その問題だけを順に出す（まちがい直し）。 */
export class QuizGame {
  constructor(items, { only = null, random = Math.random } = {}) {
    Object.assign(this, { items, random, queue: only && [...only], score: 0, total: 0, wrong: new Map(), question: null, picked: null, done: false, hidden: [] });
    this.next();
  }
  /** 次の問題へ。まちがい直しを出し切ったら false。 */
  next() {
    if (this.queue && !this.queue.length) return false;
    this.question = this.queue
      ? makeQuestion(this.items, { answerId: this.queue.shift(), random: this.random })
      : makeQuestion(this.items, { exclude: this.question?.answer.id, random: this.random });
    Object.assign(this, { picked: null, done: false, hidden: [] });
    return true;
  }
  get answer() { return this.question.answer; }
  get right() { return this.done && this.picked.id === this.answer.id; }
  /** まちがい直しの途中では出さない。押すと、まだ答えていない残りが消えてしまうため。 */
  get canRetry() { return this.done && this.wrong.size > 0 && !this.queue?.length; }

  /** 3D で押した部品が、どの答えを指すか。正解に含まれていれば正解とみなす。 */
  itemAt(part) { return this.answer.parts.includes(part) ? this.answer : this.items.find(i => i.parts.includes(part)) ?? null; }
  pick(item) { if (!this.done) this.picked = item; }
  hidePicked() { this.hidden.push(...this.picked.parts); this.picked = null; }
  decide(item = this.picked) {
    if (this.done || !item) return;
    this.picked = item;
    this.done = true;
    this.total += 1;
    if (item.id === this.answer.id) { this.score += 1; this.wrong.delete(this.answer.id); } else this.wrong.set(this.answer.id, this.answer);
  }
}
