import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, matches } from '../../js/core/text.js';
import { loadSaved, save, STORAGE_KEY } from '../../js/core/storage.js';
import { emptyFilter, filterPoints, isFiltering, relatedEffects } from '../../js/core/points.js';
import { makeQuestion, chooseRange, QuizGame } from '../../js/core/quiz.js';
import { Kana } from '../../js/core/kana.js';
import { outward } from '../../js/viewer/aim.js';
import { createTour } from '../../js/features/tour.js';

const load = f => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url)));
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('検索はカタカナ・全角・大文字・空白の違いを無視する', () => {
  assert.equal(normalize('　ダイキョウキン　ＬＩ４ '), 'だいきょうきん li4');
  assert.equal(normalize('第10胸椎'), '第十胸椎');
  assert.equal(normalize('第１２胸椎'), '第十二胸椎');
  assert.equal(normalize('鼠径靭帯'), '鼡径靱帯');
  assert.equal(normalize('大臀筋 頸椎 彎曲'), '大殿筋 頚椎 弯曲');
  assert.ok(matches('ソウボウキン', '僧帽筋 そうぼうきん'));
  assert.ok(matches('', 'なんでも'));
  assert.ok(!matches('大殿筋', '中殿筋'));
});

test('絞り込みの結果が、作り替える前のアプリと同じ', () => {
  const { acupoints } = load('data/acupoints.json');
  const meridianById = new Map(load('data/meridians.json').meridians.map(m => [m.id, m]));
  const kinds = { effect: 'effects', group: 'groups', region: 'regions', evidence: 'evidence' };
  for (const c of load('tests/e2e/golden-filters.json')) {
    const f = emptyFilter();
    f.search = c.search || '';
    f.effectLogic = c.logic || 'OR';
    for (const [k, v] of c.chips || []) f[kinds[k]].add(v);
    assert.deepEqual(filterPoints(acupoints, f, { meridianById, favorites: new Set() }).map(p => p.code), c.codes, JSON.stringify(c));
    assert.equal(isFiltering(f), Boolean(c.search || c.chips));
  }
});

test('経絡とお気に入りで絞り込める', () => {
  const { acupoints } = load('data/acupoints.json');
  const meridianById = new Map(load('data/meridians.json').meridians.map(m => [m.id, m]));
  const ctx = { meridianById, favorites: new Set(['ST36']) };
  assert.deepEqual(filterPoints(acupoints, { ...emptyFilter(), favoritesOnly: true }, ctx).map(p => p.code), ['ST36']);
  assert.equal(filterPoints(acupoints, { ...emptyFilter(), meridians: new Set() }, ctx).length, 0);
  assert.ok(filterPoints(acupoints, { ...emptyFilter(), meridians: new Set(['LU']) }, ctx).every(p => p.meridian === 'LU'));
});

test('保存した記録を読み戻せる。前の版の記録も読める', () => {
  const s = memory();
  assert.equal(save(s, { favorites: new Set(['LI4']), notes: { LI4: '<b>メモ</b>' } }), true);
  assert.deepEqual(JSON.parse(s.getItem(STORAGE_KEY)), { favorites: ['LI4'], notes: { LI4: '<b>メモ</b>' } });
  assert.deepEqual(loadSaved(s), { favorites: ['LI4'], notes: { LI4: '<b>メモ</b>' } });
  assert.deepEqual(loadSaved(memory({ acupoint_3d_atlas_v1: '{"favorites":["ST36"]}' })), { favorites: ['ST36'], notes: {} });
});

test('壊れた記録でも起動でき、保存できないときは false を返す', () => {
  assert.deepEqual(loadSaved(memory({ [STORAGE_KEY]: '{壊れた' })), { favorites: [], notes: {} });
  assert.deepEqual(loadSaved(memory({ [STORAGE_KEY]: '{"favorites":"x","notes":[1]}' })), { favorites: [], notes: {} });
  assert.equal(save({ setItem() { throw new Error('quota'); } }, { favorites: [], notes: {} }), false);
});

test('4 択は、正解を 1 つ含み、名前が重ならず、近いものを優先する', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, label: `名前${i % 11}`, near: i % 3 }));
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let n = 0; n < 300; n++) {
    const { answer, options } = makeQuestion(items, { random, exclude: 'p3' });
    assert.notEqual(answer.id, 'p3');
    assert.equal(options.length, 4);
    assert.equal(new Set(options.map(o => o.label)).size, 4);
    assert.ok(options.includes(answer));
    const nearAvailable = new Set(items.filter(i => i.near === answer.near && i.label !== answer.label).map(i => i.label)).size;
    assert.ok(options.filter(o => o !== answer && o.near === answer.near).length >= Math.min(3, nearAvailable) - 1);
  }
});

test('選べるものが少なくても出題できる', () => {
  const one = [{ id: 'a', label: 'A', near: 1 }];
  assert.equal(makeQuestion(one).options.length, 1);
});

