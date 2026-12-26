import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, matches } from '../../js/core/text.js';
import { loadSaved, save, STORAGE_KEY } from '../../js/core/storage.js';
import { emptyFilter, filterPoints, isFiltering, relatedEffects } from '../../js/core/points.js';
import { makeOptions, QuizGame } from '../../js/core/quiz.js';
import { Kana } from '../../js/core/kana.js';
import { pointView } from '../../js/viewer/aim.js';
import { createTour } from '../../js/features/tour.js';

const load = f => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url)));
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('検索はカタカナ・全角・大文字・空白の違いを無視する', () => {
  assert.equal(normalize('　ダイキョウキン　ＬＩ４ '), 'だいきょうきん li4');
  assert.equal(normalize('第10胸椎'), '第十胸椎');
  assert.equal(normalize('第１２胸椎'), '第十二胸椎');
  assert.equal(normalize('鼠径靭帯'), '鼡径靱帯');
  assert.equal(normalize('列缺 懸鐘 攢竹'), '列欠 懸鍾 攅竹');
  assert.equal(normalize('大臀筋 頸椎 彎曲'), '大殿筋 頚椎 弯曲');
  assert.ok(matches('ソウボウキン', '僧帽筋 そうぼうきん'));
  assert.ok(matches('', 'なんでも'));
  assert.ok(!matches('大殿筋', '中殿筋'));
});

test('絞り込みの結果が、作り替える前のアプリと同じ', () => {
  const { acupoints } = load('tests/fixtures/acupoints-67.json');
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

const quizItems = (n, near = () => 0, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `i${from + i}`, label: `名前${from + i}`, near: near(i), parts: [`p${from + i}`] }));

test('4 択は、正解を 1 つ含み、名前が重ならず、近いものを優先する', () => {
  const items = quizItems(12, i => i % 3);
  items[7].label = items[1].label;
  for (let n = 0; n < 300; n++) {
    const answer = items[n % 12], options = makeOptions(answer, items);
    assert.equal(options.length, 4);
    assert.equal(new Set(options.map(o => o.label)).size, 4);
    assert.ok(options.includes(answer));
    assert.ok(options.filter(o => o.near === answer.near).length >= 3);
  }
});

test('範囲が狭いときは、選択肢だけを範囲の外から足し、問題は範囲の中から出す', () => {
  const items = quizItems(2), others = quizItems(10, () => 1, 100);
  const g = new QuizGame(items, { others });
  const asked = [];
  do {
    asked.push(g.answer);
    assert.equal(g.options.length, 4);
    assert.ok(items.every(i => g.options.includes(i)));
  } while (g.next());
  assert.deepEqual(new Set(asked), new Set(items));
  assert.equal(asked.length, 2, '1 回ずつ出したら終わる');
});

test('近い症状は、足すと増えるツボの数と一緒に出る', () => {
  const { acupoints } = load('tests/fixtures/acupoints-67.json');
  assert.deepEqual(relatedEffects(acupoints, new Set(['しびれ'])), [{ effect: 'めまい・しびれ', count: 10 }]);
  assert.deepEqual(relatedEffects(acupoints, new Set()), []);
  assert.deepEqual(relatedEffects(acupoints, new Set(['腰痛'])), []);
});

test('クイズの進行: 点数・まちがいの記録・まちがい直し', () => {
  const g = new QuizGame(quizItems(8));
  const first = g.answer;
  g.decide(g.items.find(i => i !== first));
  assert.deepEqual([g.score, g.total, g.right, [...g.wrong.keys()]], [0, 1, false, [first.id]]);
  g.decide(first);
  assert.equal(g.total, 1, '1 問に 2 回は答えられない');
  const seen = new Set([first.id]);
  while (g.next()) { assert.ok(!seen.has(g.answer.id), '同じ問題を 2 回出さない'); seen.add(g.answer.id); }
  assert.equal(seen.size, 8);

  const retry = new QuizGame(quizItems(8), { only: ['i1', 'i2', 'i3'] });
  assert.deepEqual([retry.answer.id, retry.left], ['i1', 2]);
  retry.decide(retry.items[5]);
  for (const id of ['i2', 'i3']) { assert.ok(retry.next()); assert.equal(retry.answer.id, id); retry.decide(retry.answer); }
  assert.deepEqual([retry.score, retry.total, [...retry.wrong.keys()], retry.left], [2, 3, ['i1'], 0]);
  assert.equal(retry.next(), false);
});

