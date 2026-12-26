// ツボの絞り込み。画面を知らない純粋な関数。
import { normalize } from './text.js';

/**
 * ツボの分け方。1 つのツボが「実務」と「試験・教育」の両方に入ることがある。
 * どれに入るかの決まりと出典は docs/points.md。試験の範囲は 361 穴すべてで、「そのほか」も出題される。
 */
export const TIERS = [
  { id: 'practical', name: '実務でよく使う', short: '実務' },
  { id: 'study', name: '試験・教育で重視', short: '試験・教育' },
  { id: 'rest', name: 'そのほか', short: 'そのほか' },
];
export const tiersOf = p => (p.practical || p.study ? ['practical', 'study'].filter(t => p[t]) : ['rest']);
/** 出す設定になっているか。入っている分け方のどれか 1 つでもオンなら出す。 */
export const inTiers = (p, tiers) => tiersOf(p).some(t => tiers.has(t));

export const emptyFilter = () => ({
  search: '', effects: new Set(), effectLogic: 'OR', groups: new Set(), regions: new Set(), evidence: new Set(),
  meridians: null, favoritesOnly: false,
});

export function isFiltering(f) {
  return f.search.trim() !== '' || f.effects.size > 0 || f.groups.size > 0 || f.regions.size > 0 ||
    f.evidence.size > 0 || f.favoritesOnly || f.meridians !== null;
}

const FORBID = /行わない|刺さない|禁じ|禁止|禁忌|厳禁/;
/** 注意の並び。「行わない」と書くものを先に置く。畳んだ中に入ると、残りの文だけで判断されてしまうため。must は、必ず見せる数。 */
export function cautionsOf(p) {
  const all = [p.caution, ...(p.cautions ?? []).map(c => c.text)].filter(Boolean), first = all.filter(t => FORBID.test(t));
  return { list: [...first, ...all.filter(t => !first.includes(t))], must: first.length };
}

/** なぜその分け方に入るか。 */
export function tierReason(p) {
  const why = [];
  if (p.practical) why.push('日本の調査か、比べた試験でよく使われている');
  if (p.study) why.push(p.groups.some(g => g !== '交会穴') ? '要穴' : '教育で重視される一覧にある');
  return why.length ? `${why.join('。')}。` : 'よく使うツボと、要穴などの一覧には入らない。国家試験の範囲には入る。';
}

/** 名指しで探しているか。このときは、分け方のオンオフで消しているツボも出す。 */
export const isNaming = f => f.search.trim() !== '' || f.groups.size > 0 || f.favoritesOnly;

/** meridians が null のときは全経絡が対象。tiers は出す分け方で、渡さなければすべて。 */
export function filterPoints(points, f, { meridianById, favorites, tiers = null }) {
  const q = normalize(f.search), narrow = tiers && !isNaming(f);
  const found = points.filter(p => {
    if (narrow && !inTiers(p, tiers)) return false;
    if (f.meridians && !f.meridians.has(p.meridian)) return false;
    if (f.favoritesOnly && !favorites.has(p.code)) return false;
    if (f.regions.size && !f.regions.has(p.region)) return false;
    if (f.evidence.size && !f.evidence.has(p.evidence)) return false;
    // 「五兪穴」を選ぶと「五兪穴(合穴)」なども当たる
    if (f.groups.size && ![...f.groups].some(g => p.groups.some(pg => pg.startsWith(g)))) return false;
    if (f.effects.size) {
      const has = e => p.effects.includes(e);
      if (!(f.effectLogic === 'AND' ? [...f.effects].every(has) : [...f.effects].some(has))) return false;
    }
    if (!q) return true;
    const m = meridianById.get(p.meridian);
    return normalize([
      p.code, p.name, p.kana, p.region, p.location, p.desc, p.muscle, p.nerve, p.vessel, p.evidence, p.western,
      m.name, m.short, ...p.effects, ...p.groups,
    ].join(' ')).includes(q);
  });
  if (!q) return found;
  // 番号か名前が当たったツボを先に出す。説明の文章に出てくるだけのツボは、そのあと
  const rank = p => { const own = [p.code, p.name, p.kana].map(normalize); return own.includes(q) ? 0 : own.some(x => x.includes(q)) ? 1 : 2; };
  return found.map(p => [rank(p), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

/**
 * 選んだ症状と言葉が重なる、別の症状。「しびれ」だけを選んだ人に「めまい・しびれ」もあることを知らせる。
 * count は、足すと新しく見つかるツボの数。
 */
export function relatedEffects(points, chosen) {
  if (!chosen.size) return [];
  const words = [...chosen].flatMap(e => e.split('・'));
  const all = [...new Set(points.flatMap(p => p.effects))].filter(e => !chosen.has(e) && e.split('・').some(w => words.some(c => w.includes(c) || c.includes(w))));
  return all.map(effect => ({ effect, count: points.filter(p => p.effects.includes(effect) && !p.effects.some(e => chosen.has(e))).length })).filter(x => x.count > 0);
}
