import { flagsOf } from './flags.js';

// 原因の候補ごとの施術。検査のデータ（候補の名前と説明）と、施術のデータをつなぐ。
export class Care {
  /** symptom は症状のデータ、care は data/care の中身、points は番号からツボを引く表。 */
  constructor(symptom, care, points) {
    this.id = care.id;
    this.name = symptom.name;
    this.data = care;
    this.points = points;
    this.sources = new Map([...symptom.sources, ...care.sources].map(s => [s.id, s]));
    this.flags = flagsOf(symptom);
    this.causes = [...symptom.candidates, ...care.extra].filter(c => care.causes[c.id]).map(c => ({ ...c, ...care.causes[c.id] }));
    this.byId = new Map(this.causes.map(c => [c.id, c]));
  }
  /** 3D に出せるツボ。番号の無いもの（圧痛点など）は、言葉だけで示す。 */
  pointsOf(cause) { return cause.needle.points.filter(p => p.code && this.points.has(p.code)); }
  phases() { return ['始めない', '途中でやめる', '医療機関へつなぐ'].map(phase => ({ phase, items: this.data.stop.filter(s => s.phase === phase) })); }
}
