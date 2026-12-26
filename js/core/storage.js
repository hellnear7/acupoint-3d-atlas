// お気に入りとメモの保存。形式は前の版と同じで、変えると利用者の記録が読めなくなる。
export const STORAGE_KEY = 'acupoint_3d_atlas_v2';
const OLD_KEYS = ['acupoint_3d_atlas_v1'];

/** 見え方の設定。記録（お気に入りとメモ）とは分けて置く。 */
const VIEW_KEY = 'acupoint_3d_atlas_view';
export function loadView(storage) {
  try { const v = JSON.parse(storage.getItem(VIEW_KEY)); const list = k => (Array.isArray(v?.[k]) ? v[k] : null); return { tiers: list('tiers'), lines: list('lines') }; } catch { return { tiers: null, lines: null }; }
}
export function saveView(storage, { tiers, lines }) {
  try { storage.setItem(VIEW_KEY, JSON.stringify({ tiers: [...tiers], lines: [...lines] })); return true; } catch { return false; }
}

/** 科目の問題の結果。問題の ID から、最後に解いたときの結果（1 が正解、0 がまちがい）を引く。 */
const STUDY_KEY = 'acupoint_3d_atlas_study';
export function loadStudy(storage) {
  try { return { answers: Object.fromEntries(Object.entries(JSON.parse(storage.getItem(STUDY_KEY))?.answers ?? {}).filter(([, v]) => v === 0 || v === 1)) }; } catch { return { answers: {} }; }
}
export function saveStudy(storage, { answers }) {
  try { storage.setItem(STUDY_KEY, JSON.stringify({ answers })); return true; } catch { return false; }
}

const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function loadSaved(storage) {
  for (const key of [STORAGE_KEY, ...OLD_KEYS]) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      return {
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter(c => typeof c === 'string') : [],
        notes: isRecord(parsed.notes) ? parsed.notes : {},
      };
    } catch {
      // 読めない記録は飛ばし、前の版の記録を試す
    }
  }
  return { favorites: [], notes: {} };
}

/** 保存できたら true。容量不足やプライベートブラウズでは false を返し、呼び出し側が画面で知らせる。 */
export function save(storage, { favorites, notes }) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ favorites: [...favorites], notes }));
    return true;
  } catch {
    return false;
  }
}
