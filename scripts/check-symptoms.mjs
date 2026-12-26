// 症状のデータを確かめる。行き止まり・たどり着けない点・輪、危険なサインの確認、検査の必須の項目、言葉づかい、ID の実在。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Exam, stepOf } from '../js/core/exam.js';
import { glbParts } from './glb-parts.mjs';

const at = p => new URL(`../${p}`, import.meta.url);
const load = p => JSON.parse(readFileSync(at(p), 'utf8'));
const TEST_FIELDS = ['purpose', 'steps', 'positive', 'cautions', 'targets', 'limits', 'sources', 'animation'];
/** 1 つの検査で原因を決めつける言い方。否定（「決まったわけではない」など）は許す。 */
export const DECIDE = /確定(?!申告|診断)|除外|断定|間違いない|原因は.{0,12}(です|だ)(?![^。]{0,14}(告げ|ない))/;

/** 始まりから先の、すべての道をたどり、[{ node, answer }] の列と終わりを visit に渡す。 */
export function everyPath(exam, visit, node = exam.data.flow.start, path = []) {
  const outcome = exam.outcomes.get(node);
  if (outcome) return visit(path, outcome);
  for (const a of exam.item(node).answers) everyPath(exam, visit, exam.next(node, a.id, path), [...path, { node, answer: a.id }]);
}

