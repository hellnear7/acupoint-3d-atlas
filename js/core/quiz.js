// クイズの出題と進行。画面も 3D も知らない。乱数は引数で受け取り、テストで再現できるようにする。
const CHOICES = 4;

export function shuffle(items, random = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 一方がもう一方を含むもの（環椎と頚椎など）は、どちらを答えても間違いとは言い切れない。 */
const overlaps = (a, b) => a.parts.some(p => b.parts.includes(p));

/**
 * 正解の選択肢。誤答は、選んだ範囲（items）の近いもの、範囲の残り、範囲の外（others）の順に使う。
 * 範囲が 4 件に満たなくても、範囲の外のものを問題にはしない。
 */
export function makeOptions(answer, items, others = [], random = Math.random) {
  const used = new Set([answer.label]);
  const wrong = [];
  const usable = list => shuffle(list.filter(i => i.id !== answer.id && !overlaps(i, answer)), random);
  const inside = usable(items);
  for (const o of [...inside.filter(o => o.near === answer.near), ...inside.filter(o => o.near !== answer.near), ...usable(others)]) {
    if (wrong.length === CHOICES - 1) break;
    if (used.has(o.label)) continue;
    used.add(o.label);
    wrong.push(o);
  }
  return shuffle([answer, ...wrong], random);
}

/** 1 回のクイズの進行。items は { id, label, near, parts } の配列。only を渡すと、その問題だけを順に出す（まちがい直し）。 */
export class QuizGame {
  constructor(items, { others = [], only = null, random = Math.random } = {}) {
    Object.assign(this, { items, others, random, queue: only && [...only], score: 0, total: 0, wrong: new Map(), answer: null, options: [], picked: null, done: false, hidden: [] });
    this.next();
  }
  /** 次の問題へ。まちがい直しを出し切ったら false。 */
  next() {
    if (this.queue && !this.queue.length) return false;
    if (this.queue) {
      const id = this.queue.shift();
      this.answer = this.items.find(i => i.id === id);
    } else {
      const pool = this.items.length > 1 ? this.items.filter(i => i !== this.answer) : this.items;
      this.answer = pool[Math.floor(this.random() * pool.length)];
    }
    this.options = makeOptions(this.answer, this.items, this.others, this.random);
    Object.assign(this, { picked: null, done: false, hidden: [] });
    return true;
  }
  get right() { return this.done && this.picked?.id === this.answer.id; }
  get left() { return this.queue?.length ?? null; }

  /** 3D で押した部品が、範囲の中のどれを指すか。正解に含まれていれば正解とみなす。 */
  itemAt(part) { return this.answer.parts.includes(part) ? this.answer : this.items.find(i => i.parts.includes(part)) ?? null; }
  /** outside が付いたもの（出題の範囲の外）も選べるが、隠すためだけで、答えにはできない。 */
  pick(item) { if (!this.done) this.picked = item; }
  get canDecide() { return !this.done && Boolean(this.picked) && !this.picked.outside; }
  hidePicked() { this.hidden.push(...this.picked.parts); this.picked = null; }
  unhide() { this.hidden = []; }

  decide(item = this.picked) {
    this.pick(item);
    if (this.canDecide) this.#finish();
  }
  /** 答えを見る。まちがえた問題と同じく、あとでやり直せるようにする。 */
  giveUp() { if (!this.done) { this.picked = null; this.#finish(); } }
  #finish() {
    this.done = true;
    this.total += 1;
    if (this.right) { this.score += 1; this.wrong.delete(this.answer.id); } else this.wrong.set(this.answer.id, this.answer);
  }
}
