import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, matches } from '../../js/core/text.js';
import { loadSaved, save, STORAGE_KEY } from '../../js/core/storage.js';
import { emptyFilter, filterPoints, isFiltering } from '../../js/core/points.js';
import { makeQuestion } from '../../js/core/quiz.js';

const load = f => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url)));
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('検索はカタカナ・全角・大文字・空白の違いを無視する', () => {
  assert.equal(normalize('　ダイキョウキン　ＬＩ４ '), 'だいきょうきん li4');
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
