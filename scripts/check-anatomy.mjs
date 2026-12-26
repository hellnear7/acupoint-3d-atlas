// 図鑑のデータを確かめる。画面に出る骨・筋肉の全部位に、日本語名・よみがな・英語名があるか。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkSources } from './check-common.mjs';
import { glbParts } from './glb-parts.mjs';

const at = p => new URL(`../${p}`, import.meta.url);
const load = p => JSON.parse(readFileSync(at(p), 'utf8'));

const modelParts = kind => new Set(glbParts(at(`models/${kind}.glb`)).map(n => n.replace(/\.[lr]$/, '')));

/** 引数を省くと、実際のデータとモデルを調べる。 */
export function checkAnatomy({ data = load('data/anatomy.json'), acupoints = load('data/acupoints.json').acupoints, muscles = load('data/muscles.json'), models = { bone: modelParts('bone'), muscle: modelParts('muscle') } } = {}) {
  const problems = [];
  const all = [...data.parts, ...data.families];
  const seen = new Set();
  const regions = new Set(data.regions.map(r => r.id));
  for (const i of all) {
    const key = `${i.kind}/${i.id}`;
    if (seen.has(key)) problems.push(`${key}: ID が重なっている`);
    seen.add(key);
    if (!/^[a-z0-9-]+$/.test(i.id)) problems.push(`${key}: ID に使えない文字がある`);
    if (!i.ja?.trim()) problems.push(`${key}: 日本語名が無い`);
    if (!/^[ぁ-んー]+( [ぁ-んー]+)*$/.test(i.kana ?? '')) problems.push(`${key}: よみがなが無いか、ひらがなでない`);
    if (!/^[A-Za-z]/.test(i.en ?? '')) problems.push(`${key}: 英語名が無い`);
    if (!['direct', 'composed', 'none'].includes(i.how)) problems.push(`${key}: 照合の結果が無い`);
    if (['direct', 'composed'].includes(i.how) && !i.url) problems.push(`${key}: 出典の URL が無い`);
    if (i.region && !regions.has(i.region)) problems.push(`${key}: 部位が無い`);
  }
  const ids = new Set(data.parts.map(p => `${p.kind}/${p.id}`));
  for (const f of data.families) for (const m of f.members) if (!ids.has(`${f.kind}/${m}`)) problems.push(`${f.id}: 含む部品 ${m} が無い`);

  // 画面に出るのは、データにある部品だけ。モデルにある部品のうち、載せないと決めたもの以外は全部データにあること
  const OMIT = /bursa|sheath|retinaculum/i;
  const shown = {};
  for (const kind of ['bone', 'muscle']) {
    const model = models[kind];
    const named = new Set(data.parts.filter(p => p.kind === kind).map(p => p.part));
    for (const n of model) if (!named.has(n) && !OMIT.test(n)) problems.push(`${kind}: モデルの部品 ${n} に名前が無い`);
    for (const n of named) if (!model.has(n)) problems.push(`${kind}: ${n} という部品はモデルに無い`);
    shown[kind] = named.size;
  }
  for (const p of acupoints) {
    for (const id of p.muscleIds ?? []) if (!seen.has(`muscle/${id}`)) problems.push(`${p.code}: 筋肉 ${id} が無い`);
    if (!Array.isArray(p.muscleIds)) problems.push(`${p.code}: muscleIds が無い`);
    if (p.nearestBone && !data.parts.some(x => x.kind === 'bone' && x.part === p.nearestBone.replace(/\.[lr]$/, ''))) problems.push(`${p.code}: 骨 ${p.nearestBone} が無い`);
  }
  // 起始・停止・支配神経・作用の表
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  checkSources(muscles.sources, bad);
  const cited = new Set(muscles.sources.map(s => s.id));
  bad(new Set(muscles.muscles.map(m => m.id)).size === muscles.muscles.length, '筋肉の表に、同じ筋肉が 2 回ある');
  for (const m of muscles.muscles) {
    bad(seen.has(`muscle/${m.id}`), `筋肉の表: ${m.id} が図鑑に無い`);
    bad(m.origin && m.insertion && m.nerve && m.action && ['必修', '発展'].includes(m.level) && Array.isArray(m.unverified), `筋肉の表: ${m.id} の、起始・停止・神経・作用・段階・未確認のどれかが無い`);
    bad(m.sources.length > 0 && m.sources.every(s => cited.has(s)), `筋肉の表: ${m.id} の出典が無い`);
  }
  const count = how => all.filter(i => i.how === how).length;
  return { problems, shown, families: data.families.length, muscles: muscles.muscles.length, direct: count('direct'), composed: count('composed'), unverified: all.filter(i => i.how === 'none') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = checkAnatomy();
  console.log(`画面に出る部位: 骨 ${r.shown.bone} 件・筋肉 ${r.shown.muscle} 件、まとまり ${r.families} 件`);
  console.log(`起始・停止・支配神経・作用の表: ${r.muscles} 件`);
  console.log(`日本語名・よみがな・英語名の欠けなど: ${r.problems.length} 件`);
  r.problems.forEach(p => console.log(`  - ${p}`));
  console.log(`名前の照合: 出典に同じ項目がある ${r.direct} 件 / 組み合わせ ${r.composed} 件 / 未確認 ${r.unverified.length} 件`);
  r.unverified.forEach(i => console.log(`  - 未確認: ${i.ja}（${i.kana}）${i.en}`));
  process.exit(r.problems.length ? 1 : 0);
}
