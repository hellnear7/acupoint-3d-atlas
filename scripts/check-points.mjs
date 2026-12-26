// ツボのデータを確かめる。361 穴の数と並び、必須の項目、要穴の数、よみがな、出典、位置、字のそろえ方。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TIERS, tiersOf } from '../js/core/points.js';
import { checkSources } from './check-common.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
/** WHO 標準の、経脈ごとの数。 */
const COUNTS = { LU: 11, LI: 20, ST: 45, SP: 21, HT: 9, SI: 19, BL: 67, KI: 27, PC: 9, TE: 23, GB: 44, LR: 14, GV: 28, CV: 24 };
/** 要穴の数。五兪穴は 12 経 × 5。 */
const GROUPS = { 五兪穴: 60, 原穴: 12, 絡穴: 15, 郄穴: 16, 背部兪穴: 12, 募穴: 12, 八会穴: 8, 八脈交会穴: 8, 下合穴: 6, 四総穴: 4 };
const TEXTS = ['name', 'kana', 'region', 'location', 'find', 'muscle', 'nerve', 'vessel', 'desc', 'western', 'evidence'];
/** そろえる字。左を使わず、右を使う。人名や論文の題名は対象にしない。 */
const SPELL = { 列缺: '列欠', 懸鐘: '懸鍾', 攢竹: '攅竹', 鼠径: '鼡径', 頚: '頸' };
const PROMISE = /治ります|完治|必ず(治|効)|確実に(治|効)|特効|万能薬/;

export const loadPointData = () => load('data/acupoints.json');

export function checkPoints(data) {
  const problems = [], P = data.acupoints;
  const bad = (ok, text) => { if (!ok) problems.push(text); };
  const codes = P.map(p => p.code), want = Object.entries(COUNTS).flatMap(([m, n]) => Array.from({ length: n }, (_, i) => `${m}${i + 1}`));
  bad(new Set(codes).size === codes.length, 'ツボの番号が重なっている');
  const lack = want.filter(c => !codes.includes(c)), extra = codes.filter(c => !want.includes(c));
  bad(!lack.length, `無いツボ: ${lack.join(' ')}`);
  bad(!extra.length, `WHO 標準に無い番号: ${extra.join(' ')}`);
  const known = new Map(data.sources.map(s => [s.id, s])), used = new Set();
  const cite = (id, at) => { used.add(id); bad(known.has(id), `${at}: 出典 ${id} が無い`); };
  for (const p of P) {
    for (const k of TEXTS) bad(typeof p[k] === 'string' && p[k].trim(), `${p.code}: ${k} が無い`);
    bad(/^[ぁ-んー]+$/.test(p.kana ?? ''), `${p.code}: よみがなが、ひらがなでない`);
    bad(p.meridian === p.code.replace(/\d+$/, ''), `${p.code}: 経脈が番号と合わない`);
    bad(data.allRegions.includes(p.region) && data.allEvidence.includes(p.evidence), `${p.code}: 部位か根拠の区分が、決めた言葉でない`);
    bad(p.sources?.length > 0, `${p.code}: 出典が無い`);
    bad(Array.isArray(p.unverified), `${p.code}: 未確認の欄が無い`);
    bad(p.pos?.length === 3 && p.pos.every(Number.isFinite), `${p.code}: 位置が無い`);
    if (p.meridian === 'GV' || p.meridian === 'CV') bad(!p.bilateral && Math.abs(p.pos[0]) < 0.01, `${p.code}: 正中線から外れている`);
    else bad(p.bilateral && p.pos[0] > 0, `${p.code}: 左右の片方しか無い`);
    p.sources?.forEach(s => cite(s, p.code));
    p.depths?.forEach(d => { cite(d.source, `${p.code} の深さ`); bad(d.value && d.kind, `${p.code}: 深さの値か種類が無い`); });
    p.cautions?.forEach(c => c.sources.forEach(s => cite(s, `${p.code} の注意`)));
    const text = JSON.stringify(p);
    for (const [from, to] of Object.entries(SPELL)) bad(!text.includes(from), `${p.code}: 「${from}」は「${to}」にそろえる`);
    bad(!PROMISE.test(text), `${p.code}: 効くと言い切る言い方がある`);
  }
  const count = g => P.filter(p => p.groups.some(x => x === g || x.startsWith(`${g}(`))).length;
  for (const [g, n] of Object.entries(GROUPS)) bad(count(g) === n, `${g}: ${count(g)} 穴（正しくは ${n} 穴）`);
  for (const [m, n] of Object.entries(COUNTS)) if (n && m !== 'GV' && m !== 'CV') for (const k of ['井穴', '滎穴', '兪穴', '経穴', '合穴']) bad(P.filter(p => p.meridian === m && p.groups.includes(`五兪穴(${k})`)).length === 1, `${m}: ${k}が 1 つでない`);
  checkSources(data.sources, bad);
  for (const s of data.sources) bad(used.has(s.id), `出典 ${s.id}: 使っていない`);
  const tiers = Object.fromEntries(TIERS.map(t => [t.name, P.filter(p => tiersOf(p).includes(t.id)).length]));
  return { problems, tiers, depth: P.filter(p => p.depths?.length).length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = loadPointData(), { problems, tiers, depth } = checkPoints(data);
  console.log(`ツボ ${data.acupoints.length} 穴・出典 ${data.sources.length} 件。分け方: ${Object.entries(tiers).map(([k, n]) => `${k} ${n}`).join('、')}`);
  console.log(`数・必須の項目・要穴・よみがな・出典・位置・字のそろえ方の問題: ${problems.length} 件`);
  problems.forEach(p => console.log(`  - ${p}`));
  for (const e of data.allEvidence) console.log(`  ${e}: ${data.acupoints.filter(p => p.evidence === e).length} 穴`);
  console.log(`  刺す深さに出典があるもの: ${depth} 穴`);
  process.exit(problems.length ? 1 : 0);
}
