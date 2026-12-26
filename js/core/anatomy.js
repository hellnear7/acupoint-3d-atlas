// 骨・筋肉の図鑑データ。部品（part）とまとまり（family）を同じ形の「項目」として扱う。
import { normalize } from './text.js';

export class Anatomy {
  constructor(data) {
    this.regions = data.regions;
    this.items = [];
    this.byKey = new Map();
    this.partById = new Map();
    for (const p of data.parts) this.partById.set(`${p.kind}/${p.id}`, p);
    for (const p of data.parts) this.#add({ ...p, type: 'part', parts: [p.part], members: [p.id] });
    for (const f of data.families) {
      const members = f.members.map(id => this.partById.get(`${f.kind}/${id}`));
      this.#add({ ...f, type: 'family', region: f.region ?? members[0].region, category: members.some(m => m.category === 'muscle') ? 'muscle' : members[0].category, parts: members.map(m => m.part) });
    }
    // 一覧で親の下に並べる関係。1 つの部品の親は 1 つだけ（脊柱起立筋のように、ほかのまとまりと重なるものは親にしない）
    this.parentOf = new Map();
    for (const f of this.items) if (f.type === 'family' && f.nest) for (const id of f.members) this.parentOf.set(`${f.kind}/${id}`, f);
    this.byPart = new Map(data.parts.map(p => [`${p.kind}/${p.part}`, this.get(p.kind, p.id)]));
  }
  #add(item) {
    item.key = `${item.kind}/${item.id}`;
    item.haystack = normalize([item.ja, item.kana, item.en, item.ja.replace(/\s/g, ''), item.kana.replace(/\s/g, ''), ...(item.aliases ?? [])].join(' '));
    this.items.push(item);
    this.byKey.set(item.key, item);
  }
  get(kind, id) { return this.byKey.get(`${kind}/${id}`) ?? null; }
  region(id) { return this.regions.find(r => r.id === id); }
  /** GLB の部品名（左右を除いたもの）から項目を引く。 */
  fromPart(kind, base) { return this.byPart.get(`${kind}/${base}`) ?? null; }
  has(kind, base) { return this.byPart.has(`${kind}/${base}`); }

  search(kind, query, region = null) {
    const q = normalize(query);
    return this.items.filter(i => i.kind === kind && (!region || i.region === region) && (q === '' || i.haystack.includes(q)));
  }

  /** 一覧用に、部位ごと・親子ごとに並べる。 */
  tree(kind, query, region = null) {
    const hit = new Set(this.search(kind, query, region));
    return this.regions.map(r => {
      const rows = [];
      const own = this.items.filter(i => i.kind === kind && i.region === r.id);
      const order = i => ({ muscle: 0, bone: 0, connective: 1, tooth: 1, cavity: 2 })[i.category];
      for (const item of own.sort((a, b) => order(a) - order(b))) {
        if (this.parentOf.has(item.key)) continue;
        const children = item.type === 'family' && item.nest ? item.members.map(id => this.get(kind, id)).filter(c => hit.has(c) || (query === '' ? hit.has(item) : false)) : [];
        if (hit.has(item) || children.length) rows.push({ item, children });
      }
      return { region: r, rows };
    }).filter(g => g.rows.length);
  }

  /** クイズに出す項目。まとまりで覚えるものは、部品ではなくまとまりを出す。名前を照合できていないものは出さない。 */
  quizItems(kind, region = null) {
    return this.items.filter(i => {
      if (i.kind !== kind || (region && i.region !== region) || i.how === 'none') return false;
      if (i.category !== 'muscle' && i.category !== 'bone') return false;
      if (i.type === 'family') return Boolean(i.quiz);
      return Boolean(i.quiz) || !this.parentOf.get(i.key)?.quiz;
    });
  }
}

/** ツボと骨・筋肉のつながり。ツボのデータの muscleIds と nearestBone だけを元にし、両方向が必ず一致する。 */
export class PointLinks {
  constructor(points, anatomy) {
    this.byPoint = new Map();
    this.byItem = new Map();
    const partsToItems = new Map();
    for (const i of anatomy.items) for (const p of i.parts) {
      const k = `${i.kind}/${p}`;
      partsToItems.set(k, [...(partsToItems.get(k) ?? []), i]);
    }
    for (const p of points) {
      const muscles = (p.muscleIds ?? []).map(id => anatomy.get('muscle', id)).filter(Boolean);
      const bone = p.nearestBone ? anatomy.fromPart('bone', p.nearestBone.replace(/\.[lr]$/, '')) : null;
      this.byPoint.set(p.code, { muscles, bone });
      const touched = new Set([...muscles, bone].filter(Boolean).flatMap(i => i.parts.flatMap(part => partsToItems.get(`${i.kind}/${part}`))));
      for (const i of touched) this.byItem.set(i.key, [...(this.byItem.get(i.key) ?? []), p]);
    }
  }
  forPoint(code) { return this.byPoint.get(code); }
  forItem(item) { return this.byItem.get(item.key) ?? []; }
}