test('答えを見たら、まちがえた問題に入る', () => {
  const g = new QuizGame(quizItems(6));
  g.giveUp();
  assert.deepEqual([g.done, g.right, g.score, g.total, g.picked, g.wrong.has(g.answer.id)], [true, false, 0, 1, null, true]);
  g.giveUp();
  assert.equal(g.total, 1);
});

test('3D を押すクイズ: 選び直せて、隠すと選択が外れ、戻せる。範囲の外のものは答えにできない', () => {
  const g = new QuizGame(quizItems(6));
  g.decide();
  assert.equal(g.done, false, '選ぶ前には答えられない');
  g.pick(g.itemAt('p3'));
  assert.equal(g.picked.id, 'i3');
  g.hidePicked();
  assert.deepEqual([g.hiddenParts, g.picked], [['p3'], null]);
  g.unhide();
  assert.deepEqual(g.hiddenParts, []);
  assert.equal(g.itemAt('どれでもない'), null);
  g.pick({ id: 'x', parts: ['x'], outside: true });
  assert.equal(g.canDecide, false);
  g.decide();
  assert.equal(g.done, false);
  g.pick(g.answer);
  g.decide();
  assert.equal(g.right, true);
});

test('環椎が正解のとき、環椎を含む頚椎を誤答に出さない', () => {
  const atlas = { id: 'atlas', label: '環椎', near: 1, parts: ['C1'] }, neck = { id: 'neck', label: '頚椎', near: 1, parts: ['C1', 'C2', 'C3'] };
  const items = [atlas, neck, ...quizItems(6)];
  for (let i = 0; i < 200; i++) {
    assert.ok(!makeOptions(atlas, items).includes(neck));
    assert.ok(!makeOptions(neck, items).includes(atlas));
  }
});

test('文章の中の名前に、長いものを優先して 1 回だけよみがなを付ける', () => {
  const kana = new Kana([['大腿神経', 'だいたいしんけい'], ['外側大腿皮神経', 'がいそくだいたいひしんけい']]);
  assert.deepEqual(kana.split('外側大腿皮神経、大腿神経と大腿神経の枝'), [
    { text: '外側大腿皮神経', kana: 'がいそくだいたいひしんけい' }, { text: '、' }, { text: '大腿神経', kana: 'だいたいしんけい' }, { text: 'と' }, { text: '大腿神経' }, { text: 'の枝' }]);
  assert.deepEqual(new Kana([]).split('何も無い'), [{ text: '何も無い' }]);
});

test('ツボは、体の外側から見る向きで寄る', () => {
  const byCode = new Map(load('data/acupoints.json').acupoints.map(p => [p.code, p]));
  const degree = p => (pointView(p).theta * 180) / Math.PI;
  for (const [code, want] of [['CV17', 0], ['GV4', 180], ['BL23', 160], ['PC6', 0], ['TE5', 175], ['SP6', 173], ['GB22', 70], ['GB26', 75]]) {
    const gap = Math.abs(((degree(byCode.get(code)) - want + 540) % 360) - 180);
    assert.ok(gap <= 10, `${code}: ${degree(byCode.get(code)).toFixed(0)} 度（期待は ${want} 度）`);
  }
  // 足の裏と会陰は、下から見る。胴は、後ろのツボを後ろから、前と脇のツボを前か横から見る
  for (const code of ['KI1', 'CV1']) assert.ok(pointView(byCode.get(code)).phi > 2.4, code);
  for (const p of byCode.values()) {
    if (p.region === '背部・腰' && p.code !== 'GB29') assert.ok(Math.abs(degree(p)) >= 100, `${p.code} ${degree(p)}`);
    if (p.region === '胸部' || p.region === '腹部') assert.ok(Math.abs(degree(p)) <= 100, `${p.code} ${degree(p)}`);
  }
});

test('循環ツアーは、最後まで進むと自分で終わる', async () => {
  const seen = [];
  await new Promise(done => createTour({ order: ['a', 'b', 'c'], interval: 5, onStep: id => seen.push(id), onEnd: done }).start());
  assert.deepEqual(seen, ['a', 'b', 'c']);
});
