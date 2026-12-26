// 背景の要因のデータを確かめる。必須の項目、根拠の強さの 4 つの問い、手がかりのつながり、検査とツボの番号、出典、言い方。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ASKS, Background, MARKS, URGENCY } from '../js/core/background.js';
import { TestLibrary } from '../js/core/tests.js';
import { loadPoints } from './check-care.mjs';
import { checkSources } from './check-common.mjs';
import { DECIDE } from './check-symptoms.mjs';
import { loadLessons } from './check-lessons.mjs';
import { loadTests } from './check-tests.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
/** 効くと言い切る言い方と、背景の要因を原因と決めつける言い方。 */
const CLAIM = /治ります|完治|必ず(治|効|良く)|確実に(治|効|良く)|特効|根本原因(です|だ|である)(?!と|とは)|(が|は)原因(です|だ|である)(?!と|とは|か|った)/;

/** [症状のデータ, 背景の要因のデータ] の並び。 */
export const loadBackgrounds = () => load('data/symptoms/index.json').symptoms.filter(s => s.background).map(s => [load(`data/symptoms/${s.file}`), load(`data/background/${s.background}`)]);
export function loadBackgroundContext() {
  const { index, files } = loadTests();
  return { library: new TestLibrary(index, files, load('data/symptoms/index.json').symptoms.map(s => load(`data/symptoms/${s.file}`))), points: loadPoints(), lessons: loadLessons().lessons };
}

export function checkBackground([symptom, data], { library, points, lessons }) {
  const problems = [], bad = (ok, text) => { if (!ok) problems.push(text); };
  const own = new Set(data.sources.map(s => s.id)), used = new Set();
  const known = new Background(data, symptom, library);
  checkSources(data.sources, bad);
  const cite = (list, at) => { bad(list?.length > 0, `${at}: 出典が無い`); };
  for (const [what, list] of Object.entries({ groups: data.groups, factors: data.factors, clues: data.clues.flatMap(g => g.items) })) bad(new Set(list.map(x => x.id)).size === list.length, `${what}: ID が重なっている`);
  for (const f of data.factors) {
    const at = f.id;
    bad(data.groups.some(g => g.id === f.group), `${at}: 分け方 ${f.group} が無い`);
    for (const k of ['name', 'short', 'about']) bad(f[k], `${at}: ${k} が無い`);
    bad(f.answer?.can && f.answer.cannot, `${at}: 言えることと言えないことのどちらかが無い`);
    bad(f.chain?.length >= 2, `${at}: 考えられているつながりが無い`);
    bad(Array.isArray(f.unverified), `${at}: 未確認の欄が無い`);
    for (const [ask, label] of ASKS) {
      const s = f.strength?.[ask];
      bad(MARKS[s?.mark] && s.text, `${at}: 「${label}」の答えが無い`);
      if (s && s.mark !== 'unknown') cite(s.sources, `${at}/${ask}`);
    }
    // 変えると腰痛が減ると確かめられていないのに、そう読める書き方をしない
    for (const c of known.checksOf(f)) bad(c.test && c.read, `${at}: 検査 ${f.checks.find(x => !library.byId.has(x.test))?.test} が無いか、読み方が無い`);
    bad(Object.values(f.care).flat().length > 0, `${at}: することが無い`);
    for (const [kind, list] of Object.entries(f.care)) for (const x of list) {
      bad(['needle', 'manual', 'exercise'].includes(kind) && x.text, `${at}/${kind}: 中身が正しくない`);
      cite(x.sources, `${at}/${kind}`);
      for (const p of x.points ?? []) bad(points.has(p), `${at}: ツボ ${p} が無い`);
      for (const { path, label } of x.lessons ?? []) { const [l, m] = path.split('/'), lesson = lessons.find(y => y.id === l); bad(label && lesson && (!m || lesson.moves.some(y => y.id === m)), `${at}: 運動 ${path} が無い`); }
      for (const l of x.links ?? []) bad(/^#\//.test(l.href) && l.label, `${at}: アプリの外へのリンクがある`);
    }
    if (f.avoid) bad(f.avoid.items?.length > 0, `${at}: しないことの中身が無い`);
    for (const r of f.refer ?? []) { bad(r.text && r.action && URGENCY.includes(r.urgency), `${at}: 受診をすすめるものの、中身か、することか、急ぎ方が無い`); cite(r.sources, `${at}/refer`); }
  }
  for (const c of known.clues.values()) {
    bad(c.factors.length > 0 || c.refer, `${c.id}: 手がかりの先が無い`);
    for (const f of c.factors) bad(known.byId.has(f), `${c.id}: 要因 ${f} が無い`);
    if (c.refer) { bad(URGENCY.includes(c.refer.urgency) && c.refer.title && c.refer.text, `${c.id}: 受診の急ぎ方か、中身が無い`); cite(c.refer.sources, `${c.id}/refer`); }
  }
  for (const f of data.factors) bad([...known.clues.values()].some(c => c.factors.includes(f.id)), `${f.id}: どの手がかりからも、たどり着けない`);
  bad(Object.entries(data.terms ?? {}).every(([w, k]) => /[一-龥々]/.test(w) && /^[ぁ-んー]+$/.test(k)), '用語のよみがなが正しくない');
  bad(!/靭帯|鼡径/.test(JSON.stringify(data.factors)), '「靱帯」「鼠径」にそろえる');
  for (const k of ['view', 'retest']) cite(data[k]?.sources, k);
  bad(data.retest?.steps?.length > 2 && data.retest.limits, '試して変化を見る手順か、その限界が無い');
  const walk = (x, at) => {
    if (Array.isArray(x)) x.forEach(v => walk(v, at));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (k === 'sources') { for (const s of v) { used.add(s); bad(own.has(s), `${at}: 出典 ${s} が無い`); } } else walk(v, `${at}/${k}`); }
    else if (typeof x === 'string') for (const s of x.split('。')) { bad(!CLAIM.test(s), `言い切る言い方: ${s}`); bad(!DECIDE.test(s), `決めつける言い方: ${s}`); }
  };
  const { sources: _, ...content } = data;
  walk(content, data.id);
  for (const s of own) bad(used.has(s), `出典 ${s}: 使われていない`);
  return { problems: [...new Set(problems)], known };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const context = loadBackgroundContext();
  let failed = 0;
  for (const pair of loadBackgrounds()) {
    const { problems, known } = checkBackground(pair, context), { factors } = known.data;
    failed += problems.length;
    console.log(`「${known.name}」の背景の要因: ${factors.length} 個・手がかり ${known.clues.size}・検査 ${new Set(factors.flatMap(f => f.checks.map(c => c.test))).size}・出典 ${known.data.sources.length}`);
    for (const f of factors) console.log(`  ${f.name}: ${ASKS.map(([id]) => MARKS[f.strength[id].mark]).join('／')}・未確認 ${f.unverified.length}`);
    console.log(`欠け・つながりの間違い・言い切る言い方: ${problems.length} 件`);
    problems.forEach(p => console.log(`  - ${p}`));
  }
  process.exit(failed ? 1 : 0);
}