export function checkSymptom(data, { rig, animations }) {
  const problems = [];
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  const exam = new Exam(data, animations);
  const { nodes, start } = data.flow;
  const items = new Map(data.items.map(i => [i.id, i]));

  // --- ID と流れ ---
  for (const [what, list] of Object.entries({ candidates: data.candidates, items: data.items, nodes, outcomes: data.outcomes, sources: data.sources })) bad(new Set(list.map(x => x.id)).size === list.length, `${what}: ID が重なっている`);
  bad(exam.node(start), `始まり ${start} が無い`);
  for (const n of nodes) {
    const item = items.get(n.item);
    if (!item) { problems.push(`${n.id}: 中身 ${n.item} が無い`); continue; }
    for (const a of item.answers) bad(n.next[a.id], `${n.id}: 「${a.label}」の行き先が無い（行き止まり）`);
    for (const [answer, next] of Object.entries(n.next)) {
      bad(item.answers.some(a => a.id === answer), `${n.id}: 答え ${answer} は無い`);
      const list = [next].flat().map(r => (typeof r === 'string' ? { to: r } : r));
      for (const [i, { to, when }] of list.entries()) {
        bad(exam.node(to) || exam.outcomes.has(to), `${n.id}: 行き先 ${to} が無い（行き止まり）`);
        bad(!when || exam.answer(when.node, when.answer), `${n.id}: 条件 ${when?.node} / ${when?.answer} が無い`);
        bad(Boolean(when) === i < list.length - 1, `${n.id}: 「${answer}」の最後の行き先だけを、条件の無いものにする（どの条件にも合わないと行き止まり）`);
      }
    }
    if (nodes.find(m => m.item === n.item) !== n) bad(n.label && n.note, `${n.id}: 同じ検査を 2 回使うときは、短い名前（label）と理由（note）が要る`);
  }
  const candidates = new Set(data.candidates.map(c => c.id));
  for (const i of data.items) for (const a of i.answers) for (const e of a.effects) bad(candidates.has(e.candidate), `${i.id}/${a.id}: 候補 ${e.candidate} が無い`);
  if (problems.length) return { problems };

  const reached = new Set();
  const state = new Map();
  const visit = id => {
    if (state.get(id) === 'open') { problems.push(`${id}: 道が輪になっている`); return; }
    if (state.get(id)) return;
    state.set(id, 'open');
    reached.add(id);
    for (const { to } of exam.routes(id)) visit(to);
    state.set(id, 'done');
  };
  visit(start);
  for (const n of nodes) bad(reached.has(n.id), `${n.id}: たどり着けない`);
  for (const o of data.outcomes) bad(reached.has(o.id), `${o.id}: たどり着けない`);
  for (const i of data.items) bad(nodes.some(n => n.item === i.id), `${i.id}: 使われていない`);
  if (problems.length) return { problems };

  // --- 危険なサイン ---
  const checks = new Set(data.items.filter(i => i.type === 'check').map(i => i.id));
  let paths = 0, longest = 0, fewest = Infinity;
  const ends = new Map();
  // 問診の答えごとに、検査で調べることがある候補
  const looked = new Map();
  const passed = new Set();
  everyPath(exam, (path, outcome) => {
    for (const s of path) passed.add(s.node);
    paths += 1;
    longest = Math.max(longest, path.length);
    ends.set(outcome.id, (ends.get(outcome.id) ?? 0) + 1);
    const seen = new Set();
    for (const s of path) {
      const item = exam.item(s.node);
      if (item.type === 'test') bad([...checks].every(c => seen.has(c)), `${s.node}: 危険なサインの確認を通らずに検査へ進む道がある`);
      seen.add(item.id);
    }
    if (outcome.kind === 'summary') {
      const tests = path.map(s => exam.item(s.node)).filter(i => i.type === 'test');
      if (exam.summary(path).undetermined) fewest = Math.min(fewest, tests.length);
      for (const s of path) if (exam.item(s.node).type === 'question') {
        const key = `${s.node}/${s.answer}`;
        if (!looked.has(key)) looked.set(key, new Set());
        for (const t of tests) for (const a of t.answers) for (const e of a.effects) looked.get(key).add(e.candidate);
      }
    }
    // 「高い」「低い」は、同じ向きの所見が 2 つ以上あるときだけ
    for (const [id, r] of exam.likelihood(path)) {
      bad(r.label !== '高い' || r.supports.length >= 2, `${id}: 所見 1 つで「高い」になる道がある`);
      bad(r.label !== '低い' || r.opposes.length >= 2, `${id}: 所見 1 つで「低い」になる道がある`);
    }
  });
  // 条件の付いた道は、その条件が成り立つことが無ければ通れない
  for (const n of nodes) bad(passed.has(n.id), `${n.id}: どの答えを選んでも、たどり着けない`);
  bad(data.alerts.length > 0, '途中で危険なサインに気づいたときの行き先が無い');
  for (const a of data.alerts) bad(exam.outcomes.get(a.outcome)?.kind === 'refer' && checks.has(a.item), `alerts: ${a.outcome} / ${a.item} が正しくない`);
  for (const n of nodes) if (checks.has(n.item)) for (const [answer, why] of [['yes', '危険なサインがあっても受診・紹介に進まない'], ['unclear', '分からないまま検査へ進める']]) bad(exam.routes(n.id).filter(r => r.answer === answer).every(r => exam.outcomes.get(r.to)?.kind === 'refer'), `${n.id}: ${why}`);

  // --- おおまかな図 ---
  const { overview } = data.flow;
  if (overview) {
    const group = new Map(overview.groups.flatMap(g => g.nodes.map(n => [n, g.id])));
    bad(overview.groups.flatMap(g => g.nodes).length === group.size, 'おおまかな図: 2 つの箱に入っている点がある');
    const drawn = new Set(overview.links.map(l => `${l.from}>${l.to}`)), real = new Set();
    for (const id of [...nodes.map(n => n.id), ...data.outcomes.filter(o => o.kind !== 'refer').map(o => o.id)]) {
      bad(group.has(id), `おおまかな図: ${id} が、どの箱にも入っていない`);
      for (const { to } of exam.routes(id)) if (exam.outcomes.get(to)?.kind !== 'refer' && group.get(id) !== group.get(to)) real.add(`${group.get(id)}>${group.get(to)}`);
    }
    for (const l of real) bad(drawn.has(l), `おおまかな図: ${l} の線が無い`);
    for (const l of drawn) bad(real.has(l), `おおまかな図: ${l} の線は、詳しい流れに無い`);
  }

  // --- なぜ分かるか ---
  for (const i of data.items) {
    const e = i.explain;
    if (!e) { bad(!data.items.some(x => x.explain), `${i.id}: なぜ分かるかの解説が無い`); continue; }
    bad(e.mechanism?.length >= 3 && [e.positive, e.negative].every(x => x?.shows && x?.limits), `${i.id}: 解説の、仕組みか、言えること・言えないことが欠けている`);
    bad(e.sources?.length > 0 && e.sources.every(s => data.sources.some(x => x.id === s)), `${i.id}: 解説の出典が無い`);
    for (const n of nodes) if (n.item === i.id) for (const a of i.answers) bad(e.next?.[n.id]?.[a.id], `${n.id}: 「${a.short}」のあと、なぜ次へ進むかの説明が無い`);
  }

  // --- 中身 ---
  const sources = new Set(data.sources.map(s => s.id));
  for (const s of data.sources) bad(/^https?:\/\//.test(s.url) && s.title && s.kind && s.read, `出典 ${s.id}: 題名・URL・確かめ方のどれかが無い`);
  for (const i of data.items) {
    bad(i.sources?.length > 0, `${i.id}: 出典が無い`);
    for (const s of i.sources ?? []) bad(sources.has(s), `${i.id}: 出典 ${s} が無い`);
    bad(Array.isArray(i.unverified), `${i.id}: 未確認の欄が無い`);
    if (i.type === 'test') for (const f of TEST_FIELDS) bad(i[f]?.length > 0, `${i.id}: ${f} が無い`);
    else bad(i.ask && i.why, `${i.id}: 聞くことか理由が無い`);
    if (i.type === 'test') bad(i.answers.some(a => a.effects.length === 0), `${i.id}: はっきりしないときに選べる答えが無い`);
    for (const a of i.answers) for (const e of a.effects) {
      bad(sources.has(e.source), `${i.id}/${a.id}: 根拠の出典 ${e.source} が無い`);
      bad(e.lr !== undefined ? e.lr > 0 : ['up', 'down', 'none'].includes(e.dir) && e.why, `${i.id}/${a.id}: 尤度比も、向きと理由も無い`);
      bad(Math.abs(stepOf(e)) <= (e.lr === undefined || e.weak ? 1 : 2), `${i.id}/${a.id}: 動く幅が大きすぎる`);
    }
    if (i.animation) {
      const anim = animations[i.animation];
      if (!anim) problems.push(`${i.id}: 動き ${i.animation} が無い`);
      else {
        i.steps.forEach((_, n) => bad(anim.frames.some(f => f.step === n), `${i.id}: 手順 ${n + 1} の動きが無い`));
        for (const f of anim.frames) bad(f.step < i.steps.length && rig.postures[f.posture], `${i.id}: 手順か姿勢の指定が正しくない`);
      }
    }
  }
  for (const x of [...data.candidates, ...data.outcomes.filter(o => o.kind === 'refer')]) {
    bad(x.sources?.every(s => sources.has(s)) && x.sources.length + (x.unverified?.length ?? 0) > 0, `${x.id}: 出典も、未確認の説明も無い`);
    bad(Array.isArray(x.unverified), `${x.id}: 未確認の欄が無い`);
  }
  if (data.testRegions) for (const i of data.items) if (i.type === 'test') bad(data.testRegions[i.id], `${i.id}: 検査の一覧に出す部位（testRegions）が無い`);
  for (const id of [...data.candidates.flatMap(c => c.targets), ...data.items.flatMap(i => i.targets ?? [])]) bad(rig.targets[id], `強調する場所 ${id} が無い`);
  const text = JSON.stringify({ c: data.candidates, i: data.items, o: data.outcomes, u: data.undetermined, f: data.followUp });
  for (const s of text.match(/[^"。]+/g)) bad(!DECIDE.test(s), `決めつける言い方: ${s}`);
  bad(/診断の代わりに/.test(data.disclaimer), '学習用で診断の代わりにならない、という断りが無い');
  const skipped = [...looked].map(([key, set]) => {
    const [node, answer] = key.split('/');
    return { node: exam.item(node).name, answer: exam.answer(node, answer).label, candidates: data.candidates.filter(c => !set.has(c.id)).map(c => c.short) };
  }).filter(x => x.candidates.length);
  return { problems: [...new Set(problems)], paths, longest, fewest, skipped, ends: Object.fromEntries(ends), counts: { candidates: data.candidates.length, questions: data.items.filter(i => i.type !== 'test').length, tests: data.items.filter(i => i.type === 'test').length } };
}

/** 動きのデータが指す場所と部品が、実際にあるか。 */
export function checkRig({ rig, animations }) {
  const problems = [];
  const spots = new Set([...Object.entries(rig.spots), ...Object.entries(rig.joints)].flatMap(([k, d]) => (d.pair ? [`${k}L`, `${k}R`] : [k])));
  const joints = new Set(Object.entries(rig.joints).flatMap(([k, d]) => (d.pair ? [`${k}L`, `${k}R`] : [k])));
  for (const [name, a] of Object.entries(animations)) for (const [i, f] of a.frames.entries()) {
    for (const id of [f.view.at, ...(f.hands ?? []).map(x => x.at), ...(f.arrows ?? []).map(x => x.at)]) if (!spots.has(id)) problems.push(`${name} ${i + 1} コマ目: 場所 ${id} が無い`);
    for (const j of [...Object.keys(f.pose ?? {}), ...Object.keys(f.swing ?? {})]) if (!joints.has(j) && j !== 'body') problems.push(`${name} ${i + 1} コマ目: 関節 ${j} が無い`);
  }
  const parts = {};
  for (const [id, t] of Object.entries(rig.targets)) {
    for (const s of t.spots ?? []) if (!spots.has(s)) problems.push(`${id}: 場所 ${s} が無い`);
    for (const [layer, list] of Object.entries(t.parts ?? {})) {
      parts[layer] ??= new Set(glbParts(at(`models/${layer}.glb`)).map(n => n.replace(/\.[lr]$/, '')));
      for (const p of list) if (!parts[layer].has(p)) problems.push(`${id}: ${layer} に部品 ${p} が無い`);
    }
    if (!(t.spots?.length || Object.values(t.parts ?? {}).some(l => l.length))) problems.push(`${id}: 光らせるものが無い`);
  }
  return problems;
}

export const loadContext = () => ({ rig: load('data/rig.json'), animations: load('data/animations.json').animations });
export const loadSymptoms = () => load('data/symptoms/index.json').symptoms.map(s => load(`data/symptoms/${s.file}`));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const context = loadContext();
  const rig = checkRig(context);
  console.log(`動きと強調する場所の間違い: ${rig.length} 件`);
  rig.forEach(p => console.log(`  - ${p}`));
  let failed = rig.length;
  for (const data of loadSymptoms()) {
    const r = checkSymptom(data, context);
    failed += r.problems.length;
    console.log(`\n「${data.name}」 候補 ${r.counts?.candidates}・問診 ${r.counts?.questions}・検査 ${r.counts?.tests}`);
    console.log(`すべての道 ${r.paths} 通り（最長 ${r.longest} 手順）の行き先: ${Object.entries(r.ends ?? {}).map(([k, v]) => `${k} ${v}`).join(' / ')}`);
    console.log(`行き止まり・輪・危険なサインの抜け・必須の項目の欠け・決めつける言い方: ${r.problems.length} 件`);
    r.problems.forEach(p => console.log(`  - ${p}`));
    if (r.fewest < Infinity) console.log(`「特定できない」に着くまでの検査は、一番少ない道で ${r.fewest} 個`);
    console.log(`問診の答えによって、どの道でも検査で調べない候補: ${r.skipped?.length ?? 0} 件`);
    r.skipped?.forEach(x => console.log(`  - ${x.node}「${x.answer}」: ${x.candidates.join('・')}`));
    const open = [...data.items, ...data.candidates, ...data.outcomes].filter(i => i.unverified?.length);
    console.log(`なぜ分かるかの解説: ${data.items.filter(i => i.explain).length} / ${data.items.length} 件。仮説の段を含むもの ${data.items.filter(i => i.explain?.mechanism.some(t => t.startsWith('【仮説】'))).length} 件`);
    console.log(`未確認の項目があるもの: ${open.length} 件`);
    open.forEach(i => console.log(`  - ${i.name}: ${i.unverified.join('／')}`));
  }
  process.exit(failed ? 1 : 0);
}
