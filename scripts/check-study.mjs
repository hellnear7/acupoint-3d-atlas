// 科目のデータを確かめる。単元の抜け、数、出典、つながり（骨・筋肉・ツボ・検査）、問題の形、言い方と字のそろえ方。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadTests } from './check-tests.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const KINDS = ['法令', '公的', 'ガイドライン', '系統的レビュー', '論文', '教科書', '二次資料', '古典'];
/** 確かめられなかったことの種類。読んだ人がとる行動で分ける: 確かめていないか載せていない（別に調べる）・資料や人で違う（使う教科書を見る）・確かめ方の補足。 */
const DOUBT = ['omit', 'split', 'how'];
const SPELL = { 頚: '頸', 鼠径: '鼡径', 列缺: '列欠', 靭帯: '靱帯' };
const PROMISE = /治ります|完治|必ず(治|効)|確実に(治|効)|特効|万能薬/;
const LUMP = /どれも|(すべて|全て)正しい|該当なし|上記/;
const RANGE = { points: [5, 12], terms: [4, 16], questions: [4, 8] };

export const loadStudy = () => { const index = load('data/study/index.json'); return { index, files: Object.fromEntries(index.subjects.map(s => [s.id, load(`data/study/${s.file}`)])) }; };
/** 科目から指すことのできるもの。 */
export function loadTargets() {
  const anatomy = load('data/anatomy.json'), items = [...anatomy.parts, ...anatomy.families], symptom = load('data/symptoms/low-back-pain.json');
  const ids = kind => new Set(items.filter(i => i.kind === kind).map(i => i.id));
  return {
    bone: ids('bone'), muscle: ids('muscle'), points: new Set(load('data/acupoints.json').acupoints.map(p => p.code)), meridians: new Set(load('data/meridians.json').meridians.map(m => m.id)),
    tests: new Set([...loadTests().files.flatMap(f => f.tests), ...symptom.items.filter(i => i.type === 'test')].map(t => t.id)), causes: new Set([...symptom.candidates.map(c => c.id), 'general']),
  };
}
function reaches(href, t) {
  const [, a, b, c] = /^#\/([a-z]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(href) ?? [];
  if (a === 'points') return !b || (b === 'meridian' ? t.meridians.has(c) : t.points.has(b) && !c);
  if (a === 'anatomy') return ['bone', 'muscle'].includes(b) && (!c || t[b].has(c));
  if (a === 'exam') return !b || (b === 'low-back-pain' && !c) || (b === 'tests' && (!c || t.tests.has(c)));
  if (a === 'care') return !b || (b === 'low-back-pain' && (!c || t.causes.has(c)));
  return false;
}

export function checkStudy({ index, files }, targets) {
  const problems = [], seen = new Set();
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  for (const s of index.subjects) {
    const f = files[s.id], known = new Set(f.sources.map(x => x.id)), used = new Set();
    const cite = (list, at) => { bad(list?.length > 0, `${at}: 出典が無い`); for (const x of list ?? []) { used.add(x); bad(known.has(x), `${at}: 出典 ${x} が一覧に無い`); } };
    bad(s.name && s.kana && s.questions > 0, `${s.id}: 名前・よみがな・本番の問題数のどれかが無い`);
    bad(f.id === s.id && f.units.map(u => u.id).join() === s.units.map(u => u.id).join(), `${s.id}: 単元の並びが、一覧と中身で違う`);
    bad(known.size === f.sources.length, `${s.id}: 出典の ID が重なっている`);
    for (const x of f.sources) bad(/^https?:\/\//.test(x.url) && x.title && KINDS.includes(x.kind) && ['全文', '抄録'].includes(x.read), `${s.id} 出典 ${x.id}: 題名・URL・種類・確かめ方のどれかが違う`);
    for (const u of f.units) {
      const row = s.units.find(x => x.id === u.id);
      bad(row?.count === u.questions.length, `${u.id}: 一覧の問題数が、中身と違う`);
      bad(u.about && Array.isArray(u.unverified) && u.unverified.every(x => DOUBT.includes(x.kind) && x.text), `${u.id}: 説明か、確かめられなかったことの欄が正しくない`);
      for (const [k, [min, max]] of Object.entries(RANGE)) bad(u[k]?.length >= min && u[k].length <= max, `${u.id}: ${k} が ${u[k]?.length ?? 0} 個（${min}〜${max} 個にする）`);
      u.points.forEach((p, i) => cite(p.sources, `${u.id} 要点 ${i + 1}`));
      for (const t of u.terms) bad(t.name && t.text && (/[一-龥々]/.test(t.name) ? /[ぁ-ん]/.test(t.kana) && !/[一-龥々]/.test(t.kana) : !t.kana), `${u.id}: 用語 ${t.name} の意味かよみがなが正しくない`);
      for (const t of u.tables ?? []) { cite(t.sources, `${u.id} 表 ${t.title}`); bad(t.head.length <= 4 && t.rows.length > 0 && t.rows.every(r => r.length === t.head.length), `${u.id} 表 ${t.title}: 列の数がそろっていないか、4 列を超える`); }
      const { bones = [], muscles = [], points = [], layers = [] } = u.show ?? {};
      bad(bones.every(x => targets.bone.has(x)) && muscles.every(x => targets.muscle.has(x)) && points.every(x => targets.points.has(x)) && layers.every(x => ['skin', 'muscle', 'bone', 'nerve', 'organ'].includes(x)), `${u.id}: 3D に無いものを光らせようとしている`);
      for (const l of u.links ?? []) bad(l.text && reaches(l.href, targets), `${u.id}: リンク ${l.href} の先が無い`);
      u.questions.forEach((q, i) => {
        const at = `${u.id} 問 ${i + 1}`;
        bad(q.id === `${u.id}-q${i + 1}`, `${at}: ID が順番と合わない`);
        cite(q.sources, at);
        bad(q.choices?.length === 4 && new Set(q.choices).size === 4 && !q.choices.some(c => LUMP.test(c)), `${at}: 選択肢が、別々の 4 つになっていない`);
        bad(q.why?.length > 20 && !/選択肢[0-9１-４a-dア-エ]|[1-4１-４]番目?の選択肢/.test(q.why), `${at}: 解説が短いか、選択肢を番号で指している`);
        bad(!seen.has(q.q), `${at}: 同じ問題文がある`);
        seen.add(q.q);
      });
    }
    bad(f.sources.every(x => used.has(x.id)), `${s.id}: 使っていない出典がある（${f.sources.filter(x => !used.has(x.id)).map(x => x.id)}）`);
    const text = JSON.stringify(f.units);
    for (const [from, to] of Object.entries(SPELL)) bad(!text.includes(from), `${s.id}: 「${from}」は「${to}」にそろえる`);
    bad(!PROMISE.test(text), `${s.id}: 言い切る言い方がある（${PROMISE.exec(text)?.[0]}）`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = loadStudy(), problems = checkStudy(data, loadTargets()), sum = (f, k) => f.units.reduce((n, u) => n + (u[k]?.length ?? 0), 0);
  for (const s of data.index.subjects) { const f = data.files[s.id]; console.log(`${s.name}: 単元 ${f.units.length}・要点 ${sum(f, 'points')}・用語 ${sum(f, 'terms')}・表 ${sum(f, 'tables')}・問題 ${sum(f, 'questions')}・出典 ${f.sources.length}・未確認 ${sum(f, 'unverified')}`); }
  console.log(`単元の抜け・出典の欠け・つながりの欠け・問題の形・言い方の問題: ${problems.length} 件`);
  problems.forEach(p => console.log(`  - ${p}`));
  process.exit(problems.length ? 1 : 0);
}
