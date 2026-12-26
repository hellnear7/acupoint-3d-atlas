// 施術のデータを確かめる。原因の候補の抜け、必須の項目、ツボの番号、動き、出典、言い切る言葉。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Care } from '../js/core/care.js';
import { loadContext } from './check-symptoms.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const LEVELS = ['臨床研究多', '基礎・一部臨床', '伝統・経験中心'];
/** 効くと言い切る言い方。 */
const PROMISE = /治ります|完治|必ず(治|効|良く)|確実に(治|効|良く)|(が|は|も)治る(?!わけではない|とは|と言|と決|保証|など|まで)/;

export const loadCare = () => load('data/care/index.json').care.map(c => [load(`data/symptoms/${c.symptom}.json`), load(`data/care/${c.file}`)]);
export const loadPoints = () => new Map(load('data/acupoints.json').acupoints.map(p => [p.code, p]));

export function checkCare([symptom, data], points, { rig, animations }) {
  const problems = [];
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  const known = new Set(data.sources.map(s => s.id));
  for (const c of symptom.candidates) bad(data.causes[c.id], `${c.id}: 原因の候補の施術が無い`);
  for (const id of Object.keys(data.causes)) bad(symptom.candidates.some(c => c.id === id) || data.extra.some(c => c.id === id), `${id}: 原因の候補に無い`);
  bad(!symptom.care || data.causes[symptom.care.undetermined], '原因を特定できないときの施術が無い');
  const care = new Care(symptom, data, points);
  for (const { phase, items } of care.phases()) bad(items.length > 0, `「${phase}」場合が無い`);
  bad(data.manualStop.length && data.safety.length && data.legal.summary, '徒手を避ける状態・安全の決まり・資格の決まりのどれかが無い');
  for (const c of care.causes) {
    const { needle: n, manual: m, exercise } = c;
    bad(n?.aim.length && n.points.length && n.methods.length && n.evidence.length && n.moxa.method, `${c.id}: 鍼灸の、ねらい・ツボ・刺し方・灸・効果の確かさのどれかが無い`);
    bad(m?.aim.length && m.techniques.length && m.avoid.length && m.evidence.length, `${c.id}: 徒手の、ねらい・手技・しないこと・効果の確かさのどれかが無い`);
    bad(exercise?.length > 0, `${c.id}: 運動と助言が無い`);
    for (const x of [n, m]) bad(LEVELS.includes(x?.level) && x.levelReason, `${c.id}: 根拠の区分か、その理由が無い`);
    for (const p of n.points) bad(!p.code || points.has(p.code), `${c.id}: ツボ ${p.code} ${p.name} が、ツボのデータに無い`);
    for (const t of m.techniques) {
      const a = animations[t.animation];
      bad(t.position && t.steps.length && t.dose && t.stop, `${t.id}: 姿勢・手順・量・中止する反応のどれかが無い`);
      if (!a) { problems.push(`${t.id}: 動きが無い`); continue; }
      t.steps.forEach((_, i) => bad(a.frames.some(f => f.step === i), `${t.id}: 手順 ${i + 1} の動きが無い`));
      bad(a.frames.every(f => f.step < t.steps.length && rig.postures[f.posture]) && t.targets.every(x => rig.targets[x]), `${t.id}: 手順・姿勢・強調する場所の指定が正しくない`);
    }
  }
  const walk = (x, at) => {
    if (Array.isArray(x)) x.forEach(v => walk(v, at));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      if (k === 'sources') { for (const s of v) bad(known.has(s), `${at}: 出典 ${s} が無い`); } else walk(v, `${at}/${k}`);
    } else if (typeof x === 'string') for (const s of x.split('。')) bad(!PROMISE.test(s), `言い切る言い方: ${s}`);
  };
  const { sources: _, ...content } = data;
  walk(content, data.id);
  for (const s of data.sources) bad(/^https?:\/\//.test(s.url) && s.title && s.kind && s.read, `出典 ${s.id}: 題名・URL・確かめ方のどれかが無い`);
  return { problems: [...new Set(problems)], care };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let failed = 0;
  for (const pair of loadCare()) {
    const { problems, care } = checkCare(pair, loadPoints(), loadContext());
    failed += problems.length;
    console.log(`「${care.name}」の施術: 原因の候補 ${care.causes.length}・手技 ${care.causes.reduce((n, c) => n + c.manual.techniques.length, 0)}・使うツボ ${new Set(care.causes.flatMap(c => c.needle.points.map(p => p.code).filter(Boolean))).size} 穴・出典 ${care.sources.size} 件`);
    console.log(`抜け・出典の欠け・動きの欠け・言い切る言い方: ${problems.length} 件`);
    problems.forEach(p => console.log(`  - ${p}`));
    for (const c of care.causes) console.log(`  ${c.name}: 鍼灸 ${c.needle.level}／徒手 ${c.manual.level}／未確認 ${c.needle.unverified.length + c.manual.unverified.length} 件`);
  }
  process.exit(failed ? 1 : 0);
}
