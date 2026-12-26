// 科目の図を確かめる。必須の項目、文字のはみ出しと重なり、つながり、元にした要点や表が変わっていないか。
// 要点や表を直したときは、図の中身を見直してから、node scripts/check-figures.mjs --stamp <図の ID> … で、見直した図だけに印を付け直す。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TONES, inspect, layout } from '../js/core/figure.js';
import { loadStudy } from './check-study.mjs';

const at = p => new URL(`../${p}`, import.meta.url);
const load = p => JSON.parse(readFileSync(at(p), 'utf8'));
const PARTS = ['use', 'path', 'line', 'rect', 'circle', 'glow', 'text', 'tag', 'box', 'group'];
const KEYS = ['id', 'unit', 'title', 'lead', 'height', 'boxes', 'ring', 'chart', 'scale', 'back', 'parts', 'states', 'steps', 'pick', 'key', 'warns', 'notes', 'words', 'from', 'stamp'];
const PART_KEYS = ['t', 'id', 'in', 'on', 'move', 'play', 'tone', 'fill', 'w', 'h', 'dash', 'at', 'pts', 'smooth', 'arrow', 'flow', 'under', 'size', 'r', 'text', 'sub', 'anchor', 'bold', 'pill', 'shape', 'scale', 'flip', 'parts', 'd'];
const PROMISE = /治ります|完治|必ず(治|効)|確実に(治|効)|特効|万能薬/;

export const loadShapes = () => load('data/study/figures/shapes.json').shapes;
/** 科目の ID → 図のファイル。図の無い科目は入らない。 */
export const loadFigures = index => Object.fromEntries(index.subjects.filter(s => s.figures).map(s => [s.id, load(`data/study/${s.figures}`)]));

