// 部位ごとの検査のデータを確かめる。必須の項目、動きの抜け、出典、言葉づかい。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TestLibrary } from '../js/core/tests.js';
import { checkMotion, checkSources } from './check-common.mjs';
import { DECIDE, loadContext, loadSymptoms } from './check-symptoms.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const FIELDS = ['id', 'name', 'region', 'purpose', 'steps', 'positive', 'cautions', 'targets', 'limits', 'sources'];

export function loadTests() {
  const index = load('data/tests/index.json');
  return { index, files: index.files.map(f => load(`data/tests/${f}`)) };
}

export function checkTests({ index, files }, symptoms, { rig, animations }) {
  const problems = [];
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  const library = new TestLibrary(index, files, symptoms);
  const ids = library.tests.map(t => t.id);
  bad(new Set(ids).size === ids.length, '検査の ID が重なっている');
  const urls = new Map();
  for (const f of [...files, ...symptoms]) for (const s of f.sources) {
    bad(!urls.has(s.id) || urls.get(s.id) === s.url, `出典 ${s.id}: ファイルによって URL が違う`);
    urls.set(s.id, s.url);
  }
  for (const f of files) {
    const own = new Set(f.sources.map(s => s.id));
    checkSources(f.sources, bad);
    for (const x of [...f.tests, ...f.redflags]) for (const s of [...x.sources, ...(x.explain?.sources ?? [])]) bad(own.has(s), `${x.id}: 出典 ${s} が無い`);
    for (const r of f.redflags) bad(r.signs.length && r.urgency && r.sources.length && r.regions.every(x => index.regions.some(y => y.id === x)), `${r.id}: 受診をすすめるサインの、中身・急ぐ度合い・出典・部位のどれかが無い`);
  }
  for (const t of library.tests) {
    for (const f of FIELDS) bad(t[f]?.length > 0, `${t.id}: ${f} が無い`);
    bad(index.regions.some(r => r.id === t.region), `${t.id}: 部位 ${t.region} が無い`);
    bad(Array.isArray(t.unverified), `${t.id}: 未確認の欄が無い`);
    bad(t.explain?.mechanism.length >= 2 && t.explain.positive.shows && t.explain.positive.limits.length > 0, `${t.id}: なぜ分かるかの解説が欠けている`);
    for (const id of t.targets) bad(rig.targets[id], `${t.id}: 強調する場所 ${id} が無い`);
    checkMotion(t.id, t.steps, animations[t.animation], rig, bad);
  }
  for (const r of index.regions) bad(!library.in(r.id).length || library.flagsFor(r.id).length, `${r.name}: 受診をすすめるサインが無い`);
  for (const s of JSON.stringify(files.map(f => [f.tests, f.redflags])).match(/[^"。]+/g)) bad(!DECIDE.test(s), `決めつける言い方: ${s}`);
  return { problems, library };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, library } = checkTests(loadTests(), loadSymptoms(), loadContext());
  console.log(`検査 ${library.tests.length} 個（${library.regions.map(r => `${r.name} ${library.in(r.id).length}`).join('・')}）、受診をすすめるサイン ${library.redflags.length} 件、出典 ${library.sources.size} 件`);
  console.log(`必須の項目・動き・出典の欠けと、決めつける言い方: ${problems.length} 件`);
  problems.forEach(p => console.log(`  - ${p}`));
  const open = library.tests.filter(t => t.unverified.length);
  console.log(`未確認の項目がある検査: ${open.length} 個`);
  open.forEach(t => console.log(`  - ${t.name}: ${t.unverified.join('／')}`));
  process.exit(problems.length ? 1 : 0);
}
