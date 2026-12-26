// ツボの絞り込み。画面を知らない純粋な関数。
import { normalize } from './text.js';

export const emptyFilter = () => ({
  search: '', effects: new Set(), effectLogic: 'OR', groups: new Set(), regions: new Set(), evidence: new Set(),
  meridians: null, favoritesOnly: false,
});

export function isFiltering(f) {
  return f.search.trim() !== '' || f.effects.size > 0 || f.groups.size > 0 || f.regions.size > 0 ||
    f.evidence.size > 0 || f.favoritesOnly || f.meridians !== null;
}

/** meridians が null のときは全経絡が対象。 */
export function filterPoints(points, f, { meridianById, favorites }) {
  const q = normalize(f.search);
  return points.filter(p => {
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
