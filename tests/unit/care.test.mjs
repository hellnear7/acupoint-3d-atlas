import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCare, loadCare, loadPoints } from '../../scripts/check-care.mjs';
import { loadContext } from '../../scripts/check-symptoms.mjs';
import { checkLessons, loadLessons } from '../../scripts/check-lessons.mjs';
import { filterPoints, emptyFilter, tiersOf, inTiers } from '../../js/core/points.js';
import { loadView, saveView } from '../../js/core/storage.js';

const context = loadContext(), points = loadPoints(), [pair] = loadCare();

test('施術のデータに、原因の候補・ツボ・動き・出典の欠けと、言い切る言い方が無い', () => {
  for (const p of loadCare()) assert.deepEqual(checkCare(p, points, context).problems, []);
});

test('点検のスクリプトは、施術のデータの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(pair); change(d[1]); return checkCare(d, points, context).problems.join('\n'); };
  assert.match(broken(d => { delete d.causes.root; }), /root: 原因の候補の施術が無い/);
  assert.match(broken(d => { d.causes.root.needle.points[0].code = 'XX1'; }), /ツボ XX1/);
  assert.match(broken(d => { d.causes.root.needle.points.find(p => p.code).name = '合谷'; }), /名前かよみがなが、ツボのデータと違う/);
  assert.match(broken(d => { d.causes.root.manual.techniques[0].steps.push('増やした手順'); }), /の動きが無い/);
  assert.match(broken(d => { d.causes.root.manual.techniques[0].stop = ''; }), /中止する反応/);
  assert.match(broken(d => { d.causes.root.needle.aim = ['この鍼で必ず治る。']; }), /言い切る言い方/);
  assert.match(broken(d => { d.causes.root.exercise[0].sources = ['x']; }), /出典 x が無い/);
  assert.match(broken(d => { d.causes.root.needle.level = '最強'; }), /根拠の区分/);
  assert.match(broken(d => { d.stop = d.stop.filter(s => s.phase !== '途中でやめる'); }), /「途中でやめる」場合が無い/);
});

test('ツボの分け方: 両方に入るツボは、どちらかがオンなら出る。名指しで探すとオフのツボも出る', () => {
  const list = [{ code: 'A', practical: true, study: true }, { code: 'B', practical: false, study: true }, { code: 'C', practical: false, study: false }].map(p => ({ ...p, name: p.code, meridian: 'LU', effects: [], groups: [] }));
  assert.deepEqual(list.map(tiersOf), [['practical', 'study'], ['study'], ['rest']]);
  assert.ok(inTiers(list[0], new Set(['practical'])) && !inTiers(list[1], new Set(['practical'])));
  const find = (tiers, change = {}) => filterPoints(list, { ...emptyFilter(), ...change }, { meridianById: new Map([['LU', { name: '', short: '' }]]), favorites: new Set(['C']), tiers: new Set(tiers) }).map(p => p.code);
  assert.deepEqual([find(['practical']), find(['study']), find(['rest']), find([])], [['A'], ['A', 'B'], ['C'], []]);
  assert.deepEqual(find(['practical'], { search: 'B' }), ['B']);
  assert.deepEqual(find(['practical'], { favoritesOnly: true }), ['C']);
});

test('分け方の設定を読み書きする。壊れていても起動できる', () => {
  const box = new Map(), storage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  assert.deepEqual(loadView(storage), { tiers: null, lines: null });
  saveView(storage, { tiers: new Set(['study']), lines: new Set(['LU']) });
  assert.deepEqual(loadView(storage), { tiers: ['study'], lines: ['LU'] });
  // 線の設定が無い、前の版の記録
  box.set([...box.keys()][0], '{"tiers":["study"]}');
  assert.deepEqual(loadView(storage), { tiers: ['study'], lines: null });
  box.set([...box.keys()][0], '{壊れた');
  assert.deepEqual(loadView(storage), { tiers: null, lines: null });
});

test('評価の基本と運動の練習のデータに、項目・動き・出典の欠けが無い', () => {
  const data = loadLessons();
  assert.deepEqual(checkLessons(data, context, loadCare()), []);
  const broken = change => { const d = structuredClone(data); change(d.lessons, d); return checkLessons(d, context, loadCare()).join('\n'); };
  assert.match(broken(l => { l[0].moves.find(m => m.animation).animation = 'x'; }), /動きが無い/);
  assert.match(broken(l => { l[0].sources = ['x']; }), /出典 x が無い/);
  assert.match(broken(l => { l[1].sections.find(s => s.kind === 'table').rows[0].pop(); }), /中身が正しくない/);
  assert.match(broken((l, d) => { d.lessons = l.filter(x => x.id !== 'trunk-stability'); }), /運動の練習 trunk-stability\/bridge が無い/);
});
