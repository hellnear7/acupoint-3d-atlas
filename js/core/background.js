// 背景の要因。痛みの元になっている組織とは別に、痛みに関わっているかもしれないことを調べる。
// どの要因にも、検査の結果で可能性がどれだけ動くかを確かめた数値が無いので、可能性は計算しない。根拠の強さを、4 つの問いに分けて示す。

import { flagsOf } from './flags.js';

/** 根拠を分けて見る 4 つの問い。上の 2 つだけでは、原因とは言えない。 */
export const ASKS = [
  ['together', '腰痛の人に多いか'],
  ['before', '先にある人が、あとで腰痛になりやすいか'],
  ['change', 'そこを変えると、腰痛が減るか'],
  ['mechanism', '仕組みは確かめられているか'],
];
/** 問いへの答え。言葉だけで分かるようにし、色は添えるだけにする。 */
export const MARKS = { yes: 'はい', part: '一部の研究だけ', mixed: '結果が食い違う', no: '差が無い', unknown: '研究が見つからない' };

/** 受診の急ぎ方。急ぐ順。 */
export const URGENCY = ['now', 'today', 'soon', 'plan'];
const byUrgency = (a, b) => URGENCY.indexOf(a.refer.urgency) - URGENCY.indexOf(b.refer.urgency);

export class Background {
  /** data は data/background の中身、symptom は症状のデータ、library は検査の一覧。 */
  constructor(data, symptom, library) {
    this.data = data;
    this.id = symptom.id;
    this.name = symptom.name;
    this.library = library;
    this.sources = new Map([...library.sources, ...data.sources.map(s => [s.id, s])]);
    this.byId = new Map(data.factors.map(f => [f.id, f]));
    this.groups = data.groups.map(g => ({ ...g, factors: data.factors.filter(f => f.group === g.id) }));
    /** 検査の最初に確かめる、受診をすすめるサイン。 */
    this.flags = flagsOf(symptom);
    this.clues = new Map(data.clues.flatMap(g => g.items).map(c => [c.id, c]));
  }
  /** 要因を確かめる検査。検査の一覧にあるものを使い、腰痛との関係での読み方だけを要因の側に持つ。 */
  checksOf(factor) { return factor.checks.map(c => ({ ...c, test: this.library.byId.get(c.test) })); }
  /** 選んだ手がかりに関わる要因。[{ factor, clues }] を、一覧と同じ順（先に聞くものから）に並べる。手がかりの多い順にすると、多いほど怪しいと読める。 */
  match(chosen) {
    const found = new Map();
    for (const id of chosen) for (const f of this.clues.get(id)?.factors ?? []) found.set(f, [...(found.get(f) ?? []), this.clues.get(id)]);
    return this.groups.flatMap(g => g.factors).filter(f => found.has(f.id)).map(factor => ({ factor, clues: found.get(factor.id) }));
  }
  /** 選んだ手がかりのうち、先に受診をすすめるもの。急ぐ順。 */
  refer(chosen) { return [...chosen].map(id => this.clues.get(id)).filter(c => c?.refer).sort(byUrgency); }
  /** 一覧の並びでの、前と次。 */
  beside(id) { const list = this.groups.flatMap(g => g.factors), i = list.indexOf(this.byId.get(id)); return { before: list[i - 1] ?? null, after: list[i + 1] ?? null }; }
}
