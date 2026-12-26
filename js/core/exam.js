// 症状から原因の候補を絞る練習の、流れと可能性の計算。画面も 3D も知らない。
//
// 覚えておくのは「どの手順で何と答えたか」の列だけ。可能性は毎回この列から計算し直すので、
// 前の手順に戻るときは列を短くするだけで済み、答える順番で結果が変わることもない。

export const LEVELS = ['低い', 'やや低い', 'どちらとも言えない', 'やや高い', '高い'];
export const NO_CLUE = '手がかりなし';

/** 尤度比から動く幅を決める。1 つの検査で 2 段階より大きくは動かさない。 */
export function stepFromRatio(lr) {
  if (lr >= 5) return 2;
  if (lr >= 2) return 1;
  if (lr > 0.5) return 0;
  if (lr > 0.2) return -1;
  return -2;
}

/** 1 つの答えが、1 つの候補を何段階動かすか。根拠が弱いものは weak に理由が書いてあり、1 段階までにする。 */
export function stepOf(effect) {
  const raw = effect.lr !== undefined ? stepFromRatio(effect.lr) : { up: 1, down: -1, none: 0 }[effect.dir];
  return effect.lr === undefined || effect.weak ? Math.sign(raw) * Math.min(1, Math.abs(raw)) : raw;
}

export class Exam {
  /** animations は検査の動きの一覧（data/animations.json）。計算には使わない。 */
  constructor(data, animations = {}) {
    this.data = data;
    this.animations = animations;
    this.nodes = new Map(data.flow.nodes.map(n => [n.id, n]));
    this.items = new Map(data.items.map(i => [i.id, i]));
    this.candidates = new Map(data.candidates.map(c => [c.id, c]));
    this.sources = new Map(data.sources.map(s => [s.id, s]));
    this.outcomes = new Map(data.outcomes.map(o => [o.id, o]));
  }
  node(id) { return this.nodes.get(id) ?? null; }
  /** 手順か行き先の、画面に出す名前。同じ検査を 2 か所で使うときは、点に付けた短い名前を使う。 */
  label(id) { return this.node(id)?.label ?? this.item(id)?.label ?? this.outcomes.get(id).name; }
  animation(item) { return item.animation ? this.animations[item.animation] ?? null : null; }
  item(nodeId) { return this.items.get(this.node(nodeId)?.item) ?? null; }
  answer(nodeId, answerId) { return this.item(nodeId)?.answers.find(a => a.id === answerId) ?? null; }

  /**
   * この点から出る道の一覧。[{ answer, to, when, say, rest }]
   * 行き先は、それまでの答えで変わることがある（when: { node, answer } の答えを選んでいたときだけ通る道）。say は、図に出す条件の言葉。rest は、どの when にも合わなかったときの道。
   * path を渡すと、もう答えた手順に照らして、通れる道だけにする。まだ答えていない条件は、どちらもあり得るものとして残す。
   */
  routes(id, path = []) {
    return Object.entries(this.node(id)?.next ?? {}).flatMap(([answer, next]) => {
      const all = [next].flat().map(n => (typeof n === 'string' ? { to: n } : n)), open = [];
      for (const r of all) {
        const said = r.when && path.find(s => s.node === r.when.node);
        if (said && said.answer !== r.when.answer) continue;
        open.push({ answer, to: r.to, when: r.when ?? null, say: r.say ?? null, rest: !r.when && all.length > 1 });
        if (!r.when || said) break;
      }
      return open;
    });
  }
  /** 答えの先の点。before は、その手順より前の答えの列。 */
  next(id, answer, before) {
    const said = w => before.some(s => s.node === w.node && s.answer === w.answer), next = this.node(id)?.next[answer];
    return Array.isArray(next) ? next.find(r => !r.when || said(r.when))?.to : next;
  }

  /** 答えの列から、通った点と今いる点を求める。path は [{ node, answer }]。 */
  walk(path) {
    let at = this.data.flow.start;
    const visited = [];
    for (const [i, step] of path.entries()) {
      if (step.node !== at) throw new Error(`手順の並びがおかしい: ${step.node}（今は ${at}）`);
      visited.push(at);
      at = step.alert ?? this.next(at, step.answer, path.slice(0, i));
      if (!at) throw new Error(`行き先が無い: ${step.node} / ${step.answer}`);
    }
    return { visited, at, outcome: this.outcomes.get(at) ?? null };
  }

  /** 答えを足す。途中の手順の答えを変えると、そこから先の答えは消える。 */
  answerAt(path, index, answer) { return [...path.slice(0, index), { node: this.walk(path.slice(0, index)).at, answer }]; }
  /** どの手順からでも、危険なサインに気づいたら受診・紹介へ進む。 */
  alertAt(path, index, outcome) { return [...path.slice(0, index), { node: this.walk(path.slice(0, index)).at, alert: outcome }]; }

  /** 候補ごとの可能性。支える所見・反する所見も返す。 */
  likelihood(path) {
    const result = new Map([...this.candidates.keys()].map(id => [id, { score: 0, supports: [], opposes: [], neutral: [] }]));
    for (const step of path) {
      const a = step.answer && this.answer(step.node, step.answer);
      for (const e of a?.effects ?? []) {
        const r = result.get(e.candidate), move = stepOf(e);
        r.score += move;
        (move > 0 ? r.supports : move < 0 ? r.opposes : r.neutral).push({ node: step.node, type: this.item(step.node).type, item: this.item(step.node).name, answer: a.label, move, effect: e });
      }
    }
    for (const r of result.values()) Object.assign(r, this.#level(r));
    return result;
  }
  #level({ score, supports, opposes, neutral }) {
    if (!supports.length && !opposes.length && !neutral.length) return { level: null, label: NO_CLUE };
    // 1 つの所見だけで「高い」「低い」にしない
    const top = supports.length >= 2 ? 2 : 1, bottom = opposes.length >= 2 ? -2 : -1;
    const level = Math.max(bottom, Math.min(top, score));
    return { level, label: LEVELS[level + 2] };
  }

  /** 最後の答えで、何がどう変わったか。 */
  lastChange(path) {
    if (!path.length) return null;
    const last = path.at(-1), before = this.likelihood(path.slice(0, -1)), after = this.likelihood(path);
    const effects = this.answer(last.node, last.answer)?.effects ?? [];
    return {
      item: this.item(last.node), answer: this.answer(last.node, last.answer),
      changes: effects.map(e => ({ candidate: this.candidates.get(e.candidate), effect: e, move: stepOf(e), from: before.get(e.candidate).label, to: after.get(e.candidate).label })),
    };
  }

  /**
   * まとめ。likely は、検査の所見に支えられて「やや高い」以上になった候補。1 つも無ければ「特定できない」。
   * 問診の答えだけで上がった候補は hints に分ける。検査で何も出ていないのに、原因の候補が残ったように見せないため。
   */
  summary(path) {
    const all = [...this.likelihood(path)].map(([id, r]) => ({ candidate: this.candidates.get(id), ...r }));
    const by = f => all.filter(f).sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || b.supports.length - a.supports.length);
    const tested = r => r.supports.some(s => s.type === 'test');
    const likely = by(r => r.level >= 1 && tested(r));
    return { likely, hints: by(r => r.level >= 1 && !tested(r)), unlikely: by(r => r.level !== null && r.level < 0).reverse(), open: by(r => r.level === 0), untouched: by(r => r.level === null), undetermined: likely.length === 0 };
  }
}
