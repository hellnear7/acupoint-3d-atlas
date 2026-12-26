// 評価の基本と運動の練習のデータを確かめる。必須の項目、手順と動き、出典、言い方。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkMotion, checkSources } from './check-common.mjs';
import { loadCare } from './check-care.mjs';
import { loadContext } from './check-symptoms.mjs';

const KINDS = { list: s => s.items?.length > 0, steps: s => s.items?.length > 0, chain: s => s.items?.length > 0, text: s => Boolean(s.text), table: s => s.head?.length > 0 && s.rows?.length > 0 && s.rows.every(r => r.length === s.head.length) };
const PROMISE = /治ります|完治|必ず(治|効)|確実に(治|効)|特効/;
export const loadLessons = () => JSON.parse(readFileSync(new URL('../data/lessons.json', import.meta.url), 'utf8'));

export function checkLessons({ lessons, sources }, { rig, animations }, cares = []) {
  const problems = [], known = new Set(sources.map(s => s.id)), ids = new Set(lessons.map(l => l.id));
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  const cite = (list, at) => { bad(list?.length > 0, `${at}: 出典が無い`); for (const s of list ?? []) bad(known.has(s), `${at}: 出典 ${s} が無い`); };
  checkSources(sources, bad);
  bad(ids.size === lessons.length, '項目の ID が重なっている');
  for (const l of lessons) {
    bad(['basics', 'exercise'].includes(l.group) && l.name && l.kana && l.purpose && l.cautions.length && Array.isArray(l.unverified), `${l.id}: 名前・よみがな・目的・注意・未確認のどれかが無い`);
    cite(l.sources, l.id);
    for (const s of l.sections) bad(s.title && KINDS[s.kind]?.(s), `${l.id}: 「${s.title}」の中身が正しくない`);
    bad(new Set(l.moves.map(m => m.id)).size === l.moves.length, `${l.id}: 動きの ID が重なっている`);
    for (const m of l.moves) {
      bad(m.name, `${l.id}/${m.id}: 名前が無い`);
      if (m.sources) cite(m.sources, `${l.id}/${m.id}`);
      if (m.animation) checkMotion(`${l.id}/${m.id}`, m.steps ?? [], animations[m.animation], rig, bad);
    }
  }
  bad(!PROMISE.test(JSON.stringify(lessons)), '言い切る言い方がある');
  for (const [, c] of cares) for (const [id, x] of Object.entries(c.causes)) for (const e of x.exercise) for (const path of e.lessons ?? []) { const [l, m] = path.split('/'); bad(lessons.find(x => x.id === l)?.moves.some(x => x.id === m && x.animation), `施術 ${id}: 運動の練習 ${path} が無い`); }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = loadLessons(), problems = checkLessons(data, loadContext(), loadCare());
  for (const l of data.lessons) console.log(`${l.name}: 動き ${l.moves.length}（見本 ${l.moves.filter(m => m.animation).length}）・出典 ${l.sources.length}・未確認 ${l.unverified.length}`);
  console.log(`必須の項目・動き・出典・言い方の問題: ${problems.length} 件`);
  problems.forEach(p => console.log(`  - ${p}`));
  process.exit(problems.length ? 1 : 0);
}
