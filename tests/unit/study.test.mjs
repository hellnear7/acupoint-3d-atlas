import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkStudy, loadStudy, loadTargets } from '../../scripts/check-study.mjs';
import { Drill, Study, alike, muscleQuestions, muscleTally, pickQuestions, progress, share } from '../../js/core/study.js';
import { loadStudy as loadAnswers, saveStudy } from '../../js/core/storage.js';

const data = loadStudy(), targets = loadTargets();
const question = (id, n = 4) => ({ id, q: id, choices: Array.from({ length: n }, (_, i) => `${id}-${i}`) });

test('科目のデータに、単元の抜け・出典の欠け・つながらない先・形の違う問題が無い', () => {
  assert.deepEqual(checkStudy(data, targets), []);
});

test('点検のスクリプトは、科目のデータの間違いを見つける', () => {
  const [s] = data.index.subjects;
  const broken = change => { const d = structuredClone(data); change(d.files[s.id].units[0], d); return checkStudy(d, targets).join('\n'); };
  assert.match(broken(u => { u.points[0].sources = ['x']; }), /要点 1: 出典 x が一覧に無い/);
  assert.match(broken(u => { u.questions[0].choices[3] = u.questions[0].choices[0]; }), /別々の 4 つ/);
  assert.match(broken(u => { u.questions[0].choices[3] = 'どれも正しい'; }), /別々の 4 つ/);
  assert.match(broken(u => { u.questions.pop(); }), /一覧の問題数/);
  assert.match(broken(u => { u.links = [{ href: '#/exam/tests/none', text: '無い検査' }]; }), /リンク #\/exam\/tests\/none の先が無い/);
  assert.match(broken(u => { u.unverified = ['種類の無い文']; }), /確かめられなかったことの欄/);
  assert.match(broken(u => { u.show = { bones: ['none'] }; }), /3D に無いもの/);
  assert.match(broken(u => { u.about += 'この灸で必ず治る。'; }), /言い切る言い方/);
  assert.match(broken((u, d) => { d.files[s.id].units.pop(); }), /単元の並び/);
});

test('問題は、まちがえたもの・まだ解いていないもの・正解したものの順に選ぶ', () => {
  const list = ['a', 'b', 'c', 'd'].map(i => question(i));
  const ids = (answers, n) => pickQuestions(list, answers, n).map(q => q.id).sort().join('');
  for (let i = 0; i < 50; i++) {
    assert.equal(ids({ a: 1, b: 0, c: 1 }, 1), 'b');
    assert.equal(ids({ a: 1, b: 0, c: 1 }, 2), 'bd');
    assert.equal(ids({ a: 1, b: 0, c: 1 }, 9), 'abcd');
  }
});

test('全科目の問題は、本番の問題数の割合で分ける', () => {
  const n = share(data.index.subjects, 20);
  assert.equal([...n.values()].reduce((a, b) => a + b), 20);
  const by = id => data.index.subjects.find(s => s.id === id)?.questions ?? 0;
  for (const [a, na] of n) for (const [b, nb] of n) if (by(a) > by(b)) assert.ok(na >= nb, `${a} と ${b}`);
});

test('1 回分の進行: 点数と、まちがえた問題を数える。1 問に 2 回は答えられない', () => {
  const run = new Drill([question('a'), question('b')]);
  assert.deepEqual([run.left, run.options.map(o => o.text).sort()], [1, question('a').choices]);
  const right = run.options.find(o => o.right);
  assert.equal(right.text, 'a-0');
  run.answer(right);
  run.answer(run.options.find(o => !o.right));
  assert.deepEqual([run.right, run.score, run.total], [true, 1, 1], '1 問に 2 回は答えられない');
  assert.equal(run.next(), true);
  run.answer(run.options.find(o => !o.right));
  assert.deepEqual([run.score, run.total, run.wrong.map(q => q.id), run.next()], [1, 2, ['b'], false]);
  assert.equal(run.going, false, '終わった回は、続きが無い');
});

test('途中で離れた回は、答え終わった問題の次から続ける。答えを見た問題は、まちがいと同じに数える', () => {
  const again = new Drill([question('a'), question('b')]);
  assert.equal(again.going, false, '1 問も答えていない');
  again.giveUp();
  assert.deepEqual([again.right, again.total, again.wrong.length, again.going, again.resumeAt], [false, 1, 1, true, 2]);
  again.next();
  assert.equal(again.resumeAt, 2);
  assert.equal(again.finished, false);
  again.giveUp();
  assert.deepEqual([again.finished, again.going], [true, true], '答え終わって、結果はまだ見ていない');
});

test('正解の場所は、かたよらない', () => {
  const places = new Set(Array.from({ length: 60 }, () => new Drill([question('a')]).options.findIndex(o => o.right)));
  assert.equal(places.size, 4, '正解の場所がかたよらない');
});

test('進み具合を数え、記録を読み書きする。壊れた記録でも起動できる', () => {
  assert.deepEqual(progress([{ id: 'u', count: 3 }, { id: 'v', count: 1 }], { 'u-q1': 1, 'u-q2': 0, 'v-q9': 1 }), { right: 1, wrong: 1, all: 4 });
  assert.deepEqual(muscleTally({ 'muscle-x-nerve': 1, 'muscle-y-origin': 0, 'u-q1': 1 }), { right: 1, wrong: 1 });
  const box = new Map(), storage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  assert.deepEqual(loadAnswers(storage), { answers: {} });
  saveStudy(storage, { answers: { a: 1, b: 0 } });
  assert.deepEqual(loadAnswers(storage), { answers: { a: 1, b: 0 } });
  for (const bad of ['{壊れた', '[]', '{"answers":{"a":"<b>"}}', 'null']) { box.set([...box.keys()][0], bad); assert.deepEqual(loadAnswers(storage), { answers: {} }, bad); }
});

test('単元の前後と、科目ごとの問題を引ける', () => {
  const study = new Study(data.index), s = data.index.subjects[0];
  study.add(s.id, data.files[s.id]);
  assert.equal(study.questions(s.id).length, s.units.reduce((n, u) => n + u.count, 0));
  assert.equal(study.questions(s.id, s.units[1].id).every(q => q.unit.id === s.units[1].id && q.unit.name === s.units[1].name), true);
  assert.deepEqual([study.beside(s.id, s.units[0].id).before, study.beside(s.id, s.units[0].id).after.id], [null, s.units[1].id]);
  assert.equal(study.unit(s.id, 'none'), null);
});

test('筋肉の表から作る問題は、正解と同じ言葉を含む選択肢を混ぜない', () => {
  const { muscles } = JSON.parse(readFileSync(new URL('../../data/muscles.json', import.meta.url), 'utf8'));
  const table = muscles.filter(m => m.level === '必修').map(m => ({ ...m, name: m.id, region: 'x' })), list = muscleQuestions(table);
  assert.ok(list.length > table.length * 2.5, `${list.length} 問`);
  for (const q of list) {
    const kind = q.id.split('-').at(-1), m = table.find(x => x.id === q.muscle);
    assert.equal(q.choices[0], m[kind]);
    assert.equal(new Set(q.choices).size, 4);
    for (const c of q.choices.slice(1)) assert.ok(!alike(kind, m[kind], c), `${q.id}: ${m[kind]} と ${c}`);
  }
  assert.equal(alike('nerve', '大腿神経', '大腿神経・閉鎖神経'), true);
  assert.equal(alike('nerve', '深腓骨神経', '脛骨神経'), false);
  assert.equal(alike('insertion', '上腕骨の小結節稜', '小結節稜（結節間溝の内側）'), true);
});

test('筋肉の問題のまちがいの選択肢は、近い場所の筋肉から取る。3 つそろわない問題は作らない', () => {
  const muscle = (region, i, nerve) => ({ id: `${region}${i}`, name: `${region}${i}`, region, nerve, origin: `${region}の起${i}`, insertion: `${region}の停${i}`, action: '', sources: ['s'] });
  const arm = ['あ神経', 'い神経', 'う神経', 'え神経'].map((n, i) => muscle('腕', i, n)), leg = ['か神経', 'き神経', 'く神経', 'け神経'].map((n, i) => muscle('脚', i, n));
  for (let i = 0; i < 30; i++) assert.deepEqual(muscleQuestions([...arm, ...leg]).find(q => q.id === 'muscle-腕0-nerve').choices.slice(1).sort(), ['い神経', 'う神経', 'え神経']);
  const twins = arm.map((m, i) => ({ ...m, nerve: i < 2 ? 'あ神経' : m.nerve }));
  assert.deepEqual(muscleQuestions(twins).map(q => q.id.split('-').at(-1)).sort(), [...Array(4).fill('insertion'), ...Array(4).fill('origin')]);
});
