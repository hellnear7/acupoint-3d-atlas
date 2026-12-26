// 科目の学習: 科目と単元の地図、問題の選び方、1 回分の進行。画面も保存先も知らない。
import { shuffle } from './quiz.js';

export class Study {
  /** index は data/study/index.json。中身のファイルは、開いた科目だけを add で足す。 */
  constructor(index) {
    this.exam = index.exam;
    this.sources = new Map(index.sources.map(s => [s.id, s]));
    this.subjects = index.subjects;
    this.byId = new Map(index.subjects.map(s => [s.id, s]));
    this.files = new Map();
    this.drawings = new Map();
  }
  add(id, file) {
    const subject = this.byId.get(id), byUnit = new Map(file.units.map(u => [u.id, u]));
    this.files.set(id, { sources: new Map(file.sources.map(s => [s.id, s])), units: subject.units.map(u => ({ ...u, ...byUnit.get(u.id), subject })) });
  }
  has(id) { return this.files.has(id); }
  /** 図のファイルは、要点とは別に足す。読めなくても、要点と問題は使える。 */
  addFigures(id, file) { this.drawings.set(id, file.figures); }
  figures(id, unitId) { return this.drawings.get(id)?.filter(f => f.unit === unitId) ?? []; }
  /** 図があるのに、まだ読めていない科目か。 */
  lacksFigures(id) { return Boolean(this.byId.get(id).figures) && !this.drawings.has(id); }
  units(id) { return this.files.get(id).units; }
  unit(id, unitId) { return this.files.get(id)?.units.find(u => u.id === unitId) ?? null; }
  source(id, sourceId) { return this.files.get(id).sources.get(sourceId); }
  /** 問題。どの単元のものかを付けて返す。 */
  questions(id, unitId = null) { return this.units(id).filter(u => !unitId || u.id === unitId).flatMap(u => u.questions.map(q => ({ ...q, unit: u }))); }
  beside(id, unitId) { const list = this.byId.get(id).units, i = list.findIndex(u => u.id === unitId); return { before: list[i - 1] ?? null, after: list[i + 1] ?? null }; }
}

/** 単元か科目の、正解した数と全部の数。answers は、問題の ID から最後の結果（1 か 0）を引く表。 */
export function progress(units, answers) {
  let right = 0, wrong = 0, all = 0;
  for (const u of units) for (let i = 1; i <= u.count; i++) { all++; const a = answers[`${u.id}-q${i}`]; if (a === 1) right++; else if (a === 0) wrong++; }
  return { right, wrong, all };
}

/** 筋肉の表から作った問題の、これまでの結果。表を読まなくても数えられるように、ID だけを見る。 */
export function muscleTally(answers) {
  const mine = Object.entries(answers).filter(([id]) => id.startsWith('muscle-')), right = mine.filter(([, v]) => v === 1).length;
  return { right, wrong: mine.length - right };
}

/** 出す順: 前にまちがえた問題 → まだ解いていない問題 → 正解した問題。同じ仲間の中は混ぜる。 */
export function pickQuestions(questions, answers, limit, random = Math.random) {
  const group = q => ({ 0: 0, 1: 2 })[answers[q.id]] ?? 1;
  const chosen = shuffle(questions, random).sort((a, b) => group(a) - group(b)).slice(0, limit);
  return shuffle(chosen, random);
}

/** limit 問を、本番の問題数の割合で科目に分ける。端数は大きい順に配る。 */
export function share(subjects, limit) {
  const total = subjects.reduce((n, s) => n + s.questions, 0);
  const rows = subjects.map(s => ({ id: s.id, exact: (s.questions / total) * limit })).map(r => ({ ...r, n: Math.floor(r.exact) }));
  let left = limit - rows.reduce((n, r) => n + r.n, 0);
  for (const r of [...rows].sort((a, b) => b.exact - b.n - (a.exact - a.n))) { if (left-- <= 0) break; r.n++; }
  return new Map(rows.map(r => [r.id, r.n]));
}

const ASK = { nerve: ['支配する神経', 'を'], origin: ['起始', 'の'], insertion: ['停止', 'の'] };
const RUN = 4;
/** 2 つの答えに、同じ言葉（続けて 4 字以上、または同じ神経）があるか。あれば、どちらも正しいと読めるおそれがある。 */
export function alike(kind, a, b) {
  if (kind === 'nerve') { const words = x => x.replace(/（[^）]*）/g, '').split(/[・、]/).map(w => w.trim()).filter(Boolean); return words(a).some(w => words(b).some(v => v.includes(w) || w.includes(v))); }
  for (let i = 0; i + RUN <= a.length; i++) if (!/[、。・（）]/.test(a.slice(i, i + RUN)) && b.includes(a.slice(i, i + RUN))) return true;
  return false;
}
/**
 * 筋肉の表から、神経・起始・停止を問う問題を作る。まちがいの選択肢は、近い場所のほかの筋肉から取る。
 * muscles は { id, name, region, nerve, origin, insertion, action, sources } の並び。まぎらわしくない選択肢が 3 つそろわない問題は作らない。
 */
export function muscleQuestions(muscles, random = Math.random) {
  return muscles.flatMap(m => Object.entries(ASK).map(([kind, [word, to]]) => {
    const others = shuffle(muscles.filter(x => x !== m), random).sort((a, b) => (b.region === m.region) - (a.region === m.region)), choices = [m[kind]];
    for (const x of others) if (choices.length < 4 && choices.every(c => !alike(kind, c, x[kind]))) choices.push(x[kind]);
    return choices.length < 4 ? null : { id: `muscle-${m.id}-${kind}`, muscle: m.id, q: `${m.name}${to}${word}はどれか。`, choices, why: `${m.name}: 起始は${m.origin}。停止は${m.insertion}。神経は${m.nerve}。作用は${m.action}。`, sources: m.sources };
  })).filter(Boolean);
}

/** 1 回分の問題。データの選択肢は先頭が正解なので、出すときに並べ替える。 */
export class Drill {
  constructor(questions, { random = Math.random } = {}) {
    Object.assign(this, { questions, random, at: -1, score: 0, total: 0, wrong: [], picked: null, options: [], over: false });
    this.next();
  }
  get question() { return this.questions[this.at]; }
  get done() { return this.picked !== null; }
  get right() { return Boolean(this.picked?.right); }
  get left() { return this.questions.length - this.at - 1; }
  /** 1 問でも答えていて、まだ終わっていない。 */
  get going() { return this.total > 0 && !this.over; }
  /** 続きから始めるときの、何問目か。答え終わった問題の次。 */
  get resumeAt() { return Math.min(this.at + (this.done ? 2 : 1), this.questions.length); }
  /** 全部に答えたが、まだ結果を見ていない。 */
  get finished() { return this.done && this.left <= 0; }
  next() {
    if (this.left <= 0) { this.over = true; return false; }
    this.at++;
    this.picked = null;
    this.options = shuffle(this.question.choices.map((text, i) => ({ text, right: i === 0 })), this.random);
    return true;
  }
  answer(option) {
    if (this.done) return;
    this.picked = option;
    this.total++;
    if (option.right) this.score++; else this.wrong.push(this.question);
  }
  /** 答えを見る。まちがいと同じに数える。 */
  giveUp() { this.answer({ right: false, shown: true }); }
}
