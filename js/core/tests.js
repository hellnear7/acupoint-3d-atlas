import { flagsOf } from './flags.js';

// 部位ごとの検査の一覧。症状の流れの中にある検査と、一覧だけにある検査を、同じ形にそろえる。
export class TestLibrary {
  /** files は data/tests の中身、symptoms は症状のデータ。regions は並び順。 */
  constructor({ regions }, files, symptoms) {
    this.regions = regions;
    this.sources = new Map([...files, ...symptoms].flatMap(f => f.sources.map(s => [s.id, s])));
    const own = files.flatMap(f => f.tests);
    const inFlow = symptoms.flatMap(s => s.items.filter(i => i.type === 'test').map(i => ({ ...i, region: s.testRegions?.[i.id] ?? null, symptom: { id: s.id, name: s.name } })));
    const at = t => regions.findIndex(r => r.id === t.region);
    this.tests = [...inFlow, ...own].sort((a, b) => at(a) - at(b));
    this.byId = new Map(this.tests.map(t => [t.id, t]));
    // 症状の流れにある受診のサインは、その症状の検査がある部位で出す
    this.redflags = [...files.flatMap(f => f.redflags), ...symptoms.flatMap(s => flagsOf(s).map(f => ({ ...f, regions: [s.region] })))];
  }
  in(region) { return region ? this.tests.filter(t => t.region === region) : this.tests; }
  /** 一覧の並びでの、前と次。 */
  beside(id) { const i = this.tests.indexOf(this.byId.get(id)); return { before: this.tests[i - 1] ?? null, after: this.tests[i + 1] ?? null }; }
  flagsFor(region) { return this.redflags.filter(f => f.regions.includes(region)); }
}