const unitOf = (files, id) => Object.values(files).flatMap(f => f.units).find(u => u.id === id) ?? null;
/** 図の元。自分の単元と、あれば、ほかの単元（from.also）。 */
const basisOf = f => { const { also = [], ...own } = f.from ?? {}; return [{ unit: f.unit, ...own }, ...also]; };
/** 図の元にした要点・表・用語の中身から作る印。中身が変わると、印も変わる。 */
export function stampOf(figure, files) {
  const basis = basisOf(figure).map(({ unit: id, points = [], tables = [], terms = [] }) => {
    const unit = unitOf(files, id);
    return [points.map(n => unit.points[n - 1].text), tables.map(n => { const { title, head, rows } = unit.tables[n - 1]; return { title, head, rows }; }), terms.map(n => unit.terms.find(x => x.name === n).text)];
  });
  return createHash('sha256').update(JSON.stringify(basis)).digest('hex').slice(0, 10);
}
/** 元が変わった図の ID。 */
export const staleFigures = (figures, files) => Object.values(figures).flatMap(f => f.figures).filter(f => f.stamp !== stampOf(f, files)).map(f => f.id);
/** 見直した図（ids）だけに、印を付け直す。ほかの図は、元が変わっていても古い印のまま残し、点検で気づけるようにする。 */
export function restamp(file, files, ids) {
  const mine = file.figures.filter(f => ids.includes(f.id));
  for (const f of mine) f.stamp = stampOf(f, files);
  return mine.length;
}
const isTree = v => v && typeof v === 'object';
/** 図のファイルの書き方。部品や状態は 1 つを 1 行にして、直した所が差分で分かるようにする。 */
export function print(value, depth = 0) {
  const pad = ' '.repeat(depth + 1), wrap = ([open, close], rows) => `${open}\n${rows.map(r => pad + r).join(',\n')}\n${' '.repeat(depth)}${close}`;
  const flat = v => (Array.isArray(v) ? `[${v.map(flat).join(', ')}]` : isTree(v) ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}`).join(', ')} }` : JSON.stringify(v));
  // 部品の並びを持つもの（図・まとまり・型）だけを開く
  const opens = v => isTree(v) && Object.values(v).some(x => Array.isArray(x) && x.some(y => isTree(y) && !Array.isArray(y)));
  if (Array.isArray(value)) return value.some(v => isTree(v) && !Array.isArray(v)) ? wrap('[]', value.map(v => (opens(v) ? print(v, depth + 1) : flat(v)))) : flat(value);
  return opens(value) ? wrap('{}', Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${isTree(v) ? print(v, depth + 1) : JSON.stringify(v)}`)) : flat(value);
}
const deep = parts => parts.flatMap(p => [p, ...(p.parts ? deep(p.parts) : [])]);

export function checkFigures({ index, files }, figures, shapes) {
  const problems = [], bad = (ok, text) => { if (!ok) problems.push(text); };
  const seen = new Set();
  for (const s of index.subjects) if (s.figures) {
    const file = figures[s.id];
    bad(file.id === s.id && file.figures.length > 0, `${s.id}: 図のファイルの ID が違うか、図が無い`);
    for (const f of file.figures) {
      const unit = files[s.id].units.find(u => u.id === f.unit), name = f.id;
      if (!unit) { problems.push(`${name}: 単元 ${f.unit} が無い`); continue; }
      bad(!seen.has(name) && name.startsWith(`${f.unit}-`), `${name}: ID が重なっているか、単元の ID で始まっていない`);
      seen.add(name);
      bad(f.title && f.lead && f.title.length <= 26, `${name}: 題名（26 字まで）か、何を見る図かの説明が無い`);
      for (const k of Object.keys(f)) bad(KEYS.includes(k), `${name}: 項目 ${k} は無い`);
      bad(['warns', 'notes', 'words'].every(k => (f[k] ?? []).every(Boolean)), `${name}: 空の注意か注がある`);
      bad(f.words?.length > 0, `${name}: 言葉での説明が無い`);
      const real = basisOf(f).every(({ unit: id, points = [], tables = [], terms = [] }) => {
        const u = unitOf(files, id);
        return u && points.length + tables.length + terms.length > 0 && points.every(i => u.points[i - 1]) && tables.every(i => u.tables?.[i - 1]) && terms.every(t => u.terms.some(x => x.name === t));
      });
      bad(real, `${name}: 元にした要点・表・用語の番号が正しくない`);
      if (real) bad(f.stamp === stampOf(f, files), `${name}: 元にした要点・表・用語が変わっている。図の中身を見直して --stamp を付け直す`);
      const states = new Set((f.states ?? []).map(x => x.id));
      bad(states.size === (f.states?.length ?? 0) && (f.states ?? []).every(x => x.label && x.text), `${name}: 状態の ID が重なっているか、名前か説明が無い`);
      const list = f.states ?? [], asides = list.filter(x => x.aside);
      bad(!f.steps || (list[0]?.id === 'all' && list[0].dim === false && list.length - asides.length > 2), `${name}: 順に送る図は、どこも薄くしない「全体」（all）から始め、そのあとに 2 段以上が要る`);
      bad(f.steps ? asides.every((x, i) => list.at(i - asides.length) === x) : !asides.length, `${name}: 順番の外（aside）は、順に送る図の最後に置く`);
      const lost = [f.boxes, f.ring].filter(Boolean).flatMap(k => (k.links ?? []).flatMap(l => [l.from, l.to]).filter(id => !k.items.some(i => i.id === id)));
      if (lost.length) { problems.push(`${name}: 矢印のつなぎ先 ${lost.join('・')} が無い`); continue; }
      for (const p of deep([...(f.back ?? []), ...(f.parts ?? [])])) for (const k of Object.keys(p)) bad(PART_KEYS.includes(k), `${name}: 部品の項目 ${k} は無い`);
      const { parts, height } = layout(f), all = deep(parts);
      bad(height > 60 && height <= 620, `${name}: 高さが ${height}（60〜620 にする）`);
      for (const p of all) {
        bad(PARTS.includes(p.t), `${name}: 部品 ${p.t} は無い`);
        bad(!p.tone || TONES.includes(p.tone), `${name}: 色 ${p.tone} は無い`);
        if (p.t === 'use') bad(shapes[p.shape], `${name}: 形 ${p.shape} が無い`);
        for (const x of [...(p.in ?? []), ...(p.on ?? []), ...Object.keys(p.move ?? {}), ...Object.keys(p.play ?? {})]) bad(states.has(x), `${name}: 状態 ${x} が無い`);
      }
      for (const k of f.key ?? []) bad(k.text && TONES.includes(k.tone) && (k.in ?? []).every(x => states.has(x)), `${name}: 凡例「${k.text}」の色か状態が正しくない`);
      // 状態を切り替えても、何も変わらない図を見つける。「全体」（all）は、変わらなくてよい
      for (const x of states) bad(x === 'all' || all.some(p => p.in?.includes(x) || p.on?.includes(x) || p.move?.[x]), `${name}: 状態 ${x} で変わるものが無い`);
      for (const p of inspect(f)) problems.push(`${name}: ${p}`);
      bad(!PROMISE.test(JSON.stringify(f)), `${name}: 言い切る言い方がある`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const study = loadStudy(), ids = process.argv.slice(2).filter(a => !a.startsWith('--'));
  if (process.argv.includes('--stamp')) {
    if (!ids.length) {
      console.log(`見直した図の ID を書く。元が変わっている図: ${staleFigures(loadFigures(study.index), study.files).join(' ') || 'なし'}`);
      process.exit(1);
    }
    for (const s of study.index.subjects) if (s.figures) {
      const path = at(`data/study/${s.figures}`), file = JSON.parse(readFileSync(path, 'utf8'));
      if (restamp(file, study.files, ids)) writeFileSync(path, `${print(file)}\n`);
    }
  }
  const figures = loadFigures(study.index), problems = checkFigures(study, figures, loadShapes());
  for (const s of study.index.subjects) if (figures[s.id]) console.log(`${s.name}: 図 ${figures[s.id].figures.length} 枚（${new Set(figures[s.id].figures.map(f => f.unit)).size} / ${s.units.length} 単元）`);
  console.log(`欠け・はみ出し・重なり・元の要点とのずれ: ${problems.length} 件`);
  problems.forEach(p => console.log(`  - ${p}`));
  process.exit(problems.length ? 1 : 0);
}