test('近い症状は、足すと増えるツボの数と一緒に出る', () => {
  const { acupoints } = load('data/acupoints.json');
  assert.deepEqual(relatedEffects(acupoints, new Set(['しびれ'])), [{ effect: 'めまい・しびれ', count: 10 }]);
  assert.deepEqual(relatedEffects(acupoints, new Set()), []);
  assert.deepEqual(relatedEffects(acupoints, new Set(['腰痛'])), []);
});

test('4 件に満たない範囲は、全体から出す', () => {
  const all = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(chooseRange(all.slice(0, 4), all), { items: all.slice(0, 4), small: false });
  assert.deepEqual(chooseRange(all.slice(0, 3), all), { items: all, small: true });
  assert.deepEqual(chooseRange(all, all), { items: all, small: false });
});

const quizItems = n => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, label: `名前${i}`, near: 0, parts: [`p${i}`] }));

test('クイズの進行: 点数・まちがいの記録・まちがい直し', () => {
  const g = new QuizGame(quizItems(8));
  const other = g.items.find(i => i.id !== g.answer.id);
  g.decide(other);
  assert.deepEqual([g.score, g.total, g.right, [...g.wrong.keys()], g.canRetry], [0, 1, false, [g.answer.id], true]);
  g.decide(g.answer);
  assert.equal(g.total, 1, '1 問に 2 回は答えられない');

  const retry = new QuizGame(quizItems(8), { only: ['i1', 'i2', 'i3'] });
  assert.equal(retry.answer.id, 'i1');
  retry.decide(retry.items[5]);
  assert.equal(retry.canRetry, false, '残りがあるうちは、やり直しを出さない');
  assert.ok(retry.next());
  assert.equal(retry.answer.id, 'i2');
  retry.decide(retry.answer);
  assert.ok(retry.next());
  assert.equal(retry.answer.id, 'i3');
  retry.decide(retry.answer);
  assert.deepEqual([retry.score, retry.total, [...retry.wrong.keys()], retry.canRetry], [2, 3, ['i1'], true]);
  assert.equal(retry.next(), false);
});

test('3D を押すクイズ: 選び直せて、隠すと選択が外れる', () => {
  const g = new QuizGame(quizItems(6));
  g.decide();
  assert.equal(g.done, false, '選ぶ前には答えられない');
  g.pick(g.itemAt('p3'));
  assert.equal(g.picked.id, 'i3');
  g.hidePicked();
  assert.deepEqual([g.hidden, g.picked], [['p3'], null]);
  assert.equal(g.itemAt('どれでもない'), null);
  g.pick(g.answer);
  g.decide();
  assert.equal(g.right, true);
});

test('環椎が正解のとき、環椎を含む頚椎を誤答に出さない', () => {
  const items = [{ id: 'atlas', label: '環椎', near: 1, parts: ['C1'] }, { id: 'neck', label: '頚椎', near: 1, parts: ['C1', 'C2', 'C3'] }, ...quizItems(6)];
  for (let i = 0; i < 200; i++) {
    assert.ok(!makeQuestion(items, { answerId: 'atlas' }).options.some(o => o.id === 'neck'));
    assert.ok(!makeQuestion(items, { answerId: 'neck' }).options.some(o => o.id === 'atlas'));
  }
});

test('文章の中の名前に、長いものを優先して 1 回だけよみがなを付ける', () => {
  const kana = new Kana([['大腿神経', 'だいたいしんけい'], ['外側大腿皮神経', 'がいそくだいたいひしんけい']]);
  assert.deepEqual(kana.split('外側大腿皮神経、大腿神経と大腿神経の枝'), [
    { text: '外側大腿皮神経', kana: 'がいそくだいたいひしんけい' }, { text: '、' }, { text: '大腿神経', kana: 'だいたいしんけい' }, { text: 'と' }, { text: '大腿神経' }, { text: 'の枝' }]);
  assert.deepEqual(new Kana([]).split('何も無い'), [{ text: '何も無い' }]);
});

test('ツボは、体の外側から見る向きで寄る', () => {
  const { acupoints } = load('data/acupoints.json');
  const degree = code => (outward(acupoints.find(p => p.code === code).pos) * 180) / Math.PI;
  for (const [code, want] of [['CV17', 0], ['GV4', 180], ['BL23', 160], ['PC6', 0], ['TE5', 175], ['SP6', 173]]) {
    const gap = Math.abs(((degree(code) - want + 540) % 360) - 180);
    assert.ok(gap <= 10, `${code}: ${degree(code).toFixed(0)} 度（期待は ${want} 度）`);
  }
  for (const p of acupoints) {
    if (p.region === '背部・腰') assert.ok(Math.abs(degree(p.code)) >= 100, p.code);
    if (p.region === '胸部' || p.region === '腹部') assert.ok(Math.abs(degree(p.code)) <= 60, p.code);
  }
});

test('循環ツアーは、最後まで進むと自分で終わる', async () => {
  const seen = [];
  await new Promise(done => createTour({ order: ['a', 'b', 'c'], interval: 5, onStep: id => seen.push(id), onEnd: done }).start());
  assert.deepEqual(seen, ['a', 'b', 'c']);
});
