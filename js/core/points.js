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
